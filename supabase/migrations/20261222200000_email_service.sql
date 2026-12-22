-- FEAT-2026-026 / E1 - The couple chooses and tests the e-mail service in the app (ADR-0010).
-- ADDITIVE ONLY: one table, one permission area, one private helper, five public functions. No existing row,
-- column, grant or function is touched. Needs 20261201100000_core.sql.
--
-- Rules (read before touching):
--   * public.email_services: one row per (wedding, service), service = gmail | resend. Changing service keeps the
--     data of the other one. A partial unique index allows ONE active row in the whole installation.
--   * `secret_box` (password or key, already encrypted by the server with AES-256-GCM) is readable by NOBODY:
--     table privileges are revoked from every API role first, then `authenticated` gets SELECT on every column
--     EXCEPT secret_box. `service_role` gets SELECT on id and wedding_id only (production gives none by default,
--     the local stack gives all: every grant here is explicit). Everything else, secret_box included, is read through
--     email_service_read().
--   * Permission area `email_service`: read and write for `partner` only. No direct INSERT/UPDATE/DELETE grant:
--     every write goes through the SECURITY DEFINER functions below (two partners saving together: the second
--     one gets `changed_elsewhere`, never a silent overwrite).
--   * Audit: who, when, which service. NEVER the address, the sender name, the reply-to or the ciphertext.
--   * Errors (P0001, message = code): changed_elsewhere, test_needed, other_wedding, not_configured,
--     invalid_field (detail `{field}:{reason}`). A caller without the area gets 42501.
--   * email_service_save(actor, service, expected_version|null, fields, secret|null, tested): SECRET KEY ONLY
--     (the server runs the access code and the test first; a partner's own session cannot write the box, the
--     test stamp or an address). It checks that `actor` is a partner with write permission and runs as that
--     user (auth.uid() = actor, so audit, author columns and Novità name the person). null version = create.
--     `null` secret keeps the stored one. A new secret, a new address or reply-to, or a new row need
--     tested = true (the server ran an accepted test first), otherwise `test_needed`: nothing is saved and the
--     previous data stays in use. Fields (jsonb keys, absent = keep): address, sender_name, reply_to,
--     guest_daily_cap (max 400 gmail, 1000 resend, null = app default). Resend needs reply_to.
--   * email_service_activate(service|null, expected_active|null): switches the installation to `service`
--     (null = switch off). Needs a test younger than 24 hours, a stored secret and no failure marked.
--   * email_service_clear(service, expected_version): removes the secret (and with it test, failure, activation).
--   * Service role only: email_service_read(wedding|null, service|null, with_secret) (no service = the active one;
--     with_secret = false leaves the box out, for pages that only need the state), email_service_report(id, version,
--     code), which marks a failure only if the row is still that version and does not move the version, and
--     email_service_test_take(actor), the test-mail limiter (5 in 10 minutes, 20 in 24 hours per wedding).
--   * Novità: saving a new secret or a new address/reply-to, switching on or off and removing write an
--     account_events row (who and what kind, never a value), visible to both partners.

-- ---------------------------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------------------------

create table public.email_services (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  service text not null check (service in ('gmail', 'resend')),
  address text check (address is null or (char_length(address) <= 254 and address !~ '\s')),
  sender_name text check (sender_name is null or char_length(sender_name) <= 80),
  reply_to text check (reply_to is null or (char_length(reply_to) <= 254 and reply_to !~ '\s')),
  guest_daily_cap integer,
  secret_box bytea check (secret_box is null or octet_length(secret_box) between 29 and 2048),
  secret_saved_at timestamptz,
  secret_saved_by uuid,
  tested_at timestamptz,
  is_active boolean not null default false,
  failed_code text check (failed_code is null or failed_code ~ '^[a-z0-9_]{1,40}$'),
  failed_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (wedding_id, service),
  constraint email_services_cap_check check (
    guest_daily_cap is null
    or guest_daily_cap between 1 and (case service when 'gmail' then 400 else 1000 end)),
  constraint email_services_secret_pair check ((secret_box is null) = (secret_saved_at is null)),
  constraint email_services_active_needs_secret check (not is_active or secret_box is not null)
);

-- One active service for the whole installation (one couple per installation).
create unique index email_services_one_active on public.email_services ((true)) where is_active;

insert into private.role_permissions (role, area, action)
values ('partner', 'email_service', 'read'), ('partner', 'email_service', 'write');

create trigger email_services_set_audit_cols before insert on public.email_services
  for each row execute function private.set_audit_cols();
-- Same as private.bump_version, except for a re-test of unchanged data (flag set by email_service_save, transaction
-- local): there only tested_at moves and the version stays.
create function private.email_services_bump_version()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if coalesce(current_setting('r2y.email_service_retest', true), 'off') = 'on' then
    new.version := old.version;
    return new;
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
revoke all on function private.email_services_bump_version() from public, anon, authenticated, service_role;
create trigger email_services_bump_version before update on public.email_services
  for each row execute function private.email_services_bump_version();
create trigger email_services_guard before update on public.email_services
  for each row execute function private.guard_row('service');
-- Who, when, which service: never the address, the names, the ciphertext.
create trigger email_services_audit after insert or update or delete on public.email_services
  for each row execute function private.audit_row('secret_box', 'address', 'sender_name', 'reply_to');

alter table public.email_services enable row level security;
create policy email_services_select on public.email_services for select to authenticated
  using (public.has_permission(wedding_id, 'email_service', 'read'));

revoke all on public.email_services from public, anon, authenticated, service_role;
grant select (id, wedding_id, service, address, sender_name, reply_to, guest_daily_cap, secret_saved_at,
  secret_saved_by, tested_at, is_active, failed_code, failed_at, version, created_at, created_by,
  updated_at, updated_by)
  on public.email_services to authenticated;
-- The secret key sees the identifiers only: the acceptance harnesses list the tables through what it can read
-- (PostgREST hides a table with no privilege). Address, names, state and the secret are reached only through
-- email_service_read.
grant select (id, wedding_id) on public.email_services to service_role;

-- ---------------------------------------------------------------------------------------------
-- Novità: five more kinds of account event (the widening keeps every old kind). Who and what, never a value.
-- ---------------------------------------------------------------------------------------------

alter table public.account_events drop constraint account_events_kind_check;
alter table public.account_events add constraint account_events_kind_check check (kind in (
  'partner_account_created', 'temp_code_set', 'code_changed', 'email_changed', 'invite_revoked',
  'email_service_secret', 'email_service_address', 'email_service_on', 'email_service_off', 'email_service_removed'
));

-- ---------------------------------------------------------------------------------------------
-- Helper: one text field. Returns the cleaned value (null = empty) or raises invalid_field.
-- ---------------------------------------------------------------------------------------------

create function private.email_service_clean(p_field text, p_value text)
returns text
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  v text := btrim(p_value, U&' \0009\00a0\3000');
  v_max integer := case p_field when 'sender_name' then 80 else 254 end;
begin
  if v is null or v = '' then
    return null;
  end if;
  if char_length(v) > v_max then
    raise exception 'invalid_field' using errcode = 'P0001', detail = p_field || ':too_long';
  end if;
  -- control characters, line breaks (header injection), direction flips
  if v ~ '[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069]' then
    raise exception 'invalid_field' using errcode = 'P0001', detail = p_field || ':control_char';
  end if;
  if p_field in ('address', 'reply_to')
     and v !~ '^[^@\s<>",;:()\[\]\\]+@[^@\s<>",;:()\[\]\\]+\.[^@\s<>",;:()\[\]\\]+$' then
    raise exception 'invalid_field' using errcode = 'P0001', detail = p_field || ':invalid_email';
  end if;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Writes (authenticated, partner)
-- ---------------------------------------------------------------------------------------------

create function public.email_service_save(
  p_actor uuid,
  p_service text,
  p_expected_version integer,
  p_fields jsonb,
  p_secret bytea,
  p_tested boolean
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid;
  v_prev_sub text := coalesce(current_setting('request.jwt.claim.sub', true), '');
  v_row public.email_services%rowtype;
  v_exists boolean;
  v_fields jsonb := coalesce(p_fields, '{}'::jsonb);
  v_key text;
  v_address text;
  v_sender text;
  v_reply text;
  v_cap integer;
  v_cap_max integer := 1000;
  v_changed boolean;
  v_id uuid;
begin
  -- Run as the actor for the rest of this transaction: wedding, permission, audit and author columns all read
  -- auth.uid(). Only the secret key can get here (EXECUTE), after the server checked the code and ran the test.
  if p_actor is null then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  perform set_config('request.jwt.claim.sub', p_actor::text, true);
  v_w := private.current_wedding_id();
  if v_w is null or not public.has_permission(v_w, 'email_service', 'write') then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if p_service is null or p_service not in ('gmail', 'resend') then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'service:unknown';
  end if;
  if p_service = 'gmail' then
    v_cap_max := 400;
  end if;
  if jsonb_typeof(v_fields) <> 'object' then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'fields:unknown';
  end if;
  for v_key in select k from jsonb_object_keys(v_fields) as k loop
    if v_key not in ('address', 'sender_name', 'reply_to', 'guest_daily_cap') then
      raise exception 'invalid_field' using errcode = 'P0001', detail = 'fields:unknown';
    end if;
  end loop;
  if p_secret is not null and octet_length(p_secret) not between 29 and 2048 then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'secret:invalid';
  end if;

  select * into v_row from public.email_services
  where wedding_id = v_w and service = p_service for update;
  v_exists := found;
  if v_exists and p_expected_version is distinct from v_row.version then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;
  if not v_exists and p_expected_version is not null then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;
  if not v_exists and p_secret is null then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'secret:required';
  end if;

  v_address := case when v_fields ? 'address'
    then private.email_service_clean('address', v_fields ->> 'address') else v_row.address end;
  v_sender := case when v_fields ? 'sender_name'
    then private.email_service_clean('sender_name', v_fields ->> 'sender_name') else v_row.sender_name end;
  v_reply := case when v_fields ? 'reply_to'
    then private.email_service_clean('reply_to', v_fields ->> 'reply_to') else v_row.reply_to end;
  if v_fields ? 'guest_daily_cap' then
    if jsonb_typeof(v_fields -> 'guest_daily_cap') = 'null' then
      v_cap := null;
    elsif jsonb_typeof(v_fields -> 'guest_daily_cap') = 'number'
          and (v_fields ->> 'guest_daily_cap')::numeric = trunc((v_fields ->> 'guest_daily_cap')::numeric)
          and (v_fields ->> 'guest_daily_cap')::numeric between 1 and 1000 then
      v_cap := (v_fields ->> 'guest_daily_cap')::integer;
    else
      raise exception 'invalid_field' using errcode = 'P0001', detail = 'guest_daily_cap:invalid';
    end if;
    if v_cap > v_cap_max then
      raise exception 'invalid_field' using errcode = 'P0001', detail = 'guest_daily_cap:too_high';
    end if;
  else
    v_cap := v_row.guest_daily_cap;
  end if;
  if v_address is null then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'address:required';
  end if;
  if p_service = 'resend' and v_reply is null then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'reply_to:required';
  end if;

  -- Credentials or where mail comes from: only after an accepted test; otherwise nothing is saved.
  v_changed := not v_exists or p_secret is not null
    or v_address is distinct from v_row.address or v_reply is distinct from v_row.reply_to;
  if v_changed and not coalesce(p_tested, false) then
    raise exception 'test_needed' using errcode = 'P0001';
  end if;

  if not v_exists then
    begin
      insert into public.email_services (wedding_id, service, address, sender_name, reply_to, guest_daily_cap,
        secret_box, secret_saved_at, secret_saved_by, tested_at)
      values (v_w, p_service, v_address, v_sender, v_reply, v_cap, p_secret, now(), auth.uid(), now())
      returning id into v_id;
    exception when unique_violation then
      raise exception 'changed_elsewhere' using errcode = 'P0001';
    end;
    perform private.record_account_event(v_w, 'email_service_secret', null);
    perform set_config('request.jwt.claim.sub', v_prev_sub, true);
    return jsonb_build_object('id', v_id, 'version', 1);
  end if;

  -- An accepted test of the same data only refreshes tested_at (and clears a failure, the test proved the access):
  -- the version stays, so a partner with the form open gets no false conflict.
  if coalesce(p_tested, false) and not v_changed
     and v_sender is not distinct from v_row.sender_name and v_cap is not distinct from v_row.guest_daily_cap then
    perform set_config('r2y.email_service_retest', 'on', true);
  end if;

  update public.email_services set
    address = v_address,
    sender_name = v_sender,
    reply_to = v_reply,
    guest_daily_cap = v_cap,
    secret_box = coalesce(p_secret, secret_box),
    secret_saved_at = case when p_secret is not null then now() else secret_saved_at end,
    secret_saved_by = case when p_secret is not null then auth.uid() else secret_saved_by end,
    tested_at = case when coalesce(p_tested, false) then now() else tested_at end,
    failed_code = case when coalesce(p_tested, false) then null else failed_code end,
    failed_at = case when coalesce(p_tested, false) then null else failed_at end
  where id = v_row.id
  returning id, version into v_id, v_row.version;
  perform set_config('r2y.email_service_retest', 'off', true);
  if p_secret is not null then
    perform private.record_account_event(v_w, 'email_service_secret', null);
  end if;
  if v_address is distinct from v_row.address or v_reply is distinct from v_row.reply_to then
    perform private.record_account_event(v_w, 'email_service_address', null);
  end if;
  perform set_config('request.jwt.claim.sub', v_prev_sub, true);
  return jsonb_build_object('id', v_id, 'version', v_row.version);
end;
$$;

create function public.email_service_activate(p_service text, p_expected_active text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.current_wedding_id();
  v_active public.email_services%rowtype;
  v_has_active boolean;
  v_target public.email_services%rowtype;
begin
  if v_w is null or not public.has_permission(v_w, 'email_service', 'write') then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if p_service is not null and p_service not in ('gmail', 'resend') then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'service:unknown';
  end if;

  -- One at a time: the unique index would catch a race, this gives the clean answer.
  perform pg_advisory_xact_lock(hashtextextended('r2y-email-service-active', 0));
  select * into v_active from public.email_services where is_active for update;
  v_has_active := found;
  if v_has_active and v_active.wedding_id <> v_w then
    raise exception 'other_wedding' using errcode = 'P0001';
  end if;
  if v_has_active and v_active.service is distinct from p_expected_active then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;
  if not v_has_active and p_expected_active is not null then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;

  if p_service is null then
    if v_has_active then
      update public.email_services set is_active = false where id = v_active.id;
      perform private.record_account_event(v_w, 'email_service_off', null);
    end if;
    return jsonb_build_object('active', null);
  end if;
  if v_has_active and v_active.service = p_service then
    return jsonb_build_object('active', p_service);
  end if;

  select * into v_target from public.email_services
  where wedding_id = v_w and service = p_service for update;
  if not found or v_target.secret_box is null then
    raise exception 'not_configured' using errcode = 'P0001';
  end if;
  if v_target.failed_code is not null
     or v_target.tested_at is null or v_target.tested_at < now() - interval '24 hours' then
    raise exception 'test_needed' using errcode = 'P0001';
  end if;

  if v_has_active then
    update public.email_services set is_active = false where id = v_active.id;
  end if;
  update public.email_services set is_active = true where id = v_target.id;
  perform private.record_account_event(v_w, 'email_service_on', null);
  return jsonb_build_object('active', p_service);
end;
$$;

create function public.email_service_clear(p_service text, p_expected_version integer)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.current_wedding_id();
  v_row public.email_services%rowtype;
  v_version integer;
begin
  if v_w is null or not public.has_permission(v_w, 'email_service', 'write') then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  select * into v_row from public.email_services
  where wedding_id = v_w and service = p_service for update;
  if not found then
    raise exception 'not_configured' using errcode = 'P0001';
  end if;
  if p_expected_version is distinct from v_row.version then
    raise exception 'changed_elsewhere' using errcode = 'P0001';
  end if;
  update public.email_services set
    secret_box = null, secret_saved_at = null, secret_saved_by = null, tested_at = null,
    failed_code = null, failed_at = null, is_active = false
  where id = v_row.id
  returning version into v_version;
  perform private.record_account_event(v_w, 'email_service_removed', null);
  return jsonb_build_object('id', v_row.id, 'version', v_version);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Server reads (service_role only)
-- ---------------------------------------------------------------------------------------------

-- The one door to secret_box (returned base64). No service = the active one. Null = nothing there.
create function public.email_service_read(
  p_wedding_id uuid default null,
  p_service text default null,
  p_with_secret boolean default true
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_row public.email_services%rowtype;
begin
  select * into v_row from public.email_services s
  where (p_wedding_id is null or s.wedding_id = p_wedding_id)
    and (case when p_service is null then s.is_active else s.service = p_service end)
  order by s.is_active desc, s.created_at
  limit 1;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'id', v_row.id, 'wedding_id', v_row.wedding_id, 'service', v_row.service, 'address', v_row.address,
    'sender_name', v_row.sender_name, 'reply_to', v_row.reply_to, 'guest_daily_cap', v_row.guest_daily_cap,
    'secret_saved_at', v_row.secret_saved_at,
    'tested_at', v_row.tested_at, 'is_active', v_row.is_active, 'failed_code', v_row.failed_code,
    'failed_at', v_row.failed_at, 'version', v_row.version)
    -- the ciphertext only when asked: pages read the state without ever handling it
    || case when coalesce(p_with_secret, true)
         then jsonb_build_object('secret_box', encode(v_row.secret_box, 'base64'))
         else '{}'::jsonb end;
end;
$$;

-- Marks a failure (the service refused the access): only if the row is still the version the caller used.
create function public.email_service_report(p_id uuid, p_version integer, p_code text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_n integer;
begin
  if p_code is null or p_code !~ '^[a-z0-9_]{1,40}$' then
    raise exception 'invalid_field' using errcode = 'P0001', detail = 'code:invalid';
  end if;
  -- A pure failure mark does not change the data: same flag as a re-test, so the version does not move and a
  -- partner with the form open gets no conflict.
  perform set_config('r2y.email_service_retest', 'on', true);
  update public.email_services set failed_code = p_code, failed_at = now()
  where id = p_id and version = p_version;
  get diagnostics v_n = row_count;
  perform set_config('r2y.email_service_retest', 'off', true);
  return v_n = 1;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Test-mail limiter (secret key only): rolling windows per wedding, 5 in 10 minutes and 20 in 24 hours. Same shape
-- as private.recovery_attempts: one row per ACCEPTED test, a refusal writes nothing, no address is kept.
-- ---------------------------------------------------------------------------------------------

create table private.email_service_tests (
  id bigint generated always as identity primary key,
  wedding_id uuid not null references public.weddings (id),
  at timestamptz not null default clock_timestamp()
);
create index email_service_tests_idx on private.email_service_tests (wedding_id, at);
alter table private.email_service_tests enable row level security;
revoke all on private.email_service_tests from public, anon, authenticated;

create function public.email_service_test_take(p_actor uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid;
  v_now timestamptz;
  v_10 integer;
  v_24 integer;
begin
  select m.wedding_id into v_w
  from public.memberships m
  join private.role_permissions rp on rp.role = m.role and rp.area = 'email_service' and rp.action = 'write'
  where m.user_id = p_actor
  order by m.created_at, m.wedding_id
  limit 1;
  if v_w is null then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('r2y-email-service-test:' || v_w::text, 0));
  v_now := clock_timestamp();  -- after the lock: waiting can take time
  delete from private.email_service_tests t
  where t.id in (
    select x.id from private.email_service_tests x
    where x.at <= v_now - interval '24 hours' for update skip locked
  );
  select count(*) filter (where t.at > v_now - interval '10 minutes'), count(*) into v_10, v_24
  from private.email_service_tests t
  where t.wedding_id = v_w and t.at > v_now - interval '24 hours';
  if v_10 >= 5 or v_24 >= 20 then
    return false;
  end if;
  insert into private.email_service_tests (wedding_id, at) values (v_w, v_now);
  return true;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- EXECUTE: revoke from everybody first, then grant explicitly.
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.email_service_clean(text, text),
  public.email_service_save(uuid, text, integer, jsonb, bytea, boolean),
  public.email_service_activate(text, text),
  public.email_service_clear(text, integer),
  public.email_service_read(uuid, text, boolean),
  public.email_service_report(uuid, integer, text),
  public.email_service_test_take(uuid)
from public, anon, authenticated, service_role;

-- A partner's own session: switch on/off and remove (no secret, no address involved).
grant execute on function
  public.email_service_activate(text, text),
  public.email_service_clear(text, integer)
to authenticated;

-- The secret key: everything. `save` is its alone (the server checks the access code and runs the test first);
-- activate and clear refuse it anyway: they need a signed-in partner (auth.uid() is null: 42501).
grant execute on function
  public.email_service_save(uuid, text, integer, jsonb, bytea, boolean),
  public.email_service_activate(text, text),
  public.email_service_clear(text, integer),
  public.email_service_read(uuid, text, boolean),
  public.email_service_report(uuid, integer, text),
  public.email_service_test_take(uuid)
to service_role;
