-- FEAT-2026-035 / T1 - Guest photos and videos: tables, shared rules and the couple's RPCs (plan "Data", ADR-0017).
-- ADDITIVE ONLY: eight new tables, private helpers and new functions. No existing table, row, function or grant is
-- touched. The server's RPCs are in 20261231200000_guest_photos_public.sql.
--
-- Rules (read before touching):
--   * The files live in the couple's external services; here are rows only.
--   * Area `guests`, no new permission. Every write goes through SECURITY DEFINER functions. `anon` and `service_role`
--     get NO table grant at all. `authenticated` gets SELECT by column and never: qr_hash, trial_hash, account_key,
--     secret_box, pending_box, upload_ref, device_hash, ip_key.
--   * No name in audit or events. `photos` and `photo_uploaders` are not audited (volume and names).
--   * 1 MB = 1,000,000 bytes, as phones say.
--   * Errors (P0001, message = code): changed_elsewhere, invalid_field (detail `{field}:{reason}`), no_service,
--     not_found. A caller without the area gets 42501.

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

create table public.photo_settings (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null unique references public.weddings (id),
  enabled boolean not null default false,
  stopped boolean not null default false,
  allow_videos boolean not null default true,
  max_photo_mb integer not null default 15 check (max_photo_mb between 1 and 50),
  max_video_mb integer not null default 100 check (max_video_mb between 1 and 500),
  max_guest_mb integer not null default 200 check (max_guest_mb between 10 and 5000),
  max_total_mb integer check (max_total_mb between 1 and 10000000),  -- null = all the usable space
  qr_id uuid,
  qr_hash bytea check (octet_length(qr_hash) = 32),
  trial_id uuid,
  trial_hash bytea check (octet_length(trial_hash) = 32),
  trial_until timestamptz,
  review_first boolean not null default false,  -- release 2
  guests_until date,                            -- release 2
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint photo_settings_qr_pair check ((qr_id is null) = (qr_hash is null)),
  constraint photo_settings_trial_pair check ((trial_id is null) = (trial_hash is null)
    and (trial_id is null) = (trial_until is null))
);
create unique index photo_settings_qr_hash on public.photo_settings (qr_hash);
create unique index photo_settings_trial_hash on public.photo_settings (trial_hash);

-- One row per (wedding, kind, account). state: on; paused = "Non usarlo più" (old files stay visible); off =
-- "Scollega" (no secret). A first connection waits on a row `off` with no account_key, holding only pending_box.
create table public.photo_services (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  kind text not null check (kind in ('drive', 'b2', 'r2')),
  state text not null default 'off' check (state in ('on', 'paused', 'off')),
  account_key bytea check (octet_length(account_key) = 32),
  config jsonb not null default '{}'::jsonb
    check (jsonb_typeof(config) = 'object' and octet_length(config::text) <= 1000),
  secret_box bytea check (octet_length(secret_box) between 29 and 2048),
  pending_box bytea check (octet_length(pending_box) between 29 and 2048),
  pending_at timestamptz,
  upload_way text not null default 'direct' check (upload_way in ('direct', 'relay')),
  checked_at timestamptz,
  check_code text check (check_code ~ '^[A-Z0-9-]{1,40}$'),
  space_limit bigint check (space_limit >= 0),
  space_used bigint check (space_used >= 0),
  space_checked_at timestamptz,
  failed_code text check (failed_code ~ '^[A-Z0-9-]{1,40}$'),
  failed_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, wedding_id),
  unique (wedding_id, kind, account_key),
  constraint photo_services_pending_pair check ((pending_box is null) = (pending_at is null)),
  constraint photo_services_state_secret check (
    case when state = 'off' then secret_box is null else secret_box is not null and account_key is not null end)
);
create unique index photo_services_one_live on public.photo_services (wedding_id, kind) where state <> 'off';
create unique index photo_services_one_waiting on public.photo_services (wedding_id, kind) where account_key is null;

-- Who uploads: a phone (device_hash) or, from release 2, a guest of the list (guest_id).
create table public.photo_uploaders (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  guest_id uuid,
  device_hash bytea check (octet_length(device_hash) = 32),
  name text check (char_length(name) between 2 and 40),
  trial boolean not null default false,
  notice_at timestamptz,
  blocked_at timestamptz,
  ip_key bytea check (octet_length(ip_key) = 32),  -- emptied after a day
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),  -- last name given or file started
  unique (id, wedding_id),
  unique (wedding_id, device_hash, trial),
  foreign key (guest_id, wedding_id) references public.guests (id, wedding_id) on delete set null (guest_id),
  constraint photo_uploaders_one_identity check (guest_id is null or device_hash is null)
);
create index photo_uploaders_ip on public.photo_uploaders (wedding_id, ip_key, created_at) where ip_key is not null;

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  uploader_id uuid not null,
  service_id uuid not null,
  state text not null default 'uploading' check (state in ('uploading', 'ready', 'hidden', 'reported', 'deleting')),
  trial boolean not null default false,
  kind text not null check (kind in ('photo', 'video')),
  mime text not null check (mime ~ '^(image|video)/[a-z0-9.+-]{1,60}$'),
  declared_bytes bigint not null check (declared_bytes > 0),
  real_bytes bigint check (real_bytes >= 0),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  remote_ref text check (char_length(remote_ref) <= 1024),
  remote_version text check (char_length(remote_version) <= 1024),
  upload_ref text check (char_length(upload_ref) <= 2048),  -- secret: whoever has it can write
  upload_way text not null default 'direct' check (upload_way in ('direct', 'relay')),
  reserved_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  finished_at timestamptz,
  tried_at timestamptz,  -- last time the daily job was given the removal
  seq bigint generated always as identity,
  last_error text check (last_error ~ '^[A-Za-z0-9_-]{1,40}$'),
  s_ref text check (char_length(s_ref) <= 1024),
  s_version text check (char_length(s_version) <= 1024),
  s_bytes integer check (s_bytes between 1 and 1000000),
  m_ref text check (char_length(m_ref) <= 1024),
  m_version text check (char_length(m_version) <= 1024),
  m_bytes integer check (m_bytes between 1 and 1000000),
  width integer check (width between 1 and 100000),
  height integer check (height between 1 and 100000),
  duration_ms integer check (duration_ms between 0 and 86400000),
  codec text check (char_length(codec) <= 80 and codec ~ '^[A-Za-z0-9 .,_-]*$'),
  -- limits (FEAT-2026-035 security round), never read by the browser
  received_at timestamptz,  -- first bytes of the file we know the phone really sent
  address_id uuid,  -- the QR or trial the upload was last started with
  ip_key bytea check (octet_length(ip_key) = 32),  -- emptied after a day
  s_tries smallint not null default 0,
  m_tries smallint not null default 0,
  relay_bytes bigint not null default 0,
  created_at timestamptz not null default now(),
  foreign key (uploader_id, wedding_id) references public.photo_uploaders (id, wedding_id),
  foreign key (service_id, wedding_id) references public.photo_services (id, wedding_id)
);
-- BR14: the same file of the same guest is kept once.
create unique index photos_once on public.photos (uploader_id, fingerprint) where state <> 'deleting';
create index photos_by_wedding on public.photos (wedding_id, created_at desc, id);
create index photos_by_service on public.photos (service_id);
create index photos_by_state on public.photos (state, tried_at) where state in ('uploading', 'deleting');

-- What the couple did, for Novità (BR21): who, what, how many. Never a name.
create table public.photo_events (
  id bigint generated always as identity primary key,
  wedding_id uuid not null references public.weddings (id),
  kind text not null check (kind in ('switched_on', 'switched_off', 'stopped', 'reopened', 'limits_changed',
    'qr_created', 'qr_changed', 'trial_started', 'service_connected', 'service_paused', 'service_disconnected',
    'photos_deleted', 'all_deleted', 'trial_deleted', 'uploader_renamed', 'uploader_blocked', 'uploader_unblocked')),
  service_kind text check (service_kind in ('drive', 'b2', 'r2')),
  n integer not null default 1 check (n >= 0),
  actor_id uuid,
  at timestamptz not null default now()
);
create index photo_events_by_wedding on public.photo_events (wedding_id, at desc);

-- Remote objects left to remove, whose photo row is already gone or moved on.
create table private.photo_trash (
  id bigint generated always as identity primary key,
  wedding_id uuid not null references public.weddings (id),
  service_id uuid not null references public.photo_services (id),
  ref text not null,
  version text,
  upload_ref text,
  bytes bigint not null default 0,  -- it takes room until it is really removed
  finished_at timestamptz,
  at timestamptz not null default now(),
  tried_at timestamptz
);

-- Our own count of the bytes that pass through our functions (plan P3). One installation: not per wedding.
create table private.photo_traffic (
  day date not null,
  purpose text not null check (purpose in ('relay', 'guest', 'preview', 'original', 'watch')),
  bytes bigint not null check (bytes >= 0),
  primary key (day, purpose)
);

-- Counters of the public page, per phone or per IP (digests): calls in 10-minute slots, bytes in hour slots.
create table private.photo_hits (
  key bytea not null check (octet_length(key) = 32),
  what text not null,
  slot timestamptz not null,
  n bigint not null,
  primary key (key, what, slot)
);
create index photo_hits_calls on private.photo_hits (slot) where what <> 'bytes';

-- ---------------------------------------------------------------------------------------------
-- Triggers: audit columns, version, immutables. Technical writes (space, failure, QR, trial) set the
-- transaction-local flag r2y.photo_quiet so that a partner with the form open gets no false conflict.
-- ---------------------------------------------------------------------------------------------

create function private.photo_bump_version()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if coalesce(current_setting('r2y.photo_quiet', true), 'off') = 'on' then
    new.version := old.version;
    return new;
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

create trigger photo_settings_set_audit_cols before insert on public.photo_settings
  for each row execute function private.set_audit_cols();
create trigger photo_settings_bump_version before update on public.photo_settings
  for each row execute function private.photo_bump_version();
create trigger photo_settings_guard before update on public.photo_settings
  for each row execute function private.guard_row();
create trigger photo_settings_audit after insert or update or delete on public.photo_settings
  for each row execute function private.audit_row('qr_hash', 'trial_hash');

create trigger photo_services_set_audit_cols before insert on public.photo_services
  for each row execute function private.set_audit_cols();
create trigger photo_services_bump_version before update on public.photo_services
  for each row execute function private.photo_bump_version();
create trigger photo_services_guard before update on public.photo_services
  for each row execute function private.guard_row('kind');
create trigger photo_services_audit after insert or update or delete on public.photo_services
  for each row execute function private.audit_row('account_key', 'secret_box', 'pending_box');

-- ---------------------------------------------------------------------------------------------
-- RLS and grants: everything revoked first (the local stack grants by default), then explicit.
-- ---------------------------------------------------------------------------------------------

alter table public.photo_settings enable row level security;
alter table public.photo_services enable row level security;
alter table public.photo_uploaders enable row level security;
alter table public.photos enable row level security;
alter table public.photo_events enable row level security;
alter table private.photo_trash enable row level security;
alter table private.photo_traffic enable row level security;
alter table private.photo_hits enable row level security;

create policy photo_settings_select on public.photo_settings for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
create policy photo_services_select on public.photo_services for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
create policy photo_uploaders_select on public.photo_uploaders for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
create policy photos_select on public.photos for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
create policy photo_events_select on public.photo_events for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));

revoke all on public.photo_settings, public.photo_services, public.photo_uploaders, public.photos, public.photo_events
  from public, anon, authenticated, service_role;
revoke all on private.photo_trash, private.photo_traffic, private.photo_hits from public, anon, authenticated, service_role;
revoke all on sequence public.photos_seq_seq, public.photo_events_id_seq, private.photo_trash_id_seq
  from public, anon, authenticated, service_role;

grant select (id, wedding_id, enabled, stopped, allow_videos, max_photo_mb, max_video_mb, max_guest_mb, max_total_mb,
  qr_id, trial_id, trial_until, review_first, guests_until, version, created_at, created_by, updated_at, updated_by)
  on public.photo_settings to authenticated;
grant select (id, wedding_id, kind, state, config, pending_at, upload_way, checked_at, check_code, space_limit,
  space_used, space_checked_at, failed_code, failed_at, version, created_at, created_by, updated_at, updated_by)
  on public.photo_services to authenticated;
grant select (id, wedding_id, guest_id, name, trial, notice_at, blocked_at, created_at)
  on public.photo_uploaders to authenticated;
grant select (id, wedding_id, uploader_id, service_id, state, trial, kind, mime, declared_bytes, real_bytes,
  fingerprint, remote_ref, remote_version, upload_way, reserved_at, seen_at, finished_at, tried_at, seq, last_error,
  s_ref, s_version, s_bytes, m_ref, m_version, m_bytes, width, height, duration_ms, codec, created_at)
  on public.photos to authenticated;
grant select on public.photo_events to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Shared rules (private: reached only through the RPCs)
-- ---------------------------------------------------------------------------------------------

-- BR1: from the day before the wedding to the 30th day after, Rome days; both null without a chosen date.
create function private.photo_window(p_wedding uuid)
returns table (opens_on date, closes_on date)
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select e - 31, e from (select private.rsvp_expires_on(p_wedding) as e) x;
$$;

-- The ONE order of the services (D2): Drive, Cloudflare R2, Backblaze B2.
create function private.photo_service_order(p_kind text)
returns integer
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select case p_kind when 'drive' then 1 when 'r2' then 2 when 'b2' then 3 end;
$$;

-- The budgets in 30 rolling days (P3): the relay 5 GB, everything our functions send 8 GB, videos watched 60 GB.
-- What guests cause (relay and their previews) stops at 6 GB: 2 GB are always the couple's.
create function private.photo_traffic_fits(p_purpose text, p_bytes bigint, p_now timestamptz)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  with used as (
    select t.purpose, t.bytes from private.photo_traffic t
    where t.day > (coalesce(p_now, now()) at time zone 'Europe/Rome')::date - 30
  )
  select case
    when p_purpose = 'watch' then
      coalesce((select sum(bytes) from used where purpose = 'watch'), 0) + p_bytes <= 60000000000
    else
      coalesce((select sum(bytes) from used where purpose <> 'watch'), 0) + p_bytes <= 8000000000
      and (p_purpose <> 'relay'
        or coalesce((select sum(bytes) from used where purpose = 'relay'), 0) + p_bytes <= 5000000000)
      and (p_purpose not in ('relay', 'guest')
        or coalesce((select sum(bytes) from used where purpose in ('relay', 'guest')), 0) + p_bytes <= 6000000000)
  end;
$$;

-- A reservation counts while the phone shows up (15 minutes, 2 hours once bytes arrived) and never after 24
-- (plan P1, BR11). A lapsed one is taken again if it still fits.
create function private.photo_reserved(
  p_reserved timestamptz, p_seen timestamptz, p_received timestamptz, p_now timestamptz)
returns boolean
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select p_seen > p_now - case when p_received is null then interval '15 minutes' else interval '2 hours' end
    and p_reserved > p_now - interval '24 hours';
$$;

-- What a file takes from the allowance of a guest and of the total: sent files and live reservations.
create function private.photo_taken(p public.photos, p_now timestamptz)
returns bigint
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select case
    when p.state in ('ready', 'hidden', 'reported') then coalesce(p.real_bytes, p.declared_bytes)
    when p.state = 'uploading' and private.photo_reserved(p.reserved_at, p.seen_at, p.received_at, p_now) then p.declared_bytes
    else 0
  end;
$$;

-- "Ti restano": the lower of the guest's and the total allowance (DES-3). p_exclude: the file being decided.
-- Trial files count against trial files only (AC8); they still take room in the service.
create function private.photo_space_left(
  p_wedding uuid, p_uploader uuid, p_trial boolean, p_now timestamptz, p_exclude uuid default null,
  p_total boolean default true)  -- false = the guest's own allowance only
returns bigint
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select greatest(0, least(
    s.max_guest_mb::bigint * 1000000 - coalesce((
      select sum(private.photo_taken(p, p_now)) from public.photos p
      where p.uploader_id = p_uploader and p.id is distinct from p_exclude), 0),
    case when p_total and s.max_total_mb is not null then s.max_total_mb::bigint * 1000000 - coalesce((
      select sum(private.photo_taken(p, p_now)) from public.photos p
      where p.wedding_id = p_wedding and p.trial = p_trial and p.id is distinct from p_exclude), 0) end))::bigint
  from public.photo_settings s where s.wedding_id = p_wedding;
$$;

-- Room left in a service, by our count (BR11): 1 GB stays free in Google, 0.5 GB elsewhere. null = no limit known.
-- What the last check of the service did not see yet (files sent since, reservations, files waiting to be removed)
-- is added to its "used".
create function private.photo_room(p_service public.photo_services, p_now timestamptz)
returns bigint
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select case when coalesce(p_service.space_limit, case when p_service.kind <> 'drive' then 10000000000 end) is null
    then null
    else coalesce(p_service.space_limit, 10000000000)
      - case when p_service.kind = 'drive' then 1000000000 else 500000000 end
      - coalesce(p_service.space_used, 0)
      - coalesce((
          select sum(
            case
              when p.state = 'uploading' then
                case when private.photo_reserved(p.reserved_at, p.seen_at, p.received_at, p_now)
                  then p.declared_bytes else 0 end
              when p.state = 'deleting' and p.finished_at is null and p.received_at is null then 0
              else coalesce(p.real_bytes, p.declared_bytes)
            end + coalesce(p.s_bytes, 0) + coalesce(p.m_bytes, 0))
          from public.photos p
          where p.service_id = p_service.id
            and (p.finished_at is null or p.finished_at > coalesce(p_service.space_checked_at, '-infinity'::timestamptz))
        ), 0)::bigint
      - coalesce((
          select sum(t.bytes) from private.photo_trash t
          where t.service_id = p_service.id
            and (t.finished_at is null or t.finished_at > coalesce(p_service.space_checked_at, '-infinity'::timestamptz))
        ), 0)::bigint
  end;
$$;

-- The first service that can take this file: on, not failed, with room, in the one order (after p_after).
-- A Drive that sends through our server is skipped once that way's budget is used up.
-- Is a service skipped by new files? "No answer" (RETE, TEMPO, 5xx) for 10 minutes, then the next guest tries it
-- again; a real refusal (access revoked, folder or bucket gone, full) until reconnection or a good job.
create function private.photo_down(p_code text, p_at timestamptz, p_now timestamptz)
returns boolean
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select p_code is not null
    and (p_code !~ '-(RETE|TEMPO|5[0-9]{2})$' or coalesce(p_at > p_now - interval '10 minutes', true));
$$;

create function private.photo_pick(p_wedding uuid, p_bytes bigint, p_now timestamptz, p_after integer default 0)
returns uuid
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select s.id from public.photo_services s
  where s.wedding_id = p_wedding and s.state = 'on' and not private.photo_down(s.failed_code, s.failed_at, p_now)
    and private.photo_service_order(s.kind) > p_after
    and coalesce(private.photo_room(s, p_now) >= p_bytes, true)
    and (s.upload_way <> 'relay' or private.photo_traffic_fits('relay', p_bytes, p_now))
  order by private.photo_service_order(s.kind)
  limit 1;
$$;

-- "In tutto" used up (BR12): under 100 KB left, less than any photo.
create function private.photo_full(p_wedding uuid, p_trial boolean, p_now timestamptz)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select exists (select 1 from public.photo_settings s where s.wedding_id = p_wedding and s.max_total_mb is not null
    and s.max_total_mb::bigint * 1000000 - coalesce((select sum(private.photo_taken(p, p_now)) from public.photos p
      where p.wedding_id = p_wedding and p.trial = p_trial), 0) < 100000);
$$;

create function private.photo_usable(p_wedding uuid)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select exists (select 1 from public.photo_services s
    where s.wedding_id = p_wedding and s.state = 'on' and not private.photo_down(s.failed_code, s.failed_at, now()));
$$;

-- A guest's name: trimmed, one space, 2-40, no control or direction characters. null = not valid.
create function private.photo_name(p_name text)
returns text
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select case
    when v ~ '[\u0000-\u001F\u007F-\u009F\u061C\u200B\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069]' then null
    when char_length(v) between 2 and 40 then v
  end
  from (select btrim(regexp_replace(coalesce(p_name, ''), '[ \t\u00A0\u3000]+', ' ', 'g'), ' ') as v) x;
$$;

create function private.photo_event(p_wedding uuid, p_kind text, p_n integer default 1, p_service_kind text default null)
returns void
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  insert into public.photo_events (wedding_id, kind, n, service_kind, actor_id)
  values (p_wedding, p_kind, p_n, p_service_kind, (select auth.uid()));
$$;

-- The wedding of the caller, or 42501.
create function private.photo_require(p_action text)
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.current_wedding_id();
begin
  if v_w is null or not public.has_permission(v_w, 'guests', p_action) then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  return v_w;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The couple's RPCs (their own session only)
-- ---------------------------------------------------------------------------------------------

-- p_version null or 0 = no row yet. p_fields: enabled, stopped, allow_videos, max_photo_mb, max_video_mb,
-- max_guest_mb, max_total_mb (null = all); absent = keep.
create function public.photo_settings_save(p_version integer, p_fields jsonb)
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
begin
  if jsonb_typeof(v_fields) <> 'object' then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'fields:unknown';
  end if;
  for v_key, v_value in select key, value from jsonb_each(v_fields) loop
    v_type := jsonb_typeof(v_value);
    if v_key in ('enabled', 'stopped', 'allow_videos') then
      if v_type <> 'boolean' then
        raise exception 'invalid_field' using errcode = 'P0001', detail = v_key || ':invalid';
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
      max_guest_mb = v_new.max_guest_mb, max_total_mb = v_new.max_total_mb
    where id = v_old.id returning * into v_new;
    if v_new.enabled <> v_old.enabled then
      perform private.photo_event(v_w, case when v_new.enabled then 'switched_on' else 'switched_off' end);
    end if;
    if v_new.stopped <> v_old.stopped then
      perform private.photo_event(v_w, case when v_new.stopped then 'stopped' else 'reopened' end);
    end if;
    if (v_new.allow_videos, v_new.max_photo_mb, v_new.max_video_mb, v_new.max_guest_mb, v_new.max_total_mb)
       is distinct from
       (v_old.allow_videos, v_old.max_photo_mb, v_old.max_video_mb, v_old.max_guest_mb, v_old.max_total_mb) then
      perform private.photo_event(v_w, 'limits_changed');
    end if;
  end if;
  return jsonb_build_object('version', v_new.version);
end;
$$;

-- Creates the QR (p_old_id null) or "Cambia il codice": the old hash is gone at once (BR6).
create function public.photo_qr_set(p_old_id uuid, p_id uuid, p_hash bytea)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.photo_require('write');
  v_current uuid;
begin
  if p_id is null or p_hash is null or octet_length(p_hash) <> 32 then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'qr:invalid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('photos:' || v_w::text, 0));
  insert into public.photo_settings (wedding_id) values (v_w) on conflict (wedding_id) do nothing;
  select qr_id into v_current from public.photo_settings where wedding_id = v_w for update;
  if v_current is distinct from p_old_id then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;
  -- Who reserved space with the old code and never sent a byte keeps no space.
  if v_current is not null then
    update public.photos set seen_at = least(seen_at, now() - interval '2 hours')
    where wedding_id = v_w and state = 'uploading' and not trial and received_at is null;
  end if;
  perform set_config('r2y.photo_quiet', 'on', true);
  update public.photo_settings set qr_id = p_id, qr_hash = p_hash where wedding_id = v_w;
  perform set_config('r2y.photo_quiet', 'off', true);
  perform private.photo_event(v_w, case when v_current is null then 'qr_created' else 'qr_changed' end);
end;
$$;

-- "Fai una prova": a link valid 72 hours. Returns when it ends.
create function public.photo_trial_set(p_id uuid, p_hash bytea)
returns timestamptz
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.photo_require('write');
  v_until timestamptz := now() + interval '72 hours';
begin
  if p_id is null or p_hash is null or octet_length(p_hash) <> 32 then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'trial:invalid';
  end if;
  insert into public.photo_settings (wedding_id) values (v_w) on conflict (wedding_id) do nothing;
  perform set_config('r2y.photo_quiet', 'on', true);
  update public.photo_settings set trial_id = p_id, trial_hash = p_hash, trial_until = v_until where wedding_id = v_w;
  perform set_config('r2y.photo_quiet', 'off', true);
  perform private.photo_event(v_w, 'trial_started');
  return v_until;
end;
$$;

-- "Non usarlo più": no new file goes there, the old ones stay visible.
create function public.photo_service_pause(p_kind text, p_version integer)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.photo_require('write');
  v_row public.photo_services;
begin
  select * into v_row from public.photo_services
  where wedding_id = v_w and kind = p_kind and state <> 'off' for update;
  if not found or p_version is distinct from v_row.version then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;
  if v_row.state = 'on' then
    update public.photo_services set state = 'paused' where id = v_row.id returning * into v_row;
    perform private.photo_event(v_w, 'service_paused', 1, p_kind);
  end if;
  return jsonb_build_object('id', v_row.id, 'version', v_row.version);
end;
$$;

-- "Scollega": the secret goes, the files stay in the service until the same account is connected again.
create function public.photo_service_disconnect(p_kind text, p_version integer)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.photo_require('write');
  v_row public.photo_services;
begin
  select * into v_row from public.photo_services
  where wedding_id = v_w and kind = p_kind and state <> 'off' for update;
  if not found or p_version is distinct from v_row.version then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;
  update public.photo_services set state = 'off', secret_box = null, pending_box = null, pending_at = null,
    failed_code = null, failed_at = null, check_code = null
  where id = v_row.id returning * into v_row;
  perform private.photo_event(v_w, 'service_disconnected', 1, p_kind);
  return jsonb_build_object('id', v_row.id, 'version', v_row.version);
end;
$$;

-- Marks files "deleting" (hidden at once, space back). The server removes them from the service (photo_sweep,
-- photo_deleted). Ids of another wedding are ignored; an id already deleting is not an error (BR20).
create function public.photos_delete(p_ids uuid[])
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
  update public.photos set state = 'deleting', tried_at = null
  where wedding_id = v_w and id = any (p_ids) and state <> 'deleting';
  get diagnostics v_n = row_count;
  if v_n > 0 then
    perform private.photo_event(v_w, 'photos_deleted', v_n);
  end if;
  return jsonb_build_object('count', v_n, 'ids', coalesce((
    select jsonb_agg(p.id) from public.photos p
    where p.wedding_id = v_w and p.id = any (p_ids) and p.state = 'deleting'), '[]'::jsonb));
end;
$$;

-- "Elimina le prove" (true) or "Elimina tutte le foto e i video" (false, trials included, BR18).
create function public.photos_delete_all(p_trial_only boolean)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.photo_require('write');
  v_n integer;
begin
  if p_trial_only is null then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'trial_only:invalid';
  end if;
  update public.photos set state = 'deleting', tried_at = null
  where wedding_id = v_w and state <> 'deleting' and (not p_trial_only or trial);
  get diagnostics v_n = row_count;
  if not p_trial_only then
    -- the names go too; a phone the couple blocked stays blocked
    delete from public.photo_uploaders u
    where u.wedding_id = v_w and u.blocked_at is null
      and not exists (select 1 from public.photos p where p.uploader_id = u.id);
    update public.photo_uploaders u set name = null, notice_at = null
    where u.wedding_id = v_w and u.blocked_at is null
      and not exists (select 1 from public.photos p where p.uploader_id = u.id and p.state <> 'deleting');
  end if;
  if v_n > 0 then
    perform private.photo_event(v_w, case when p_trial_only then 'trial_deleted' else 'all_deleted' end, v_n);
  end if;
  return jsonb_build_object('count', v_n);
end;
$$;

create function public.photo_uploader_rename(p_id uuid, p_name text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.photo_require('write');
  v_name text := private.photo_name(p_name);
begin
  if v_name is null then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'name:invalid';
  end if;
  update public.photo_uploaders set name = v_name where id = p_id and wedding_id = v_w;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  perform private.photo_event(v_w, 'uploader_renamed');
  return v_name;
end;
$$;

create function public.photo_uploader_block(p_id uuid, p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.photo_require('write');
  v_was timestamptz;
begin
  if p_on is null then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'on:invalid';
  end if;
  select blocked_at into v_was from public.photo_uploaders where id = p_id and wedding_id = v_w for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if (v_was is not null) <> p_on then
    update public.photo_uploaders set blocked_at = case when p_on then now() end where id = p_id;
    if p_on then  -- what it reserved comes back at once
      update public.photos set seen_at = least(seen_at, now() - interval '2 hours')
      where uploader_id = p_id and state = 'uploading';
    end if;
    perform private.photo_event(v_w, case when p_on then 'uploader_blocked' else 'uploader_unblocked' end);
  end if;
  return p_on;
end;
$$;

-- Counts and space by service and by person. Bytes: sent files (originals); `sending` and `reserved` are the
-- unfinished uploads holding space now, so that the couple sees (and can block) who holds it.
create function public.photo_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.photo_require('read');
  v_now timestamptz := now();
begin
  return jsonb_build_object(
    'window', (select jsonb_build_object('opens_on', w.opens_on, 'closes_on', w.closes_on)
               from private.photo_window(v_w) w),
    'usable', private.photo_usable(v_w),
    'totals', (select jsonb_build_object(
        'files', count(*) filter (where p.state in ('ready', 'hidden', 'reported') and not p.trial),
        'photos', count(*) filter (where p.state in ('ready', 'hidden', 'reported') and not p.trial and p.kind = 'photo'),
        'videos', count(*) filter (where p.state in ('ready', 'hidden', 'reported') and not p.trial and p.kind = 'video'),
        'bytes', coalesce(sum(p.real_bytes) filter (where p.state in ('ready', 'hidden', 'reported') and not p.trial), 0),
        'trial_files', count(*) filter (where p.state <> 'deleting' and p.trial),
        'deleting', count(*) filter (where p.state = 'deleting'))
      from public.photos p where p.wedding_id = v_w),
    'services', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'kind', s.kind, 'state', s.state, 'version', s.version,
        'files', (select count(*) from public.photos p where p.service_id = s.id and p.state in ('ready', 'hidden', 'reported')),
        'bytes', (select coalesce(sum(p.real_bytes), 0) from public.photos p
                  where p.service_id = s.id and p.state in ('ready', 'hidden', 'reported')),
        'deleting', (select count(*) from public.photos p where p.service_id = s.id and p.state = 'deleting'),
        'space_limit', s.space_limit, 'space_used', s.space_used,
        'room', greatest(0, private.photo_room(s, v_now)))
        order by private.photo_service_order(s.kind), s.created_at)
      from public.photo_services s where s.wedding_id = v_w and s.account_key is not null), '[]'::jsonb),
    'uploaders', coalesce((select jsonb_agg(jsonb_build_object(
        'id', u.id, 'name', u.name, 'from', case when u.device_hash is null then 'link' else 'qr' end,
        'trial', u.trial, 'blocked', u.blocked_at is not null, 'created_at', u.created_at,
        'files', f.files, 'bytes', f.bytes, 'sending', r.sending, 'reserved', r.reserved)
        order by u.created_at, u.id)
      from public.photo_uploaders u
      cross join lateral (
        select count(*) as files, coalesce(sum(p.real_bytes), 0) as bytes from public.photos p
        where p.uploader_id = u.id and p.state in ('ready', 'hidden', 'reported')) f
      cross join lateral (
        select count(*) as sending, coalesce(sum(p.declared_bytes), 0) as reserved from public.photos p
        where p.uploader_id = u.id and p.state = 'uploading'
          and private.photo_reserved(p.reserved_at, p.seen_at, p.received_at, v_now)) r
      where u.wedding_id = v_w and (f.files > 0 or r.sending > 0 or u.blocked_at is not null)), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- EXECUTE: revoke from everybody first, then the couple's session only (not the secret key).
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.photo_bump_version(),
  private.photo_window(uuid),
  private.photo_service_order(text),
  private.photo_traffic_fits(text, bigint, timestamptz),
  private.photo_reserved(timestamptz, timestamptz, timestamptz, timestamptz),
  private.photo_taken(public.photos, timestamptz),
  private.photo_space_left(uuid, uuid, boolean, timestamptz, uuid, boolean),
  private.photo_room(public.photo_services, timestamptz),
  private.photo_down(text, timestamptz, timestamptz),
  private.photo_pick(uuid, bigint, timestamptz, integer),
  private.photo_full(uuid, boolean, timestamptz),
  private.photo_usable(uuid),
  private.photo_name(text),
  private.photo_event(uuid, text, integer, text),
  private.photo_require(text),
  public.photo_settings_save(integer, jsonb),
  public.photo_qr_set(uuid, uuid, bytea),
  public.photo_trial_set(uuid, bytea),
  public.photo_service_pause(text, integer),
  public.photo_service_disconnect(text, integer),
  public.photos_delete(uuid[]),
  public.photos_delete_all(boolean),
  public.photo_uploader_rename(uuid, text),
  public.photo_uploader_block(uuid, boolean),
  public.photo_overview()
from public, anon, authenticated, service_role;

grant execute on function
  public.photo_settings_save(integer, jsonb),
  public.photo_qr_set(uuid, uuid, bytea),
  public.photo_trial_set(uuid, bytea),
  public.photo_service_pause(text, integer),
  public.photo_service_disconnect(text, integer),
  public.photos_delete(uuid[]),
  public.photos_delete_all(boolean),
  public.photo_uploader_rename(uuid, text),
  public.photo_uploader_block(uuid, boolean),
  public.photo_overview()
to authenticated;
