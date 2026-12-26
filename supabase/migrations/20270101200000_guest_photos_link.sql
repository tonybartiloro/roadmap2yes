-- FEAT-2026-035 / G4 - Guest photos, release 2: the personal link (AC12, BR7, BR8) and Backblaze's watching ceiling.
-- ADDITIVE ONLY. Needs 20270101100000. Every statement can be run again.
--
-- Rules (read before touching):
--   * A token of `rsvp_links` is an address of the photos only while the feature is on, the link works
--     (`private.rsvp_resolve`) and one of its people said yes. It goes through `private.photo_resolve`, so every
--     function of the server takes it. It never opens a trial.
--   * A person's files are a phone's only while all three hold: this phone chose that person, the link still covers
--     them, the yes is still there (`private.photo_people_mine`). Files, space and number of files are the person's.
--   * A rewritten function keeps its signature and, for a QR or trial address, behaves as before.
--   * photo_own and photo_mine have no clock of their own: they use now().

-- ---------------------------------------------------------------------------------------------
-- The link and its people
-- ---------------------------------------------------------------------------------------------

-- Who can be chosen on a link: the live people it covers (rsvp_cover: not revoked, not expired) with a yes.
create or replace function private.photo_link_people(p_link uuid, p_now timestamptz)
returns table (guest_id uuid, first_name text, created_at timestamptz)
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select g.id, g.first_name, g.created_at
  from public.rsvp_links l
  cross join lateral private.rsvp_cover(l.wedding_id, l.id, p_now) c
  join public.guests g on g.id = c.guest_id and g.wedding_id = l.wedding_id
  join public.rsvp_responses r on r.id = g.id and r.wedding_id = g.wedding_id and r.status = 'yes'
  where l.id = p_link;
$$;

-- The link behind a hash, only if it opens the photos now.
create or replace function private.photo_link(p_token_hash bytea, p_now timestamptz)
returns table (link_id uuid, wedding_id uuid)
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select l.link_id, l.wedding_id
  from private.rsvp_resolve(p_token_hash, p_now) l
  join public.photo_settings s on s.wedding_id = l.wedding_id and s.enabled
  where exists (select 1 from private.photo_link_people(l.link_id, p_now));
$$;

-- The uploader rows of people of the list that are "me" on this phone now.
create or replace function private.photo_people_mine(p_device_hash bytea, p_now timestamptz)
returns setof uuid
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select u.id
  from private.photo_phones h
  join public.photo_uploaders u on u.id = h.uploader_id
  where h.device_hash = p_device_hash
    and exists (select 1 from private.photo_link_people(h.link_id, p_now) x where x.guest_id = u.guest_id);
$$;

-- As whom this phone uploads on this address: the person chosen on the link (p_link), else the typed name. For a
-- person, `name` and `notice_at` of the answer are the first name and this phone's "Ho capito". null id = nobody.
create or replace function private.photo_who(
  p_wedding uuid, p_device_hash bytea, p_link uuid, p_trial boolean, p_now timestamptz)
returns public.photo_uploaders
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
declare
  v_u public.photo_uploaders;
  v_name text;
  v_notice timestamptz;
begin
  if p_link is null then
    select * into v_u from public.photo_uploaders
    where wedding_id = p_wedding and device_hash = p_device_hash and trial = p_trial;
    return v_u;
  end if;
  select u.id, x.first_name, h.notice_at into v_u.id, v_name, v_notice
  from private.photo_phones h
  join public.photo_uploaders u on u.id = h.uploader_id and u.wedding_id = p_wedding
  join private.photo_link_people(p_link, p_now) x on x.guest_id = u.guest_id
  where h.device_hash = p_device_hash and h.link_id = p_link;
  if v_u.id is null then
    return v_u;
  end if;
  select * into v_u from public.photo_uploaders where id = v_u.id;
  v_u.name := v_name;
  v_u.notice_at := v_notice;
  return v_u;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Rewritten helpers: address = QR, trial or personal link; "mine" = phone or person
-- ---------------------------------------------------------------------------------------------

create or replace function private.photo_resolve(p_via text, p_token_hash bytea, p_now timestamptz)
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
  union all
  select l.wedding_id, false from private.photo_link(p_token_hash, p_now) l
  where p_via = 'qr'
  limit 1;
$$;

create or replace function private.photo_mine(p_wedding uuid, p_device_hash bytea, p_trial boolean)
returns uuid[]
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(array_agg(u.id), '{}') from public.photo_uploaders u
  where u.wedding_id = p_wedding and u.trial = p_trial
    and (u.device_hash = p_device_hash
      or u.id in (select private.photo_people_mine(p_device_hash, now())));
$$;

create or replace function private.photo_own(p_id uuid, p_device_hash bytea)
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
  where p.id = p_id
    and (u.device_hash = p_device_hash or u.id in (select private.photo_people_mine(p_device_hash, now())));
  if v_w is null then
    return v_row;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('photos:' || v_w::text, 0));
  select * into v_row from public.photos where id = p_id for update;
  return v_row;
end;
$$;

-- A file that arrived, also one hidden, waiting for the couple or reported.
create or replace function private.photo_has_sent(p_device_hash bytea)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select exists (select 1 from public.photos p
    where p.state in ('ready', 'hidden', 'reported') and p.uploader_id in (
      select u.id from public.photo_uploaders u where u.device_hash = p_device_hash
      union all
      select h.uploader_id from private.photo_phones h where h.device_hash = p_device_hash));
$$;

-- ---------------------------------------------------------------------------------------------
-- Traffic: as 20270101100000 but what is watched from Backblaze. It gives free downloads up to 3 times what is
-- stored: while less than 1 GB is there a video would play about once a month, so up to 2 times but never over 1 GB; from
-- 1 GB, once the stored bytes. The rest stays to the couple. In one day two thirds of that.
-- ---------------------------------------------------------------------------------------------

create or replace function private.photo_far_ceiling()
returns numeric
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select greatest(f.stored, least(2 * f.stored, 1000000000))
  from (select coalesce(sum(coalesce(p.real_bytes, p.declared_bytes)), 0) as stored from public.photos p
    join public.photo_services v on v.id = p.service_id
    where v.kind <> 'drive' and p.state in ('ready', 'hidden', 'reported')) f;
$$;

create or replace function private.photo_traffic_fits(p_purpose text, p_bytes bigint, p_now timestamptz)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  with used as (
    select t.day, t.purpose, t.bytes from private.photo_traffic t
    where t.day > (coalesce(p_now, now()) at time zone 'Europe/Rome')::date - 30
  ), sums as (
    select
      coalesce(sum(bytes) filter (where purpose not in ('watch', 'shown', 'watch_far')), 0) as ours,
      coalesce(sum(bytes) filter (where purpose in ('relay', 'guest', 'gallery', 'pieces')), 0) as guests,
      coalesce(sum(bytes) filter (where purpose in ('gallery', 'pieces')), 0) as looking,
      coalesce(sum(bytes) filter (where purpose = p_purpose), 0) as same,
      coalesce(sum(bytes) filter (where purpose = p_purpose
        and day = (coalesce(p_now, now()) at time zone 'Europe/Rome')::date), 0) as today
    from used
  ), drive as (
    select exists (select 1 from public.photo_services s
      where s.kind = 'drive' and s.state <> 'off' and s.upload_way = 'relay') as relayed
  )
  select case
    when p_purpose = 'watch' then s.same + p_bytes <= 60000000000 and s.today + p_bytes <= 20000000000
    when p_purpose = 'shown' then s.same + p_bytes <= 30000000000 and s.today + p_bytes <= 15000000000
    when p_purpose = 'watch_far' then s.same + p_bytes <= private.photo_far_ceiling()
      and s.today + p_bytes <= private.photo_far_ceiling() * 2 / 3
    else
      s.ours + p_bytes <= 8000000000
      and (p_purpose <> 'relay' or s.same + p_bytes <= 5000000000)
      and (p_purpose not in ('relay', 'guest', 'gallery', 'pieces') or s.guests + p_bytes <= 6000000000)
      and (p_purpose <> 'gallery' or s.today + p_bytes <= 1200000000)
      and (p_purpose <> 'pieces' or (not d.relayed and s.same + p_bytes <= 2500000000))
      and (p_purpose not in ('gallery', 'pieces')
        or s.looking + p_bytes <= case when d.relayed then 2000000000 else 4500000000 end)
  end
  from sums s, drive d;
$$;

-- ---------------------------------------------------------------------------------------------
-- The server's RPCs, rewritten with the same signature
-- ---------------------------------------------------------------------------------------------

create or replace function public.photo_hit(
  p_op text, p_device_hash bytea, p_ip_key bytea default null, p_now timestamptz default null)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_slot timestamptz := date_bin(interval '1 hour', coalesce(p_now, now()), timestamptz '2000-01-01 00:00:00+00');
  v_phone integer;
  v_day integer;
  v_ip integer;
  v_ip_key bytea := p_ip_key;
begin
  perform private.photo_check_keys(p_ip_key, p_device_hash);
  select l.phone, l.day, l.ip into v_phone, v_day, v_ip
  from (values ('start', 600, 1500, 12000), ('next', 240, 600, 6000), ('finish', 500, 500, 12000),
               ('cancel', 300, 500, 6000)) as l (op, phone, day, ip)
  where l.op = p_op;
  if v_phone is null then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'op:invalid';
  end if;
  if p_device_hash is null
     or not (exists (select 1 from public.photo_uploaders u where u.device_hash = p_device_hash)
       or exists (select 1 from private.photo_phones h where h.device_hash = p_device_hash)) then
    return true;
  end if;
  -- a few old ones each time, so the table does not wait for the daily job
  delete from private.photo_hits where ctid = any (array(
    select h.ctid from private.photo_hits h where h.what <> 'bytes' and h.slot <= v_now - interval '24 hours'
    limit 200 for update skip locked));
  if private.photo_has_sent(p_device_hash) then
    v_ip_key := null;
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

-- As release 1, plus: gallery {last_day}, only while guests may look (missing = null); on a personal link via 'link'
-- (missing = qr) and people [{id, name}]. `me` is the identity of this address; its files are every file of this
-- phone (typed name and chosen people).
create or replace function public.photo_page(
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
  v_link uuid;
  v_s public.photo_settings;
  v_u public.photo_uploaders;
  v_me jsonb;
begin
  perform private.photo_check_keys(p_ip_key, p_device_hash);
  select * into v_a from private.photo_resolve(p_via, p_token_hash, v_now);
  if not found then
    return private.photo_miss(p_ip_key);
  end if;
  select l.link_id into v_link from private.photo_link(p_token_hash, v_now) l;
  select * into v_s from public.photo_settings where wedding_id = v_a.wedding_id;
  v_u := private.photo_who(v_a.wedding_id, p_device_hash, v_link, v_a.trial, v_now);
  if v_u.id is not null and v_u.name is not null then
    v_me := jsonb_build_object(
      'name', v_u.name, 'blocked', v_u.blocked_at is not null, 'notice', v_u.notice_at is not null,
      'space_left', private.photo_space_left(v_a.wedding_id, v_u.id, v_a.trial, v_now),
      'files', coalesce((select jsonb_agg(jsonb_build_object(
          'id', p.id, 'kind', p.kind, 'state', case when p.state = 'uploading' then 'uploading' else 'ready' end,
          'bytes', p.declared_bytes, 'at', p.created_at, 'preview', p.s_ref is not null,
          'large', p.m_ref is not null, 'fingerprint', p.fingerprint) order by p.created_at desc, p.seq desc)
        from public.photos p
        where p.uploader_id = any (private.photo_mine(v_a.wedding_id, p_device_hash, v_a.trial))
          and p.state <> 'deleting'), '[]'::jsonb));
  end if;
  return jsonb_build_object(
    'ok', true,
    'trial', v_a.trial,
    'state', private.photo_state(v_a.wedding_id, v_a.trial, v_now),
    'full', private.photo_full(v_a.wedding_id, v_a.trial, v_now),
    'opens_on', (select w.opens_on from private.photo_window(v_a.wedding_id) w),
    'closes_on', (select w.closes_on from private.photo_window(v_a.wedding_id) w),
    -- "Chi viene per primo", as on the invitations: the second partner first only if the couple chose so.
    'couple', (select case when i.first_partner = 2 then jsonb_build_array(n.b, n.a) else jsonb_build_array(n.a, n.b) end
      from (select max(p.first_name) filter (where p.slot = 'A') as a, max(p.first_name) filter (where p.slot = 'B') as b
        from public.wedding_partners p where p.wedding_id = v_a.wedding_id) n
      left join public.invite_settings i on i.wedding_id = v_a.wedding_id),
    'date', (select w.closes_on - 30 from private.photo_window(v_a.wedding_id) w),
    'theme_id', (select w.theme_id from public.weddings w where w.id = v_a.wedding_id),
    'style', (select i.wedding_style from public.invite_settings i where i.wedding_id = v_a.wedding_id),
    'palette', (select i.wedding_palette from public.invite_settings i where i.wedding_id = v_a.wedding_id),
    'allow_videos', v_s.allow_videos,
    'max_photo_bytes', v_s.max_photo_mb::bigint * 1000000,
    'max_video_bytes', v_s.max_video_mb::bigint * 1000000,
    'max_guest_bytes', v_s.max_guest_mb::bigint * 1000000,
    'space_left', private.photo_space_left(v_a.wedding_id, v_u.id, v_a.trial, v_now),
    'me', v_me)
    || case when private.photo_gallery_on(v_a.wedding_id, v_a.trial, v_now) then jsonb_build_object('gallery',
      jsonb_build_object('last_day', private.photo_last_day(v_a.wedding_id))) else '{}'::jsonb end
    || case when v_link is null then '{}'::jsonb else jsonb_build_object('via', 'link', 'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.guest_id, 'name', x.first_name) order by x.created_at, x.guest_id)
      from private.photo_link_people(v_link, v_now) x), '[]'::jsonb)) end;
end;
$$;

-- As release 1. On a personal link nobody types a name (photo_identify_guest): no_name.
create or replace function public.photo_identify(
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
  if exists (select 1 from private.photo_link(p_token_hash, v_now)) then
    return jsonb_build_object('ok', false, 'reason', 'no_name');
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

-- As release 1; on a personal link the file is the chosen person's (no_name without one) and remembers the link.
create or replace function public.photo_upload_start(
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
  v_link uuid;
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
  select l.link_id into v_link from private.photo_link(p_token_hash, v_now) l;
  v_u := private.photo_who(v_a.wedding_id, p_device_hash, v_link, v_a.trial, v_now);
  if v_u.id is null or v_u.notice_at is null then
    return jsonb_build_object('ok', false, 'reason', 'no_name');
  end if;
  if v_u.blocked_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'blocked');
  end if;
  update public.photo_uploaders set seen_at = v_now where id = v_u.id;
  v_address := coalesce(v_link, case when v_a.trial then v_s.trial_id else v_s.qr_id end);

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

-- As release 1; `linked` is also true for a person's file while this phone, the link and the yes still hold.
create or replace function public.photo_upload_read(p_id uuid, p_device_hash bytea, p_now timestamptz default null)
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
    -- the QR, trial or personal link it started with is still the one, and switched on or not expired
    'linked', exists (select 1 from public.photo_settings s where s.wedding_id = v_p.wedding_id
      and case when v_p.trial then s.trial_id = v_p.address_id and s.trial_until > coalesce(p_now, now())
               else s.enabled and (s.qr_id = v_p.address_id or exists (
                 select 1 from public.photo_uploaders u
                 where u.id = v_p.uploader_id
                   and (private.photo_who(v_p.wedding_id, p_device_hash, v_p.address_id, false,
                     coalesce(p_now, now()))).id = u.id)) end),
    'photo_id', v_p.id, 'state', v_p.state, 'kind', v_p.kind, 'mime', v_p.mime,
    'trial', v_p.trial, 'blocked', (select u.blocked_at is not null from public.photo_uploaders u where u.id = v_p.uploader_id),
    'service', private.photo_service_ref(v_p.service_id),
    'upload', jsonb_build_object('ref', v_p.remote_ref, 'upload_ref', v_p.upload_ref, 'bytes', v_p.declared_bytes,
      'way', v_p.upload_way),
    'preview', v_p.s_ref is not null, 'large', v_p.m_ref is not null);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- New
-- ---------------------------------------------------------------------------------------------

-- "Chi sei?": this phone is that person of the link, until it says otherwise ("Cambia persona"). BR9 once per phone.
-- At most 50 phones per link, counting those that chose in the last 30 days ("Nuovo link" starts again). Refusals: no_name (not a person of this link with a yes,
-- or not a personal link), notice_needed, busy.
create or replace function public.photo_identify_guest(
  p_token_hash bytea, p_ip_key bytea, p_device_hash bytea, p_guest_id uuid, p_notice boolean,
  p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_l record;
  v_name text;
  v_u public.photo_uploaders;
  v_notice timestamptz;
begin
  perform private.photo_check_keys(p_ip_key, p_device_hash);
  if p_device_hash is null then
    raise exception 'invalid_key' using errcode = 'P0001';
  end if;
  select * into v_l from private.photo_link(p_token_hash, v_now);
  if not found then
    if exists (select 1 from private.photo_resolve('qr', p_token_hash, v_now)) then
      return jsonb_build_object('ok', false, 'reason', 'no_name');
    end if;
    return private.photo_miss(p_ip_key);
  end if;
  perform pg_advisory_xact_lock(hashtextextended('photos:' || v_l.wedding_id::text, 0));
  select x.first_name into v_name from private.photo_link_people(v_l.link_id, v_now) x where x.guest_id = p_guest_id;
  if v_name is null then
    return jsonb_build_object('ok', false, 'reason', 'no_name');
  end if;
  select min(h.notice_at) into v_notice from private.photo_phones h where h.device_hash = p_device_hash;
  if v_notice is null and not coalesce(p_notice, false) then
    return jsonb_build_object('ok', false, 'reason', 'notice_needed');
  end if;
  if not exists (select 1 from private.photo_phones h where h.device_hash = p_device_hash and h.link_id = v_l.link_id)
     and (select count(*) from private.photo_phones h where h.link_id = v_l.link_id
       and h.seen_at > v_now - interval '30 days') >= 50 then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;
  insert into public.photo_uploaders (wedding_id, guest_id, created_at, seen_at)
  values (v_l.wedding_id, p_guest_id, v_now, v_now)
  on conflict (wedding_id, guest_id) do update set seen_at = excluded.seen_at
  returning * into v_u;
  insert into private.photo_phones (device_hash, link_id, uploader_id, notice_at, seen_at)
  values (p_device_hash, v_l.link_id, v_u.id, coalesce(v_notice, v_now), v_now)
  on conflict (device_hash, link_id) do update set uploader_id = excluded.uploader_id, seen_at = excluded.seen_at,
    notice_at = coalesce(private.photo_phones.notice_at, excluded.notice_at);
  return jsonb_build_object('ok', true, 'name', v_name, 'blocked', v_u.blocked_at is not null);
end;
$$;

-- What the card of the personal page needs; {ok:false} = no card. `files` = sent by the people of this link.
-- Writes nothing and counts nothing against the IP: the page has already recognised the link.
create or replace function public.photo_card(p_token_hash bytea, p_now timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_l record;
begin
  select * into v_l from private.photo_link(p_token_hash, v_now);
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true,
    'state', private.photo_state(v_l.wedding_id, false, v_now),
    'opens_on', (select w.opens_on from private.photo_window(v_l.wedding_id) w),
    'closes_on', (select w.closes_on from private.photo_window(v_l.wedding_id) w),
    'gallery', case when private.photo_gallery_on(v_l.wedding_id, false, v_now)
      then jsonb_build_object('last_day', private.photo_last_day(v_l.wedding_id)) end,
    'files', (select count(*) from private.rsvp_cover(v_l.wedding_id, v_l.link_id, v_now) c
      join public.photo_uploaders u on u.wedding_id = v_l.wedding_id and u.guest_id = c.guest_id
      join public.photos p on p.uploader_id = u.id and p.state in ('ready', 'hidden', 'reported')));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- EXECUTE (the rewritten functions keep theirs)
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.photo_link_people(uuid, timestamptz),
  private.photo_link(bytea, timestamptz),
  private.photo_people_mine(bytea, timestamptz),
  private.photo_who(uuid, bytea, uuid, boolean, timestamptz),
  public.photo_identify_guest(bytea, bytea, bytea, uuid, boolean, timestamptz),
  public.photo_card(bytea, timestamptz)
from public, anon, authenticated, service_role;

grant execute on function
  public.photo_identify_guest(bytea, bytea, bytea, uuid, boolean, timestamptz),
  public.photo_card(bytea, timestamptz)
to service_role;
