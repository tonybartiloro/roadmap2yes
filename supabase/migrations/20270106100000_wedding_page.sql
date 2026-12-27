-- FEAT-2026-039 / T1 - The wedding page. ADDITIVE ONLY: two new tables, one private table, new functions, and six
-- functions replaced with the same signature and grants. No existing row is read-modified, nothing is dropped.
--
-- Rules (read before touching):
--   * wedding_page_parts / wedding_page_images: select only for the couple (area `guests`, read; never `large`,
--     `small`), every write through the RPCs below (guests/write). No grant to anon and service_role.
--   * The texts and the point may say where and who: they are never copied into audit_log.
--   * One version per part and per photo. Showing or hiding a part does not bump its version.
--   * A part is shown only if switched on AND it has content. The place also needs the location chosen when it was
--     saved to be still the chosen one: never a new name with an old map.
--   * rsvp_info and rsvp_info_image (secret key only) are the public reads: the same for every guest.
--   * A link works for ONE YEAR after the date. Answers, gift choices and photo uploads stop at date + 30.
--   * Errors (P0001, message = code): changed_elsewhere, invalid_field (detail = key), nothing_to_show.

-- ---------------------------------------------------------------------------------------------
-- Text and colour rules (used by the CHECKs and by the RPC)
-- ---------------------------------------------------------------------------------------------

-- Trimmed by the writer; no control or direction characters (as the programme); line breaks only if p_lines.
create function private.wedding_page_text_ok(p_text text, p_max integer, p_lines boolean)
returns boolean
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select p_text is null or (
    char_length(btrim(p_text, E' \n')) >= 1 and char_length(p_text) <= p_max
    and replace(p_text, case when p_lines then E'\n' else '' end, '')
      !~ '[\u0001-\u001F\u007F-\u009F\u061C\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069]');
$$;

-- 0 to 6 { name: 1-24 characters on one line, hex: #rrggbb }, nothing else.
create function private.wedding_page_colours_ok(p_colours jsonb)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  v_c jsonb;
begin
  if p_colours is null then
    return true;
  end if;
  if jsonb_typeof(p_colours) <> 'array' or jsonb_array_length(p_colours) > 6 then
    return false;
  end if;
  for v_c in select e from jsonb_array_elements(p_colours) e loop
    if jsonb_typeof(v_c) <> 'object' or (v_c - 'name' - 'hex') <> '{}'::jsonb
       or jsonb_typeof(v_c -> 'name') is distinct from 'string' or jsonb_typeof(v_c -> 'hex') is distinct from 'string'
       or not private.wedding_page_text_ok(v_c ->> 'name', 24, false)
       or (v_c ->> 'hex') !~ '^#[0-9a-fA-F]{6}$' then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

-- No row = off and empty.
create table public.wedding_page_parts (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  part text not null check (part in ('cover', 'place', 'story', 'dress')),
  visible boolean not null default false,
  body text,                 -- place: the address (one line); story; dress
  note text,                 -- place only
  lat numeric(9, 6),
  lon numeric(9, 6),
  map jsonb,                 -- place only: the drawing made for the point
  place_option_id uuid,      -- the chosen location when saved; no FK on purpose
  colours jsonb,             -- dress only
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (wedding_id, part),
  constraint wedding_page_parts_body check (case part
    when 'cover' then body is null
    when 'place' then private.wedding_page_text_ok(body, 200, false)
    when 'story' then private.wedding_page_text_ok(body, 2000, true)
    else private.wedding_page_text_ok(body, 500, true) end),
  constraint wedding_page_parts_note check (note is null or (part = 'place' and private.wedding_page_text_ok(note, 300, true))),
  constraint wedding_page_parts_point check (
    (lat is null) = (lon is null)
    and (lat is null or (part = 'place' and lat between -90 and 90 and lon between -180 and 180))),
  constraint wedding_page_parts_map check (
    map is null or (part = 'place' and lat is not null and jsonb_typeof(map) = 'object'
                    and octet_length(map::text) <= 60000)),
  constraint wedding_page_parts_place_option check (place_option_id is null or part = 'place'),
  constraint wedding_page_parts_colours check (
    colours is null or (part = 'dress' and private.wedding_page_colours_ok(colours)))
);

create table public.wedding_page_images (
  wedding_id uuid not null references public.weddings (id),
  slot text not null check (slot in ('cover', 'story')),
  large bytea not null check (octet_length(large) between 3 and 600000),
  small bytea not null check (octet_length(small) between 3 and 250000),
  width integer not null check (width between 1 and 2000),
  height integer not null check (height between 1 and 2000),
  stamp text not null check (stamp ~ '^[0-9a-f]{8}$'),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (wedding_id, slot)
);

-- For the limits of the map services; no address and no name. Rows older than two days go at every use.
create table private.map_lookups (
  at timestamptz not null,
  wedding_id uuid not null,
  kind text not null check (kind in ('search', 'draw'))
);
create index map_lookups_at_idx on private.map_lookups (kind, at);
alter table private.map_lookups enable row level security;
revoke all on private.map_lookups from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------------------------

create trigger wedding_page_parts_set_audit_cols before insert on public.wedding_page_parts
  for each row execute function private.set_audit_cols();
create trigger wedding_page_parts_bump_version before update on public.wedding_page_parts
  for each row execute function private.bump_version_except('visible');
create trigger wedding_page_parts_guard before update on public.wedding_page_parts
  for each row execute function private.guard_row('part');
create trigger wedding_page_parts_audit after insert or update or delete on public.wedding_page_parts
  for each row execute function private.audit_row('body', 'note', 'lat', 'lon', 'map', 'colours');

create trigger wedding_page_images_set_audit_cols before insert on public.wedding_page_images
  for each row execute function private.set_audit_cols();
create trigger wedding_page_images_bump_version before update on public.wedding_page_images
  for each row execute function private.bump_version();
create trigger wedding_page_images_guard before update on public.wedding_page_images
  for each row execute function private.guard_row('slot');
create trigger wedding_page_images_audit after insert or update or delete on public.wedding_page_images
  for each row execute function private.audit_row('large', 'small');

-- ---------------------------------------------------------------------------------------------
-- RLS and grants: select only (never the bytes), nothing for anon and the secret key
-- ---------------------------------------------------------------------------------------------

alter table public.wedding_page_parts enable row level security;
alter table public.wedding_page_images enable row level security;

create policy wedding_page_parts_select on public.wedding_page_parts for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
create policy wedding_page_images_select on public.wedding_page_images for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));

revoke all on public.wedding_page_parts from public, anon, authenticated, service_role;
grant select on public.wedding_page_parts to authenticated;

revoke all on public.wedding_page_images from public, anon, authenticated, service_role;
grant select (wedding_id, slot, width, height, stamp, version, created_at, created_by, updated_at, updated_by)
  on public.wedding_page_images to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Shared rules (private)
-- ---------------------------------------------------------------------------------------------

create function private.wedding_page_place_option(p_wedding uuid)
returns uuid
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select d.chosen_option_id from public.decisions d
  where d.wedding_id = p_wedding and d.key = 'location' and d.status = 'taken';
$$;

-- The place was saved for the location that is chosen now (none then and none now counts).
create function public.place_confirmed(p_part public.wedding_page_parts)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  -- computed column of the couple's read; the argument can be forged, so the area is checked here too
  select case when p_part.part = 'place' and public.has_permission(p_part.wedding_id, 'guests', 'read')
    then p_part.place_option_id is not distinct from private.wedding_page_place_option(p_part.wedding_id) end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The couple's writes (guests/write)
-- ---------------------------------------------------------------------------------------------

-- wedding_page_save(part, expected version (0 = no row), fields) -> the row without `map`.
-- A key absent = unchanged, null = empty. For `place` the chosen location is stamped again at every save.
create function public.wedding_page_save(p_part text, p_expected_version integer, p_fields jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_row public.wedding_page_parts;
  v_allowed text[];
  v_key text;
  v_value jsonb;
  v_type text;
  v_text text;
  v_number numeric;
  v_content boolean;
  v_option uuid;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_allowed := case p_part
    when 'cover' then '{}'::text[]
    when 'place' then array['body', 'note', 'lat', 'lon', 'map', 'location']
    when 'story' then array['body']
    when 'dress' then array['body', 'colours'] end;
  if v_allowed is null then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'part';
  end if;
  if p_fields is null or jsonb_typeof(p_fields) <> 'object' then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'fields';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('wedding_page:' || v_wedding::text, 0));
  select * into v_row from public.wedding_page_parts p where p.wedding_id = v_wedding and p.part = p_part for update;
  if coalesce(v_row.version, 0) is distinct from p_expected_version then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;
  -- `location` = the chosen location the form showed: a place is never confirmed for one the couple did not see.
  if p_part = 'place' then
    v_option := private.wedding_page_place_option(v_wedding);
  end if;

  for v_key, v_value in select e.key, e.value from jsonb_each(p_fields) e loop
    v_type := jsonb_typeof(v_value);
    if not (v_key = any (v_allowed)) then
      raise exception 'invalid_field' using errcode = 'P0001', detail = v_key;
    end if;
    if v_type <> 'null' and v_type <> (case v_key
        when 'body' then 'string' when 'note' then 'string' when 'map' then 'object' when 'colours' then 'array'
        when 'location' then 'string' else 'number' end) then
      raise exception 'invalid_field' using errcode = 'P0001', detail = v_key;
    end if;
    if v_key = 'location' then
      if (v_value #>> '{}') is distinct from v_option::text then
        raise exception 'changed_elsewhere' using errcode = 'P0001';
      end if;
    elsif v_key in ('body', 'note') then
      v_text := nullif(btrim(replace(v_value #>> '{}', E'\r\n', E'\n'), E' \n'), '');
      if not private.wedding_page_text_ok(v_text,
          case when v_key = 'note' then 300 when p_part = 'place' then 200 when p_part = 'story' then 2000 else 500 end,
          v_key = 'note' or p_part <> 'place') then
        raise exception 'invalid_field' using errcode = 'P0001', detail = v_key;
      end if;
      if v_key = 'body' then v_row.body := v_text; else v_row.note := v_text; end if;
    elsif v_key in ('lat', 'lon') then
      v_number := case when v_type = 'number' then (v_value #>> '{}')::numeric end;
      if abs(v_number) > (case v_key when 'lat' then 90 else 180 end) then
        raise exception 'invalid_field' using errcode = 'P0001', detail = v_key;
      end if;
      if v_key = 'lat' then v_row.lat := round(v_number, 6); else v_row.lon := round(v_number, 6); end if;
    elsif v_key = 'map' then
      if octet_length(v_value::text) > 60000 then
        raise exception 'invalid_field' using errcode = 'P0001', detail = v_key;
      end if;
      v_row.map := case when v_type = 'object' then v_value end;
    else
      v_value := case when v_type = 'array' then v_value end;
      if not private.wedding_page_colours_ok(v_value) then
        raise exception 'invalid_field' using errcode = 'P0001', detail = v_key;
      end if;
      v_row.colours := nullif(v_value, '[]'::jsonb);
    end if;
  end loop;

  if (v_row.lat is null) <> (v_row.lon is null) then
    raise exception 'invalid_field' using errcode = 'P0001',
      detail = case when v_row.lat is null then 'lat' else 'lon' end;
  end if;
  if v_row.lat is null then
    if jsonb_typeof(p_fields -> 'map') = 'object' then
      raise exception 'invalid_field' using errcode = 'P0001', detail = 'map';
    end if;
    v_row.map := null;  -- never a drawing without its point
  end if;
  if p_part = 'place' then
    v_row.place_option_id := v_option;
  end if;
  v_content := case p_part
    when 'cover' then exists (select 1 from public.wedding_page_images i where i.wedding_id = v_wedding and i.slot = 'cover')
    else v_row.body is not null or v_row.colours is not null end;

  insert into public.wedding_page_parts as p
    (wedding_id, part, visible, body, note, lat, lon, map, place_option_id, colours)
  values (v_wedding, p_part, coalesce(v_row.visible, false) and v_content, v_row.body, v_row.note, v_row.lat, v_row.lon,
          v_row.map, v_row.place_option_id, v_row.colours)
  on conflict (wedding_id, part) do update set visible = excluded.visible, body = excluded.body, note = excluded.note,
    lat = excluded.lat, lon = excluded.lon, map = excluded.map, place_option_id = excluded.place_option_id,
    colours = excluded.colours
  returning p.* into v_row;
  return to_jsonb(v_row) - 'map';
end;
$$;

-- wedding_page_show(part, visible) -> { part, visible }. An explicit value: idempotent.
create function public.wedding_page_show(p_part text, p_visible boolean)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_content boolean;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_part is null or p_part not in ('cover', 'place', 'story', 'dress') then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'part';
  end if;
  if p_visible is null then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'visible';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('wedding_page:' || v_wedding::text, 0));
  if not p_visible then
    update public.wedding_page_parts p set visible = false
    where p.wedding_id = v_wedding and p.part = p_part and p.visible;
  else
    v_content := case p_part
      when 'cover' then exists (select 1 from public.wedding_page_images i where i.wedding_id = v_wedding and i.slot = 'cover')
      else exists (select 1 from public.wedding_page_parts p where p.wedding_id = v_wedding and p.part = p_part
                   and (p.body is not null or p.colours is not null)) end;
    if not v_content then
      raise exception 'nothing_to_show' using errcode = 'P0001';
    end if;
    insert into public.wedding_page_parts as p (wedding_id, part, visible) values (v_wedding, p_part, true)
    on conflict (wedding_id, part) do update set visible = true where not p.visible;
  end if;
  return jsonb_build_object('part', p_part, 'visible', p_visible);
end;
$$;

-- wedding_page_image_save(slot, expected version (0 = no photo), large, small (base64 JPEG), width, height of the large)
-- -> { slot, version, stamp }. The server has already refused metadata; here the start and the limits.
create function public.wedding_page_image_save(p_slot text, p_expected_version integer, p_large text, p_small text,
                                               p_width integer, p_height integer)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_large bytea;
  v_small bytea;
  v_version integer;
  v_stamp text := encode(extensions.gen_random_bytes(4), 'hex');
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_slot is null or p_slot not in ('cover', 'story') then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'slot';
  end if;
  -- the length of the text first: nothing huge is decoded
  begin
    if char_length(p_large) <= 900000 then v_large := decode(p_large, 'base64'); end if;
  exception when others then v_large := null;
  end;
  begin
    if char_length(p_small) <= 400000 then v_small := decode(p_small, 'base64'); end if;
  exception when others then v_small := null;
  end;
  if v_large is null or octet_length(v_large) > 600000 or substring(v_large from 1 for 3) <> '\xffd8ff'::bytea then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'large';
  end if;
  if v_small is null or octet_length(v_small) > 250000 or substring(v_small from 1 for 3) <> '\xffd8ff'::bytea then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'small';
  end if;
  if p_width is null or p_width not between 1 and 2000 then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'width';
  end if;
  if p_height is null or p_height not between 1 and 2000 then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'height';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('wedding_page:' || v_wedding::text, 0));
  select i.version into v_version from public.wedding_page_images i where i.wedding_id = v_wedding and i.slot = p_slot
  for update;
  if coalesce(v_version, 0) is distinct from p_expected_version then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;
  insert into public.wedding_page_images as i (wedding_id, slot, large, small, width, height, stamp)
  values (v_wedding, p_slot, v_large, v_small, p_width, p_height, v_stamp)
  on conflict (wedding_id, slot) do update set large = excluded.large, small = excluded.small,
    width = excluded.width, height = excluded.height, stamp = excluded.stamp
  returning i.version into v_version;
  return jsonb_build_object('slot', p_slot, 'version', v_version, 'stamp', v_stamp);
end;
$$;

-- wedding_page_image_remove(slot, expected version) -> { slot }. Without its photo the cover part goes off.
create function public.wedding_page_image_remove(p_slot text, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_version integer;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_slot is null or p_slot not in ('cover', 'story') then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'slot';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('wedding_page:' || v_wedding::text, 0));
  select i.version into v_version from public.wedding_page_images i where i.wedding_id = v_wedding and i.slot = p_slot
  for update;
  if coalesce(v_version, 0) is distinct from p_expected_version then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;
  delete from public.wedding_page_images i where i.wedding_id = v_wedding and i.slot = p_slot;
  if p_slot = 'cover' then
    update public.wedding_page_parts p set visible = false
    where p.wedding_id = v_wedding and p.part = 'cover' and p.visible;
  end if;
  return jsonb_build_object('slot', p_slot);
end;
$$;

-- The couple's own photo as base64, or null (none, or another stamp). guests/read.
create function public.wedding_page_image_read(p_slot text, p_size text, p_stamp text)
returns text
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return (
    select replace(encode(case p_size when 'large' then i.large when 'small' then i.small end, 'base64'), E'\n', '')
    from public.wedding_page_images i
    where i.wedding_id = v_wedding and i.slot = p_slot and i.stamp = p_stamp);
end;
$$;

-- map_take(search | draw) -> { ok, wait_ms } | { ok:false, reason:"limit" }. guests/write.
-- search: one every 1.1 s for the whole app (a slot is booked, the caller waits wait_ms), 30 a day per wedding and
-- 100 in all. draw: 20 a day per wedding. A day = the last 24 hours.
create function public.map_take(p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_now timestamptz;
  v_slot timestamptz;
  v_mine integer;
  v_all integer;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('search', 'draw') then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'kind';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('map_lookups', 0));
  v_now := clock_timestamp();  -- after the lock: now() may be older than the last slot
  delete from private.map_lookups l where l.at < v_now - interval '2 days';
  select count(*) filter (where l.wedding_id = v_wedding), count(*) into v_mine, v_all
  from private.map_lookups l where l.kind = p_kind and l.at > v_now - interval '24 hours';
  if v_mine >= (case p_kind when 'search' then 30 else 20 end) or (p_kind = 'search' and v_all >= 100) then
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;
  v_slot := v_now;
  if p_kind = 'search' then
    select greatest(v_now, max(l.at) + interval '1.1 seconds') into v_slot
    from private.map_lookups l where l.kind = 'search';
    if v_slot > v_now + interval '5 seconds' then  -- too long a queue: say no rather than hold the server
      return jsonb_build_object('ok', false, 'reason', 'limit');
    end if;
  end if;
  insert into private.map_lookups (at, wedding_id, kind) values (v_slot, v_wedding, p_kind);
  return jsonb_build_object('ok', true, 'wait_ms', ceil(extract(epoch from (v_slot - v_now)) * 1000)::integer);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The public reads (secret key only). The same for every guest: they cannot tell who is invited to what.
-- ---------------------------------------------------------------------------------------------

-- rsvp_info(token_hash, now) -> { ok:false } | { ok:true, info:{ cover, place, story, dress } }, each null if not shown.
-- No hit on the attempts' limits: the server calls it only after rsvp_page answered for the same link.
create function public.rsvp_info(p_token_hash bytea, p_now timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
  v_w uuid;
begin
  select * into v_link from private.rsvp_resolve(p_token_hash, p_now);
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  v_w := v_link.wedding_id;
  return jsonb_build_object('ok', true, 'info', jsonb_build_object(
    'cover', (select jsonb_build_object('stamp', i.stamp, 'w', i.width, 'h', i.height)
              from public.wedding_page_parts p
              join public.wedding_page_images i on i.wedding_id = p.wedding_id and i.slot = 'cover'
              where p.wedding_id = v_w and p.part = 'cover' and p.visible),
    'place', (select jsonb_build_object('address', p.body, 'note', p.note, 'lat', p.lat, 'lon', p.lon, 'map', p.map)
              from public.wedding_page_parts p
              where p.wedding_id = v_w and p.part = 'place' and p.visible and p.body is not null
                and p.place_option_id is not distinct from private.wedding_page_place_option(v_w)),
    'story', (select jsonb_build_object('text', p.body, 'photo',
                (select jsonb_build_object('stamp', i.stamp, 'w', i.width, 'h', i.height)
                 from public.wedding_page_images i where i.wedding_id = v_w and i.slot = 'story'))
              from public.wedding_page_parts p
              where p.wedding_id = v_w and p.part = 'story' and p.visible and p.body is not null),
    'dress', (select jsonb_build_object('text', coalesce(p.body, ''), 'colours', coalesce(p.colours, '[]'::jsonb))
              from public.wedding_page_parts p
              where p.wedding_id = v_w and p.part = 'dress' and p.visible
                and (p.body is not null or p.colours is not null))));
end;
$$;

-- rsvp_info_image(...) -> { ok:false } | { ok:true, data: base64 | null }. A wrong link counts as in rsvp_page.
-- null = the part is not shown, or the stamp is not the current one.
create function public.rsvp_info_image(p_token_hash bytea, p_ip_key bytea, p_slot text, p_size text, p_stamp text,
                                       p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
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
  return jsonb_build_object('ok', true, 'data', (
    select replace(encode(case p_size when 'large' then i.large when 'small' then i.small end, 'base64'), E'\n', '')
    from public.wedding_page_images i
    join public.wedding_page_parts p on p.wedding_id = i.wedding_id and p.part = i.slot and p.visible
    where i.wedding_id = v_link.wedding_id and i.slot = p_slot and i.stamp = p_stamp
      and (i.slot = 'cover' or p.body is not null)));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- One year for the link; date + 30 for answers, gifts and uploads
-- ---------------------------------------------------------------------------------------------

-- Answers, gift choices and photo uploads end here, whatever the life of the link. null = no date.
create function private.rsvp_answers_end(p_wedding uuid)
returns date
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select s.date_from + 30
  from public.decisions d
  join public.date_scenarios s on s.option_id = d.chosen_option_id and s.wedding_id = d.wedding_id
  where d.wedding_id = p_wedding and d.key = 'date' and d.status = 'taken';
$$;

-- from 20261203100000_rsvp.sql: the links now live one year after the date (29 February ends on 28 February).
create or replace function private.rsvp_expires_on(p_wedding uuid)
returns date
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select (s.date_from + interval '1 year')::date
  from public.decisions d
  join public.date_scenarios s on s.option_id = d.chosen_option_id and s.wedding_id = d.wedding_id
  where d.wedding_id = p_wedding and d.key = 'date' and d.status = 'taken';
$$;

-- from 20261231100000_guest_photos.sql: same days (date - 1 to date + 30), no longer read from the link's expiry.
create or replace function private.photo_window(p_wedding uuid)
returns table (opens_on date, closes_on date)
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select e - 31, e from (select private.rsvp_answers_end(p_wedding) as e) x;
$$;

-- from 20261204100000_rsvp_couple.sql: closed after the couple's deadline or date + 30, whichever comes first.
create or replace function private.rsvp_deadline_closed(p_wedding uuid, p_now timestamptz default null)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select coalesce((coalesce(p_now, now()) at time zone 'Europe/Rome')::date > least(
    (select s.responses_until from public.rsvp_settings s where s.wedding_id = p_wedding),
    private.rsvp_answers_end(p_wedding)), false);
$$;

-- What the guests are told: null without a deadline while open; else the first of the two days.
create function private.rsvp_deadline_json(p_wedding uuid, p_now timestamptz)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select case when x.closed or x.until is not null
    then jsonb_build_object('on', least(x.until, x.ends), 'closed', x.closed) end
  from (select (select s.responses_until from public.rsvp_settings s where s.wedding_id = p_wedding) as until,
               private.rsvp_answers_end(p_wedding) as ends,
               private.rsvp_deadline_closed(p_wedding, p_now) as closed) x;
$$;

-- from 20261223200000_invite_settings.sql: `deadline` as above, no `gifts` after date + 30. Same keys.
create or replace function public.rsvp_page(p_token_hash bytea, p_ip_key bytea default null, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
  v_w uuid;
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
    'deadline', private.rsvp_deadline_json(v_w, p_now),
    'people', private.rsvp_people_json(v_link.link_id, v_w, p_now),
    'gifts', case when coalesce((coalesce(p_now, now()) at time zone 'Europe/Rome')::date > private.rsvp_answers_end(v_w), false)
             then null else private.rsvp_gifts_json(v_link.link_id, v_w) end,
    'invitation', private.rsvp_invitation_json(v_link.link_id, v_w, p_now));
end;
$$;

-- from 20261204100000_rsvp_couple.sql: a closed answer always carries the day (`deadline.on`), also with no deadline.
create or replace function public.rsvp_submit(p_token_hash bytea, p_ip_key bytea, p_answers jsonb, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
  v_hit record;
  v_item jsonb;
  v_ids uuid[];
  v_id uuid;
  v_status text;
  v_diet text[];
  v_note text;
  v_seen timestamptz;
  v_prev timestamptz;
  v_found boolean;
  v_changed uuid[] := '{}';
begin
  perform set_config('r2y.rsvp_restore', 'off', true);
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

  if private.rsvp_deadline_closed(v_link.wedding_id, p_now) then
    return jsonb_build_object('ok', false, 'closed', true,
      'deadline', private.rsvp_deadline_json(v_link.wedding_id, p_now),
      'people', private.rsvp_people_json(v_link.link_id, v_link.wedding_id, p_now));
  end if;

  if p_answers is null or jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) not between 1 and 100
     or exists (select 1 from jsonb_array_elements(p_answers) e where not private.rsvp_item_ok(e)) then
    raise exception 'invalid_answers' using errcode = 'P0001';
  end if;

  perform private.rsvp_attempts_gc();
  select * into v_hit from private.rsvp_hit_link(v_link.link_id);
  if not v_hit.allowed then
    return jsonb_build_object('ok', false, 'blocked', true, 'retry_after_seconds', v_hit.retry_after_seconds);
  end if;

  select coalesce(array_agg(c.guest_id), '{}'::uuid[]) into v_ids from private.rsvp_cover(v_link.wedding_id, v_link.link_id, p_now) c;
  for v_item in
    select e.value from jsonb_array_elements(p_answers) with ordinality e (value, n)
    where e.n = (select max(e2.n) from jsonb_array_elements(p_answers) with ordinality e2 (value, n) where e2.value ->> 'id' = e.value ->> 'id')
    order by (e.value ->> 'id')::uuid  -- id order, like the couple's batches: no deadlock between them (SEC-13)
  loop
    v_id := (v_item ->> 'id')::uuid;
    v_status := case when jsonb_typeof(v_item -> 'status') = 'string' then v_item ->> 'status' end;
    if v_status is null or not (v_id = any (v_ids)) then
      continue;
    end if;
    if v_status = 'yes' then
      v_diet := case when jsonb_typeof(v_item -> 'diet') = 'array'
                     then array(select d #>> '{}' from jsonb_array_elements(v_item -> 'diet') d) else '{}'::text[] end;
      v_note := case when jsonb_typeof(v_item -> 'diet_note') = 'string' then v_item ->> 'diet_note' end;
    else
      v_diet := '{}';
      v_note := null;
    end if;
    v_seen := case when jsonb_typeof(v_item -> 'seen_at') = 'string' then (v_item ->> 'seen_at')::timestamptz end;
    select r.answered_at, true into v_prev, v_found from public.rsvp_responses r where r.id = v_id and r.wedding_id = v_link.wedding_id;
    if coalesce(v_found, false) then
      if v_prev is distinct from v_seen then v_changed := v_changed || v_id; end if;
    elsif v_seen is not null then
      v_changed := v_changed || v_id;
    end if;
    v_found := null;
    insert into public.rsvp_responses (id, wedding_id, status, diet, diet_note)
    values (v_id, v_link.wedding_id, v_status, v_diet, v_note)
    on conflict (id) do update set status = excluded.status, diet = excluded.diet, diet_note = excluded.diet_note;
  end loop;

  return jsonb_build_object('ok', true,
    'people', private.rsvp_people_json(v_link.link_id, v_link.wedding_id, p_now),
    'changed_meanwhile', to_jsonb(v_changed));
end;
$$;

-- from 20261223100000_rsvp_splits.sql: after date + 30 the list is off.
create or replace function public.rsvp_gift_choose(p_token_hash bytea, p_ip_key bytea, p_item_id uuid, p_op text,
                                        p_kind text, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
  v_hit record;
  v_target record;
  v_item record;
  v_outcome text;
  v_n integer;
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
  if p_item_id is null or p_op is null or p_op not in ('reserve', 'cancel')
     or p_kind is null or p_kind not in ('item', 'fund') then
    raise exception 'invalid_choice' using errcode = 'P0001';
  end if;

  perform private.rsvp_attempts_gc();
  select * into v_hit from private.rsvp_hit_gifts(v_link.link_id);
  if not v_hit.allowed then
    return jsonb_build_object('ok', false, 'blocked', true, 'retry_after_seconds', v_hit.retry_after_seconds);
  end if;

  if not coalesce((select s.visible from public.gift_settings s where s.wedding_id = v_link.wedding_id), true)
     or coalesce((coalesce(p_now, now()) at time zone 'Europe/Rome')::date > private.rsvp_answers_end(v_link.wedding_id), false) then
    return jsonb_build_object('ok', true, 'outcome', 'list_off', 'gifts', null);
  end if;

  -- Locks, always in this order: the recipient, then the item.
  select t.group_id, t.guest_id, t.split_id into v_target from private.rsvp_link_target(v_link.link_id) t;
  perform pg_advisory_xact_lock(hashtextextended(
    'gift_target:' || coalesce(v_target.group_id, v_target.guest_id, v_target.split_id)::text, 0));
  select i.id, i.kind, i.promised, i.deleted_at into v_item
  from public.gift_items i where i.id = p_item_id and i.wedding_id = v_link.wedding_id for update;

  if not found or v_item.deleted_at is not null or v_item.kind <> p_kind then
    v_outcome := 'gone';
  elsif p_op = 'cancel' then
    delete from public.gift_reservations r
    where r.item_id = v_item.id
      and (r.group_id = v_target.group_id or r.guest_id = v_target.guest_id or r.split_id = v_target.split_id);
    get diagnostics v_n = row_count;
    v_outcome := case when v_item.kind = 'item' then case when v_n > 0 then 'cancelled' else 'already_free' end
                      else case when v_n > 0 then 'left' else 'already_left' end end;
  elsif exists (select 1 from public.gift_reservations r
                where r.item_id = v_item.id
                  and (r.group_id = v_target.group_id or r.guest_id = v_target.guest_id or r.split_id = v_target.split_id)) then
    v_outcome := case when v_item.kind = 'item' then 'already_mine' else 'already_joined' end;
  elsif v_item.kind = 'item' and private.gift_item_taken(v_item.id) then
    v_outcome := 'taken';
  elsif v_item.kind = 'item'
        and private.gift_live_choices(v_link.wedding_id, v_target.group_id, v_target.guest_id, v_target.split_id)
            >= private.gift_limit() then
    v_outcome := 'limit';
  else
    begin
      insert into public.gift_reservations (wedding_id, item_id, kind, group_id, guest_id, split_id)
      values (v_link.wedding_id, v_item.id, v_item.kind, v_target.group_id, v_target.guest_id, v_target.split_id);
      v_outcome := case when v_item.kind = 'item' then 'reserved' else 'joined' end;
    exception
      when unique_violation then
        v_outcome := 'taken'; -- safety net: the unique index
      when foreign_key_violation then
        return jsonb_build_object('ok', false); -- the recipient is gone: like a dead link
    end;
  end if;

  return jsonb_build_object('ok', true, 'outcome', v_outcome,
    'gifts', private.rsvp_gifts_json(v_link.link_id, v_link.wedding_id));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- EXECUTE: revoke from everybody first, then grant explicitly (create or replace keeps the old grants).
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.wedding_page_text_ok(text, integer, boolean),
  private.wedding_page_colours_ok(jsonb),
  private.wedding_page_place_option(uuid),
  private.rsvp_answers_end(uuid),
  private.rsvp_deadline_json(uuid, timestamptz),
  public.place_confirmed(public.wedding_page_parts),
  public.wedding_page_save(text, integer, jsonb),
  public.wedding_page_show(text, boolean),
  public.wedding_page_image_save(text, integer, text, text, integer, integer),
  public.wedding_page_image_remove(text, integer),
  public.wedding_page_image_read(text, text, text),
  public.map_take(text),
  public.rsvp_info(bytea, timestamptz),
  public.rsvp_info_image(bytea, bytea, text, text, text, timestamptz)
from public, anon, authenticated, service_role;

grant execute on function
  public.place_confirmed(public.wedding_page_parts),
  public.wedding_page_save(text, integer, jsonb),
  public.wedding_page_show(text, boolean),
  public.wedding_page_image_save(text, integer, text, text, integer, integer),
  public.wedding_page_image_remove(text, integer),
  public.wedding_page_image_read(text, text, text),
  public.map_take(text)
to authenticated;

grant execute on function
  public.rsvp_info(bytea, timestamptz),
  public.rsvp_info_image(bytea, bytea, text, text, text, timestamptz)
to service_role;

notify pgrst, 'reload schema';
