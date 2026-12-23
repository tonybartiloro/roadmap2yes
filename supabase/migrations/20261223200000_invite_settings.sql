-- FEAT-2026-026 / T2 (M2) - The invitation: the couple's choices, its texts, and the mark that opens it to a guest.
-- ADDITIVE for the data: two columns, two tables, new functions. No row is rewritten: every link that
-- exists stays unmarked, so it goes on opening the page of today (AC19).
-- rsvp_mark_shared is dropped and created again in this same transaction because it gets an optional argument: the
-- call of today (named arguments) finds this one and marks no invitation.
--
-- Rules (read before touching):
--   * rsvp_links.invite_at IS THE ONLY THING THAT SHOWS AN INVITATION TO A GUEST (BR16). It belongs to the link: a
--     new or rotated link starts without. Written BEFORE the share leaves.
--     rsvp_links.invite_marks has one instant per send that nobody cancelled, oldest first; invite_at is always the
--     last of them (check). An undo takes away ITS OWN mark only, so in whatever order two partners cancel, the
--     invitation stays open exactly as long as one send is left. Only the last 10 are kept: the undo of an older one
--     finds nothing to take away (restored = false).
--     Without the first name of at least one partner there is no invitation (BR4): nothing is marked, and
--     rsvp_page answers null whatever the mark says.
--   * rsvp_page.invitation is a CLOSED set of keys (AC8): style, colours, phrase, time, order of the names. The ids
--     in `people` are the ones the page already has. No other recipient, contact or sending state, not even the
--     instant of the mark. A part is there only if the link covers somebody it is for (AC5).
--   * invite_settings: no row = the defaults, written ONCE in private.invite_settings_json (they are the ones of
--     DEFAULT_STYLE and DEFAULT_PALETTE in src/domain/invites/styles.ts). A published style id is never removed.
--   * invite_texts: value null = the default text, which lives in the app. The rules are in the BEFORE trigger, twin
--     of src/domain/invites/texts.ts (shared cases: tests/fixtures/invite-text-cases.ts):
--       normalisation: the one of email_texts (20261221100000): line breaks to LF, TAB to a space, explicit trim;
--       first reason wins: too_long (code points: phrase 90, subject 100, email and chat 500), control_char,
--       multi_line (phrase and subject), unknown_placeholder ({nomi} {vi} {sposi} {data} {ora} {luogo}).
--       Error: P0001 `invalid_text`, detail `{field}:{reason}`.
--   * Two partners (BR13): every save names the version it saw (0 = no row yet), else `changed_elsewhere`.
--     "Torna al testo predefinito" keeps the row, so the version goes on growing.
--   * Privacy: the audit of the choices is complete (not personal data); the one of the texts has no `value`.
--     SELECT for `authenticated` under RLS (guests/read), no direct write. anon and service_role get NOTHING new:
--     production gives service_role no default, the local stack does, so the revokes below name it.

do $$
begin
  perform set_config('lock_timeout', '5s', true);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The mark
-- ---------------------------------------------------------------------------------------------

alter table public.rsvp_links
  add column invite_at timestamptz,
  add column invite_marks timestamptz[] not null default '{}',
  add constraint rsvp_links_invite_at_check check (invite_at is not distinct from invite_marks[cardinality(invite_marks)]),
  add constraint rsvp_links_invite_marks_check check (cardinality(invite_marks) <= 10);
-- The audit keeps invite_at, not the list (SEC2-5): each row would hold it twice, in a table that only grows.
drop trigger rsvp_links_audit on public.rsvp_links;
create trigger rsvp_links_audit after insert or update or delete on public.rsvp_links
  for each row execute function private.audit_row('token_hash', 'invite_marks');
-- rsvp_links is granted column by column (token_hash is not)
grant select (invite_at, invite_marks) on public.rsvp_links to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Choices and texts
-- ---------------------------------------------------------------------------------------------

create table public.invite_settings (
  wedding_id uuid primary key references public.weddings (id),
  wedding_style text not null check (wedding_style in ('ceralacca', 'fioritura', 'fedi')),
  wedding_palette smallint not null check (wedding_palette between 1 and 4),
  party_style text not null check (party_style in ('nero-oro', 'champagne', 'luci')),
  party_palette smallint not null check (party_palette between 1 and 4),
  -- hour and minute only; null = the line is not on the invitation
  ceremony_time time check (ceremony_time < '24:00' and extract(second from ceremony_time) = 0),
  party_time time check (party_time < '24:00' and extract(second from party_time) = 0),
  -- who comes first: 1 = the partner in slot A, 2 = slot B
  first_partner smallint not null check (first_partner in (1, 2)),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table public.invite_texts (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  event text not null check (event in ('wedding', 'party')),
  field text not null check (field in ('phrase', 'subject', 'email', 'chat')),
  value text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (wedding_id, event, field)
);

-- One text: returns the normalised value (null = empty) or raises invalid_text. Pure: reads nothing.
create function private.invite_text_clean(p_field text, p_value text)
returns text
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  v text := p_value;
  v_max integer := case p_field when 'phrase' then 90 when 'subject' then 100 else 500 end;
begin
  if v is null then
    return null;
  end if;
  v := regexp_replace(v, '\r\n|[\r\u2028\u2029\u0085]', E'\n', 'g');
  v := replace(v, E'\t', ' ');
  v := btrim(v, U&' \000a\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\200b\202f\205f\2060\3000\feff');
  if v = '' then
    return null;
  end if;

  if char_length(v) > v_max then
    raise exception 'invalid_text' using errcode = 'P0001', detail = p_field || ':too_long';
  end if;
  if v ~ '[\u0001-\u0009\u000B-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]' then
    raise exception 'invalid_text' using errcode = 'P0001', detail = p_field || ':control_char';
  end if;
  if p_field in ('phrase', 'subject') and position(E'\n' in v) > 0 then
    raise exception 'invalid_text' using errcode = 'P0001', detail = p_field || ':multi_line';
  end if;
  if exists (select 1 from regexp_matches(v, '(\{[^{}\n]*\})', 'g') m
             where not (m[1] = any (array['{nomi}', '{vi}', '{sposi}', '{data}', '{ora}', '{luogo}']))) then
    raise exception 'invalid_text' using errcode = 'P0001', detail = p_field || ':unknown_placeholder';
  end if;
  return v;
end;
$$;

create function private.invite_texts_check()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  new.value := private.invite_text_clean(new.field, new.value);
  return new;
end;
$$;

create trigger invite_settings_set_audit_cols before insert on public.invite_settings
  for each row execute function private.set_audit_cols();
create trigger invite_settings_bump_version before update on public.invite_settings
  for each row execute function private.bump_version();
create trigger invite_settings_guard before update on public.invite_settings
  for each row execute function private.guard_row();
create trigger invite_settings_audit after insert or update or delete on public.invite_settings
  for each row execute function private.audit_row();

create trigger invite_texts_0_check before insert or update on public.invite_texts
  for each row execute function private.invite_texts_check();
create trigger invite_texts_set_audit_cols before insert on public.invite_texts
  for each row execute function private.set_audit_cols();
create trigger invite_texts_bump_version before update on public.invite_texts
  for each row execute function private.bump_version();
create trigger invite_texts_guard before update on public.invite_texts
  for each row execute function private.guard_row('event', 'field');
-- Who, when, which text: never what it says (the couple may write names in it).
create trigger invite_texts_audit after insert or update or delete on public.invite_texts
  for each row execute function private.audit_row('value');

alter table public.invite_settings enable row level security;
alter table public.invite_texts enable row level security;
create policy invite_settings_select on public.invite_settings for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
create policy invite_texts_select on public.invite_texts for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
revoke all on public.invite_settings, public.invite_texts from public, anon, authenticated, service_role;
grant select on public.invite_settings, public.invite_texts to authenticated;

-- ---------------------------------------------------------------------------------------------
-- The rules, once
-- ---------------------------------------------------------------------------------------------

-- The choices in force, defaults included; times as "HH:MM". version 0 = nothing saved yet.
create function private.invite_settings_json(p_wedding uuid)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object(
    'wedding_style', coalesce(s.wedding_style, 'ceralacca'),
    'wedding_palette', coalesce(s.wedding_palette, 1),
    'party_style', coalesce(s.party_style, 'nero-oro'),
    'party_palette', coalesce(s.party_palette, 1),
    'ceremony_time', to_char(s.ceremony_time, 'HH24:MI'),
    'party_time', to_char(s.party_time, 'HH24:MI'),
    'first_partner', coalesce(s.first_partner, 1),
    'version', coalesce(s.version, 0))
  from (select p_wedding as id) w left join public.invite_settings s on s.wedding_id = w.id;
$$;

-- BR4: an invitation needs the first name of at least one partner.
create function private.invite_has_couple(p_wedding uuid)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select exists (select 1 from public.wedding_partners p
                 where p.wedding_id = p_wedding and p.first_name ~ '[^[:space:]]');
$$;

-- What the page of this link gets: null, or
--   { first: 1|2, people: [guest id, in the order of the names], wedding: Part|null, party: Part|null }
--   Part = { style, palette, phrase|null, time|null }   (phrase null = the default one, with its placeholders)
create function private.rsvp_invitation_json(p_link uuid, p_wedding uuid, p_now timestamptz)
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
  if not exists (select 1 from public.rsvp_links l where l.id = p_link and l.invite_at is not null)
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
-- Choices and texts: RPC of the couple
-- ---------------------------------------------------------------------------------------------

-- invite_settings_save(version seen, fields) -> the choices in force (see invite_settings_json). guests/write.
--   fields = any of wedding_style, wedding_palette, party_style, party_palette, ceremony_time, party_time ("HH:MM"),
--   first_partner; a missing key stays as it is, null = back to the default (no time). Saving what is already there
--   writes nothing. Errors: changed_elsewhere; invalid_field, detail = the key.
create function public.invite_settings_save(p_expected_version integer, p_fields jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_default jsonb := private.invite_settings_json(null);
  v_now jsonb;
  v_new jsonb;
  v_key text;
  v_value jsonb;
  v_ok boolean;
  v_rows integer;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_fields is null or jsonb_typeof(p_fields) <> 'object' then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'fields';
  end if;
  for v_key, v_value in select e.key, e.value from jsonb_each(p_fields) e loop
    v_ok := case
      when v_key in ('wedding_style', 'party_style', 'wedding_palette', 'party_palette', 'first_partner', 'ceremony_time', 'party_time')
           and v_value = 'null'::jsonb then true
      when v_key = 'wedding_style' then v_value in ('"ceralacca"', '"fioritura"', '"fedi"')
      when v_key = 'party_style' then v_value in ('"nero-oro"', '"champagne"', '"luci"')
      when v_key in ('wedding_palette', 'party_palette') then v_value in ('1', '2', '3', '4')
      when v_key = 'first_partner' then v_value in ('1', '2')
      when v_key in ('ceremony_time', 'party_time') then
        jsonb_typeof(v_value) = 'string' and (v_value #>> '{}') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      else false end;
    if not v_ok then
      raise exception 'invalid_field' using errcode = 'P0001', detail = left(v_key, 40);
    end if;
  end loop;

  perform 1 from public.invite_settings s where s.wedding_id = v_wedding for update;
  v_now := private.invite_settings_json(v_wedding);
  if coalesce(p_expected_version, 0) <> (v_now ->> 'version')::integer then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;
  -- null = the default: the key takes the value it has with nothing saved
  select v_now || coalesce(jsonb_object_agg(e.key, coalesce(nullif(e.value, 'null'::jsonb), v_default -> e.key)), '{}'::jsonb)
  into v_new from jsonb_each(p_fields) e;
  if v_new = v_now then
    return v_now;
  end if;

  if (v_now ->> 'version')::integer = 0 then
    insert into public.invite_settings (wedding_id, wedding_style, wedding_palette, party_style, party_palette,
                                        ceremony_time, party_time, first_partner)
    values (v_wedding, v_new ->> 'wedding_style', (v_new ->> 'wedding_palette')::smallint,
            v_new ->> 'party_style', (v_new ->> 'party_palette')::smallint,
            (v_new ->> 'ceremony_time')::time, (v_new ->> 'party_time')::time, (v_new ->> 'first_partner')::smallint)
    on conflict (wedding_id) do nothing;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then -- the other partner saved for the first time just now
      raise exception 'changed_elsewhere' using errcode = 'P0001';
    end if;
  else
    update public.invite_settings s
    set wedding_style = v_new ->> 'wedding_style', wedding_palette = (v_new ->> 'wedding_palette')::smallint,
        party_style = v_new ->> 'party_style', party_palette = (v_new ->> 'party_palette')::smallint,
        ceremony_time = (v_new ->> 'ceremony_time')::time, party_time = (v_new ->> 'party_time')::time,
        first_partner = (v_new ->> 'first_partner')::smallint
    where s.wedding_id = v_wedding;
  end if;
  return private.invite_settings_json(v_wedding);
end;
$$;

-- invite_text_save(event, field, version seen, value) -> { event, field, value, version }. guests/write.
--   Empty or null = the default text. Saving what is already there writes nothing.
--   Errors: changed_elsewhere; invalid_text (detail `{field}:{reason}`); invalid_field, detail = event or field.
create function public.invite_text_save(p_event text, p_field text, p_expected_version integer, p_value text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_value text;
  v_row public.invite_texts;
  v_found boolean;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_event is null or p_event not in ('wedding', 'party') then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'event';
  end if;
  if p_field is null or p_field not in ('phrase', 'subject', 'email', 'chat') then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'field';
  end if;
  v_value := private.invite_text_clean(p_field, p_value);

  select t.* into v_row from public.invite_texts t
  where t.wedding_id = v_wedding and t.event = p_event and t.field = p_field for update;
  v_found := found;
  if coalesce(p_expected_version, 0) <> coalesce(v_row.version, 0) then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;
  if v_row.value is distinct from v_value then
    if v_found then
      update public.invite_texts t set value = v_value where t.id = v_row.id returning t.* into v_row;
    else
      insert into public.invite_texts (wedding_id, event, field, value) values (v_wedding, p_event, p_field, v_value)
      on conflict (wedding_id, event, field) do nothing returning * into v_row;
      if not found then -- the other partner saved it for the first time just now
        raise exception 'changed_elsewhere' using errcode = 'P0001';
      end if;
    end if;
  end if;
  return jsonb_build_object('event', p_event, 'field', p_field, 'value', v_row.value, 'version', coalesce(v_row.version, 0));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Sending: the mark and its undo
-- ---------------------------------------------------------------------------------------------

-- The one writer of "Condiviso" and of the mark -> { previous, invited }.
--   previous = { shared_at, shared_by, people } as before; plus, ONLY if this call wrote the mark, invite_at (what
--   was there) and invite_mark (what it wrote). It goes back whole to rsvp_unmark_shared.
--   invited = false: no mark, because it was not asked or because no partner has a first name (BR4).
create function private.rsvp_mark_link(p_link_id uuid, p_now timestamptz, p_share boolean, p_invite boolean)
returns jsonb
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_link public.rsvp_links;
  v_people uuid[];
  v_prev jsonb;
  v_invited boolean;
  -- the real instant, not the start of the transaction: it tells one call from another
  v_mark timestamptz;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_link from public.rsvp_links l
  where l.id = p_link_id and l.wedding_id = v_wedding for update;
  if not found or v_link.revoked_at is not null then
    raise exception 'link_not_found' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(c.guest_id), '{}'::uuid[]) into v_people
  from private.rsvp_cover(v_wedding, p_link_id, p_now) c;
  if cardinality(v_people) = 0 then
    raise exception 'link_not_working' using errcode = 'P0001';
  end if;
  v_invited := coalesce(p_invite, false) and private.invite_has_couple(v_wedding);
  v_prev := jsonb_build_object(
    'shared_at', v_link.shared_at,
    'shared_by', v_link.shared_by,
    'people', coalesce((select jsonb_agg(p.guest_id order by p.guest_id)
                        from public.rsvp_link_people p where p.link_id = p_link_id), '[]'::jsonb));
  if v_invited then
    v_mark := clock_timestamp();
    v_prev := v_prev || jsonb_build_object('invite_at', v_link.invite_at, 'invite_mark', v_mark);
  end if;
  update public.rsvp_links l
  set shared_at = case when p_share then now() else l.shared_at end,
      shared_by = case when p_share then auth.uid() else l.shared_by end,
      invite_at = coalesce(v_mark, l.invite_at),
      invite_marks = case when v_invited then (l.invite_marks || v_mark)[greatest(1, cardinality(l.invite_marks) - 8):] else l.invite_marks end
  where l.id = p_link_id and (p_share or v_invited);
  if p_share then
    insert into public.rsvp_link_people (link_id, guest_id, wedding_id)
    select p_link_id, x, v_wedding from unnest(v_people) x
    on conflict do nothing;
  end if;
  return jsonb_build_object('previous', v_prev, 'invited', v_invited);
end;
$$;

-- rsvp_mark_shared (from 20261203100000_rsvp.sql): + p_invite. With true it also opens the invitation. Errors as
-- before: forbidden, link_not_found, link_not_working. One function, not an overload.
drop function public.rsvp_mark_shared(uuid, timestamptz);
create function public.rsvp_mark_shared(p_link_id uuid, p_now timestamptz default null, p_invite boolean default false)
returns jsonb
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  select private.rsvp_mark_link(p_link_id, p_now, true, p_invite);
$$;

-- rsvp_open_invite: only the mark, for where "Condiviso" comes later ("L'ho mandato"). Same answer and errors.
create function public.rsvp_open_invite(p_link_id uuid, p_now timestamptz default null)
returns jsonb
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  select private.rsvp_mark_link(p_link_id, p_now, false, true);
$$;

-- rsvp_unmark_shared (from 20261203100000_rsvp.sql) -> { link_id, restored, invite_at }: + the mark.
--   * no mark in previous (the code of before, or a call that marked nothing): the marks are not touched;
--   * `invite_mark`: that mark goes away and invite_at becomes the last one left, or null. If the other partner has
--     sent since, "Condiviso" and the people stay the ones of that later send;
--   * a mark that is not there any more (this undo already ran): nothing is written, restored = false.
--   invite_at in the answer = the mark in force now (null = the page of today).
create or replace function public.rsvp_unmark_shared(p_link_id uuid, p_previous jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_people uuid[];
  v_shared_at timestamptz;
  v_shared_by uuid;
  v_mark timestamptz;
  v_marks timestamptz[];
  v_link public.rsvp_links;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_previous is null or jsonb_typeof(p_previous) <> 'object'
     or jsonb_typeof(p_previous -> 'people') is distinct from 'array'
     or jsonb_array_length(p_previous -> 'people') > 1000 then
    raise exception 'invalid_previous' using errcode = 'P0001';
  end if;
  begin
    v_shared_at := nullif(p_previous ->> 'shared_at', '')::timestamptz;
    v_mark := nullif(p_previous ->> 'invite_mark', '')::timestamptz;
    select coalesce(array_agg(x::uuid), '{}'::uuid[]) into v_people
    from jsonb_array_elements_text(p_previous -> 'people') x;
  exception when data_exception then
    raise exception 'invalid_previous' using errcode = 'P0001';
  end;
  -- Nothing the client sends is trusted for attribution: shared_by is the caller (REV-7/103), and a
  -- "Condiviso il" in the future is refused. A previous that lost its mark on the way is an error, not an undo that
  -- silently leaves the invitation open.
  if v_shared_at > now() or (p_previous ? 'invite_at' and v_mark is null) then
    raise exception 'invalid_previous' using errcode = 'P0001';
  end if;
  v_shared_by := case when v_shared_at is null then null else auth.uid() end;
  select * into v_link from public.rsvp_links l
  where l.id = p_link_id and l.wedding_id = v_wedding for update;
  if not found then
    raise exception 'link_not_found' using errcode = 'P0001';
  end if;
  v_marks := v_link.invite_marks;
  if v_mark is not null then
    if not (v_mark = any (v_marks)) then
      return jsonb_build_object('link_id', p_link_id, 'restored', false, 'invite_at', v_link.invite_at);
    end if;
    v_marks := array_remove(v_marks, v_mark);
    if v_mark <> v_link.invite_at then -- a later send is in force
      update public.rsvp_links set invite_marks = v_marks where id = p_link_id;
      return jsonb_build_object('link_id', p_link_id, 'restored', true, 'invite_at', v_link.invite_at);
    end if;
  end if;
  update public.rsvp_links
  set shared_at = v_shared_at, shared_by = v_shared_by,
      invite_marks = v_marks, invite_at = v_marks[cardinality(v_marks)]
  where id = p_link_id;
  delete from public.rsvp_link_people where link_id = p_link_id;
  insert into public.rsvp_link_people (link_id, guest_id, wedding_id)
  select p_link_id, g.id, v_wedding from public.guests g
  where g.wedding_id = v_wedding and g.id = any (v_people);
  return jsonb_build_object('link_id', p_link_id, 'restored', true, 'invite_at', v_marks[cardinality(v_marks)]);
end;
$$;

-- rsvp_status (from 20261223100000_rsvp_splits.sql): the same keys, plus `invite_at` in every link. shared_at without
-- invite_at = "Condiviso il {data}, senza invito" (AC19).
create or replace function public.rsvp_status(p_now timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_now timestamptz := coalesce(p_now, now());
  v_result jsonb;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  with cover as materialized (select c.link_id, c.guest_id from private.rsvp_cover(v_wedding, null, v_now) c)
  select jsonb_build_object(
    'expires_on', private.rsvp_expires_on(v_wedding),
    'links', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'group_id', l.group_id, 'guest_id', l.guest_id, 'split_id', l.split_id,
        'working', exists (select 1 from cover c where c.link_id = l.id),
        'revoked_at', l.revoked_at, 'shared_at', l.shared_at, 'invite_at', l.invite_at, 'created_at', l.created_at)
        order by l.created_at, l.id)
      from public.rsvp_links l where l.wedding_id = v_wedding), '[]'::jsonb),
    'resend_guest_ids', coalesce((
      select jsonb_agg(x.guest_id order by x.guest_id)
      from (
        select distinct p.guest_id
        from public.rsvp_link_people p
        join public.guests g on g.id = p.guest_id and g.wedding_id = p.wedding_id and g.deleted_at is null
          and g.spouse is null
        where p.wedding_id = v_wedding
          and not exists (select 1 from cover c where c.guest_id = p.guest_id)
      ) x), '[]'::jsonb),
    'responses_until', (select s.responses_until from public.rsvp_settings s where s.wedding_id = v_wedding),
    'deadline_closed', private.rsvp_deadline_closed(v_wedding, v_now),
    'deadline_version', coalesce((select s.deadline_version from public.rsvp_settings s where s.wedding_id = v_wedding), 0),
    'wedding_date', (select sc.date_from from public.decisions d
                     join public.date_scenarios sc on sc.option_id = d.chosen_option_id and sc.wedding_id = d.wedding_id
                     where d.wedding_id = v_wedding and d.key = 'date' and d.status = 'taken'),
    'date_chosen_at', (select d.chosen_at from public.decisions d
                       where d.wedding_id = v_wedding and d.key = 'date' and d.status = 'taken'),
    'date_notice_dismissed_for', (select s.date_notice_dismissed_for from public.rsvp_settings s where s.wedding_id = v_wedding),
    'splits', private.rsvp_splits_json(v_wedding),
    'people_order', coalesce((
      select jsonb_agg(po.person_id order by po.ord) from private.rsvp_people_order(v_wedding) po
      join public.guests g on g.id = po.person_id and g.deleted_at is null), '[]'::jsonb))
  into v_result;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Public surface (service_role only, as before)
-- ---------------------------------------------------------------------------------------------

-- rsvp_page (from 20261219100000_gift_reservations.sql): the same closed key set + `invitation`, ALWAYS present in
-- { ok:true } (null = the page of today). The neutral answer stays exactly { ok:false }.
create or replace function public.rsvp_page(p_token_hash bytea, p_ip_key bytea default null, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
  v_w uuid;
  v_until date;
begin
  if p_ip_key is not null and octet_length(p_ip_key) <> 32 then
    raise exception 'invalid_key' using errcode = 'P0001';
  end if;
  select * into v_link from private.rsvp_resolve(p_token_hash, p_now);
  if not found then
    perform private.rsvp_attempts_gc();
    if p_ip_key is not null then
      perform private.rsvp_hit_ip(p_ip_key);
    end if;
    return jsonb_build_object('ok', false);
  end if;
  v_w := v_link.wedding_id;
  select s.responses_until into v_until from public.rsvp_settings s where s.wedding_id = v_w;
  return jsonb_build_object(
    'ok', true,
    'couple', jsonb_build_array(
      (select p.first_name from public.wedding_partners p where p.wedding_id = v_w and p.slot = 'A'),
      (select p.first_name from public.wedding_partners p where p.wedding_id = v_w and p.slot = 'B')),
    'date', (select s.date_from from public.decisions d
             join public.date_scenarios s on s.option_id = d.chosen_option_id and s.wedding_id = d.wedding_id
             where d.wedding_id = v_w and d.key = 'date' and d.status = 'taken'),
    'location', (select jsonb_build_object('name', o.title, 'comune', o.comune) from public.decisions d
                 join public.decision_options o on o.id = d.chosen_option_id and o.wedding_id = d.wedding_id
                 where d.wedding_id = v_w and d.key = 'location' and d.status = 'taken'),
    'theme_id', (select w.theme_id from public.weddings w where w.id = v_w),
    'deadline', case when v_until is null then null
                else jsonb_build_object('on', v_until, 'closed', private.rsvp_deadline_closed(v_w, p_now)) end,
    'people', private.rsvp_people_json(v_link.link_id, v_w, p_now),
    'gifts', private.rsvp_gifts_json(v_link.link_id, v_w),
    'invitation', private.rsvp_invitation_json(v_link.link_id, v_w, p_now));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- EXECUTE: revoke from everybody first, then grant explicitly (create or replace keeps the old grants).
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.invite_text_clean(text, text),
  private.invite_texts_check(),
  private.invite_settings_json(uuid),
  private.invite_has_couple(uuid),
  private.rsvp_invitation_json(uuid, uuid, timestamptz),
  private.rsvp_mark_link(uuid, timestamptz, boolean, boolean),
  public.invite_settings_save(integer, jsonb),
  public.invite_text_save(text, text, integer, text),
  public.rsvp_open_invite(uuid, timestamptz)
from public, anon, authenticated, service_role;

-- Same privileges as the function it replaces.
revoke all on function public.rsvp_mark_shared(uuid, timestamptz, boolean) from public, anon, authenticated;

grant execute on function
  public.invite_settings_save(integer, jsonb),
  public.invite_text_save(text, text, integer, text),
  public.rsvp_open_invite(uuid, timestamptz),
  public.rsvp_mark_shared(uuid, timestamptz, boolean)
to authenticated;
