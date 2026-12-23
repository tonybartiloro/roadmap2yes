-- FEAT-2026-026 / T25 (M4) - The invitation by e-mail: one request = one address, reserved BEFORE it leaves (ADR-0013).
-- ADDITIVE: five columns on sent_invites, one private table, three RPCs, three helpers. Five functions are replaced with the same signature
-- (rsvp_invitation_json, invite_sent_json, invite_unmark_sent, invite_sent_list, invite_sent_latest): without e-mails
-- they answer exactly as before.
--
-- Rules (read before touching):
--   * An e-mail is a row of sent_invites (channel `email`), written `claimed` before the service is called, then closed
--     ONCE by who reserved it: sent, failed or uncertain. No job touches it. A `claimed` older than 2 minutes READS as
--     uncertain (private.invite_email_status), in every answer; the true outcome still wins if it comes later.
--   * Its people are everybody behind the link, as in a chat copy: the card names them all. `address` is set ONLY for
--     who it was sent to: the people of that event with that address, upper and lower case ignored. So "an e-mail to
--     her" = her row has an address.
--   * Nobody gets it twice: claims of a wedding run one at a time, and one is refused if there is an e-mail to that
--     person, or to that address for the same people, that the partner had not seen (p_after); `failed` ones do not
--     count. An uncertain one, or the same card to the same address with the same link, needs p_confirmed ("Manda di
--     nuovo"). The service is not looked at: changing it changes nothing here.
--   * The reservation is already the mark (BR16): the page has the invitation while an e-mail of that link is claimed or
--     uncertain. `failed` = the link is by itself as it was. `sent` writes mark and "Condiviso", in the place in time
--     the e-mail has among the other sends, so the undo of a chat send before or after it still adds up.
--   * An e-mail has no undo: taking the row away would take away what stops the second one (`email_not_undoable`).
--   * Only the server that sends knows the outcome (SEC4-1). The session of a partner can call every function here, so
--     a claim answers with a one-time key and a settle needs it: who did not reserve that e-mail cannot close it. The
--     route never shows the key; the table keeps its hash, in `private`. Calling the claim directly gives the key of
--     THAT reservation, which no e-mail leaves with: closing it says nothing of a real one.
--   * 24 hours (SEC4-4): counted in private.invite_email_slots, by the real clock and never by p_now. Claimed, sent and
--     uncertain of that service count, also when the copy went with its last person; `failed` gives the place back. A
--     slot has no name, address or guest, and goes after 24 hours.
--   * The address comes from guests, never from the caller. "Elimina definitivamente" is the trigger of M3: it empties
--     name and address here too. No other new column holds personal data; subject and message are templates.
--   * Release 3 reads the archive with `channel` video | message only, so e-mails are in keys of their OWN, there only
--     when there is an e-mail: after a rollback of the code the archive of the chat goes on working.
--   * Locks: people (id order), then the link, then the wedding, then the slots, then the copies (as in M3).
--   * authenticated gets the three RPCs; anon and service_role NOTHING, by name.

do $$
begin
  perform set_config('lock_timeout', '5s', true);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------------------------

alter table public.sent_invites
  drop constraint sent_invites_channel_check,
  add constraint sent_invites_channel_check check (channel in ('video', 'message', 'email')),
  add column service text check (service in ('gmail', 'resend', 'smtp')),
  add column status text not null default 'sent' check (status in ('claimed', 'sent', 'failed', 'uncertain')),
  -- a code, never a text of the service
  add column reason text check (reason ~ '^[a-z0-9_]{1,40}$'),
  add column claimed_at timestamptz,
  -- the template, with "Aggiornato: " in front when it left so
  add column subject text check (char_length(subject) between 1 and 120),
  add constraint sent_invites_email_check check (
    (channel = 'email' and service is not null and claimed_at is not null and subject is not null and message is not null)
    or (channel <> 'email' and service is null and claimed_at is null and subject is null and status = 'sent')),
  add constraint sent_invites_reason_pair check ((reason is not null) = (status in ('failed', 'uncertain')));
create index sent_invites_emails_idx on public.sent_invites (wedding_id, service, claimed_at) where channel = 'email';

-- One reservation of the last 24 hours. No foreign key to the copy: it must outlive it.
create table private.invite_email_slots (
  send_id uuid primary key,
  wedding_id uuid not null references public.weddings (id),
  service text not null check (service in ('gmail', 'resend', 'smtp')),
  at timestamptz not null,
  -- sha256 of the one-time key; null = closed
  key_hash bytea check (octet_length(key_hash) = 32)
);
create index invite_email_slots_idx on private.invite_email_slots (wedding_id, service, at);
alter table private.invite_email_slots enable row level security;
revoke all on private.invite_email_slots from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- The rules, once
-- ---------------------------------------------------------------------------------------------

-- The state to show and to decide with: a reservation nobody closed in 2 minutes is uncertain.
create function private.invite_email_status(p_copy public.sent_invites)
returns text
language sql
volatile
set search_path = pg_catalog, pg_temp
as $$
  select case when (p_copy).status = 'claimed' and (p_copy).claimed_at < clock_timestamp() - interval '2 minutes'
              then 'uncertain' else (p_copy).status end;
$$;

-- The 24 hours of a service (BR8) -> { used, cap, resume_at }; resume_at null = there is a place.
--   cap = the limit saved in "Servizio email" (else 300 gmail and smtp, 80 resend), or p_cap when it is lower.
create function private.invite_email_used(p_wedding uuid, p_service text, p_cap integer)
returns jsonb
language plpgsql
volatile
set search_path = pg_catalog, pg_temp
as $$
declare
  v_since timestamptz := clock_timestamp() - interval '24 hours';
  v_cap integer;
  v_used integer;
  v_resume timestamptz;
begin
  select coalesce((select e.guest_daily_cap from public.email_services e where e.wedding_id = p_wedding and e.service = p_service),
                  case p_service when 'resend' then 80 else 300 end) into v_cap;
  v_cap := least(v_cap, p_cap);
  select count(*) into v_used from private.invite_email_slots t
  where t.wedding_id = p_wedding and t.service = p_service and t.at > v_since;
  if v_used >= v_cap then
    -- the one that has to fall out for a place to be free (the oldest, unless the limit was lowered)
    select t.at + interval '24 hours' into v_resume from private.invite_email_slots t
    where t.wedding_id = p_wedding and t.service = p_service and t.at > v_since
    order by t.at desc offset v_cap - 1 limit 1;
  end if;
  return jsonb_build_object('used', v_used, 'cap', v_cap, 'resume_at', v_resume);
end;
$$;

-- Does this card (a part of invite_prepare) say what the copy said? What AC12 compares: event, date, time, place and
-- names, whatever their order; style, colours and phrases do not count.
create function private.invite_same_card(p_copy public.sent_invites, p_part jsonb)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select (p_copy).event = p_part ->> 'event'
    and (p_copy).date is not distinct from (p_part ->> 'date')::date
    and (p_copy).time is not distinct from (p_part ->> 'time')::time
    and (p_copy).place is not distinct from (p_part ->> 'place')
    and (select array_agg(coalesce(p.first_name, '') order by coalesce(p.first_name, '')) from public.sent_invite_people p
         where p.sent_id = (p_copy).id and p.part = (p_copy).event)
      is not distinct from
        (select array_agg(btrim(e ->> 'first_name') order by btrim(e ->> 'first_name')) from jsonb_array_elements(p_part -> 'people') e);
$$;

-- rsvp_invitation_json (from 20261223200000_invite_settings.sql): open also while an e-mail of this link is reserved or
-- uncertain (BR16). The answer and its keys do not change.
create or replace function private.rsvp_invitation_json(p_link uuid, p_wedding uuid, p_now timestamptz)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
declare
  v_set jsonb;
  v_people jsonb;
  v_wedding boolean;
  v_party boolean;
begin
  if not (exists (select 1 from public.rsvp_links l where l.id = p_link and l.invite_at is not null)
          or exists (select 1 from public.sent_invites s where s.link_id = p_link and s.status in ('claimed', 'uncertain')))
     or not private.invite_has_couple(p_wedding) then
    return null;
  end if;
  select jsonb_agg(g.id order by po.ord), bool_or(not g.party_only), bool_or(g.party_only)
  into v_people, v_wedding, v_party
  from private.rsvp_cover(p_wedding, p_link, p_now) c
  join public.guests g on g.id = c.guest_id and g.wedding_id = p_wedding
  join private.rsvp_people_order(p_wedding) po on po.person_id = g.id;
  if v_people is null then
    return null;
  end if;
  v_set := private.invite_settings_json(p_wedding);
  return jsonb_build_object(
    'first', v_set -> 'first_partner',
    'people', v_people,
    'wedding', case when v_wedding then jsonb_build_object(
      'style', v_set -> 'wedding_style', 'palette', v_set -> 'wedding_palette', 'time', v_set -> 'ceremony_time',
      'phrase', (select t.value from public.invite_texts t
                 where t.wedding_id = p_wedding and t.event = 'wedding' and t.field = 'phrase')) end,
    'party', case when v_party then jsonb_build_object(
      'style', v_set -> 'party_style', 'palette', v_set -> 'party_palette', 'time', v_set -> 'party_time',
      'phrase', (select t.value from public.invite_texts t
                 where t.wedding_id = p_wedding and t.event = 'party' and t.field = 'phrase')) end);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The reservation
-- ---------------------------------------------------------------------------------------------

-- invite_email_claim(...) -> { state, ... }. guests/write. ONE address; only after `claimed` may the e-mail leave.
--   p_event, p_guest_id  the person and the card that is hers (wedding, or party for who is only at the party).
--   p_hash       `hash` of that part of invite_prepare: the card the animation was drawn from.
--   p_texts      { subject, message, phrase }: templates ({nomi} {vi} {sposi} {data} {ora} {luogo}); `phrase` is the
--                default one, used only when the couple saved none.
--   p_after      id of the last e-mail to her that the partner has SEEN (whatever its state), null = none.
--   p_confirmed  the partner said yes to "Potrebbe riceverla due volte": never set by a send to everybody.
--   p_cap        the limit of 24 hours the app read; the one saved in "Servizio email" (else 300 gmail and smtp, 80
--                resend) is never passed.
-- States:
--   claimed    { send_id, key, to, updated, subject, card, used, cap }: card = the part with its phrase; subject and card
--              are what the copy says, to compose the e-mail from. updated = the last invitation she got said other data.
--              key = for the settle of this one, said only here: it stays on the server, never to a browser or a log.
--   changed    she, her event or the card are not these any more: prepare again.
--   no_date    BR4. no_address / invalid_address: nowhere to send.
--   limit      { used, cap, resume_at }.
--   busy       { send_id, status, sent_at }: one is leaving right now.
--   already    { send_id, status, sent_at }: one the partner had not seen, or the same invitation again.
--   uncertain  { send_id, status, sent_at }: p_after may have arrived; p_confirmed is needed.
-- Errors, nothing written: forbidden, invalid_field (detail event | service | cap | texts), invalid_text (detail
-- `{subject|email|phrase}:{reason}`, also empty and has_link), link_not_found, link_not_working, no_couple,
-- too_many_people (100), too_many_sent (5000), invalid_drawn.
create function public.invite_email_claim(p_link_id uuid, p_event text, p_guest_id uuid, p_hash text, p_texts jsonb,
                                          p_service text, p_after uuid default null, p_confirmed boolean default false,
                                          p_cap integer default null, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_texts jsonb := '{}';
  v_field text;
  v_key text;
  v_value text;
  v_usage jsonb;
  v_secret text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_link public.rsvp_links;
  v_people uuid[];
  v_party uuid[];
  v_part jsonb;
  v_other jsonb;
  v_to text;
  v_same uuid[];
  v_now timestamptz;
  v_after timestamptz;
  v_last public.sent_invites;
  v_status text;
  v_state text;
  v_before public.sent_invites;
  v_updated boolean := false;
  v_copy public.sent_invites;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_event is null or p_event not in ('wedding', 'party') then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'event';
  end if;
  if p_service is null or p_service not in ('gmail', 'resend', 'smtp') then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'service';
  end if;
  if p_cap < 1 or p_cap > 1000 then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'cap';
  end if;
  if p_texts is null or jsonb_typeof(p_texts) <> 'object' then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'texts';
  end if;
  foreach v_key in array array['subject', 'message', 'phrase'] loop
    v_field := case v_key when 'message' then 'email' else v_key end;
    v_value := private.invite_text_clean(v_field, p_texts ->> v_key);
    if v_value is null and v_key <> 'phrase' then
      raise exception 'invalid_text' using errcode = 'P0001', detail = v_field || ':empty';
    end if;
    -- the private address of a guest (BR12)
    if v_value ~* '(/|%2f)rsvp(/|%2f)[a-z0-9_-]{8,}' then
      raise exception 'invalid_text' using errcode = 'P0001', detail = v_field || ':has_link';
    end if;
    v_texts := v_texts || jsonb_build_object(v_key, v_value);
  end loop;

  -- From here nobody behind the link can be deleted for good until the copy is written.
  perform 1 from public.guests g
  where g.id in (select c.guest_id from private.rsvp_cover(v_wedding, p_link_id, p_now) c) order by g.id for key share;
  select l.* into v_link from public.rsvp_links l where l.id = p_link_id and l.wedding_id = v_wedding for update;
  if not found or v_link.revoked_at is not null then
    raise exception 'link_not_found' using errcode = 'P0001';
  end if;
  -- One claim at a time in the wedding, whatever the link; the same lock as the cap of invite_mark_sent.
  perform pg_advisory_xact_lock(hashtextextended('sent_invites:' || v_wedding::text, 0));
  v_now := clock_timestamp(); -- after the locks: waiting can take time

  -- 1. the card
  select array_agg(g.id) filter (where not g.party_only), array_agg(g.id) filter (where g.party_only)
  into v_people, v_party
  from private.rsvp_cover(v_wedding, p_link_id, p_now) c join public.guests g on g.id = c.guest_id;
  if v_people is null and v_party is null then
    raise exception 'link_not_working' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(v_people), 0) + coalesce(cardinality(v_party), 0) > 100 then
    raise exception 'too_many_people' using errcode = 'P0001';
  end if;
  if not private.invite_has_couple(v_wedding) then
    raise exception 'no_couple' using errcode = 'P0001';
  end if;
  if p_event = 'party' then
    v_part := private.invite_part_json(v_wedding, 'party', v_party);
    v_other := private.invite_part_json(v_wedding, 'wedding', v_people);
    v_people := v_party;
  else
    v_part := private.invite_part_json(v_wedding, 'wedding', v_people);
    v_other := private.invite_part_json(v_wedding, 'party', v_party);
  end if;
  if v_part is null or p_guest_id is null or not (p_guest_id = any (v_people)) or p_hash is distinct from v_part ->> 'hash' then
    return jsonb_build_object('state', 'changed');
  end if;
  if v_part ->> 'date' is null then
    return jsonb_build_object('state', 'no_date');
  end if;
  select btrim(g.email::text) into v_to from public.guests g where g.id = p_guest_id;
  if v_to is null then
    return jsonb_build_object('state', 'no_address');
  end if;
  -- stricter than guests.email, as email_service_clean: a comma or a bracket would be read as more than one address
  if v_to !~ '^[^@\s<>",;:()\[\]\\\u0001-\u001F\u007F-\u009F]+@[^@\s<>",;:()\[\]\\\u0001-\u001F\u007F-\u009F]+\.[^@\s<>",;:()\[\]\\\u0001-\u001F\u007F-\u009F]+$' then
    return jsonb_build_object('state', 'invalid_address');
  end if;
  v_same := array(select g.id from public.guests g where g.id = any (v_people) and lower(btrim(g.email::text)) = lower(v_to));

  -- 2. the last 24 hours of this service
  delete from private.invite_email_slots t
  where t.send_id in (select x.send_id from private.invite_email_slots x
                      where x.wedding_id = v_wedding and x.at <= v_now - interval '24 hours' for update skip locked);
  v_usage := private.invite_email_used(v_wedding, p_service, p_cap);
  if v_usage ->> 'resume_at' is not null then
    return v_usage || jsonb_build_object('state', 'limit');
  end if;

  -- 3. what she already got
  select s.* into v_last from public.sent_invites s
  where s.wedding_id = v_wedding and s.channel = 'email' and s.status <> 'failed'
    and exists (select 1 from public.sent_invite_people p
                where p.sent_id = s.id and p.address is not null
                  and (p.guest_id = p_guest_id or (p.guest_id = any (v_same) and lower(p.address) = lower(v_to))))
  order by s.mark desc limit 1;
  if found then
    select s.mark into v_after from public.sent_invites s
    where s.id = p_after and s.wedding_id = v_wedding and s.channel = 'email'
      and exists (select 1 from public.sent_invite_people p
                  where p.sent_id = s.id and p.address is not null and p.guest_id = any (v_same));
    v_status := private.invite_email_status(v_last);
    if v_status = 'claimed' then
      v_state := 'busy';
    elsif v_after is null or v_last.mark > v_after then
      v_state := 'already';
    elsif not coalesce(p_confirmed, false) then
      if v_status = 'uncertain' then
        v_state := 'uncertain';
      elsif v_last.link_id = p_link_id and private.invite_same_card(v_last, v_part)
            and exists (select 1 from public.sent_invite_people p where p.sent_id = v_last.id and lower(p.address) = lower(v_to)) then
        v_state := 'already';
      end if;
    end if;
    if v_state is not null then
      return jsonb_build_object('state', v_state, 'send_id', v_last.id, 'status', v_status, 'sent_at', v_last.sent_at);
    end if;
  end if;

  -- 4. the copy and the reservation
  if (select count(*) from public.sent_invites s where s.wedding_id = v_wedding) >= 5000 then
    raise exception 'too_many_sent' using errcode = 'P0001';
  end if;
  v_part := v_part || jsonb_build_object('phrase', coalesce(v_part ->> 'phrase', v_texts ->> 'phrase'));
  if v_part ->> 'phrase' is null then
    raise exception 'invalid_text' using errcode = 'P0001', detail = 'phrase:empty';
  end if;
  -- After "Manda solo il messaggio" nothing is out of date: its link shows the data of now (AC12).
  select s.* into v_before from public.sent_invites s join public.sent_invite_people p on p.sent_id = s.id
  where s.wedding_id = v_wedding and p.guest_id = p_guest_id and s.status <> 'failed'
    and (s.channel <> 'email' or p.address is not null)
  order by s.mark desc limit 1;
  if found and v_before.channel <> 'message' then
    v_updated := not private.invite_same_card(v_before, v_part);
  end if;
  begin
    insert into public.sent_invites (wedding_id, link_id, channel, event, sent_at, sent_by, mark, style, palette, couple, date,
                                     time, place, phrase, message, service, status, claimed_at, subject)
    values (v_wedding, p_link_id, 'email', p_event, v_now, auth.uid(), v_now, v_part ->> 'style',
            (v_part ->> 'palette')::smallint, array(select x from jsonb_array_elements_text(v_part -> 'couple') x),
            (v_part ->> 'date')::date, (v_part ->> 'time')::time, v_part ->> 'place', v_part ->> 'phrase',
            v_texts ->> 'message', p_service, 'claimed', v_now,
            case when v_updated then 'Aggiornato: ' else '' end || (v_texts ->> 'subject'))
    returning * into v_copy;
    insert into public.sent_invite_people (wedding_id, sent_id, position, part, guest_id, first_name, address)
    select v_wedding, v_copy.id, row_number() over (order by x.part = 'party', x.n), x.part, x.id, x.first_name,
           (select btrim(g.email::text) from public.guests g where g.id = x.id and g.id = any (v_same))
    from (select c.card ->> 'event' as part, e.n, (e.value ->> 'id')::uuid as id, btrim(e.value ->> 'first_name') as first_name
          from (values (v_part), (v_other)) c (card)
          cross join lateral jsonb_array_elements(c.card -> 'people') with ordinality e (value, n)) x;
  exception when check_violation then
    raise exception 'invalid_drawn' using errcode = 'P0001';
  end;
  insert into private.invite_email_slots (send_id, wedding_id, service, at, key_hash)
  values (v_copy.id, v_wedding, p_service, v_now, sha256(convert_to(v_secret, 'UTF8')));
  return jsonb_build_object('state', 'claimed', 'send_id', v_copy.id, 'key', v_secret, 'to', v_to, 'updated', v_updated,
                            'subject', v_copy.subject, 'card', v_part, 'used', (v_usage ->> 'used')::integer + 1, 'cap', v_usage -> 'cap');
end;
$$;

-- invite_email_settle(send, key, status, reason) -> { settled, status, link_id }. guests/write, only who reserved it and
-- has the key of its claim.
--   status = sent | failed | uncertain; reason = a code (a-z 0-9 _, 40), for failed and uncertain only.
--   Only from `claimed`, also after the 2 minutes. settled = false: closed already, not theirs, another key, or gone with
--   its last person (status null); no copy is written. Once the e-mail has left it does not fail because of the link: revoked,
--   changed or deleted meanwhile, the outcome is written.
-- Errors: forbidden; invalid_field, detail = status or reason.
create function public.invite_email_settle(p_send_id uuid, p_key text, p_status text, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_link public.rsvp_links;
  v_copy public.sent_invites;
  v_next public.sent_invites;
  v_people uuid[];
  v_marks timestamptz[];
  v_mine boolean;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('sent', 'failed', 'uncertain') then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'status';
  end if;
  if (p_status = 'sent') <> (p_reason is null) or p_reason !~ '^[a-z0-9_]{1,40}$' then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'reason';
  end if;

  perform 1 from public.guests g
  where g.id in (select p.guest_id from public.sent_invite_people p where p.sent_id = p_send_id and p.wedding_id = v_wedding)
  order by g.id for key share;
  select l.* into v_link from public.rsvp_links l
  where l.wedding_id = v_wedding
    and l.id = (select s.link_id from public.sent_invites s where s.id = p_send_id and s.wedding_id = v_wedding)
  for update;
  -- The key works once. The slot is there also when the copy went with its last person.
  update private.invite_email_slots t set key_hash = null
  where t.send_id = p_send_id and t.wedding_id = v_wedding and t.key_hash = sha256(convert_to(p_key, 'UTF8'))
    and not exists (select 1 from public.sent_invites s where s.id = t.send_id and s.sent_by <> auth.uid());
  v_mine := found;
  if v_mine and p_status = 'failed' then
    delete from private.invite_email_slots t where t.send_id = p_send_id; -- nothing left: the place is free again
  end if;
  update public.sent_invites s set status = p_status, reason = p_reason
  where v_mine and s.id = p_send_id and s.wedding_id = v_wedding and s.channel = 'email' and s.status = 'claimed'
    and s.sent_by = auth.uid()
  returning s.* into v_copy;
  if not found then
    select s.* into v_copy from public.sent_invites s
    where s.id = p_send_id and s.wedding_id = v_wedding and s.channel = 'email';
    return jsonb_build_object('settled', false, 'status', private.invite_email_status(v_copy), 'link_id', v_copy.link_id);
  end if;
  if p_status <> 'sent' or v_link.id is null then
    return jsonb_build_object('settled', true, 'status', p_status, 'link_id', v_copy.link_id);
  end if;

  -- The mark, in its place among the others: the ten newest, oldest first.
  v_marks := array(select x from unnest(v_link.invite_marks || v_copy.mark) x order by x desc limit 10);
  v_marks := array(select x from unnest(v_marks) x order by x);
  -- "Condiviso", as if it had been written when the e-mail was reserved.
  v_people := array(select p.guest_id from public.sent_invite_people p where p.sent_id = v_copy.id and p.guest_id is not null);
  select s.* into v_next from public.sent_invites s
  where s.link_id = v_link.id and s.mark > v_copy.mark and (s.channel <> 'email' or s.status = 'sent')
  order by s.mark limit 1;
  if found then
    update public.sent_invites s
    set prev_shared_at = v_next.prev_shared_at, prev_shared_by = v_next.prev_shared_by, prev_people = v_next.prev_people
    where s.id = v_copy.id;
    update public.sent_invites s
    set prev_people = array(select distinct x from unnest(v_next.prev_people || v_people) x),
        prev_shared_at = greatest(v_next.prev_shared_at, v_copy.sent_at),
        prev_shared_by = case when v_next.prev_shared_at > v_copy.sent_at then v_next.prev_shared_by else v_copy.sent_by end
    where s.id = v_next.id;
    -- "Condiviso il" is already the one of a later send
    v_copy.sent_at := coalesce(v_link.shared_at, v_copy.sent_at);
    v_copy.sent_by := coalesce(v_link.shared_by, v_copy.sent_by);
  else
    update public.sent_invites s
    set prev_shared_at = v_link.shared_at, prev_shared_by = v_link.shared_by,
        prev_people = array(select p.guest_id from public.rsvp_link_people p where p.link_id = v_link.id)
    where s.id = v_copy.id;
  end if;
  update public.rsvp_links l
  set invite_marks = v_marks, invite_at = v_marks[cardinality(v_marks)],
      shared_at = greatest(v_link.shared_at, v_copy.sent_at),
      shared_by = case when v_link.shared_at > v_copy.sent_at then v_link.shared_by else v_copy.sent_by end
  where l.id = v_link.id;
  insert into public.rsvp_link_people (link_id, guest_id, wedding_id)
  select v_link.id, x, v_wedding from unnest(v_people) x
  on conflict do nothing;
  return jsonb_build_object('settled', true, 'status', p_status, 'link_id', v_copy.link_id);
end;
$$;

-- invite_email_usage(service, cap) -> { used, cap, resume_at }: what the next claim would count, for the screens. The
-- copies are not the count: one may be gone with its last person. guests/read. Errors: forbidden; invalid_field, detail
-- = service or cap.
create function public.invite_email_usage(p_service text, p_cap integer default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_service is null or p_service not in ('gmail', 'resend', 'smtp') then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'service';
  end if;
  if p_cap < 1 or p_cap > 1000 then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'cap';
  end if;
  return private.invite_email_used(v_wedding, p_service, p_cap);
end;
$$;

-- invite_unmark_sent (from 20261224100000_invites_sent.sql): the same, but
--   * an e-mail is refused: `email_not_undoable`;
--   * an e-mail that wrote nothing on the link (claimed, failed, uncertain) is not one of its sends;
--   * invite_at in the answer is not null while an e-mail reserved or uncertain keeps the invitation open.
create or replace function public.invite_unmark_sent(p_sent_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_link public.rsvp_links;
  v_copy public.sent_invites;
  v_next public.sent_invites;
  v_marks timestamptz[];
  v_open timestamptz;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.sent_invites s where s.id = p_sent_id and s.wedding_id = v_wedding and s.channel = 'email') then
    raise exception 'email_not_undoable' using errcode = 'P0001';
  end if;
  select l.* into v_link from public.rsvp_links l
  where l.wedding_id = v_wedding
    and l.id = (select s.link_id from public.sent_invites s where s.id = p_sent_id and s.wedding_id = v_wedding)
  for update;
  select max(s.mark) into v_open from public.sent_invites s where s.link_id = v_link.id and s.status in ('claimed', 'uncertain');
  delete from public.sent_invites s where s.id = p_sent_id and s.wedding_id = v_wedding returning s.* into v_copy;
  if not found then
    return jsonb_build_object('restored', false, 'link_id', v_link.id, 'invite_at', coalesce(v_link.invite_at, v_open));
  end if;
  if v_link.id is null then
    return jsonb_build_object('restored', true, 'link_id', null, 'invite_at', null);
  end if;

  v_marks := array_remove(v_link.invite_marks, v_copy.mark);
  if cardinality(v_marks) = 0 then -- the link keeps ten marks only: an older send may still be there
    v_marks := array(select s.mark from public.sent_invites s
                     where s.link_id = v_link.id and (s.channel <> 'email' or s.status = 'sent') order by s.mark desc limit 1);
  end if;
  update public.rsvp_links l set invite_marks = v_marks, invite_at = v_marks[cardinality(v_marks)] where l.id = v_link.id;

  select s.* into v_next from public.sent_invites s
  where s.link_id = v_link.id and s.mark > v_copy.mark and (s.channel <> 'email' or s.status = 'sent') order by s.mark limit 1;
  if found then
    update public.sent_invites s
    set prev_shared_at = v_copy.prev_shared_at, prev_shared_by = v_copy.prev_shared_by, prev_people = v_copy.prev_people
    where s.id = v_next.id and v_next.prev_shared_at = v_copy.sent_at;
  elsif v_link.shared_at = v_copy.sent_at then
    update public.rsvp_links l set shared_at = v_copy.prev_shared_at, shared_by = v_copy.prev_shared_by where l.id = v_link.id;
    -- a send only adds people: taking away the ones it added is enough
    delete from public.rsvp_link_people p where p.link_id = v_link.id and not (p.guest_id = any (v_copy.prev_people));
  end if;
  return jsonb_build_object('restored', true, 'link_id', v_link.id, 'invite_at', coalesce(v_marks[cardinality(v_marks)], v_open));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Reading (guests/read)
-- ---------------------------------------------------------------------------------------------

-- One copy (from 20261224100000_invites_sent.sql). A chat one has the keys of before; an e-mail has also `service`,
-- `status` (never a `claimed` older than 2 minutes: that is `uncertain`, reason `interrupted`), `reason` and `subject`.
create or replace function private.invite_sent_json(p_copy public.sent_invites)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select to_jsonb(p_copy)
      - array['wedding_id', 'mark', 'prev_shared_at', 'prev_shared_by', 'prev_people', 'service', 'status', 'reason', 'claimed_at', 'subject']
    || jsonb_build_object(
      'time', to_char((p_copy).time, 'HH24:MI'),
      'people', (select jsonb_agg(jsonb_build_object('part', p.part, 'guest_id', p.guest_id, 'first_name', p.first_name,
                                                     'address', p.address) order by p.position)
                 from public.sent_invite_people p where p.sent_id = (p_copy).id))
    || case when (p_copy).channel = 'email' then jsonb_build_object(
         'service', (p_copy).service, 'subject', (p_copy).subject, 'status', private.invite_email_status(p_copy),
         'reason', case when (p_copy).status = 'claimed' and private.invite_email_status(p_copy) = 'uncertain'
                        then 'interrupted' else (p_copy).reason end)
       else '{}'::jsonb end;
$$;

-- invite_sent_list (from 20261224100000_invites_sent.sql) -> { items, next } + `emails`, only if the page has one: the
-- page is of all the sends together, so `items` and `emails` of one answer go in one list, by sent_at. `items` may be
-- empty with `next` not null.
create or replace function public.invite_sent_list(p_guest_ids uuid[], p_before timestamptz default null, p_limit integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_result jsonb;
  v_emails jsonb;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  with page as (
    select s.id, s.mark, row_number() over (order by s.mark desc, s.id) as n
    from public.sent_invites s
    where s.wedding_id = v_wedding and (p_before is null or s.mark < p_before)
      and exists (select 1 from public.sent_invite_people p where p.sent_id = s.id and p.guest_id = any (p_guest_ids))
    order by s.mark desc, s.id
    limit v_limit + 1)
  select jsonb_build_object(
    'items', coalesce(jsonb_agg(private.invite_sent_json(s) order by g.n) filter (where g.n <= v_limit and s.channel <> 'email'), '[]'::jsonb),
    'next', case when count(*) > v_limit then max(g.mark) filter (where g.n = v_limit) end),
    jsonb_agg(private.invite_sent_json(s) order by g.n) filter (where g.n <= v_limit and s.channel = 'email')
  into v_result, v_emails
  from page g join public.sent_invites s on s.id = g.id;
  if v_emails is not null then
    v_result := v_result || jsonb_build_object('emails', v_emails);
  end if;
  return v_result;
end;
$$;

-- invite_sent_latest (from 20261224100000_invites_sent.sql) -> { copies, latest } for the chat, as before; plus, only if
-- there is an e-mail to a live person:
--   emails          [copy without phrase, message and message_text], newest first, the ones the two below name;
--   email_latest    { guest id: copy id } the last e-mail TO her, whatever its state: her mark (AC16) and p_after;
--   email_received  { guest id: copy id } the last one that did not fail: what "Da rimandare" compares (AC12, BR11).
-- "The last send, of any channel" is the newer (sent_at) between latest and email_received.
create or replace function public.invite_sent_latest()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_result jsonb;
  v_emails jsonb;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  with last as materialized (
    select distinct on (p.guest_id) p.guest_id, s.id
    from public.sent_invites s
    join public.sent_invite_people p on p.sent_id = s.id
    join public.guests g on g.id = p.guest_id and g.deleted_at is null
    where s.wedding_id = v_wedding and s.channel <> 'email'
    order by p.guest_id, s.mark desc, s.id)
  select jsonb_build_object(
    'copies', coalesce((select jsonb_agg(private.invite_sent_json(s) - array['phrase', 'message', 'message_text'] order by s.mark desc, s.id)
                        from public.sent_invites s where s.id in (select l.id from last l)), '[]'::jsonb),
    'latest', coalesce((select jsonb_object_agg(l.guest_id, l.id) from last l), '{}'::jsonb))
  into v_result;

  with sent as materialized (
    select p.guest_id, s.id, s.status,
           row_number() over (partition by p.guest_id order by s.mark desc, s.id) as n,
           row_number() over (partition by p.guest_id, s.status = 'failed' order by s.mark desc, s.id) as k
    from public.sent_invites s
    join public.sent_invite_people p on p.sent_id = s.id and p.address is not null
    join public.guests g on g.id = p.guest_id and g.deleted_at is null
    where s.wedding_id = v_wedding and s.channel = 'email')
  select jsonb_build_object(
    'emails', (select jsonb_agg(private.invite_sent_json(s) - array['phrase', 'message', 'message_text'] order by s.mark desc, s.id)
               from public.sent_invites s
               where s.id in (select e.id from sent e where e.n = 1 or (e.k = 1 and e.status <> 'failed'))),
    'email_latest', (select jsonb_object_agg(e.guest_id, e.id) from sent e where e.n = 1),
    'email_received', coalesce((select jsonb_object_agg(e.guest_id, e.id) from sent e where e.k = 1 and e.status <> 'failed'), '{}'::jsonb))
  into v_emails;
  if v_emails -> 'emails' <> 'null'::jsonb then
    v_result := v_result || v_emails;
  end if;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- EXECUTE: revoke from everybody first, then grant explicitly (create or replace keeps the old grants).
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.invite_email_status(public.sent_invites),
  private.invite_same_card(public.sent_invites, jsonb),
  private.invite_email_used(uuid, text, integer),
  public.invite_email_claim(uuid, text, uuid, text, jsonb, text, uuid, boolean, integer, timestamptz),
  public.invite_email_settle(uuid, text, text, text),
  public.invite_email_usage(text, integer)
from public, anon, authenticated, service_role;

grant execute on function
  public.invite_email_claim(uuid, text, uuid, text, jsonb, text, uuid, boolean, integer, timestamptz),
  public.invite_email_settle(uuid, text, text, text),
  public.invite_email_usage(text, integer)
to authenticated;
