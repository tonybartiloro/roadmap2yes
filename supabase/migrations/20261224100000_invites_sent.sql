-- FEAT-2026-026 / T16 (M3) - The archive of the invitations sent in chat: a frozen copy of what left (AC18, BR12).
-- ADDITIVE: two tables, new functions, one trigger on guests. No existing function, column or row changes: the code
-- of release 2 goes on calling rsvp_mark_shared / rsvp_open_invite / rsvp_unmark_shared, and leaves no copy.
--
-- Rules (read before touching):
--   * A copy is DATA, never a file: who, texts with their placeholders, style, colours, date, time, place. It is
--     never changed afterwards, whatever happens to the guests' data, the choices, the division, the link or the
--     trash. It never holds the link: `{link}` stands in its place, and a text with an address in it is refused.
--   * Names are ONLY in sent_invite_people (and in message_text, the text edited by hand). "Elimina definitivamente"
--     of a person empties their row in every copy (it stays, to say "1 persona eliminata" and to keep "ti/vi" right)
--     and the edited text of those copies; a copy with nobody left disappears. A check makes a name without its
--     person impossible.
--     message and message_text: one of the two. Both null = it was edited by hand and then removed with a person.
--   * invite_mark_sent writes the mark (BR16), "Condiviso" and the copy together, or nothing. What was before stays in
--     the row (prev_*), so invite_unmark_sent needs only the id, also after the page was closed. An undo takes away
--     ITS OWN copy and mark: when a later copy starts from the state this one had written, it inherits what was
--     before, so in whatever order two partners cancel, the end is the state before the first send.
--   * sent_invites.mark is the element of rsvp_links.invite_marks written by this send; sent_at is the "Condiviso il"
--     of the link. Order and paging go by `mark`.
--   * Locks: people (id order), then the link, then the count of the wedding (a send only), then the copies.
--   * No expiry (BR12). Bounded by 5000 copies per wedding (`too_many_sent`, counted by one send at a time) of 100
--     people each; the list is read in pages.
--   * Privacy: no audit on the two tables (who and when are in the row; the mark of the link is in its own audit).
--     SELECT for `authenticated` under RLS (guests/read), no direct write. anon and service_role get NOTHING:
--     production gives service_role no default, the local stack does, so the revokes below name it.

do $$
begin
  perform set_config('lock_timeout', '5s', true);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

create table public.sent_invites (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  -- null = the link is gone (its person or its group was deleted for good)
  link_id uuid,
  channel text not null constraint sent_invites_channel_check check (channel in ('video', 'message')),
  -- the invitation that was sent; in a mixed one it is the wedding's (the party opens from the link)
  event text not null check (event in ('wedding', 'party')),
  sent_at timestamptz not null default now(),
  sent_by uuid not null,
  mark timestamptz not null,
  style text not null,
  palette smallint not null check (palette between 1 and 4),
  couple text[] not null check (cardinality(couple) between 1 and 2 and char_length(array_to_string(couple, '')) between 1 and 160),
  date date,
  time time check (time < '24:00' and extract(second from time) = 0),
  place text check (char_length(place) between 1 and 300),
  -- as drawn, placeholders included: the default one too, which may change in the app one day
  phrase text not null check (char_length(phrase) between 1 and 90),
  message text check (char_length(message) between 1 and 2000),
  message_text text check (char_length(message_text) between 1 and 2000),
  -- the link before this send: ids and instants, for the undo
  prev_shared_at timestamptz,
  prev_shared_by uuid,
  prev_people uuid[] not null default '{}',
  unique (id, wedding_id),
  foreign key (link_id, wedding_id) references public.rsvp_links (id, wedding_id) on delete set null (link_id),
  check (num_nonnulls(message, message_text) <= 1),
  check ((event = 'wedding' and style in ('ceralacca', 'fioritura', 'fedi'))
      or (event = 'party' and style in ('nero-oro', 'champagne', 'luci')))
);
create index sent_invites_wedding_idx on public.sent_invites (wedding_id, mark);
create index sent_invites_link_idx on public.sent_invites (link_id, mark) where link_id is not null;

create table public.sent_invite_people (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  sent_id uuid not null,
  -- the order of the names on the card: the wedding's people first, then the party's
  position integer not null check (position between 1 and 1000),
  part text not null check (part in ('wedding', 'party')),
  -- null = deleted for good
  guest_id uuid,
  first_name text check (char_length(first_name) between 1 and 80),
  -- the address used; always null in chat (release 4 fills it)
  address text check (char_length(address) <= 254),
  unique (sent_id, position),
  unique (sent_id, guest_id),
  foreign key (sent_id, wedding_id) references public.sent_invites (id, wedding_id) on delete cascade,
  foreign key (guest_id, wedding_id) references public.guests (id, wedding_id) on delete set null (guest_id),
  constraint sent_invite_people_no_orphan_name
    check ((guest_id is null and first_name is null and address is null) or (guest_id is not null and first_name is not null))
);
create index sent_invite_people_guest_idx on public.sent_invite_people (guest_id) where guest_id is not null;
create index sent_invite_people_wedding_idx on public.sent_invite_people (wedding_id);

alter table public.sent_invites enable row level security;
alter table public.sent_invite_people enable row level security;
create policy sent_invites_select on public.sent_invites for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
create policy sent_invite_people_select on public.sent_invite_people for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
revoke all on public.sent_invites, public.sent_invite_people from public, anon, authenticated, service_role;
grant select on public.sent_invites, public.sent_invite_people to authenticated;

-- ---------------------------------------------------------------------------------------------
-- "Elimina definitivamente" of a person (BR12)
-- ---------------------------------------------------------------------------------------------

create function private.guests_sent_delete()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_copies uuid[] := array(select p.sent_id from public.sent_invite_people p where p.guest_id = old.id);
begin
  -- the links first, as a send and an undo do
  perform 1 from public.rsvp_links l
  where l.id in (select s.link_id from public.sent_invites s
                 where s.wedding_id = old.wedding_id and (s.id = any (v_copies) or old.id = any (s.prev_people)))
  order by l.id for update;
  update public.sent_invites s set prev_people = array_remove(s.prev_people, old.id)
  where s.wedding_id = old.wedding_id and old.id = any (s.prev_people);
  update public.sent_invite_people p set guest_id = null, first_name = null, address = null where p.guest_id = old.id;
  update public.sent_invites s set message_text = null where s.id = any (v_copies) and s.message_text is not null;
  delete from public.sent_invites s
  where s.id = any (v_copies)
    and not exists (select 1 from public.sent_invite_people p where p.sent_id = s.id and p.guest_id is not null);
  return old;
end;
$$;
create trigger guests_sent_delete before delete on public.guests
  for each row execute function private.guests_sent_delete();

-- ---------------------------------------------------------------------------------------------
-- What to draw
-- ---------------------------------------------------------------------------------------------

-- One card, from the data of now. Null without people. `phrase` null = the default one, which lives in the app.
create function private.invite_part_json(p_wedding uuid, p_event text, p_people uuid[])
returns jsonb
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
declare
  v_set jsonb := private.invite_settings_json(p_wedding);
  v_people jsonb;
  v_part jsonb;
begin
  select jsonb_agg(jsonb_build_object('id', g.id, 'first_name', g.first_name) order by po.ord) into v_people
  from public.guests g join private.rsvp_people_order(p_wedding) po on po.person_id = g.id
  where g.wedding_id = p_wedding and g.id = any (p_people);
  if v_people is null then
    return null;
  end if;
  v_part := jsonb_build_object(
    'event', p_event,
    'style', v_set -> (p_event || '_style'),
    'palette', v_set -> (p_event || '_palette'),
    'couple', (select jsonb_agg(btrim(p.first_name) order by (p.slot = 'A') = (v_set ->> 'first_partner' = '1') desc)
               from public.wedding_partners p where p.wedding_id = p_wedding and p.first_name ~ '[^[:space:]]'),
    -- a period is not a date (BR4)
    'date', (select s.date_from from public.decisions d
             join public.date_scenarios s on s.option_id = d.chosen_option_id and s.wedding_id = d.wedding_id
             where d.wedding_id = p_wedding and d.key = 'date' and d.status = 'taken' and s.kind = 'fixed'),
    'time', case p_event when 'wedding' then v_set -> 'ceremony_time' else v_set -> 'party_time' end,
    'place', (select nullif(concat_ws(', ', nullif(btrim(o.title), ''), nullif(btrim(o.comune), ''))::text, '')
              from public.decisions d
              join public.decision_options o on o.id = d.chosen_option_id and o.wedding_id = d.wedding_id
              where d.wedding_id = p_wedding and d.key = 'location' and d.status = 'taken'),
    'phrase', (select t.value from public.invite_texts t
               where t.wedding_id = p_wedding and t.event = p_event and t.field = 'phrase'));
  -- the names count, in their order, not the ids: a namesake draws the same card
  return v_part || jsonb_build_object(
    'people', v_people,
    'hash', encode(sha256(convert_to((v_part || jsonb_build_object(
      'names', (select jsonb_agg(e.value -> 'first_name' order by e.n) from jsonb_array_elements(v_people) with ordinality e (value, n))))::text,
      'UTF8')), 'hex'));
end;
$$;

-- invite_prepare(link) -> { wedding: Part | null, party: Part | null }, from the data of now. guests/write.
--   Part = { event, style, palette, couple: [first names, in the chosen order], date, time "HH:MM", place, phrase | null,
--            people: [{ id, first_name }] in the order of the names, hash }.
--   hash changes when anything drawn on the card changes: the same hash = a video already made is still good.
--   Both null = no partner has a first name (BR4). Errors: forbidden, link_not_found, link_not_working.
create function public.invite_prepare(p_link_id uuid, p_now timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_people uuid[];
  v_party uuid[];
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.rsvp_links l
                 where l.id = p_link_id and l.wedding_id = v_wedding and l.revoked_at is null) then
    raise exception 'link_not_found' using errcode = 'P0001';
  end if;
  select array_agg(g.id) filter (where not g.party_only), array_agg(g.id) filter (where g.party_only)
  into v_people, v_party
  from private.rsvp_cover(v_wedding, p_link_id, p_now) c join public.guests g on g.id = c.guest_id;
  if v_people is null and v_party is null then
    raise exception 'link_not_working' using errcode = 'P0001';
  end if;
  if not private.invite_has_couple(v_wedding) then
    return jsonb_build_object('wedding', null, 'party', null);
  end if;
  return jsonb_build_object(
    'wedding', private.invite_part_json(v_wedding, 'wedding', v_people),
    'party', private.invite_part_json(v_wedding, 'party', v_party));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Sending and its undo
-- ---------------------------------------------------------------------------------------------

-- The message of a copy, normalised as invite_text_clean does, or `invalid_message` with the reason as detail:
-- empty, too_long (2000 code points), control_char, has_link, no_link, unknown_placeholder (templates only).
create function private.invite_message_clean(p_value text, p_template boolean)
returns text
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  v text := replace(regexp_replace(p_value, '\r\n|[\r\u2028\u2029\u0085]', E'\n', 'g'), E'\t', ' ');
  v_why text;
begin
  v_why := case
    when v !~ '[^[:space:]]' then 'empty'
    when char_length(v) > 2000 then 'too_long'
    when v ~ '[\u0001-\u0009\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]' then 'control_char'
    -- the private address of a guest (BR12)
    when v ~* '(/|%2f)rsvp(/|%2f)[a-z0-9_-]{8,}' then 'has_link'
    when position('{link}' in v) = 0 then 'no_link'
    when p_template and exists (
      select 1 from regexp_matches(v, '(\{[^{}\n]*\})', 'g') m
      where not (m[1] = any (array['{nomi}', '{vi}', '{sposi}', '{data}', '{ora}', '{luogo}', '{nomi_party}', '{link}'])))
      then 'unknown_placeholder'
    end;
  if v_why is not null then
    raise exception 'invalid_message' using errcode = 'P0001', detail = v_why;
  end if;
  return v;
end;
$$;

-- invite_mark_sent(link, channel, drawn, message, message_text, now, opened) -> { sent_id, link_id, sent_at }.
-- guests/write. Called BEFORE the share leaves: the link opens the invitation, "Condiviso", and the copy.
--   p_channel  `video` (the video with its caption) or `message` (only the text with the link).
--   p_drawn    the answer of invite_prepare the card was DRAWN from, even if the data changed since; in the part that is
--              sent (the wedding's, else the party's) `phrase` must be the one drawn, the default one included.
--   p_message  the whole message as a template ({nomi} {vi} {sposi} {data} {ora} {luogo} {nomi_party} {link}: never a
--              name); p_message_text = the whole text instead, when edited by hand, with {link} for the address. One.
--   p_opened   `previous.invite_mark` of the rsvp_open_invite this send completes ("L'ho mandato"): that mark becomes
--              this one, so a single undo closes the link again.
-- A person deleted for good since the card was drawn stays as an emptied row: the name is not written again, and a text
-- edited by hand, which may have it, is not kept (SEC3-1).
-- What is checked of the people: 100 at most, at least one behind this link; the others may be any guest of the wedding.
-- Errors: forbidden, link_not_found, link_not_working, no_couple (BR4: use rsvp_mark_shared), invalid_channel,
-- invalid_drawn, invalid_message (has_link also for the phrase), invite_changed (nobody drawn is behind this link any
-- more), too_many_sent.
create function public.invite_mark_sent(p_link_id uuid, p_channel text, p_drawn jsonb, p_message text default null,
                                        p_message_text text default null, p_now timestamptz default null,
                                        p_opened timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_event text;
  v_part jsonb;
  v_people jsonb;
  v_ids uuid[];
  v_message text;
  v_text text;
  v_answer jsonb;
  v_prev jsonb;
  v_mark timestamptz;
  v_copy public.sent_invites;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_channel is null or p_channel not in ('video', 'message') then
    raise exception 'invalid_channel' using errcode = 'P0001';
  end if;
  if num_nonnulls(p_message, p_message_text) <> 1 then
    raise exception 'invalid_message' using errcode = 'P0001', detail = 'one_of_two';
  end if;
  if p_message is not null then
    v_message := private.invite_message_clean(p_message, true);
  else
    v_text := private.invite_message_clean(p_message_text, false);
  end if;

  v_event := 'wedding';
  v_part := nullif(p_drawn -> 'wedding', 'null'::jsonb);
  if v_part is null then
    v_event := 'party';
    v_part := nullif(p_drawn -> 'party', 'null'::jsonb);
  end if;
  if v_part is null or jsonb_typeof(v_part) <> 'object' or jsonb_typeof(v_part -> 'couple') is distinct from 'array' then
    raise exception 'invalid_drawn' using errcode = 'P0001';
  end if;
  -- Only what the archive can read back (SEC3-5): a cast alone takes 'infinity', 'tomorrow' and 'allballs'.
  if v_part ->> 'date' !~ '^(20[0-9]{2}|2100)-[0-9]{2}-[0-9]{2}$' or v_part ->> 'time' !~ '^[0-9]{2}:[0-9]{2}$'
     or exists (select 1 from jsonb_array_elements(v_part -> 'couple') e
                where jsonb_typeof(e) <> 'string' or (e #>> '{}') !~ '[^[:space:]]') then
    raise exception 'invalid_drawn' using errcode = 'P0001';
  end if;
  if v_part ->> 'phrase' ~* '(/|%2f)rsvp(/|%2f)[a-z0-9_-]{8,}' then
    raise exception 'invalid_message' using errcode = 'P0001', detail = 'has_link';
  end if;
  begin
    -- [{ part, id, first_name }], the wedding's people first
    select jsonb_agg(jsonb_build_object('part', x.part, 'id', (e.value ->> 'id')::uuid, 'first_name', btrim(e.value ->> 'first_name'))
                     order by x.k, e.n)
    into v_people
    from (values (1, 'wedding'), (2, 'party')) x (k, part)
    cross join lateral jsonb_array_elements(p_drawn -> x.part -> 'people') with ordinality e (value, n)
    where jsonb_typeof(p_drawn -> x.part) = 'object';
    v_ids := array(select (e ->> 'id')::uuid from jsonb_array_elements(v_people) e);
  exception when data_exception then
    raise exception 'invalid_drawn' using errcode = 'P0001';
  end;
  if cardinality(v_ids) = 0 or cardinality(v_ids) > 100 or array_position(v_ids, null) is not null then
    raise exception 'invalid_drawn' using errcode = 'P0001';
  end if;

  -- From here nobody drawn can be deleted for good until the copy is written.
  perform 1 from public.guests g where g.id = any (v_ids) and g.wedding_id = v_wedding order by g.id for key share;
  -- Read after the lock: a deletion that was running has finished by now.
  if exists (select 1 from unnest(v_ids) x
             where not exists (select 1 from public.guests g where g.id = x and g.wedding_id = v_wedding)) then
    v_text := null;
  end if;
  v_answer := private.rsvp_mark_link(p_link_id, p_now, true, true);
  if not (v_answer ->> 'invited')::boolean then
    raise exception 'no_couple' using errcode = 'P0001';
  end if;
  if not exists (select 1 from private.rsvp_cover(v_wedding, p_link_id, p_now) c where c.guest_id = any (v_ids)) then
    raise exception 'invite_changed' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('sent_invites:' || v_wedding::text, 0));
  if (select count(*) from public.sent_invites s where s.wedding_id = v_wedding) >= 5000 then
    raise exception 'too_many_sent' using errcode = 'P0001';
  end if;
  v_prev := v_answer -> 'previous';
  v_mark := (v_prev ->> 'invite_mark')::timestamptz;
  -- Never the mark of another send: that one has its own undo.
  update public.rsvp_links l set invite_marks = array_remove(l.invite_marks, p_opened)
  where l.id = p_link_id and p_opened = any (l.invite_marks) and p_opened <> v_mark
    and not exists (select 1 from public.sent_invites s where s.link_id = l.id and s.mark = p_opened);

  begin
    insert into public.sent_invites (wedding_id, link_id, channel, event, sent_by, mark, style, palette, couple, date, time,
                                     place, phrase, message, message_text, prev_shared_at, prev_shared_by, prev_people)
    values (v_wedding, p_link_id, p_channel, v_event, auth.uid(), v_mark, v_part ->> 'style', (v_part ->> 'palette')::smallint,
            array(select x from jsonb_array_elements_text(v_part -> 'couple') x),
            (v_part ->> 'date')::date, (v_part ->> 'time')::time, v_part ->> 'place',
            private.invite_text_clean('phrase', v_part ->> 'phrase'), v_message, v_text,
            (v_prev ->> 'shared_at')::timestamptz, (v_prev ->> 'shared_by')::uuid,
            array(select x::uuid from jsonb_array_elements_text(v_prev -> 'people') x))
    returning * into v_copy;
    insert into public.sent_invite_people (wedding_id, sent_id, position, part, guest_id, first_name)
    select v_wedding, v_copy.id, e.n, e.value ->> 'part', g.id, case when g.id is not null then e.value ->> 'first_name' end
    from jsonb_array_elements(v_people) with ordinality e (value, n)
    left join public.guests g on g.id = (e.value ->> 'id')::uuid and g.wedding_id = v_wedding;
  exception when data_exception or integrity_constraint_violation or raise_exception then
    raise exception 'invalid_drawn' using errcode = 'P0001';
  end;
  return jsonb_build_object('sent_id', v_copy.id, 'link_id', p_link_id, 'sent_at', v_copy.sent_at);
end;
$$;

-- invite_unmark_sent(copy) -> { restored, link_id, invite_at }. guests/write. Takes away this copy and its mark, and
-- puts "Condiviso" back as it was unless something was shared after it. restored = false: no such copy (the other
-- partner cancelled it, or its last person was deleted for good), nothing is written.
-- invite_at = the mark in force now (null = the link opens the page of today).
create function public.invite_unmark_sent(p_sent_id uuid)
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
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select l.* into v_link from public.rsvp_links l
  where l.wedding_id = v_wedding
    and l.id = (select s.link_id from public.sent_invites s where s.id = p_sent_id and s.wedding_id = v_wedding)
  for update;
  delete from public.sent_invites s where s.id = p_sent_id and s.wedding_id = v_wedding returning s.* into v_copy;
  if not found then
    return jsonb_build_object('restored', false, 'link_id', v_link.id, 'invite_at', v_link.invite_at);
  end if;
  if v_link.id is null then
    return jsonb_build_object('restored', true, 'link_id', null, 'invite_at', null);
  end if;

  v_marks := array_remove(v_link.invite_marks, v_copy.mark);
  if cardinality(v_marks) = 0 then -- the link keeps ten marks only: an older send may still be there
    v_marks := array(select s.mark from public.sent_invites s where s.link_id = v_link.id order by s.mark desc limit 1);
  end if;
  update public.rsvp_links l set invite_marks = v_marks, invite_at = v_marks[cardinality(v_marks)] where l.id = v_link.id;

  select s.* into v_next from public.sent_invites s
  where s.link_id = v_link.id and s.mark > v_copy.mark order by s.mark limit 1;
  if found then
    update public.sent_invites s
    set prev_shared_at = v_copy.prev_shared_at, prev_shared_by = v_copy.prev_shared_by, prev_people = v_copy.prev_people
    where s.id = v_next.id and v_next.prev_shared_at = v_copy.sent_at;
  elsif v_link.shared_at = v_copy.sent_at then
    update public.rsvp_links l set shared_at = v_copy.prev_shared_at, shared_by = v_copy.prev_shared_by where l.id = v_link.id;
    -- a send only adds people: taking away the ones it added is enough
    delete from public.rsvp_link_people p where p.link_id = v_link.id and not (p.guest_id = any (v_copy.prev_people));
  end if;
  return jsonb_build_object('restored', true, 'link_id', v_link.id, 'invite_at', v_marks[cardinality(v_marks)]);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Reading (guests/read)
-- ---------------------------------------------------------------------------------------------

-- One copy: { id, link_id, channel, event, sent_at, sent_by, style, palette, couple, date, time, place, phrase, message,
-- message_text, people: [{ part, guest_id, first_name, address }] }. A person with everything null = deleted for good.
create function private.invite_sent_json(p_copy public.sent_invites)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select to_jsonb(p_copy) - array['wedding_id', 'mark', 'prev_shared_at', 'prev_shared_by', 'prev_people']
    || jsonb_build_object(
      'time', to_char((p_copy).time, 'HH24:MI'),
      'people', (select jsonb_agg(jsonb_build_object('part', p.part, 'guest_id', p.guest_id, 'first_name', p.first_name,
                                                     'address', p.address) order by p.position)
                 from public.sent_invite_people p where p.sent_id = (p_copy).id));
$$;

-- invite_sent_list(people, before, limit) -> { items: [copy], next }: every copy with at least one of these people,
-- whatever link or invitation they were in (AC18), newest first. next goes back as p_before (null = no more).
-- p_limit 1-50, 20 if missing.
create function public.invite_sent_list(p_guest_ids uuid[], p_before timestamptz default null, p_limit integer default 20)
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
    'items', coalesce(jsonb_agg(private.invite_sent_json(s) order by g.n) filter (where g.n <= v_limit), '[]'::jsonb),
    'next', case when count(*) > v_limit then max(g.mark) filter (where g.n = v_limit) end)
  into v_result
  from page g join public.sent_invites s on s.id = g.id;
  return v_result;
end;
$$;

-- invite_sent_latest() -> { copies: [copy without phrase and messages], latest: { guest id: copy id } }: for every live
-- person, the last send that has them, whatever its channel (AC12): a video is what "Da rimandare" compares, after a
-- message there is nothing to send again (its link shows the data of now). One answer: no page of the API cuts it.
create function public.invite_sent_latest()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_result jsonb;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  with last as materialized (
    select distinct on (p.guest_id) p.guest_id, s.id
    from public.sent_invites s
    join public.sent_invite_people p on p.sent_id = s.id
    join public.guests g on g.id = p.guest_id and g.deleted_at is null
    where s.wedding_id = v_wedding
    order by p.guest_id, s.mark desc, s.id)
  select jsonb_build_object(
    'copies', coalesce((select jsonb_agg(private.invite_sent_json(s) - array['phrase', 'message', 'message_text'] order by s.mark desc, s.id)
                        from public.sent_invites s where s.id in (select l.id from last l)), '[]'::jsonb),
    'latest', coalesce((select jsonb_object_agg(l.guest_id, l.id) from last l), '{}'::jsonb))
  into v_result;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- EXECUTE: revoke from everybody first, then grant explicitly.
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.guests_sent_delete(),
  private.invite_part_json(uuid, text, uuid[]),
  private.invite_message_clean(text, boolean),
  private.invite_sent_json(public.sent_invites),
  public.invite_prepare(uuid, timestamptz),
  public.invite_mark_sent(uuid, text, jsonb, text, text, timestamptz, timestamptz),
  public.invite_unmark_sent(uuid),
  public.invite_sent_list(uuid[], timestamptz, integer),
  public.invite_sent_latest()
from public, anon, authenticated, service_role;

grant execute on function
  public.invite_prepare(uuid, timestamptz),
  public.invite_mark_sent(uuid, text, jsonb, text, text, timestamptz, timestamptz),
  public.invite_unmark_sent(uuid),
  public.invite_sent_list(uuid[], timestamptz, integer),
  public.invite_sent_latest()
to authenticated;
