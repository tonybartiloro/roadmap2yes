-- FEAT-2026-039 - Phone alerts when a guest answers (ADR-0022). ADDITIVE: three new tables, nine new functions and
-- one trigger on account_events. No existing table, row or function changes: the old code keeps working.
--
-- Rules (read before touching):
--   * No name is stored: the text of an alert is made when it is sent. Nothing here is audited or logged.
--   * The address a phone gives to be reached and its keys are readable by NO session, only by the secret key.
--   * Only the addresses of the known push services can be stored (the server calls them).
--   * The guest's answer never goes through here: the app calls push_note after it is saved.

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

-- The pair of keys the app signs with (VAPID), one per wedding. secret_box = the private key, encrypted by the app.
create table public.push_keys (
  wedding_id uuid primary key references public.weddings (id),
  public_key bytea not null check (octet_length(public_key) = 65),
  secret_box bytea not null check (octet_length(secret_box) between 29 and 2048),
  created_at timestamptz not null default now()
);

create table public.push_devices (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null,
  user_id uuid not null,
  endpoint text not null unique check (
    char_length(endpoint) <= 1000
    and endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+(push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com))/[!-~]*$'),
  p256dh bytea not null check (octet_length(p256dh) = 65),
  auth bytea not null check (octet_length(auth) = 16),
  kind text not null check (kind in ('iPhone', 'iPad', 'Android', 'Mac', 'Windows', 'Computer')),
  show_names boolean not null default false,
  -- Guests whose answer this person has not seen yet (ids only).
  unseen uuid[] not null default '{}',
  -- There is something to say that no alert has taken yet.
  pending boolean not null default false,
  -- The alert being sent: push_done counts only for this one.
  claim uuid,
  -- apart from `claim`: a test tapped while a real alert is on its way must not take its place
  test_claim uuid,
  last_status text check (last_status in ('sent', 'retry', 'refused')),
  -- At most 60 alerts per Rome day, at most 5 test alerts in 10 minutes.
  sent_day date,
  sent_count integer not null default 0,
  tests timestamptz[] not null default '{}',
  created_at timestamptz not null default now(),
  -- Who leaves the wedding loses the alerts.
  foreign key (wedding_id, user_id) references public.memberships (wedding_id, user_id) on delete cascade
);
create index push_devices_owner_idx on public.push_devices (wedding_id, user_id);

-- The last version of each answer already looked at.
create table private.push_answers (
  response_id uuid primary key references public.rsvp_responses (id) on delete cascade,
  version integer not null
);

alter table public.push_keys enable row level security;
alter table public.push_devices enable row level security;
alter table private.push_answers enable row level security;
create policy push_devices_select on public.push_devices for select to authenticated
  using (user_id = (select auth.uid()) and public.has_permission(wedding_id, 'guests', 'read'));
revoke all on public.push_keys, public.push_devices from public, anon, authenticated, service_role;
revoke all on private.push_answers from public, anon, authenticated, service_role;
grant select (id, wedding_id, user_id, kind, show_names, last_status, created_at)
  on public.push_devices to authenticated;

-- ---------------------------------------------------------------------------------------------
-- The signed-in partner: their own devices
-- ---------------------------------------------------------------------------------------------

create function private.push_lock(p_wedding uuid)
returns void
language sql
set search_path = pg_catalog, pg_temp
as $$
  select pg_advisory_xact_lock(hashtextextended('r2y.push:' || p_wedding::text, 0));
$$;

-- Switches the alerts on for this browser, or refreshes what it gave. -> { id, show_names }
create function public.push_device_save(p_endpoint text, p_p256dh bytea, p_auth bytea, p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.current_wedding_id();
  v_user uuid := auth.uid();
  v_old public.push_devices;
  v_new public.push_devices;
begin
  if v_w is null or not public.has_permission(v_w, 'guests', 'read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform private.push_lock(v_w);
  select * into v_old from public.push_devices d where d.endpoint = p_endpoint for update;
  if found then
    if v_old.user_id = v_user and v_old.wedding_id = v_w then
      update public.push_devices set p256dh = p_p256dh, auth = p_auth, kind = p_kind,
          last_status = case when last_status = 'refused' then null else last_status end
        where id = v_old.id returning * into v_new;
      return jsonb_build_object('id', v_new.id, 'show_names', v_new.show_names);
    end if;
    -- Another account on the same browser: only who holds the browser's own secret can move it.
    if v_old.auth is distinct from p_auth then
      raise exception 'invalid_device' using errcode = 'P0001';
    end if;
    delete from public.push_devices where id = v_old.id;
  end if;
  -- The first device of a wedding starts from "everything already seen".
  if not exists (select 1 from public.push_devices d where d.wedding_id = v_w) then
    insert into private.push_answers (response_id, version)
    select r.id, r.version from public.rsvp_responses r where r.wedding_id = v_w
    on conflict (response_id) do update set version = excluded.version;
  end if;
  -- At most 5 per person: the oldest ones go.
  delete from public.push_devices where id in (
    select d.id from public.push_devices d where d.wedding_id = v_w and d.user_id = v_user
    order by d.created_at desc, d.id offset 4);
  insert into public.push_devices (wedding_id, user_id, endpoint, p256dh, auth, kind)
  values (v_w, v_user, p_endpoint, p_p256dh, p_auth, p_kind)
  returning * into v_new;
  return jsonb_build_object('id', v_new.id, 'show_names', v_new.show_names);
end;
$$;

create function public.push_device_names(p_device uuid, p_show boolean)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  update public.push_devices d set show_names = p_show
  where d.id = p_device and d.user_id = auth.uid() and public.has_permission(d.wedding_id, 'guests', 'read');
  return found;
end;
$$;

-- Removes one of the caller's devices, by id (the list) or by address ("Esci", the switch).
create function public.push_device_remove(p_device uuid default null, p_endpoint text default null)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  delete from public.push_devices d
  where d.user_id = auth.uid() and (d.id = p_device or d.endpoint = p_endpoint);
  return found;
end;
$$;

-- The app was opened: nothing is "new" for this person any more. -> the id of the device with this address, or null.
create function public.push_seen(p_endpoint text default null)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_w uuid := private.current_wedding_id();
begin
  if v_w is null or not public.has_permission(v_w, 'guests', 'read') then
    return null;
  end if;
  update public.push_devices d set unseen = '{}', pending = false
  where d.wedding_id = v_w and d.user_id = auth.uid() and (d.pending or d.unseen <> '{}');
  return (select d.id from public.push_devices d
          where d.wedding_id = v_w and d.user_id = auth.uid() and d.endpoint = p_endpoint);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The server (secret key only)
-- ---------------------------------------------------------------------------------------------

-- Reads the keys of a wedding; with a pair, saves it if there is none, or in place of p_replaces (a pair the app
-- can no longer open: its devices go, they were bound to it). -> { public_key, secret_box } in hex, or null.
create function public.push_key_save(p_wedding uuid, p_public bytea default null, p_box bytea default null,
                                     p_replaces bytea default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if p_public is not null and p_box is not null then
    perform private.push_lock(p_wedding);
    if p_replaces is not null then
      update public.push_keys set public_key = p_public, secret_box = p_box, created_at = now()
      where wedding_id = p_wedding and public_key = p_replaces;
      if found then
        delete from public.push_devices where wedding_id = p_wedding;
      end if;
    end if;
    insert into public.push_keys (wedding_id, public_key, secret_box)
    values (p_wedding, p_public, p_box)
    on conflict (wedding_id) do nothing;
  end if;
  return (select jsonb_build_object('public_key', encode(k.public_key, 'hex'), 'secret_box', encode(k.secret_box, 'hex'))
          from public.push_keys k where k.wedding_id = p_wedding);
end;
$$;

-- After a guest's answer: which answers of the wedding of this link are new. An answer written by the couple
-- (updated_by set) is looked at and not told. -> { waiting, wedding }
create function public.push_note(p_token_hash bytea, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
  v_new uuid[];
begin
  select * into v_link from private.rsvp_resolve(p_token_hash, p_now);
  if not found or not exists (select 1 from public.push_devices d where d.wedding_id = v_link.wedding_id) then
    return jsonb_build_object('waiting', false);
  end if;
  perform private.push_lock(v_link.wedding_id);
  with changed as (
    select r.id, r.version, r.updated_by
    from public.rsvp_responses r
    left join private.push_answers a on a.response_id = r.id
    where r.wedding_id = v_link.wedding_id and a.version is distinct from r.version
  ), saved as (
    insert into private.push_answers (response_id, version)
    select c.id, c.version from changed c
    on conflict (response_id) do update set version = excluded.version
  )
  select array_agg(c.id) filter (where c.updated_by is null) into v_new from changed c;
  if v_new is null then
    return jsonb_build_object('waiting', false);
  end if;
  update public.push_devices d
  set unseen = array(select distinct x from unnest(d.unseen || v_new) x), pending = true
  where d.wedding_id = v_link.wedding_id;
  return jsonb_build_object('waiting', true, 'wedding', v_link.wedding_id);
end;
$$;

-- What an alert would say about these guests: how many invitations, how many yes and no, the latest name.
create function private.push_summary(p_wedding uuid, p_guests uuid[])
returns table (invites integer, yes integer, no integer, who text)
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  with a as (
    select coalesce(t.group_id, t.guest_id, t.split_id) as invite, t.group_id, t.guest_id, t.split_id,
           r.status, r.answered_at, r.id
    from private.rsvp_targets(p_wedding) t
    join public.rsvp_responses r on r.id = t.person_id and r.wedding_id = p_wedding
    where t.person_id = any (p_guests)
  )
  select count(distinct a.invite)::integer,
         count(*) filter (where a.status = 'yes')::integer,
         count(*) filter (where a.status = 'no')::integer,
         (select coalesce(
              (select gg.name from public.guest_groups gg where gg.id = l.group_id and gg.wedding_id = p_wedding),
              (select concat_ws(' ', g.first_name, g.last_name) from public.guests g
               where g.id = l.guest_id and g.wedding_id = p_wedding),
              (select gg.name from public.rsvp_splits s
               join public.guest_groups gg on gg.id = s.group_id and gg.wedding_id = s.wedding_id
               where s.id = l.split_id and s.wedding_id = p_wedding))
          from a l order by l.answered_at desc, l.id limit 1)
  from a;
$$;

-- Takes the devices that have something to say (of one wedding, or of all for the morning job). Two runs never
-- take the same one. -> [ { id, claim, wedding_id, endpoint, p256dh, auth, show_names, invites, yes, no, who,
--                           public_key, secret_box } ]
create function public.push_take(p_wedding uuid default null, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_day date := (coalesce(p_now, now()) at time zone 'Europe/Rome')::date;
  v_out jsonb := '[]'::jsonb;
  v_d record;
  v_s record;
  v_claim uuid;
begin
  for v_d in
    select d.*, k.public_key, k.secret_box
    from public.push_devices d
    join public.push_keys k on k.wedding_id = d.wedding_id
    where d.pending and (p_wedding is null or d.wedding_id = p_wedding)
      and (d.sent_day is distinct from v_day or d.sent_count < 60)
      and exists (select 1 from public.memberships m
                  join private.role_permissions rp on rp.role = m.role and rp.area = 'guests' and rp.action = 'read'
                  where m.wedding_id = d.wedding_id and m.user_id = d.user_id)
    order by d.id
    limit 100
    for update of d skip locked
  loop
    select * into v_s from private.push_summary(v_d.wedding_id, v_d.unseen);
    if v_s.invites = 0 then
      update public.push_devices set pending = false, unseen = '{}' where id = v_d.id;
      continue;
    end if;
    v_claim := gen_random_uuid();
    update public.push_devices set pending = false, claim = v_claim, sent_day = v_day,
      sent_count = case when sent_day = v_day then sent_count + 1 else 1 end
    where id = v_d.id;
    v_out := v_out || jsonb_build_object(
      'id', v_d.id, 'claim', v_claim, 'wedding_id', v_d.wedding_id, 'endpoint', v_d.endpoint,
      'p256dh', encode(v_d.p256dh, 'hex'), 'auth', encode(v_d.auth, 'hex'), 'show_names', v_d.show_names,
      'invites', v_s.invites, 'yes', v_s.yes, 'no', v_s.no, 'who', case when v_d.show_names then v_s.who end,
      'public_key', encode(v_d.public_key, 'hex'), 'secret_box', encode(v_d.secret_box, 'hex'));
  end loop;
  return v_out;
end;
$$;

-- The person changed their own code, which signs their other devices out: their alerts stop too. Only the device
-- in use (p_endpoint) stays; without it, none. -> how many went.
create function public.push_keep_only(p_endpoint text default null)
returns integer
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  with gone as (
    delete from public.push_devices d
    where d.user_id = (select auth.uid()) and (p_endpoint is null or d.endpoint <> p_endpoint)
    returning 1
  )
  select count(*)::integer from gone;
$$;

-- How a send ended: sent, gone (the device goes), retry (still to say), refused (the page asks to switch on again).
create function public.push_done(p_device uuid, p_claim uuid, p_outcome text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if p_outcome = 'gone' then
    delete from public.push_devices where id = p_device and p_claim in (claim, test_claim);
  elsif p_outcome in ('sent', 'retry', 'refused') then
    update public.push_devices set claim = null, last_status = p_outcome,
      pending = pending or p_outcome = 'retry',
      sent_count = case when p_outcome = 'retry' then greatest(sent_count - 1, 0) else sent_count end
    where id = p_device and claim = p_claim;
    -- a test: what the service said of the device, nothing about what is waiting
    update public.push_devices set test_claim = null,
      last_status = case when p_outcome = 'retry' then last_status else p_outcome end
    where id = p_device and test_claim = p_claim;
  end if;
end;
$$;

-- A test alert for one device of p_user (the server has read p_user from the session).
-- -> { ok:false, reason: 'gone' | 'limit' } | { ok:true, ... as push_take }
create function public.push_test_take(p_device uuid, p_user uuid, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_d record;
  v_tests timestamptz[];
  v_claim uuid := gen_random_uuid();
begin
  select d.*, k.public_key, k.secret_box into v_d
  from public.push_devices d
  join public.push_keys k on k.wedding_id = d.wedding_id
  where d.id = p_device and d.user_id = p_user
  for update of d;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'gone');
  end if;
  v_tests := array(select t from unnest(v_d.tests) t where t > v_now - interval '10 minutes');
  if cardinality(v_tests) >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;
  update public.push_devices set tests = v_tests || v_now, test_claim = v_claim where id = p_device;
  return jsonb_build_object('ok', true,
    'id', v_d.id, 'claim', v_claim, 'wedding_id', v_d.wedding_id, 'endpoint', v_d.endpoint,
    'p256dh', encode(v_d.p256dh, 'hex'), 'auth', encode(v_d.auth, 'hex'),
    'public_key', encode(v_d.public_key, 'hex'), 'secret_box', encode(v_d.secret_box, 'hex'));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- A temporary code (a lost phone) takes away the alerts of that person
-- ---------------------------------------------------------------------------------------------

create function private.push_forget_on_temp_code()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  delete from public.push_devices d where d.wedding_id = new.wedding_id and d.user_id = new.target_user_id;
  return null;
end;
$$;

create trigger account_events_push_forget after insert on public.account_events
  for each row when (new.kind = 'temp_code_set') execute function private.push_forget_on_temp_code();

-- ---------------------------------------------------------------------------------------------
-- EXECUTE
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.push_lock(uuid),
  private.push_summary(uuid, uuid[]),
  private.push_forget_on_temp_code(),
  public.push_device_save(text, bytea, bytea, text),
  public.push_device_names(uuid, boolean),
  public.push_device_remove(uuid, text),
  public.push_seen(text),
  public.push_keep_only(text),
  public.push_key_save(uuid, bytea, bytea, bytea),
  public.push_note(bytea, timestamptz),
  public.push_take(uuid, timestamptz),
  public.push_done(uuid, uuid, text),
  public.push_test_take(uuid, uuid, timestamptz)
from public, anon, authenticated, service_role;

grant execute on function
  public.push_device_save(text, bytea, bytea, text),
  public.push_device_names(uuid, boolean),
  public.push_device_remove(uuid, text),
  public.push_seen(text),
  public.push_keep_only(text)
to authenticated;

grant execute on function
  public.push_key_save(uuid, bytea, bytea, bytea),
  public.push_note(bytea, timestamptz),
  public.push_take(uuid, timestamptz),
  public.push_done(uuid, uuid, text),
  public.push_test_take(uuid, uuid, timestamptz)
to service_role;

notify pgrst, 'reload schema';
