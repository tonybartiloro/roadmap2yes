-- FEAT-2026-035 / T1 - Guest photos and videos: the server's RPCs (plan "RPCs of the server", ADR-0017).
-- ADDITIVE ONLY. Needs 20261231100000_guest_photos.sql.
--
-- Rules (read before touching):
--   * Every function here is SECURITY DEFINER and granted ONLY to service_role. The server passes sha256(token),
--     sha256(device cookie) and its keyed IP digest, never the values. `p_now` is the server clock.
--   * `p_via` says which kind of address the token is: only 'qr' (QR and trial) in release 1.
--   * A token that does not work answers {ok:false}, whatever the cause, and counts against the IP key
--     (private.rsvp_hit_ip, key of its own context). A working address is never blocked by IP (BR3).
--     The QR of a switched-off feature does not work (BR19); a trial works also off, stopped or out of the window.
--   * A refusal on a working address is {ok:false, reason}. Results are built from closed keys.
--   * The steps of one upload are tied to the phone: another device gets {ok:false} and changes nothing.
--   * Limits are decided under the advisory lock `photos:<wedding>`, so parallel calls cannot pass them.
--   * A phone costs little: calls, bytes and reservations are capped per phone and per IP, with numbers that
--     150 guests behind one venue Wi-Fi do not reach.

-- ---------------------------------------------------------------------------------------------
-- Private helpers
-- ---------------------------------------------------------------------------------------------

create function private.photo_check_keys(p_ip_key bytea, p_device_hash bytea)
returns void
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $$
begin
  if (p_ip_key is not null and octet_length(p_ip_key) <> 32)
     or (p_device_hash is not null and octet_length(p_device_hash) <> 32) then
    raise exception 'invalid_key' using errcode = 'P0001';
  end if;
end;
$$;

-- The wedding behind a working address.
create function private.photo_resolve(p_via text, p_token_hash bytea, p_now timestamptz)
returns table (wedding_id uuid, trial boolean)
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select s.wedding_id, false from public.photo_settings s
  where p_via = 'qr' and s.qr_hash = p_token_hash and s.enabled
  union all
  select s.wedding_id, true from public.photo_settings s
  where p_via = 'qr' and s.trial_hash = p_token_hash and s.trial_until > p_now
  limit 1;
$$;

create function private.photo_miss(p_ip_key bytea)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  perform private.rsvp_attempts_gc();
  if p_ip_key is not null then
    perform private.rsvp_hit_ip(p_ip_key);
  end if;
  return jsonb_build_object('ok', false);
end;
$$;

-- not_open | open | stopped | closed | unavailable. A trial ignores window and stop.
create function private.photo_state(p_wedding uuid, p_trial boolean, p_now timestamptz)
returns text
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select case
    when not p_trial and (w.opens_on is null or (p_now at time zone 'Europe/Rome')::date < w.opens_on) then 'not_open'
    when not p_trial and (p_now at time zone 'Europe/Rome')::date > w.closes_on then 'closed'
    when not p_trial and s.stopped then 'stopped'
    when private.photo_full(p_wedding, p_trial, p_now) then 'unavailable'
    when private.photo_pick(p_wedding, 1, p_now) is null then 'unavailable'
    else 'open'
  end
  from public.photo_settings s
  left join lateral private.photo_window(p_wedding) w on true
  where s.wedding_id = p_wedding;
$$;

create function private.photo_service_ref(p_service uuid)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object('id', s.id, 'kind', s.kind, 'version', s.version, 'state', s.state, 'way', s.upload_way)
  from public.photo_services s where s.id = p_service;
$$;

-- Everything needed to take one file off its service.
create function private.photo_object(p public.photos)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_build_object('id', p.id, 'service', private.photo_service_ref(p.service_id), 'ref', p.remote_ref,
    'version', p.remote_version, 'upload_ref', p.upload_ref, 'upload_way', p.upload_way, 'bytes', p.declared_bytes,
    'finished', p.finished_at is not null,
    'previews', coalesce((select jsonb_agg(jsonb_build_object('ref', x.ref, 'version', x.version))
      from (values (p.s_ref, p.s_version), (p.m_ref, p.m_version)) as x (ref, version) where x.ref is not null),
      '[]'::jsonb));
$$;

-- Puts the remote objects of a row (original and previews) in the trash.
create function private.photo_to_trash(p public.photos)
returns void
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  insert into private.photo_trash (wedding_id, service_id, ref, version, upload_ref, bytes, finished_at)
  select p.wedding_id, p.service_id, x.ref, x.version, x.upload_ref, coalesce(x.bytes, 0), p.finished_at
  from (values
    (p.remote_ref, p.remote_version, p.upload_ref,
      case when p.finished_at is not null then coalesce(p.real_bytes, p.declared_bytes)
           when p.received_at is not null then p.declared_bytes else 0 end),
    (p.s_ref, p.s_version, null, p.s_bytes::bigint),
    (p.m_ref, p.m_version, null, p.m_bytes::bigint)) as x (ref, version, upload_ref, bytes)
  where x.ref is not null;
$$;

-- The row of a phone, locked, behind the lock of its wedding. null id = not this phone's file.
create function private.photo_own(p_id uuid, p_device_hash bytea)
returns public.photos
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid;
  v_row public.photos;
begin
  select p.wedding_id into v_w from public.photos p
  join public.photo_uploaders u on u.id = p.uploader_id
  where p.id = p_id and u.device_hash = p_device_hash;
  if v_w is null then
    return v_row;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('photos:' || v_w::text, 0));
  select * into v_row from public.photos where id = p_id for update;
  return v_row;
end;
$$;

-- A lapsed reservation is taken again only if it still fits guest, total and service.
create function private.photo_refit(p public.photos, p_now timestamptz)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select p.declared_bytes <= private.photo_space_left(p.wedding_id, p.uploader_id, p.trial, p_now, p.id)
    and coalesce((select private.photo_room(s, p_now) from public.photo_services s where s.id = p.service_id)
                 >= p.declared_bytes, true);
$$;

-- The sum of a counter since a moment.
create function private.photo_hit_sum(p_key bytea, p_what text, p_since timestamptz)
returns bigint
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(sum(h.n), 0)::bigint from private.photo_hits h
  where h.key = p_key and h.what = p_what and h.slot > p_since;
$$;

create function private.photo_hit_add(p_key bytea, p_what text, p_slot timestamptz, p_n bigint)
returns void
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  insert into private.photo_hits as h (key, what, slot, n) values (p_key, p_what, p_slot, p_n)
  on conflict (key, what, slot) do update set n = h.n + excluded.n;
$$;

-- ---------------------------------------------------------------------------------------------
-- How often and how much
-- ---------------------------------------------------------------------------------------------

-- Has this phone a file that arrived? Such a guest is never stopped by the numbers per IP (a shared Wi-Fi).
create function private.photo_has_sent(p_device_hash bytea)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select exists (select 1 from public.photo_uploaders u join public.photos p on p.uploader_id = u.id
    where u.device_hash = p_device_hash and p.state = 'ready');
$$;

-- One call of the public page (p_op: start|next|finish|cancel). false = too many, nothing counted.
-- Counted only for a phone that has identified itself: an invented cookie writes nothing. Per phone in 10 minutes
-- and in 24 hours; per IP in 10 minutes, only while the phone has no file arrived. Call counters live one day.
-- With 50,000 counter rows, only phones with a file arrived go on. The daily numbers keep one phone far below the
-- daily caps of a service (Backblaze: 2,500 "list" calls).
create function public.photo_hit(
  p_op text, p_device_hash bytea, p_ip_key bytea default null, p_now timestamptz default null)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_slot timestamptz := date_bin(interval '10 minutes', coalesce(p_now, now()), timestamptz '2000-01-01 00:00:00+00');
  v_phone integer;
  v_day integer;
  v_ip integer;
  v_sent boolean;
  v_ip_key bytea := p_ip_key;
begin
  perform private.photo_check_keys(p_ip_key, p_device_hash);
  select l.phone, l.day, l.ip into v_phone, v_day, v_ip
  from (values ('start', 400, 1500, 6000), ('next', 60, 600, 3000), ('finish', 400, 500, 6000),
               ('cancel', 150, 500, 3000)) as l (op, phone, day, ip)
  where l.op = p_op;
  if v_phone is null then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'op:invalid';
  end if;
  if p_device_hash is null
     or not exists (select 1 from public.photo_uploaders u where u.device_hash = p_device_hash) then
    return true;
  end if;
  -- a few old ones each time, so the table does not wait for the daily job
  delete from private.photo_hits where ctid = any (array(
    select h.ctid from private.photo_hits h where h.what <> 'bytes' and h.slot <= v_now - interval '24 hours'
    limit 200 for update skip locked));
  v_sent := private.photo_has_sent(p_device_hash);
  if v_sent then
    v_ip_key := null;
  elsif exists (select 1 from private.photo_hits offset 49999) then
    return false;
  end if;
  if private.photo_hit_sum(p_device_hash, p_op, v_slot - interval '1 second') >= v_phone
     or private.photo_hit_sum(p_device_hash, p_op, v_now - interval '24 hours') >= v_day
     or (v_ip_key is not null and private.photo_hit_sum(v_ip_key, p_op || ':ip', v_slot - interval '1 second') >= v_ip)
  then
    return false;
  end if;
  perform private.photo_hit_add(p_device_hash, p_op, v_slot, 1);
  if v_ip_key is not null then
    perform private.photo_hit_add(v_ip_key, p_op || ':ip', v_slot, 1);
  end if;
  return true;
end;
$$;

-- A service did not answer (or what we made in it is gone) while a phone was sending. Counted per phone:
--   mark: at least two phones and three failures in 30 minutes: new files skip the service (`photo_down`);
--   move: this file goes to the next one (there is one, and the service is marked or failed this phone twice in
--         10 minutes; p_gone = the folder or bucket is not there, no point in waiting).
create function public.photo_service_trouble(
  p_id uuid, p_device_hash bytea, p_gone boolean default false, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_p public.photos := private.photo_own(p_id, p_device_hash);
  v_what text;
  v_mark boolean;
begin
  if v_p.id is null then
    return jsonb_build_object('mark', false, 'move', false);
  end if;
  v_what := 'down:' || v_p.service_id::text;
  perform private.photo_hit_add(p_device_hash, v_what, date_trunc('minute', v_now), 1);
  select count(distinct h.key) >= 2 and sum(h.n) >= 3 into v_mark from private.photo_hits h
  where h.what = v_what and h.slot > v_now - interval '30 minutes';
  return jsonb_build_object('mark', v_mark, 'move', coalesce(p_gone, false) or (
    (v_mark or private.photo_hit_sum(p_device_hash, v_what, v_now - interval '10 minutes') >= 2)
    and private.photo_pick(v_p.wedding_id, v_p.declared_bytes, v_now, (select private.photo_service_order(s.kind)
      from public.photo_services s where s.id = v_p.service_id)) is not null));
end;
$$;

-- Bytes a guest makes us carry, counted BEFORE they move. p_what: relay (a piece), s|m (a preview sent), view (a
-- preview looked at by its guest). ok | file (this file had its share: 3 tries per preview size, pieces up to twice
-- the file plus 8 MB) | phone (600 MB a day, 1.5 GB in 30 days) | budget (the month's) | gone.
create function public.photo_guest_take(p_id uuid, p_what text, p_bytes bigint, p_now timestamptz default null)
returns text
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_day date := (coalesce(p_now, now()) at time zone 'Europe/Rome')::date;
  v_p public.photos;
  v_key bytea;
  v_purpose text := case p_what when 'relay' then 'relay' else 'guest' end;
begin
  if coalesce(p_what, '') not in ('relay', 's', 'm', 'view') or p_bytes is null or p_bytes < 0 then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'traffic:invalid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('photo-traffic', 0));
  select * into v_p from public.photos where id = p_id for update;
  if v_p.id is null or v_p.state = 'deleting' then
    return 'gone';
  end if;
  if (p_what = 's' and (v_p.s_tries >= 3 or (v_p.state <> 'uploading' and v_p.s_ref is not null)))
     or (p_what = 'm' and (v_p.m_tries >= 3 or (v_p.state <> 'uploading' and v_p.m_ref is not null)))
     or (p_what = 'relay' and v_p.relay_bytes + p_bytes > 2 * v_p.declared_bytes + 8388608) then
    return 'file';
  end if;
  select coalesce(u.device_hash, extensions.digest(u.id::text, 'sha256')) into v_key
  from public.photo_uploaders u where u.id = v_p.uploader_id;
  if private.photo_hit_sum(v_key, 'bytes', v_now - interval '24 hours') + p_bytes > 600000000
     or private.photo_hit_sum(v_key, 'bytes', v_now - interval '30 days') + p_bytes > 1500000000 then
    return 'phone';
  end if;
  if not private.photo_traffic_fits(v_purpose, p_bytes, v_now) then
    return 'budget';
  end if;
  insert into private.photo_traffic as t (day, purpose, bytes) values (v_day, v_purpose, p_bytes)
  on conflict (day, purpose) do update set bytes = t.bytes + excluded.bytes;
  perform private.photo_hit_add(v_key, 'bytes', date_trunc('hour', v_now), p_bytes);
  update public.photos set
    s_tries = s_tries + (p_what = 's')::integer,
    m_tries = m_tries + (p_what = 'm')::integer,
    relay_bytes = relay_bytes + case when p_what = 'relay' then p_bytes else 0 end,
    received_at = case when p_what = 'relay' then coalesce(received_at, v_now) else received_at end
  where id = v_p.id and p_what <> 'view';
  return 'ok';
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The public page
-- ---------------------------------------------------------------------------------------------

-- For the proxy: writes nothing. theme_id only for a working address.
create function public.photo_gate(
  p_token_hash bytea, p_ip_key bytea default null, p_now timestamptz default null, p_via text default 'qr')
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_a record;
  v_until timestamptz;
begin
  perform private.photo_check_keys(p_ip_key, null);
  select * into v_a from private.photo_resolve(p_via, p_token_hash, coalesce(p_now, now()));
  if found then
    return jsonb_build_object('blocked', false, 'retry_after_seconds', 0,
      'theme_id', (select w.theme_id from public.weddings w where w.id = v_a.wedding_id));
  end if;
  if p_ip_key is not null then
    select a.locked_until into v_until from private.rsvp_attempts a
    where a.key_hash = p_ip_key and a.locked_until > now();
  end if;
  return jsonb_build_object('blocked', v_until is not null,
    'retry_after_seconds', case when v_until is null then 0 else ceil(extract(epoch from (v_until - now())))::integer end,
    'theme_id', null);
end;
$$;

create function public.photo_page(
  p_token_hash bytea, p_ip_key bytea default null, p_device_hash bytea default null,
  p_now timestamptz default null, p_via text default 'qr')
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_a record;
  v_s public.photo_settings;
  v_u public.photo_uploaders;
  v_me jsonb;
begin
  perform private.photo_check_keys(p_ip_key, p_device_hash);
  select * into v_a from private.photo_resolve(p_via, p_token_hash, v_now);
  if not found then
    return private.photo_miss(p_ip_key);
  end if;
  select * into v_s from public.photo_settings where wedding_id = v_a.wedding_id;
  select * into v_u from public.photo_uploaders
  where wedding_id = v_a.wedding_id and device_hash = p_device_hash and trial = v_a.trial;
  if v_u.id is not null and v_u.name is not null then
    v_me := jsonb_build_object(
      'name', v_u.name, 'blocked', v_u.blocked_at is not null, 'notice', v_u.notice_at is not null,
      'space_left', private.photo_space_left(v_a.wedding_id, v_u.id, v_a.trial, v_now),
      'files', coalesce((select jsonb_agg(jsonb_build_object(
          'id', p.id, 'kind', p.kind, 'state', case when p.state = 'uploading' then 'uploading' else 'ready' end,
          'bytes', p.declared_bytes, 'at', p.created_at, 'preview', p.s_ref is not null,
          'large', p.m_ref is not null, 'fingerprint', p.fingerprint) order by p.created_at desc, p.seq desc)
        from public.photos p where p.uploader_id = v_u.id and p.state <> 'deleting'), '[]'::jsonb));
  end if;
  return jsonb_build_object(
    'ok', true,
    'trial', v_a.trial,
    'state', private.photo_state(v_a.wedding_id, v_a.trial, v_now),
    'full', private.photo_full(v_a.wedding_id, v_a.trial, v_now),
    'opens_on', (select w.opens_on from private.photo_window(v_a.wedding_id) w),
    'closes_on', (select w.closes_on from private.photo_window(v_a.wedding_id) w),
    'couple', jsonb_build_array(
      (select p.first_name from public.wedding_partners p where p.wedding_id = v_a.wedding_id and p.slot = 'A'),
      (select p.first_name from public.wedding_partners p where p.wedding_id = v_a.wedding_id and p.slot = 'B')),
    'date', (select w.closes_on - 30 from private.photo_window(v_a.wedding_id) w),
    'theme_id', (select w.theme_id from public.weddings w where w.id = v_a.wedding_id),
    'style', (select i.wedding_style from public.invite_settings i where i.wedding_id = v_a.wedding_id),
    'palette', (select i.wedding_palette from public.invite_settings i where i.wedding_id = v_a.wedding_id),
    'allow_videos', v_s.allow_videos,
    'max_photo_bytes', v_s.max_photo_mb::bigint * 1000000,
    'max_video_bytes', v_s.max_video_mb::bigint * 1000000,
    'max_guest_bytes', v_s.max_guest_mb::bigint * 1000000,
    'space_left', private.photo_space_left(v_a.wedding_id, v_u.id, v_a.trial, v_now),
    'me', v_me);
end;
$$;

-- Creates or renames the phone's uploader (AC3). At most 300 new phones an hour per IP (and 600 of one IP with no
-- file yet), 2,000 per wedding counting those with a file or seen in the last day.
-- Refusals: bad_name, notice_needed, busy.
create function public.photo_identify(
  p_token_hash bytea, p_ip_key bytea, p_device_hash bytea, p_name text, p_notice boolean,
  p_now timestamptz default null, p_via text default 'qr')
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_a record;
  v_u public.photo_uploaders;
  v_name text := private.photo_name(p_name);
begin
  perform private.photo_check_keys(p_ip_key, p_device_hash);
  if p_device_hash is null then
    raise exception 'invalid_key' using errcode = 'P0001';
  end if;
  select * into v_a from private.photo_resolve(p_via, p_token_hash, v_now);
  if not found then
    return private.photo_miss(p_ip_key);
  end if;
  if v_name is null then
    return jsonb_build_object('ok', false, 'reason', 'bad_name');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('photos:' || v_a.wedding_id::text, 0));
  select * into v_u from public.photo_uploaders
  where wedding_id = v_a.wedding_id and device_hash = p_device_hash and trial = v_a.trial;
  if v_u.notice_at is null and not coalesce(p_notice, false) then
    return jsonb_build_object('ok', false, 'reason', 'notice_needed');
  end if;
  if v_u.id is null then
    if (select count(*) from public.photo_uploaders u
          where u.wedding_id = v_a.wedding_id and u.device_hash is not null and u.trial = v_a.trial
            and (u.seen_at > v_now - interval '1 day'
              or exists (select 1 from public.photos p where p.uploader_id = u.id))) >= 2000
       or (p_ip_key is not null and (select count(*) from public.photo_uploaders u
             where u.wedding_id = v_a.wedding_id and u.ip_key = p_ip_key and u.created_at > v_now - interval '1 hour') >= 300)
       or (p_ip_key is not null and (select count(*) from public.photo_uploaders u
             where u.wedding_id = v_a.wedding_id and u.ip_key = p_ip_key
               and not exists (select 1 from public.photos p where p.uploader_id = u.id)) >= 600) then
      return jsonb_build_object('ok', false, 'reason', 'busy');
    end if;
    insert into public.photo_uploaders (wedding_id, device_hash, name, trial, notice_at, ip_key, created_at, seen_at)
    values (v_a.wedding_id, p_device_hash, v_name, v_a.trial, v_now, p_ip_key, v_now, v_now)
    returning * into v_u;
  else
    update public.photo_uploaders set name = v_name, notice_at = coalesce(notice_at, v_now), seen_at = v_now
    where id = v_u.id returning * into v_u;
  end if;
  return jsonb_build_object('ok', true, 'name', v_u.name, 'blocked', v_u.blocked_at is not null);
end;
$$;

-- p_file = {kind: photo|video, mime, bytes, fingerprint (64 hex)}.
-- Refusals: no_name, blocked, not_open, stopped, closed, not_media, videos_off, too_big (max_bytes), too_many,
-- no_space (space_left), unavailable, busy (too many reservations with nothing sent yet: 10 files per phone,
-- 600 files and 6 GB per IP). Success: action = send (open a session) | resume (session in `upload`) |
-- duplicate (already sent).
create function public.photo_upload_start(
  p_token_hash bytea, p_ip_key bytea, p_device_hash bytea, p_file jsonb,
  p_now timestamptz default null, p_via text default 'qr')
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_a record;
  v_s public.photo_settings;
  v_u public.photo_uploaders;
  v_p public.photos;
  v_kind text;
  v_mime text;
  v_bytes bigint;
  v_print text;
  v_max bigint;
  v_left bigint;
  v_state text;
  v_service public.photo_services;
  v_pick uuid;
  v_address uuid;
begin
  perform private.photo_check_keys(p_ip_key, p_device_hash);
  select * into v_a from private.photo_resolve(p_via, p_token_hash, v_now);
  if not found then
    return private.photo_miss(p_ip_key);
  end if;
  if coalesce(jsonb_typeof(p_file), '') <> 'object'
     or coalesce(p_file ->> 'kind', '') not in ('photo', 'video')
     or coalesce(p_file ->> 'mime', '') !~ '^(image|video)/[a-z0-9.+-]{1,60}$'
     or coalesce(p_file ->> 'fingerprint', '') !~ '^[0-9a-f]{64}$'
     or coalesce(jsonb_typeof(p_file -> 'bytes'), '') <> 'number'
     or coalesce(p_file ->> 'bytes', '') !~ '^[1-9][0-9]{0,11}$' then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'file:invalid';
  end if;
  v_kind := p_file ->> 'kind';
  v_mime := p_file ->> 'mime';
  v_bytes := (p_file ->> 'bytes')::bigint;
  v_print := p_file ->> 'fingerprint';

  perform pg_advisory_xact_lock(hashtextextended('photos:' || v_a.wedding_id::text, 0));
  select * into v_s from public.photo_settings where wedding_id = v_a.wedding_id;
  select * into v_u from public.photo_uploaders
  where wedding_id = v_a.wedding_id and device_hash = p_device_hash and trial = v_a.trial;
  if v_u.id is null or v_u.notice_at is null then
    return jsonb_build_object('ok', false, 'reason', 'no_name');
  end if;
  if v_u.blocked_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'blocked');
  end if;
  update public.photo_uploaders set seen_at = v_now where id = v_u.id;
  v_address := case when v_a.trial then v_s.trial_id else v_s.qr_id end;

  select * into v_p from public.photos
  where uploader_id = v_u.id and fingerprint = v_print and state <> 'deleting' for update;
  if v_p.id is not null and v_p.state <> 'uploading' then
    return jsonb_build_object('ok', true, 'action', 'duplicate', 'photo_id', v_p.id);
  end if;

  v_state := private.photo_state(v_a.wedding_id, v_a.trial, v_now);
  if v_state in ('not_open', 'stopped', 'closed') then
    return jsonb_build_object('ok', false, 'reason', v_state);
  end if;

  -- Same file, half sent: go on. Its size was accepted then (BR4: lowering a limit does not stop it).
  if v_p.id is not null and v_p.declared_bytes = v_bytes then
    select * into v_service from public.photo_services where id = v_p.service_id;
    if v_service.state <> 'off' and not private.photo_down(v_service.failed_code, v_service.failed_at, v_now) then
      if not private.photo_reserved(v_p.reserved_at, v_p.seen_at, v_p.received_at, v_now) then
        if not private.photo_refit(v_p, v_now) then
          return jsonb_build_object('ok', false, 'reason', 'no_space',
            'space_left', private.photo_space_left(v_a.wedding_id, v_u.id, v_a.trial, v_now, v_p.id));
        end if;
        v_p.reserved_at := v_now;
      end if;
      update public.photos set reserved_at = v_p.reserved_at, seen_at = v_now, address_id = v_address
      where id = v_p.id;
      return jsonb_build_object('ok', true,
        'action', case when v_p.upload_ref is null then 'send' else 'resume' end,
        'photo_id', v_p.id, 'service', private.photo_service_ref(v_p.service_id),
        'upload', case when v_p.upload_ref is not null then jsonb_build_object(
          'ref', v_p.remote_ref, 'upload_ref', v_p.upload_ref, 'bytes', v_p.declared_bytes, 'way', v_p.upload_way) end);
    end if;
  end if;
  -- The half sent one cannot go on (its service is gone, or the file changed): it starts again.
  if v_p.id is not null then
    perform private.photo_to_trash(v_p);
    delete from public.photos where id = v_p.id;
  end if;

  if v_kind = 'video' and not v_s.allow_videos then
    return jsonb_build_object('ok', false, 'reason', 'videos_off');
  end if;
  -- only what the content check at the end accepts
  if split_part(v_mime, '/', 1) <> (case v_kind when 'photo' then 'image' else 'video' end)
     or v_mime not in ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif',
                       'video/mp4', 'video/quicktime', 'video/3gpp') then
    return jsonb_build_object('ok', false, 'reason', 'not_media');
  end if;
  v_max := case v_kind when 'photo' then v_s.max_photo_mb else v_s.max_video_mb end::bigint * 1000000;
  if v_bytes > v_max then
    return jsonb_build_object('ok', false, 'reason', 'too_big', 'max_bytes', v_max);
  end if;
  if (select count(*) from public.photos p where p.uploader_id = v_u.id and p.state <> 'deleting'
        and (p.state <> 'uploading'
          or private.photo_reserved(p.reserved_at, p.seen_at, p.received_at, v_now))) >= 300 then
    return jsonb_build_object('ok', false, 'reason', 'too_many');
  end if;
  v_left := private.photo_space_left(v_a.wedding_id, v_u.id, v_a.trial, v_now);
  if v_bytes > v_left then
    -- the collection is full, not the guest's share: deleting their own photos is not asked
    if private.photo_full(v_a.wedding_id, v_a.trial, v_now)
       and v_bytes <= private.photo_space_left(v_a.wedding_id, v_u.id, v_a.trial, v_now, null, false) then
      return jsonb_build_object('ok', false, 'reason', 'unavailable');
    end if;
    return jsonb_build_object('ok', false, 'reason', 'no_space', 'space_left', v_left);
  end if;
  v_pick := private.photo_pick(v_a.wedding_id, v_bytes, v_now);
  if v_pick is null then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;
  if (select count(*) from public.photos p where p.uploader_id = v_u.id and p.state = 'uploading'
        and p.received_at is null and private.photo_reserved(p.reserved_at, p.seen_at, null, v_now)) >= 10
     or (p_ip_key is not null and not private.photo_has_sent(p_device_hash)
         and (select count(*) >= 600 or coalesce(sum(p.declared_bytes), 0) + v_bytes > 6000000000
           from public.photos p where p.wedding_id = v_a.wedding_id and p.ip_key = p_ip_key and p.state = 'uploading'
             and p.received_at is null and private.photo_reserved(p.reserved_at, p.seen_at, null, v_now))) then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;
  insert into public.photos (wedding_id, uploader_id, service_id, trial, kind, mime, declared_bytes, fingerprint,
    upload_way, reserved_at, seen_at, created_at, ip_key, address_id)
  select v_a.wedding_id, v_u.id, s.id, v_a.trial, v_kind, v_mime, v_bytes, v_print, s.upload_way, v_now, v_now, v_now,
    p_ip_key, v_address
  from public.photo_services s where s.id = v_pick
  returning * into v_p;
  return jsonb_build_object('ok', true, 'action', 'send', 'photo_id', v_p.id,
    'service', private.photo_service_ref(v_pick), 'upload', null);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The life of one upload (tied to the phone)
-- ---------------------------------------------------------------------------------------------

-- The session opened on the service. Opening again (expired session) sends the old object to the trash.
create function public.photo_upload_opened(
  p_id uuid, p_device_hash bytea, p_ref text, p_upload_ref text, p_way text, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_p public.photos := private.photo_own(p_id, p_device_hash);
begin
  if v_p.id is null or v_p.state <> 'uploading' then
    return jsonb_build_object('ok', false);
  end if;
  if p_ref is null or p_upload_ref is null or coalesce(p_way, '') not in ('direct', 'relay') then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'upload:invalid';
  end if;
  if v_p.remote_ref is not null and v_p.remote_ref <> p_ref then
    insert into private.photo_trash (wedding_id, service_id, ref, upload_ref, bytes)
    values (v_p.wedding_id, v_p.service_id, v_p.remote_ref, v_p.upload_ref,
      case when v_p.received_at is not null then v_p.declared_bytes else 0 end);
  end if;
  update public.photos set remote_ref = p_ref, upload_ref = p_upload_ref, upload_way = p_way,
    seen_at = coalesce(p_now, now()) where id = v_p.id;
  return jsonb_build_object('ok', true);
end;
$$;

create function public.photo_upload_read(p_id uuid, p_device_hash bytea, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_p public.photos := private.photo_own(p_id, p_device_hash);
begin
  if v_p.id is null then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true,
    -- the QR or trial it started with is still the one, and switched on or not expired
    'linked', exists (select 1 from public.photo_settings s where s.wedding_id = v_p.wedding_id
      and case when v_p.trial then s.trial_id = v_p.address_id and s.trial_until > coalesce(p_now, now())
               else s.enabled and s.qr_id = v_p.address_id end),
    'photo_id', v_p.id, 'state', v_p.state, 'kind', v_p.kind, 'mime', v_p.mime,
    'trial', v_p.trial, 'blocked', (select u.blocked_at is not null from public.photo_uploaders u where u.id = v_p.uploader_id),
    'service', private.photo_service_ref(v_p.service_id),
    'upload', jsonb_build_object('ref', v_p.remote_ref, 'upload_ref', v_p.upload_ref, 'bytes', v_p.declared_bytes,
      'way', v_p.upload_way),
    'preview', v_p.s_ref is not null, 'large', v_p.m_ref is not null);
end;
$$;

-- "The phone is still here" (and, with p_relay, this file goes through our server from now on; with p_received,
-- the service already holds some of its bytes). Takes a lapsed
-- reservation again. Three files falling back in a day mark the service "Da ricontrollare" (check_code D5-CORS).
-- Refusals: blocked, no_space.
create function public.photo_upload_seen(
  p_id uuid, p_device_hash bytea, p_relay boolean default false, p_now timestamptz default null,
  p_received boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_p public.photos := private.photo_own(p_id, p_device_hash);
  v_service public.photo_services;
begin
  if v_p.id is null or v_p.state <> 'uploading' then
    return jsonb_build_object('ok', false);
  end if;
  if (select u.blocked_at is not null from public.photo_uploaders u where u.id = v_p.uploader_id) then
    return jsonb_build_object('ok', false, 'reason', 'blocked');
  end if;
  if not private.photo_reserved(v_p.reserved_at, v_p.seen_at, v_p.received_at, v_now) then
    if not private.photo_refit(v_p, v_now) then
      return jsonb_build_object('ok', false, 'reason', 'no_space');
    end if;
    v_p.reserved_at := v_now;
  end if;
  if coalesce(p_relay, false) and v_p.upload_way = 'direct' then
    select * into v_service from public.photo_services where id = v_p.service_id;
    if v_service.kind = 'drive' then
      v_p.upload_way := 'relay';
    end if;
  end if;
  update public.photos set seen_at = v_now, reserved_at = v_p.reserved_at, upload_way = v_p.upload_way,
    received_at = case when coalesce(p_received, false) then coalesce(received_at, v_now) else received_at end
  where id = v_p.id;
  if v_service.kind = 'drive' and v_service.upload_way = 'direct'
     and (select count(*) from public.photos p where p.service_id = v_service.id and p.upload_way = 'relay'
            and p.created_at > v_now - interval '24 hours') >= 3 then
    perform set_config('r2y.photo_quiet', 'on', true);
    update public.photo_services set check_code = 'D5-CORS' where id = v_service.id;
    perform set_config('r2y.photo_quiet', 'off', true);
  end if;
  return jsonb_build_object('ok', true, 'way', v_p.upload_way);
end;
$$;

-- The service failed halfway: what is there goes to the trash and the file starts again on the next one, previews
-- included. No next one: the row goes, reason none_left.
create function public.photo_upload_moved(
  p_id uuid, p_device_hash bytea, p_error text, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_p public.photos := private.photo_own(p_id, p_device_hash);
  v_pick uuid;
begin
  if v_p.id is null or v_p.state <> 'uploading' then
    return jsonb_build_object('ok', false);
  end if;
  if coalesce(p_error, '') !~ '^[A-Za-z0-9_-]{1,40}$' then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'error:invalid';
  end if;
  v_pick := private.photo_pick(v_p.wedding_id, v_p.declared_bytes, v_now,
    (select private.photo_service_order(s.kind) from public.photo_services s where s.id = v_p.service_id));
  perform private.photo_to_trash(v_p);
  if v_pick is null then
    delete from public.photos where id = v_p.id;
    return jsonb_build_object('ok', false, 'reason', 'none_left');
  end if;
  update public.photos set service_id = v_pick,
    upload_way = (select s.upload_way from public.photo_services s where s.id = v_pick),
    remote_ref = null, upload_ref = null, s_ref = null, s_version = null, s_bytes = null,
    m_ref = null, m_version = null, m_bytes = null, last_error = p_error, reserved_at = v_now, seen_at = v_now,
    received_at = null, s_tries = 0, m_tries = 0
  where id = v_p.id;
  return jsonb_build_object('ok', true, 'action', 'send', 'photo_id', v_p.id,
    'service', private.photo_service_ref(v_pick));
end;
$$;

-- The server read the service: p_bytes and p_mime are what really arrived (p_mime null = not a photo or video).
-- Refusals leave the row "deleting" (the server removes the object, then photo_deleted) and answer the same when
-- repeated: size, not_media, videos_off, too_big, no_space, blocked.
create function public.photo_upload_finished(
  p_id uuid, p_device_hash bytea, p_bytes bigint, p_mime text, p_version text default null,
  p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_p public.photos := private.photo_own(p_id, p_device_hash);
  v_s public.photo_settings;
  v_kind text;
  v_refusal text;
begin
  if v_p.id is null then
    return jsonb_build_object('ok', false);
  end if;
  if v_p.state <> 'uploading' then
    if v_p.state = 'deleting' then
      return jsonb_build_object('ok', false, 'reason', v_p.last_error);
    end if;
    return jsonb_build_object('ok', true, 'photo_id', v_p.id);
  end if;
  if v_p.remote_ref is null then
    return jsonb_build_object('ok', false);
  end if;
  select * into v_s from public.photo_settings where wedding_id = v_p.wedding_id;
  v_kind := case split_part(p_mime, '/', 1) when 'image' then 'photo' when 'video' then 'video' end;
  v_refusal := case
    when (select u.blocked_at is not null from public.photo_uploaders u where u.id = v_p.uploader_id) then 'blocked'
    when p_bytes is distinct from v_p.declared_bytes then 'size'
    when v_kind is null or p_mime !~ '^(image|video)/[a-z0-9.+-]{1,60}$' or p_mime = 'image/svg+xml' then 'not_media'
    -- the content decides the kind: if it is not the declared one, that kind's rules apply now
    when v_kind <> v_p.kind and v_kind = 'video' and not v_s.allow_videos then 'videos_off'
    when v_kind <> v_p.kind
      and p_bytes > case v_kind when 'photo' then v_s.max_photo_mb else v_s.max_video_mb end::bigint * 1000000
      then 'too_big'
    when not private.photo_reserved(v_p.reserved_at, v_p.seen_at, v_p.received_at, v_now)
      and not private.photo_refit(v_p, v_now)
      then 'no_space'
  end;
  if v_refusal is not null then
    update public.photos set state = 'deleting', last_error = v_refusal, remote_version = p_version, tried_at = null,
      received_at = case when p_bytes > 0 then coalesce(received_at, v_now) else received_at end
    where id = v_p.id;
    return jsonb_build_object('ok', false, 'reason', v_refusal);
  end if;
  update public.photos set state = 'ready', kind = v_kind, mime = p_mime, real_bytes = p_bytes,
    remote_version = p_version, upload_ref = null, last_error = null, seen_at = v_now, finished_at = v_now
  where id = v_p.id;
  return jsonb_build_object('ok', true, 'photo_id', v_p.id);
end;
$$;

-- One preview stored (p_size s|m) and what the phone measured. A replaced one goes to the trash; the preview of a
-- finished file is never replaced.
create function public.photo_upload_previews(
  p_id uuid, p_device_hash bytea, p_size text, p_ref text, p_version text, p_bytes integer,
  p_width integer default null, p_height integer default null, p_duration_ms integer default null,
  p_codec text default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_p public.photos := private.photo_own(p_id, p_device_hash);
  v_old text;
begin
  if v_p.id is null or v_p.state = 'deleting' then
    return jsonb_build_object('ok', false);
  end if;
  if coalesce(p_size, '') not in ('s', 'm') or p_ref is null or p_bytes is null or p_bytes not between 1 and 1000000 then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'preview:invalid';
  end if;
  v_old := case p_size when 's' then v_p.s_ref else v_p.m_ref end;
  if v_old is not null and v_old <> p_ref then
    if v_p.state <> 'uploading' then
      return jsonb_build_object('ok', false);
    end if;
    insert into private.photo_trash (wedding_id, service_id, ref, version, bytes)
    values (v_p.wedding_id, v_p.service_id, v_old, case p_size when 's' then v_p.s_version else v_p.m_version end,
      coalesce(case p_size when 's' then v_p.s_bytes else v_p.m_bytes end, 0));
  end if;
  update public.photos set
    s_ref = case when p_size = 's' then p_ref else s_ref end,
    s_version = case when p_size = 's' then p_version else s_version end,
    s_bytes = case when p_size = 's' then p_bytes else s_bytes end,
    m_ref = case when p_size = 'm' then p_ref else m_ref end,
    m_version = case when p_size = 'm' then p_version else m_version end,
    m_bytes = case when p_size = 'm' then p_bytes else m_bytes end,
    width = coalesce(p_width, width), height = coalesce(p_height, height),
    duration_ms = coalesce(p_duration_ms, duration_ms), codec = coalesce(p_codec, codec)
  where id = v_p.id;
  return jsonb_build_object('ok', true);
end;
$$;

-- The guest deletes (or cancels) a file of this phone. Repeating it is not an error; once removed: {ok:false}.
create function public.photo_delete_own(p_id uuid, p_device_hash bytea)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_p public.photos := private.photo_own(p_id, p_device_hash);
begin
  if v_p.id is null then
    return jsonb_build_object('ok', false);
  end if;
  update public.photos set state = 'deleting', tried_at = null where id = v_p.id and state <> 'deleting';
  select * into v_p from public.photos where id = p_id;
  return jsonb_build_object('ok', true, 'object', private.photo_object(v_p));
end;
$$;

-- What the media routes need. No phone check: the server has verified a signed ticket for this one file.
create function public.photo_file_read(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce((
    select jsonb_build_object('ok', true, 'id', p.id, 'wedding_id', p.wedding_id, 'state', p.state, 'trial', p.trial,
      'kind', p.kind, 'mime', p.mime, 'bytes', coalesce(p.real_bytes, p.declared_bytes), 'seq', p.seq,
      'created_at', p.created_at, 'name', u.name, 'service', private.photo_service_ref(p.service_id),
      'ref', p.remote_ref, 'version', p.remote_version,
      's_ref', p.s_ref, 's_version', p.s_version, 's_bytes', p.s_bytes,
      'm_ref', p.m_ref, 'm_version', p.m_version, 'm_bytes', p.m_bytes)
    from public.photos p join public.photo_uploaders u on u.id = p.uploader_id
    where p.id = p_id), jsonb_build_object('ok', false));
$$;

-- The service confirmed: the rows "deleting" (and the trash entries) go. Returns how many rows went.
create function public.photo_deleted(p_ids uuid[], p_trash_ids bigint[] default '{}')
returns integer
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_n integer;
begin
  -- What the last check counted comes back at once.
  perform set_config('r2y.photo_quiet', 'on', true);
  update public.photo_services s set space_used = greatest(0, s.space_used - x.bytes)
  from (
    select p.service_id, sum(coalesce(p.real_bytes, 0) + coalesce(p.s_bytes, 0) + coalesce(p.m_bytes, 0))::bigint as bytes
    from public.photos p join public.photo_services t on t.id = p.service_id
    where p.id = any (p_ids) and p.state = 'deleting' and p.finished_at <= t.space_checked_at
    group by p.service_id
  ) x
  where s.id = x.service_id and s.space_used is not null;
  update public.photo_services s set space_used = greatest(0, s.space_used - x.bytes)
  from (
    select t.service_id, sum(t.bytes)::bigint as bytes
    from private.photo_trash t join public.photo_services v on v.id = t.service_id
    where t.id = any (p_trash_ids) and t.finished_at <= v.space_checked_at
    group by t.service_id
  ) x
  where s.id = x.service_id and s.space_used is not null;
  perform set_config('r2y.photo_quiet', 'off', true);
  delete from public.photos where id = any (p_ids) and state = 'deleting';
  get diagnostics v_n = row_count;
  delete from private.photo_trash where id = any (p_trash_ids);
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The services
-- ---------------------------------------------------------------------------------------------

-- A partner of `p_actor` with guests/write, or 42501.
create function private.photo_actor_wedding(p_actor uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid;
begin
  select m.wedding_id into v_w from public.memberships m
  join private.role_permissions rp on rp.role = m.role and rp.area = 'guests' and rp.action = 'write'
  where m.user_id = p_actor order by m.created_at, m.wedding_id limit 1;
  if v_w is null then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  return v_w;
end;
$$;

-- By id (media, uploads, job) or, for a partner's action, by actor and kind: the row in use, else the one waiting.
-- The boxes come back (base64) only when asked; a pending one older than an hour is as if absent. null = nothing.
create function public.photo_service_read(
  p_id uuid default null, p_actor uuid default null, p_kind text default null, p_with_secret boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid;
  v_row public.photo_services;
begin
  if p_actor is not null then
    v_w := private.photo_actor_wedding(p_actor);
  elsif p_id is null then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'id:required';
  end if;
  select * into v_row from public.photo_services s
  where (v_w is null or s.wedding_id = v_w)
    and (case when p_id is not null then s.id = p_id else s.kind = p_kind and (s.state <> 'off' or s.pending_box is not null) end)
  order by (s.state <> 'off') desc
  limit 1;
  if not found then
    return null;
  end if;
  return jsonb_build_object('id', v_row.id, 'wedding_id', v_row.wedding_id, 'kind', v_row.kind, 'state', v_row.state,
      'config', v_row.config, 'way', v_row.upload_way, 'version', v_row.version, 'failed_code', v_row.failed_code,
      'checked_at', v_row.checked_at, 'check_code', v_row.check_code, 'space_limit', v_row.space_limit,
      'space_used', v_row.space_used,
      'pending', coalesce(v_row.pending_at > now() - interval '1 hour', false))
    || case when coalesce(p_with_secret, false) then jsonb_build_object(
         'secret_box', encode(v_row.secret_box, 'base64'),
         'pending_box', case when v_row.pending_at > now() - interval '1 hour' then encode(v_row.pending_box, 'base64') end)
       else '{}'::jsonb end;
end;
$$;

-- The server acting for a partner. p_action:
--   pending  p_box: credentials waiting for the check (1 hour). What is in use stays in use.
--   check    p_fields {check_code}: the check failed; only the code is kept.
--   activate p_fields {account_key (64 hex), config, way, space_limit, space_used}, p_box = the secret to keep
--            (null = keep the one of that account). The same account takes back its row and its files; another
--            account of the same kind is disconnected.
create function public.photo_service_save(
  p_actor uuid, p_kind text, p_action text, p_fields jsonb default '{}'::jsonb, p_box bytea default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.photo_actor_wedding(p_actor);
  v_prev text := coalesce(current_setting('request.jwt.claim.sub', true), '');
  v_row public.photo_services;
  v_key bytea;
  v_fields jsonb := coalesce(p_fields, '{}'::jsonb);
begin
  if p_kind is null or p_kind not in ('drive', 'b2', 'r2') then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'kind:unknown';
  end if;
  perform set_config('request.jwt.claim.sub', p_actor::text, true);
  perform pg_advisory_xact_lock(hashtextextended('photos:' || v_w::text, 0));

  if p_action = 'pending' then
    if p_box is null then
      raise exception 'invalid_field' using errcode = 'P0001', detail = 'box:required';
    end if;
    perform set_config('r2y.photo_quiet', 'on', true);
    update public.photo_services set pending_box = null, pending_at = null
    where wedding_id = v_w and kind = p_kind and pending_box is not null;
    select * into v_row from public.photo_services where wedding_id = v_w and kind = p_kind and state <> 'off';
    if v_row.id is null then
      select * into v_row from public.photo_services where wedding_id = v_w and kind = p_kind and account_key is null;
    end if;
    if v_row.id is null then
      insert into public.photo_services (wedding_id, kind, pending_box, pending_at)
      values (v_w, p_kind, p_box, now()) returning * into v_row;
    else
      update public.photo_services set pending_box = p_box, pending_at = now(), check_code = null
      where id = v_row.id returning * into v_row;
    end if;
    perform set_config('r2y.photo_quiet', 'off', true);

  elsif p_action = 'check' then
    select * into v_row from public.photo_services
    where wedding_id = v_w and kind = p_kind and (state <> 'off' or account_key is null)
    order by (pending_box is not null) desc, (state <> 'off') desc limit 1;
    if v_row.id is null then
      raise exception 'not_found' using errcode = 'P0001';
    end if;
    perform set_config('r2y.photo_quiet', 'on', true);
    update public.photo_services set check_code = v_fields ->> 'check_code' where id = v_row.id returning * into v_row;
    perform set_config('r2y.photo_quiet', 'off', true);

  elsif p_action = 'activate' then
    if coalesce(v_fields ->> 'account_key', '') !~ '^[0-9a-f]{64}$' or coalesce(v_fields ->> 'way', '') not in ('direct', 'relay') then
      raise exception 'invalid_field' using errcode = 'P0001', detail = 'fields:invalid';
    end if;
    v_key := decode(v_fields ->> 'account_key', 'hex');
    select * into v_row from public.photo_services where wedding_id = v_w and kind = p_kind and account_key = v_key;
    if v_row.id is null then
      select * into v_row from public.photo_services where wedding_id = v_w and kind = p_kind and account_key is null;
    end if;
    if p_box is null and (v_row.id is null or v_row.secret_box is null) then
      raise exception 'invalid_field' using errcode = 'P0001', detail = 'box:required';
    end if;
    -- another account while files are in this one: they would disappear from the app. "Scollega" first.
    if exists (select 1 from public.photo_services s where s.wedding_id = v_w and s.kind = p_kind and s.state <> 'off'
        and s.account_key is distinct from v_key and exists (select 1 from public.photos p
          where p.service_id = s.id and p.state in ('ready', 'hidden', 'reported'))) then
      raise exception 'other_account' using errcode = 'P0001';
    end if;
    -- another account of this kind goes off first (one in use per kind); waiting boxes are dropped
    update public.photo_services set state = 'off', secret_box = null, failed_code = null, failed_at = null
    where wedding_id = v_w and kind = p_kind and state <> 'off' and id is distinct from v_row.id;
    perform set_config('r2y.photo_quiet', 'on', true);
    update public.photo_services set pending_box = null, pending_at = null
    where wedding_id = v_w and kind = p_kind and pending_box is not null;
    perform set_config('r2y.photo_quiet', 'off', true);
    if v_row.id is null then
      insert into public.photo_services (wedding_id, kind) values (v_w, p_kind) returning * into v_row;
    end if;
    update public.photo_services set state = 'on', account_key = v_key,
      config = coalesce(v_fields -> 'config', '{}'::jsonb), secret_box = coalesce(p_box, secret_box),
      upload_way = v_fields ->> 'way', checked_at = now(), check_code = null, failed_code = null, failed_at = null,
      space_limit = (v_fields ->> 'space_limit')::bigint, space_used = (v_fields ->> 'space_used')::bigint,
      space_checked_at = case when v_fields ->> 'space_used' is not null then now() end
    where id = v_row.id returning * into v_row;
    -- the placeholder of a first connection is not needed any more
    delete from public.photo_services where wedding_id = v_w and kind = p_kind and account_key is null;
    perform private.photo_event(v_w, 'service_connected', 1, p_kind);

  else
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'action:unknown';
  end if;

  perform set_config('request.jwt.claim.sub', v_prev, true);
  return jsonb_build_object('id', v_row.id, 'version', v_row.version);
end;
$$;

-- A service that refused (code) or answered again (null). Only if still the version used; version does not move.
create function public.photo_service_report(p_id uuid, p_version integer, p_code text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_n integer;
begin
  if p_code is not null and p_code !~ '^[A-Z0-9-]{1,40}$' then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'code:invalid';
  end if;
  perform set_config('r2y.photo_quiet', 'on', true);
  update public.photo_services set failed_code = p_code, failed_at = case when p_code is not null then now() end
  -- A silence never replaces a refusal (it would expire); a silence seen again after 10 minutes starts anew.
  where id = p_id and version = p_version
    and (p_code is null or failed_code is null or failed_code ~ '-(RETE|TEMPO|5[0-9]{2})$'
      or p_code !~ '-(RETE|TEMPO|5[0-9]{2})$')
    and (failed_code is distinct from p_code
      or (p_code is not null and not private.photo_down(failed_code, failed_at, now())));
  get diagnostics v_n = row_count;
  perform set_config('r2y.photo_quiet', 'off', true);
  return v_n = 1;
end;
$$;

create function public.photo_service_space(p_id uuid, p_limit bigint, p_used bigint)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  perform set_config('r2y.photo_quiet', 'on', true);
  update public.photo_services set space_limit = p_limit, space_used = p_used, space_checked_at = now()
  where id = p_id and p_used is not null;
  perform set_config('r2y.photo_quiet', 'off', true);
end;
$$;

-- Counts bytes BEFORE they are sent. false = over the budget, nothing counted.
create function public.photo_traffic_take(p_purpose text, p_bytes bigint, p_now timestamptz default null)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_day date := (coalesce(p_now, now()) at time zone 'Europe/Rome')::date;
begin
  if coalesce(p_purpose, '') not in ('relay', 'guest', 'preview', 'original', 'watch')
     or p_bytes is null or p_bytes < 0 then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'traffic:invalid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('photo-traffic', 0));
  if not private.photo_traffic_fits(p_purpose, p_bytes, v_now) then
    return false;
  end if;
  insert into private.photo_traffic as t (day, purpose, bytes) values (v_day, p_purpose, p_bytes)
  on conflict (day, purpose) do update set bytes = t.bytes + excluded.bytes;
  return true;
end;
$$;

-- The daily job, and (with p_wedding_id) the batches of a couple's deletion. Housekeeping first: uploads silent for
-- a day, phones without files not seen for a day, pending boxes older than an hour, IP keys older than a day, old
-- counts. Then up to p_limit files
-- and p_limit trash entries to remove from services still connected (confirm with photo_deleted).
create function public.photo_sweep(p_limit integer, p_now timestamptz default null, p_wedding_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_limit integer := least(greatest(coalesce(p_limit, 0), 0), 500);
  v_p public.photos;
  v_deleting jsonb;
  v_trash jsonb;
begin
  for v_p in
    select * from public.photos p where p.state = 'uploading' and p.seen_at < v_now - interval '24 hours'
    limit 500 for update skip locked
  loop
    perform private.photo_to_trash(v_p);
    delete from public.photos where id = v_p.id;
  end loop;
  -- nothing was ever sent: the row can go now
  delete from public.photos where state = 'deleting' and remote_ref is null and s_ref is null and m_ref is null
    and (p_wedding_id is null or wedding_id = p_wedding_id);
  perform set_config('r2y.photo_quiet', 'on', true);
  update public.photo_services set pending_box = null, pending_at = null where pending_at < v_now - interval '1 hour';
  perform set_config('r2y.photo_quiet', 'off', true);
  delete from public.photo_uploaders u
  where u.device_hash is not null and u.blocked_at is null and u.seen_at < v_now - interval '1 day'
    and not exists (select 1 from public.photos p where p.uploader_id = u.id);
  update public.photo_uploaders set ip_key = null where ip_key is not null and created_at < v_now - interval '1 day';
  update public.photos set ip_key = null where ip_key is not null and created_at < v_now - interval '1 day';
  delete from private.photo_hits
  where slot < v_now - interval '31 days' or (what <> 'bytes' and slot <= v_now - interval '24 hours');
  delete from private.photo_traffic where day < (v_now at time zone 'Europe/Rome')::date - 40;

  with batch as (
    select p.id from public.photos p join public.photo_services s on s.id = p.service_id
    where p.state = 'deleting' and s.state <> 'off' and (p_wedding_id is null or p.wedding_id = p_wedding_id)
    order by p.tried_at nulls first, p.created_at, p.id
    limit v_limit
  ), taken as (
    update public.photos p set tried_at = v_now from batch where p.id = batch.id returning p.*
  )
  select coalesce(jsonb_agg(private.photo_object(t::public.photos)), '[]'::jsonb) into v_deleting from taken t;

  with batch as (
    select t.id from private.photo_trash t join public.photo_services s on s.id = t.service_id
    where s.state <> 'off' and (p_wedding_id is null or t.wedding_id = p_wedding_id)
    order by t.tried_at nulls first, t.id
    limit v_limit
  ), taken as (
    update private.photo_trash t set tried_at = v_now from batch where t.id = batch.id returning t.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'service', private.photo_service_ref(t.service_id),
    'ref', t.ref, 'version', t.version, 'upload_ref', t.upload_ref)), '[]'::jsonb) into v_trash from taken t;

  return jsonb_build_object('deleting', v_deleting, 'trash', v_trash,
    'services', coalesce((select jsonb_agg(private.photo_service_ref(s.id) order by s.created_at)
      from public.photo_services s
      where s.state <> 'off' and (p_wedding_id is null or s.wedding_id = p_wedding_id)), '[]'::jsonb),
    'left', (select count(*) from public.photos p join public.photo_services s on s.id = p.service_id
      where p.state = 'deleting' and s.state <> 'off' and (p_wedding_id is null or p.wedding_id = p_wedding_id)),
    'trash_left', (select count(*) from private.photo_trash t join public.photo_services s on s.id = t.service_id
      where s.state <> 'off' and (p_wedding_id is null or t.wedding_id = p_wedding_id)));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- EXECUTE: nobody but service_role.
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.photo_check_keys(bytea, bytea),
  private.photo_resolve(text, bytea, timestamptz),
  private.photo_miss(bytea),
  private.photo_state(uuid, boolean, timestamptz),
  private.photo_service_ref(uuid),
  private.photo_object(public.photos),
  private.photo_to_trash(public.photos),
  private.photo_own(uuid, bytea),
  private.photo_refit(public.photos, timestamptz),
  private.photo_actor_wedding(uuid),
  private.photo_has_sent(bytea),
  private.photo_hit_sum(bytea, text, timestamptz),
  private.photo_hit_add(bytea, text, timestamptz, bigint),
  public.photo_hit(text, bytea, bytea, timestamptz),
  public.photo_guest_take(uuid, text, bigint, timestamptz),
  public.photo_service_trouble(uuid, bytea, boolean, timestamptz),
  public.photo_gate(bytea, bytea, timestamptz, text),
  public.photo_page(bytea, bytea, bytea, timestamptz, text),
  public.photo_identify(bytea, bytea, bytea, text, boolean, timestamptz, text),
  public.photo_upload_start(bytea, bytea, bytea, jsonb, timestamptz, text),
  public.photo_upload_opened(uuid, bytea, text, text, text, timestamptz),
  public.photo_upload_read(uuid, bytea, timestamptz),
  public.photo_upload_seen(uuid, bytea, boolean, timestamptz, boolean),
  public.photo_upload_moved(uuid, bytea, text, timestamptz),
  public.photo_upload_finished(uuid, bytea, bigint, text, text, timestamptz),
  public.photo_upload_previews(uuid, bytea, text, text, text, integer, integer, integer, integer, text),
  public.photo_delete_own(uuid, bytea),
  public.photo_file_read(uuid),
  public.photo_deleted(uuid[], bigint[]),
  public.photo_service_read(uuid, uuid, text, boolean),
  public.photo_service_save(uuid, text, text, jsonb, bytea),
  public.photo_service_report(uuid, integer, text),
  public.photo_service_space(uuid, bigint, bigint),
  public.photo_traffic_take(text, bigint, timestamptz),
  public.photo_sweep(integer, timestamptz, uuid)
from public, anon, authenticated, service_role;

grant execute on function
  public.photo_hit(text, bytea, bytea, timestamptz),
  public.photo_guest_take(uuid, text, bigint, timestamptz),
  public.photo_service_trouble(uuid, bytea, boolean, timestamptz),
  public.photo_gate(bytea, bytea, timestamptz, text),
  public.photo_page(bytea, bytea, bytea, timestamptz, text),
  public.photo_identify(bytea, bytea, bytea, text, boolean, timestamptz, text),
  public.photo_upload_start(bytea, bytea, bytea, jsonb, timestamptz, text),
  public.photo_upload_opened(uuid, bytea, text, text, text, timestamptz),
  public.photo_upload_read(uuid, bytea, timestamptz),
  public.photo_upload_seen(uuid, bytea, boolean, timestamptz, boolean),
  public.photo_upload_moved(uuid, bytea, text, timestamptz),
  public.photo_upload_finished(uuid, bytea, bigint, text, text, timestamptz),
  public.photo_upload_previews(uuid, bytea, text, text, text, integer, integer, integer, integer, text),
  public.photo_delete_own(uuid, bytea),
  public.photo_file_read(uuid),
  public.photo_deleted(uuid[], bigint[]),
  public.photo_service_read(uuid, uuid, text, boolean),
  public.photo_service_save(uuid, text, text, jsonb, bytea),
  public.photo_service_report(uuid, integer, text),
  public.photo_service_space(uuid, bigint, bigint),
  public.photo_traffic_take(text, bigint, timestamptz),
  public.photo_sweep(integer, timestamptz, uuid)
to service_role;
