-- FEAT-2026-035 / G1 - Guest photos, release 2: what guests see of each other (AC10, AC11, BR2, BR12).
-- ADDITIVE ONLY. Needs 20261231100000 and 20261231200000. Every statement can be run again.
--
-- Rules (read before touching):
--   * `private.photo_visible` is the ONLY rule of what guests see of others: list, pictures, videos, reports.
--   * The server's functions are granted to service_role only, the couple's to authenticated only; a new private
--     helper is revoked from everybody. Every decision is taken under the advisory lock `photos:<wedding>`, every
--     count of bytes under `photo-traffic`, and bytes are counted BEFORE they leave.
--   * A guest reads a first name, never a surname, a service or who reported.
--   * photo_settings_save, photo_file_read and private.photo_traffic_fits keep their signature and, with the new
--     switches off, behave as in release 1.
--   * The personal link (20270101200000) extends private.photo_resolve and private.photo_mine.

-- ---------------------------------------------------------------------------------------------
-- Data
-- ---------------------------------------------------------------------------------------------

alter table public.photo_settings
  add column if not exists gallery boolean not null default false,       -- "Gli ospiti vedono le foto di tutti"
  add column if not exists drive_videos boolean not null default false;  -- "Video salvati su Google Drive"

alter table public.photos
  add column if not exists hidden_why text check (hidden_why in ('couple', 'review')),
  add column if not exists reported_at timestamptz,
  add column if not exists reports integer not null default 0 check (reports >= 0),
  add column if not exists shown_at timestamptz;  -- "Rimettila": reports hide the file no more
-- "Da decidere": one column so that the couple can filter on it.
alter table public.photos
  add column if not exists to_decide boolean not null generated always as (
    coalesce(state = 'reported' or (state = 'hidden' and hidden_why = 'review')
      or (state = 'ready' and reported_at is not null and (shown_at is null or reported_at > shown_at)), false)) stored;

grant select (gallery, drive_videos) on public.photo_settings to authenticated;
grant select (hidden_why, reported_at, reports, shown_at, to_decide) on public.photos to authenticated;

-- A person of the list has one row, with no name of its own: the name is read from `guests`.
create unique index if not exists photo_uploaders_guest on public.photo_uploaders (wedding_id, guest_id);
alter table public.photo_uploaders drop constraint if exists photo_uploaders_person_unnamed;
alter table public.photo_uploaders
  add constraint photo_uploaders_person_unnamed check (guest_id is null or name is null);

-- "Chiedi di toglierla": one per photo and phone, kept two days (for the numbers per day).
create table if not exists private.photo_reports (
  photo_id uuid not null references public.photos (id) on delete cascade,
  phone_key bytea not null check (octet_length(phone_key) = 32),  -- the phone, or the IP of a phone with no name
  ip_key bytea check (octet_length(ip_key) = 32),
  at timestamptz not null default now(),
  primary key (photo_id, phone_key)
);
create index if not exists photo_reports_phone on private.photo_reports (phone_key, at);
create index if not exists photo_reports_ip on private.photo_reports (ip_key, at);

-- A phone that said which person of a personal link it is (20270101200000).
create table if not exists private.photo_phones (
  device_hash bytea not null check (octet_length(device_hash) = 32),
  link_id uuid not null references public.rsvp_links (id) on delete cascade,
  uploader_id uuid not null references public.photo_uploaders (id) on delete cascade,
  notice_at timestamptz,
  primary key (device_hash, link_id)
);
create index if not exists photo_phones_uploader on private.photo_phones (uploader_id);

alter table private.photo_reports enable row level security;
alter table private.photo_phones enable row level security;
revoke all on private.photo_reports, private.photo_phones from public, anon, authenticated, service_role;

alter table private.photo_traffic drop constraint if exists photo_traffic_purpose_check;
alter table private.photo_traffic add constraint photo_traffic_purpose_check check (purpose in
  ('relay', 'guest', 'preview', 'original', 'watch', 'gallery', 'pieces', 'shown', 'watch_far'));
alter table public.photo_events drop constraint if exists photo_events_kind_check;
alter table public.photo_events add constraint photo_events_kind_check check (kind in
  ('switched_on', 'switched_off', 'stopped', 'reopened', 'limits_changed', 'qr_created', 'qr_changed', 'trial_started',
   'service_connected', 'service_paused', 'service_disconnected', 'photos_deleted', 'all_deleted', 'trial_deleted',
   'uploader_renamed', 'uploader_blocked', 'uploader_unblocked', 'gallery_on', 'gallery_off', 'files_hidden',
   'files_shown'));

-- ---------------------------------------------------------------------------------------------
-- "Prima le guardiamo noi" (P1): a finished file waits for the couple's "Mostra", trials too.
-- ---------------------------------------------------------------------------------------------

create or replace function private.photo_review()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if exists (select 1 from public.photo_settings s where s.wedding_id = new.wedding_id and s.review_first) then
    new.state := 'hidden';
    new.hidden_why := 'review';
  end if;
  return new;
end;
$$;

drop trigger if exists photos_review on public.photos;
create trigger photos_review before update of state on public.photos
  for each row when (old.state = 'uploading' and new.state = 'ready') execute function private.photo_review();

-- ---------------------------------------------------------------------------------------------
-- What guests see
-- ---------------------------------------------------------------------------------------------

-- BR2: the end of the uploads, or `guests_until` if later, never beyond one year after the wedding. null = no date.
create or replace function private.photo_last_day(p_wedding uuid)
returns date
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select case
    when w.closes_on is null then null
    when s.guests_until is null then w.closes_on
    else greatest(w.closes_on, least(s.guests_until, ((w.closes_on - 30) + interval '1 year')::date))
  end
  from public.photo_settings s
  left join lateral private.photo_window(p_wedding) w on true
  where s.wedding_id = p_wedding;
$$;

-- May guests open this gallery now? A trial while its link lives, else the feature, the switch and the last day.
create or replace function private.photo_gallery_on(p_wedding uuid, p_trial boolean, p_now timestamptz)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select coalesce((select case
      when p_trial then s.trial_until > p_now
      else s.enabled and s.gallery and (p_now at time zone 'Europe/Rome')::date <= private.photo_last_day(p_wedding)
    end
    from public.photo_settings s where s.wedding_id = p_wedding), false);
$$;

-- BR12: a service connected and answering (a full one still shows what it has).
create or replace function private.photo_readable(p_service uuid, p_now timestamptz)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select exists (select 1 from public.photo_services s where s.id = p_service and s.state <> 'off'
    and (s.failed_code ~ '-PIENO$' or not private.photo_down(s.failed_code, s.failed_at, p_now)));
$$;

create or replace function private.photo_visible(p public.photos, p_trial boolean, p_now timestamptz)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select p.state = 'ready' and p.trial = p_trial
    and exists (select 1 from public.photo_uploaders u where u.id = p.uploader_id and u.blocked_at is null)
    and private.photo_readable(p.service_id, p_now)
    and private.photo_gallery_on(p.wedding_id, p_trial, p_now);
$$;

-- The uploader rows that are "me" on this phone.
create or replace function private.photo_mine(p_wedding uuid, p_device_hash bytea, p_trial boolean)
returns uuid[]
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(array_agg(u.id), '{}') from public.photo_uploaders u
  where u.wedding_id = p_wedding and u.device_hash = p_device_hash and u.trial = p_trial;
$$;

-- BR5: what guests read, "Anna", "Anna (2)": the typed name, or the first name of a person of the list. null = a
-- person deleted for good. Numbered among those with a file.
create or replace function private.photo_names(p_wedding uuid, p_trial boolean)
returns table (uploader_id uuid, name text)
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select x.id, case when x.base is null or x.n = 1 then x.base else x.base || ' (' || x.n || ')' end
  from (
    select u.id, coalesce(g.first_name, u.name) as base,
      row_number() over (partition by lower(coalesce(g.first_name, u.name)) order by u.created_at, u.id) as n
    from public.photo_uploaders u
    left join public.guests g on g.id = u.guest_id and g.wedding_id = u.wedding_id
    where u.wedding_id = p_wedding and u.trial = p_trial
      and exists (select 1 from public.photos p where p.uploader_id = u.id and p.state in ('ready', 'hidden', 'reported'))
  ) x;
$$;

-- ---------------------------------------------------------------------------------------------
-- Traffic: the ceilings in 30 rolling days (P3). Same signature as release 1.
--   From our functions (8 GB): relay (5), guest, gallery (1.2 a day), pieces (2.5), preview, original. What guests
--   cause stops at 6 GB; pictures and pieces at 4.5 so that 1.5 stay to who uploads (2 and no pieces while Drive
--   sends through our server). From the CDN or from the service, apart: watch, shown (30), watch_far (what is kept
--   there). `watch` stays at 60 for photo_traffic_take; photo_play stops Drive's videos at 40.
-- ---------------------------------------------------------------------------------------------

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
    when p_purpose = 'watch' then s.same + p_bytes <= 60000000000
    when p_purpose = 'shown' then s.same + p_bytes <= 30000000000
    when p_purpose = 'watch_far' then s.same + p_bytes <= coalesce((
      select sum(coalesce(p.real_bytes, p.declared_bytes)) from public.photos p
      join public.photo_services v on v.id = p.service_id
      where v.kind <> 'drive' and p.state in ('ready', 'hidden', 'reported')), 0)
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

create or replace function private.photo_traffic_add(p_purpose text, p_bytes bigint, p_now timestamptz)
returns void
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  insert into private.photo_traffic as t (day, purpose, bytes)
  values ((p_now at time zone 'Europe/Rome')::date, p_purpose, p_bytes)
  on conflict (day, purpose) do update set bytes = t.bytes + excluded.bytes;
$$;

-- ---------------------------------------------------------------------------------------------
-- Videos (AC10): how a visible one is watched. Pieces of 4 MiB from Drive, a signed address from the others.
-- ---------------------------------------------------------------------------------------------

-- far | pieces | none, ceilings apart.
create or replace function private.photo_play_way(p public.photos, p_trial boolean)
returns text
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select case
    when p.kind <> 'video' then 'none'
    when s.kind <> 'drive' then 'far'
    when s.upload_way <> 'relay' and (p_trial or c.drive_videos)
      and coalesce(p.real_bytes, p.declared_bytes) <= 150000000 then 'pieces'
    else 'none'
  end
  from public.photo_services s
  join public.photo_settings c on c.wedding_id = s.wedding_id
  where s.id = p.service_id;
$$;

-- The same, with room this month for the whole file.
create or replace function private.photo_play_how(p public.photos, p_trial boolean, p_now timestamptz)
returns text
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select case x.way
    when 'far' then case when private.photo_traffic_fits('watch_far', x.bytes, p_now) then 'far' else 'none' end
    when 'pieces' then case when private.photo_traffic_fits('pieces', x.bytes, p_now)
      and coalesce((select sum(t.bytes) from private.photo_traffic t where t.purpose = 'watch'
        and t.day > (p_now at time zone 'Europe/Rome')::date - 30), 0) + x.bytes <= 40000000000
      then 'pieces' else 'none' end
    else 'none'
  end
  from (select private.photo_play_way(p, p_trial) as way, coalesce(p.real_bytes, p.declared_bytes) as bytes) x;
$$;

-- ---------------------------------------------------------------------------------------------
-- The server's RPCs
-- ---------------------------------------------------------------------------------------------

-- One page of the gallery, newest first: what everybody sees plus this phone's own hidden or waiting files
-- (seen: all | you | review); p_mine = only this phone's. photos and videos count what everybody sees.
-- Refusals on a working address: off (switched off or past the last day), paused (the month's small pictures).
create or replace function public.photo_gallery(
  p_token_hash bytea, p_ip_key bytea default null, p_device_hash bytea default null, p_mine boolean default false,
  p_after_at timestamptz default null, p_after_id uuid default null, p_limit integer default 120,
  p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_limit integer := least(greatest(coalesce(p_limit, 120), 1), 120);
  v_a record;
  v_mine uuid[];
  v_files jsonb;
  v_more boolean;
  v_shown bigint;
  v_photos bigint;
  v_videos bigint;
begin
  perform private.photo_check_keys(p_ip_key, p_device_hash);
  select * into v_a from private.photo_resolve('qr', p_token_hash, v_now);
  if not found then
    return private.photo_miss(p_ip_key);
  end if;
  if not private.photo_gallery_on(v_a.wedding_id, v_a.trial, v_now) then
    return jsonb_build_object('ok', false, 'reason', 'off');
  end if;
  v_mine := private.photo_mine(v_a.wedding_id, p_device_hash, v_a.trial);

  with page as (
    select x.*, row_number() over (order by x.created_at desc, x.id desc) as rn
    from (
      select p.id, p.kind, p.created_at, p.uploader_id, p.uploader_id = any (v_mine) as mine, p.s_bytes, p.m_bytes,
        p.duration_ms, coalesce(p.real_bytes, p.declared_bytes) as bytes, p.hidden_why, p.state,
        v.visible, case when v.visible then private.photo_play_how(p, v_a.trial, v_now) <> 'none' else false end as play
      from public.photos p
      cross join lateral (select private.photo_visible(p, v_a.trial, v_now) as visible) v
      where p.wedding_id = v_a.wedding_id and p.trial = v_a.trial
        and (not coalesce(p_mine, false) or p.uploader_id = any (v_mine))
        and (p_after_at is null or p_after_id is null or (p.created_at, p.id) < (p_after_at, p_after_id))
        and (v.visible or (p.uploader_id = any (v_mine) and p.state in ('ready', 'hidden', 'reported')
          and private.photo_readable(p.service_id, v_now)))
      order by p.created_at desc, p.id desc
      limit v_limit + 1
    ) x
  )
  select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'kind', g.kind, 'at', g.created_at, 'name', n.name, 'mine', g.mine,
        'seen', case when g.visible then 'all' when g.state = 'hidden' and g.hidden_why = 'review' then 'review'
          else 'you' end,
        's_bytes', g.s_bytes, 'm_bytes', g.m_bytes, 'duration_ms', g.duration_ms, 'bytes', g.bytes, 'play', g.play)
        order by g.rn) filter (where g.rn <= v_limit), '[]'::jsonb),
    count(*) > v_limit,
    coalesce(sum(g.s_bytes) filter (where g.rn <= v_limit and g.visible), 0)
  into v_files, v_more, v_shown
  from page g
  left join private.photo_names(v_a.wedding_id, v_a.trial) n on n.uploader_id = g.uploader_id;

  -- the small pictures the list hands out, an estimate from above (they come from the CDN)
  if v_shown > 0 then
    perform pg_advisory_xact_lock(hashtextextended('photo-traffic', 0));
    if not private.photo_traffic_fits('shown', v_shown, v_now) then
      return jsonb_build_object('ok', false, 'reason', 'paused');
    end if;
    perform private.photo_traffic_add('shown', v_shown, v_now);
  end if;

  -- the totals of this list: the viewer says "3 di 12"
  select count(*) filter (where p.kind = 'photo'), count(*) filter (where p.kind = 'video')
  into v_photos, v_videos
  from public.photos p
  where p.wedding_id = v_a.wedding_id and p.trial = v_a.trial
    and (not coalesce(p_mine, false) or p.uploader_id = any (v_mine))
    and (private.photo_visible(p, v_a.trial, v_now) or (p.uploader_id = any (v_mine)
      and p.state in ('ready', 'hidden', 'reported') and private.photo_readable(p.service_id, v_now)));

  return jsonb_build_object('ok', true, 'files', v_files, 'more', v_more, 'photos', v_photos, 'videos', v_videos,
    'last_day', private.photo_last_day(v_a.wedding_id));
end;
$$;

-- A run of a shared address (p_what s|m|piece, p_n the piece): where to read it from, counted before it leaves.
-- Refusals: gone (not visible, no such picture or piece), runs (9th of one address in the day that starts at 04:00
-- UTC), budget.
create or replace function public.photo_gallery_take(
  p_id uuid, p_what text, p_n integer default 0, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_slot timestamptz := date_bin(interval '24 hours', coalesce(p_now, now()), timestamptz '2000-01-01 04:00:00+00');
  v_p public.photos;
  v_n integer := case when p_what = 'piece' then p_n else 0 end;
  v_ref text;
  v_version text;
  v_bytes bigint;
  v_total bigint;
  v_start bigint;
  v_purpose text := case p_what when 'piece' then 'pieces' else 'gallery' end;
  v_key bytea;
begin
  if coalesce(p_what, '') not in ('s', 'm', 'piece') or v_n is null or v_n < 0 then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'traffic:invalid';
  end if;
  select * into v_p from public.photos where id = p_id;
  if v_p.id is null or not private.photo_visible(v_p, v_p.trial, v_now) then
    return jsonb_build_object('ok', false, 'reason', 'gone');
  end if;
  if p_what = 'piece' then
    v_total := coalesce(v_p.real_bytes, v_p.declared_bytes);
    v_start := v_n::bigint * 4194304;
    if private.photo_play_way(v_p, v_p.trial) = 'pieces' and v_start < v_total then
      v_ref := v_p.remote_ref;
      v_version := v_p.remote_version;
      v_bytes := least(4194304, v_total - v_start);
    end if;
  elsif p_what = 's' then
    v_ref := v_p.s_ref;
    v_version := v_p.s_version;
    v_bytes := v_p.s_bytes;
    v_total := v_p.s_bytes;
  else
    v_ref := v_p.m_ref;
    v_version := v_p.m_version;
    v_bytes := v_p.m_bytes;
    v_total := v_p.m_bytes;
  end if;
  if v_ref is null or v_bytes is null then
    return jsonb_build_object('ok', false, 'reason', 'gone');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('photo-traffic', 0));
  v_key := extensions.digest('run:' || v_p.id::text || ':' || p_what || ':' || v_n::text, 'sha256');
  if private.photo_hit_sum(v_key, 'run', v_slot - interval '1 second') >= 8 then
    return jsonb_build_object('ok', false, 'reason', 'runs');
  end if;
  if not private.photo_traffic_fits(v_purpose, v_bytes, v_now) then
    return jsonb_build_object('ok', false, 'reason', 'budget');
  end if;
  perform private.photo_hit_add(v_key, 'run', v_slot, 1);
  perform private.photo_traffic_add(v_purpose, v_bytes, v_now);
  return jsonb_build_object('ok', true, 'service', private.photo_service_ref(v_p.service_id), 'ref', v_ref,
    'version', v_version, 'mime', case p_what when 'piece' then v_p.mime else 'image/jpeg' end, 'bytes', v_bytes,
    'start', v_start, 'total', v_total);
end;
$$;

-- "Guarda": counts the video as watched. how: far (the server signs an address) | pieces | none.
create or replace function public.photo_play(p_token_hash bytea, p_id uuid, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_a record;
  v_p public.photos;
  v_how text := 'none';
  v_bytes bigint;
begin
  select * into v_a from private.photo_resolve('qr', p_token_hash, v_now);
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  perform pg_advisory_xact_lock(hashtextextended('photo-traffic', 0));
  select * into v_p from public.photos where id = p_id and wedding_id = v_a.wedding_id;
  if v_p.id is not null and private.photo_visible(v_p, v_a.trial, v_now) then
    v_how := private.photo_play_how(v_p, v_a.trial, v_now);
  end if;
  if v_how = 'none' then
    return jsonb_build_object('ok', true, 'how', 'none');
  end if;
  v_bytes := coalesce(v_p.real_bytes, v_p.declared_bytes);
  perform private.photo_traffic_add(case v_how when 'far' then 'watch_far' else 'watch' end, v_bytes, v_now);
  return jsonb_build_object('ok', true, 'how', v_how, 'mime', v_p.mime, 'bytes', v_bytes)
    || case v_how
      when 'far' then jsonb_build_object('service', private.photo_service_ref(v_p.service_id), 'ref', v_p.remote_ref,
        'version', v_p.remote_version)
      else jsonb_build_object('pieces', (v_bytes + 4194303) / 4194304, 'piece_bytes', 4194304)
    end;
end;
$$;

-- "Chiedi di toglierla" (AC11): no name, no reason. hidden = guests no longer see it; false = the couple is told and
-- decides (already put back, or over 5 a day per phone, 20 per IP, 30 waiting). A phone with no name is its IP.
-- Refusals: own, gone.
create or replace function public.photo_report(
  p_token_hash bytea, p_ip_key bytea, p_device_hash bytea, p_id uuid, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_a record;
  v_p public.photos;
  v_mine uuid[];
  v_phone bytea;
  v_hide boolean;
  v_n integer;
begin
  perform private.photo_check_keys(p_ip_key, p_device_hash);
  select * into v_a from private.photo_resolve('qr', p_token_hash, v_now);
  if not found then
    return private.photo_miss(p_ip_key);
  end if;
  perform pg_advisory_xact_lock(hashtextextended('photos:' || v_a.wedding_id::text, 0));
  select * into v_p from public.photos
  where id = p_id and wedding_id = v_a.wedding_id and trial = v_a.trial for update;
  v_mine := private.photo_mine(v_a.wedding_id, p_device_hash, v_a.trial);
  if v_p.uploader_id = any (v_mine) then
    return jsonb_build_object('ok', false, 'reason', 'own');
  end if;
  -- already asked by somebody: the same answer again
  if v_p.id is null or not (v_p.state = 'reported' or private.photo_visible(v_p, v_a.trial, v_now)) then
    return jsonb_build_object('ok', false, 'reason', 'gone');
  end if;
  v_phone := case when cardinality(v_mine) > 0 then p_device_hash
    else coalesce(p_ip_key, extensions.digest('nobody', 'sha256')) end;
  insert into private.photo_reports (photo_id, phone_key, ip_key, at)
  values (v_p.id, v_phone, p_ip_key, v_now) on conflict (photo_id, phone_key) do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 or v_p.state = 'reported' then
    return jsonb_build_object('ok', true, 'hidden', v_p.state <> 'ready');
  end if;
  -- the row just written counts too
  v_hide := v_p.shown_at is null
    and (select count(*) from private.photo_reports r
         where r.phone_key = v_phone and r.at > v_now - interval '24 hours') <= 5
    and (p_ip_key is null or (select count(*) from private.photo_reports r
         where r.ip_key = p_ip_key and r.at > v_now - interval '24 hours') <= 20)
    and (select count(*) from public.photos p
         where p.wedding_id = v_a.wedding_id and p.trial = v_a.trial and p.state = 'reported') < 30;
  update public.photos set state = case when v_hide then 'reported' else state end,
    reports = reports + 1, reported_at = v_now
  where id = v_p.id;
  return jsonb_build_object('ok', true, 'hidden', v_hide);
end;
$$;

-- The daily job: reports older than two days, phones of people deleted for good.
create or replace function public.photo_tidy(p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_reports integer;
  v_phones integer;
begin
  delete from private.photo_reports where at < coalesce(p_now, now()) - interval '2 days';
  get diagnostics v_reports = row_count;
  delete from private.photo_phones h using public.photo_uploaders u
  where u.id = h.uploader_id and u.guest_id is null;
  get diagnostics v_phones = row_count;
  return jsonb_build_object('reports', v_reports, 'phones', v_phones);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The couple's RPCs
-- ---------------------------------------------------------------------------------------------

-- "Nascondi", on one or many. Repeating it is not an error (BR20).
create or replace function public.photos_hide(p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.photo_require('write');
  v_n integer;
begin
  if p_ids is null or cardinality(p_ids) > 5000 then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'ids:invalid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('photos:' || v_w::text, 0));
  update public.photos set state = 'hidden', hidden_why = 'couple'
  where wedding_id = v_w and id = any (p_ids)
    and (state in ('ready', 'reported') or (state = 'hidden' and hidden_why is distinct from 'couple'));
  get diagnostics v_n = row_count;
  if v_n > 0 then
    perform private.photo_event(v_w, 'files_hidden', v_n);
  end if;
  return jsonb_build_object('count', v_n);
end;
$$;

-- "Mostra", "Rimettila", "Va bene così": shown, and reports hide it no more.
create or replace function public.photos_show(p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.photo_require('write');
  v_n integer;
begin
  if p_ids is null or cardinality(p_ids) > 5000 then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'ids:invalid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('photos:' || v_w::text, 0));
  update public.photos set state = 'ready', hidden_why = null, shown_at = now()
  where wedding_id = v_w and id = any (p_ids) and state in ('ready', 'hidden', 'reported')
    and (state <> 'ready' or shown_at is null or reported_at > shown_at);
  get diagnostics v_n = row_count;
  if v_n > 0 then
    perform private.photo_event(v_w, 'files_shown', v_n);
  end if;
  return jsonb_build_object('count', v_n);
end;
$$;

-- "Traffico del mese": the last 30 days. total = what our functions sent, of `limit`.
create or replace function public.photo_traffic_month()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  perform private.photo_require('read');
  return (
    select jsonb_build_object(
      'total', coalesce(sum(t.bytes) filter (where t.purpose not in ('watch', 'shown', 'watch_far')), 0),
      'limit', 8000000000,
      'by', (select jsonb_object_agg(k.purpose, coalesce((
          select sum(x.bytes) from private.photo_traffic x
          where x.purpose = k.purpose and x.day > (now() at time zone 'Europe/Rome')::date - 30), 0))
        from unnest(array['relay', 'guest', 'preview', 'original', 'gallery', 'pieces', 'watch', 'shown', 'watch_far'])
          as k (purpose)))
    from private.photo_traffic t where t.day > (now() at time zone 'Europe/Rome')::date - 30);
end;
$$;

-- As release 1, plus gallery, drive_videos, review_first and guests_until ('YYYY-MM-DD' or null, at most one year
-- after the wedding). Switching review_first off shows nothing of what waits.
create or replace function public.photo_settings_save(p_version integer, p_fields jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.photo_require('write');
  v_old public.photo_settings;
  v_new public.photo_settings;
  v_fields jsonb := coalesce(p_fields, '{}'::jsonb);
  v_key text;
  v_value jsonb;
  v_type text;
  v_num numeric;
  v_date date;
begin
  if jsonb_typeof(v_fields) <> 'object' then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'fields:unknown';
  end if;
  for v_key, v_value in select key, value from jsonb_each(v_fields) loop
    v_type := jsonb_typeof(v_value);
    if v_key in ('enabled', 'stopped', 'allow_videos', 'gallery', 'drive_videos', 'review_first') then
      if v_type <> 'boolean' then
        raise exception 'invalid_field' using errcode = 'P0001', detail = v_key || ':invalid';
      end if;
    elsif v_key = 'guests_until' then
      if v_type = 'null' then
        continue;
      end if;
      begin
        v_date := case when v_type = 'string' and (v_value #>> '{}') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          then (v_value #>> '{}')::date end;
      exception when others then
        v_date := null;
      end;
      if v_date is null
         or v_date > (select ((w.closes_on - 30) + interval '1 year')::date from private.photo_window(v_w) w) then
        raise exception 'invalid_field' using errcode = 'P0001', detail = 'guests_until:invalid';
      end if;
    elsif v_key in ('max_photo_mb', 'max_video_mb', 'max_guest_mb', 'max_total_mb') then
      if v_key = 'max_total_mb' and v_type = 'null' then
        continue;
      end if;
      v_num := case when v_type = 'number' then (v_value #>> '{}')::numeric end;
      if v_num is null or v_num <> trunc(v_num)
         or v_num < (case v_key when 'max_guest_mb' then 10 else 1 end)
         or v_num > (case v_key when 'max_photo_mb' then 50 when 'max_video_mb' then 500
                                when 'max_guest_mb' then 5000 else 10000000 end) then
        raise exception 'invalid_field' using errcode = 'P0001', detail = v_key || ':invalid';
      end if;
    else
      raise exception 'invalid_field' using errcode = 'P0001', detail = 'fields:unknown';
    end if;
  end loop;

  perform pg_advisory_xact_lock(hashtextextended('photos:' || v_w::text, 0));
  select * into v_old from public.photo_settings where wedding_id = v_w for update;
  if coalesce(p_version, 0) <> coalesce(v_old.version, 0) then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;
  if v_old.id is null then
    insert into public.photo_settings (wedding_id) values (v_w) returning * into v_old;
  end if;
  v_new := jsonb_populate_record(v_old, v_fields);
  if v_new.enabled and not v_old.enabled and not private.photo_usable(v_w) then
    raise exception 'no_service' using errcode = 'P0001';
  end if;
  if v_new is distinct from v_old then
    update public.photo_settings set
      enabled = v_new.enabled, stopped = v_new.stopped, allow_videos = v_new.allow_videos,
      max_photo_mb = v_new.max_photo_mb, max_video_mb = v_new.max_video_mb,
      max_guest_mb = v_new.max_guest_mb, max_total_mb = v_new.max_total_mb,
      gallery = v_new.gallery, drive_videos = v_new.drive_videos,
      review_first = v_new.review_first, guests_until = v_new.guests_until
    where id = v_old.id returning * into v_new;
    if v_new.enabled <> v_old.enabled then
      perform private.photo_event(v_w, case when v_new.enabled then 'switched_on' else 'switched_off' end);
    end if;
    if v_new.stopped <> v_old.stopped then
      perform private.photo_event(v_w, case when v_new.stopped then 'stopped' else 'reopened' end);
    end if;
    if v_new.gallery <> v_old.gallery then
      perform private.photo_event(v_w, case when v_new.gallery then 'gallery_on' else 'gallery_off' end);
    end if;
    if (v_new.allow_videos, v_new.max_photo_mb, v_new.max_video_mb, v_new.max_guest_mb, v_new.max_total_mb,
        v_new.drive_videos, v_new.review_first, v_new.guests_until)
       is distinct from
       (v_old.allow_videos, v_old.max_photo_mb, v_old.max_video_mb, v_old.max_guest_mb, v_old.max_total_mb,
        v_old.drive_videos, v_old.review_first, v_old.guests_until) then
      perform private.photo_event(v_w, 'limits_changed');
    end if;
  end if;
  return jsonb_build_object('version', v_new.version);
end;
$$;

-- As release 1; a person of the list is named from `guests`, in full (the couple's downloads).
create or replace function public.photo_file_read(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce((
    select jsonb_build_object('ok', true, 'id', p.id, 'wedding_id', p.wedding_id, 'state', p.state, 'trial', p.trial,
      'kind', p.kind, 'mime', p.mime, 'bytes', coalesce(p.real_bytes, p.declared_bytes), 'seq', p.seq,
      'created_at', p.created_at,
      'name', case when g.id is null then u.name else concat_ws(' ', g.first_name, g.last_name) end,
      'service', private.photo_service_ref(p.service_id),
      'ref', p.remote_ref, 'version', p.remote_version,
      's_ref', p.s_ref, 's_version', p.s_version, 's_bytes', p.s_bytes,
      'm_ref', p.m_ref, 'm_version', p.m_version, 'm_bytes', p.m_bytes)
    from public.photos p join public.photo_uploaders u on u.id = p.uploader_id
    left join public.guests g on g.id = u.guest_id and g.wedding_id = u.wedding_id
    where p.id = p_id), jsonb_build_object('ok', false));
$$;

-- ---------------------------------------------------------------------------------------------
-- EXECUTE: revoke from everybody first, then one role each.
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.photo_review(),
  private.photo_last_day(uuid),
  private.photo_gallery_on(uuid, boolean, timestamptz),
  private.photo_readable(uuid, timestamptz),
  private.photo_visible(public.photos, boolean, timestamptz),
  private.photo_mine(uuid, bytea, boolean),
  private.photo_names(uuid, boolean),
  private.photo_traffic_add(text, bigint, timestamptz),
  private.photo_play_way(public.photos, boolean),
  private.photo_play_how(public.photos, boolean, timestamptz),
  public.photo_gallery(bytea, bytea, bytea, boolean, timestamptz, uuid, integer, timestamptz),
  public.photo_gallery_take(uuid, text, integer, timestamptz),
  public.photo_play(bytea, uuid, timestamptz),
  public.photo_report(bytea, bytea, bytea, uuid, timestamptz),
  public.photo_tidy(timestamptz),
  public.photos_hide(uuid[]),
  public.photos_show(uuid[]),
  public.photo_traffic_month()
from public, anon, authenticated, service_role;

grant execute on function
  public.photo_gallery(bytea, bytea, bytea, boolean, timestamptz, uuid, integer, timestamptz),
  public.photo_gallery_take(uuid, text, integer, timestamptz),
  public.photo_play(bytea, uuid, timestamptz),
  public.photo_report(bytea, bytea, bytea, uuid, timestamptz),
  public.photo_tidy(timestamptz)
to service_role;

grant execute on function
  public.photos_hide(uuid[]),
  public.photos_show(uuid[]),
  public.photo_traffic_month()
to authenticated;
