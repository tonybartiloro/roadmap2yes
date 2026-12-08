-- FEAT-2026-010 (R-06) / M2: sposi e testimoni. Forward-only, additive (ADR-0005). Depends on M1.
-- Atomic with NO explicit begin/commit (see M1): the file and its history insert are one transaction.
--   * guest_tables.spouses (the wedding-party table, one per wedding, no capacity) and seat_witnesses;
--     guests.spouse ('A'/'B', one per wedding, NOT grantable) and witness.
--   * Guards (P0001, stable codes): spouses_table_locked, spouse_locked, spouse_presence_locked.
--     They are bypassed only by transaction flags set by DB functions: r2y.spouse_admin (admin
--     functions: everything, and version/updated_* stay) and r2y.spouse_sync (names only, no version).
--   * Seats (BR16): at the wedding-party table anyone but a spouse is seated from 3; a spouse takes 1 (A)
--     or 2 (B) if free, else the first free one.
--   * Every existing wedding gets the table and NO spouse (AC28); a new wedding gets table and both
--     spouses (trigger on weddings); names follow wedding_partners (trigger).
--   * The 7 RPCs that must skip spouses are rebuilt with the same signature (bodies copied from their
--     latest migration; keys are only added).
--   * set_seat_witnesses; private.admin_mark_spouse / admin_unmark_spouse (nobody can execute them).

do $$
begin
  perform set_config('lock_timeout', '5s', true);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------------------------

alter table public.guest_tables
  add column spouses boolean not null default false,
  add column seat_witnesses boolean not null default false,
  add constraint guest_tables_spouses_no_capacity_check check (not spouses or capacity is null),
  add constraint guest_tables_witnesses_need_spouses_check check (spouses or not seat_witnesses);
create unique index guest_tables_one_spouses on public.guest_tables (wedding_id) where spouses;

alter table public.guests
  add column spouse text check (spouse in ('A', 'B')),
  add column witness boolean not null default false,
  add constraint guests_spouse_rules_check
    check (spouse is null or (category = 'adult' and group_id is null and not witness));
create unique index guests_one_spouse_per_slot on public.guests (wedding_id, spouse) where spouse is not null;

grant update (seat_witnesses) on public.guest_tables to authenticated;
grant insert (witness) on public.guests to authenticated;
grant update (witness) on public.guests to authenticated;
-- spouses (tables) and spouse (guests) are granted to nobody.

-- ---------------------------------------------------------------------------------------------
-- Version per column: seat_witnesses joins the position; admin/sync writes keep the version
-- ---------------------------------------------------------------------------------------------

create or replace function private.bump_version()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  -- A spouse admin operation (r2y.spouse_admin) is a data operation, not an edit: nothing moves.
  -- (the flag counts only when the writer is not an app role: SEC-8)
  if coalesce(current_setting('r2y.spouse_admin', true), '') = 'on' and current_user not in ('anon', 'authenticated') then
    new.version := old.version;
    new.updated_at := old.updated_at;
    new.updated_by := old.updated_by;
    return new;
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

create or replace function private.bump_version_except()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  v_skip text[] := array['version', 'updated_at', 'updated_by'] || coalesce(tg_argv, '{}'::text[]);
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_col text;
  v_only_excluded boolean := false;
begin
  -- Admin operations and the names copied from Opzioni (r2y.spouse_sync) never bump (no user conflict).
  if (coalesce(current_setting('r2y.spouse_admin', true), '') = 'on'
      or coalesce(current_setting('r2y.spouse_sync', true), '') = 'on')
     and current_user not in ('anon', 'authenticated') then
    new.version := old.version;
    new.updated_at := old.updated_at;
    new.updated_by := old.updated_by;
    return new;
  end if;
  foreach v_col in array coalesce(tg_argv, '{}'::text[]) loop
    if v_old -> v_col is distinct from v_new -> v_col then
      v_only_excluded := true;
    end if;
  end loop;
  if v_only_excluded and (v_old - v_skip) = (v_new - v_skip) then
    new.version := old.version;
    new.updated_at := old.updated_at;
    new.updated_by := old.updated_by;
    return new;
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger guest_tables_bump_version on public.guest_tables;
create trigger guest_tables_bump_version before update on public.guest_tables
  for each row execute function private.bump_version_except('pos_x', 'pos_y', 'seat_witnesses');

-- ---------------------------------------------------------------------------------------------
-- Seats at the wedding-party table (BR16)
-- ---------------------------------------------------------------------------------------------

-- First free seat >= p_from within the capacity (null = up to 999), or null. VOLATILE on purpose (see M1).
create function private.guests_first_free_seat(p_table uuid, p_exclude uuid, p_cap integer, p_from integer)
returns integer
language sql
volatile
security definer
set search_path = pg_catalog, pg_temp
as $$
  select s
  from generate_series(p_from, least(coalesce(p_cap, 999), p_from + (
         select count(*)::integer from public.guests g
         where g.table_id = p_table and g.deleted_at is null and g.seat is not null and g.id <> p_exclude))) s
  where not exists (
    select 1 from public.guests g
    where g.table_id = p_table and g.deleted_at is null and g.seat = s and g.id <> p_exclude)
  order by s
  limit 1;
$$;

create or replace function private.guests_a_seat()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_mode text := coalesce(current_setting('r2y.seat_mode', true), '');
  v_moved boolean := tg_op = 'INSERT' or new.table_id is distinct from old.table_id;
  v_restore boolean := tg_op = 'UPDATE' and old.deleted_at is not null and new.deleted_at is null;
  v_kind text;
  v_cap integer;
  v_party boolean;
  v_own integer;
  v_from integer := 1;
begin
  if new.table_id is null then
    new.seat := null;
    return new;
  end if;
  if new.deleted_at is not null then
    if v_moved and (tg_op = 'INSERT' or new.seat is not distinct from old.seat) then
      new.seat := null;
    end if;
    return new;
  end if;

  if new.seat is null then
    if tg_op = 'INSERT' or v_mode = 'auto' or (v_mode <> 'on' and (v_moved or v_restore)) then
      v_kind := 'auto';
    else
      return new; -- seat freed on purpose
    end if;
  elsif tg_op = 'UPDATE' and not v_moved and not v_restore and new.seat is not distinct from old.seat then
    return new;
  elsif tg_op = 'UPDATE' and v_mode <> 'on' and new.seat is not distinct from old.seat then
    v_kind := case when v_restore and not v_moved then 'restore' else 'auto' end;
  else
    v_kind := 'explicit';
  end if;

  select t.capacity, t.spouses into v_cap, v_party
  from public.guest_tables t where t.id = new.table_id and t.wedding_id = new.wedding_id
  for no key update;
  if not found then
    new.seat := null; -- the FK reports the missing table
    return new;
  end if;

  if v_kind = 'explicit' then
    if new.seat > coalesce(v_cap, 999) then
      raise exception 'seat_out_of_range' using errcode = 'P0001';
    end if;
    return new;
  elsif v_kind = 'restore' then
    if new.seat <= coalesce(v_cap, 999) and not exists (
         select 1 from public.guests g
         where g.table_id = new.table_id and g.seat = new.seat and g.deleted_at is null and g.id <> new.id) then
      return new;
    end if;
  end if;
  -- Automatic seat. Wedding-party table: a spouse takes its own seat (A 1, B 2) if free, else the first
  -- free one from 1; anybody else starts from 3 (BR16).
  if coalesce(v_party, false) then
    if new.spouse is not null then
      v_own := case new.spouse when 'A' then 1 else 2 end;
      if not exists (
           select 1 from public.guests g
           where g.table_id = new.table_id and g.seat = v_own and g.deleted_at is null and g.id <> new.id) then
        new.seat := v_own;
        return new;
      end if;
    else
      v_from := 3;
    end if;
  end if;
  new.seat := private.guests_first_free_seat(new.table_id, new.id, v_cap, v_from);
  return new;
end;
$$;

drop function private.guests_first_free_seat(uuid, uuid, integer);

-- ---------------------------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------------------------

-- Wedding-party table: not deletable (soft or hard), `spouses` immutable.
create function private.guest_tables_guard_spouses()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    if old.spouses then
      raise exception 'spouses_table_locked' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if new.spouses is distinct from old.spouses
     or (old.spouses and new.deleted_at is not null) then
    raise exception 'spouses_table_locked' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger guest_tables_a_spouses before update or delete on public.guest_tables
  for each row execute function private.guest_tables_guard_spouses();

-- A spouse cannot be deleted, change table, group, category, name (but via r2y.spouse_sync), be
-- marked witness, or change its `spouse`; nobody else can become one (only r2y.spouse_admin).
create function private.guests_guard_spouse()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  -- the flags count only when the writer is not an app role (inside the DEFINER functions the
  -- current_user is the owner; a direct write by an app role cannot unlock the guard: SEC-8)
  v_admin boolean := coalesce(current_setting('r2y.spouse_admin', true), '') = 'on' and current_user not in ('anon', 'authenticated');
  v_sync boolean := coalesce(current_setting('r2y.spouse_sync', true), '') = 'on' and current_user not in ('anon', 'authenticated');
begin
  if v_admin then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    if old.spouse is not null then
      raise exception 'spouse_locked' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if new.spouse is distinct from old.spouse then
    raise exception 'spouse_locked' using errcode = 'P0001';
  end if;
  if old.spouse is not null then
    if new.deleted_at is distinct from old.deleted_at
       or new.table_id is distinct from old.table_id
       or new.group_id is distinct from old.group_id
       or new.category is distinct from old.category
       or new.witness
       or (not v_sync and (new.first_name is distinct from old.first_name
                           or new.last_name is distinct from old.last_name)) then
      raise exception 'spouse_locked' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger guests_a_spouse before update or delete on public.guests
  for each row execute function private.guests_guard_spouse();

-- The answer of a spouse is always "yes" and cannot be deleted.
create function private.rsvp_responses_guard_spouse()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  v_id uuid := case when tg_op = 'DELETE' then old.id else new.id end;
begin
  if coalesce(current_setting('r2y.spouse_admin', true), '') = 'on' and current_user not in ('anon', 'authenticated') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if (case when tg_op = 'DELETE' then true else new.status <> 'yes' end)
     and exists (select 1 from public.guests g where g.id = v_id and g.spouse is not null) then
    raise exception 'spouse_presence_locked' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger rsvp_responses_a_spouse before insert or update or delete on public.rsvp_responses
  for each row execute function private.rsvp_responses_guard_spouse();

-- ---------------------------------------------------------------------------------------------
-- The wedding-party table and the spouses
-- ---------------------------------------------------------------------------------------------

create function private.ensure_spouses_table(p_wedding uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_id uuid;
begin
  insert into public.guest_tables (wedding_id, name, shape, spouses)
  values (p_wedding, 'Tavolo degli sposi', 'rect', true)
  on conflict (wedding_id) where spouses do nothing
  returning id into v_id;
  if v_id is null then
    select t.id into v_id from public.guest_tables t where t.wedding_id = p_wedding and t.spouses;
  end if;
  return v_id;
end;
$$;

-- Both spouses of a NEW wedding: adults, side = slot, provisional names unless the partner already has
-- one, seat 1 / 2 (by the seat trigger), answer yes / couple (the restore flag keeps the origin).
create function private.create_spouses(p_wedding uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_table uuid := private.ensure_spouses_table(p_wedding);
  v_slot text;
  v_id uuid;
begin
  foreach v_slot in array array['A', 'B'] loop
    v_id := null;
    insert into public.guests (wedding_id, first_name, last_name, category, side, spouse, table_id)
    select p_wedding,
           coalesce(nullif(btrim(p.first_name), ''), case v_slot when 'A' then 'Partner 1' else 'Partner 2' end),
           nullif(btrim(p.last_name), ''), 'adult', v_slot, v_slot, v_table
    from (select 1) one
    left join public.wedding_partners p on p.wedding_id = p_wedding and p.slot = v_slot
    on conflict (wedding_id, spouse) where spouse is not null do nothing
    returning id into v_id;
    if v_id is not null then
      perform set_config('r2y.rsvp_restore', 'on', true);
      insert into public.rsvp_responses (id, wedding_id, status, source)
      values (v_id, p_wedding, 'yes', 'couple');
      perform set_config('r2y.rsvp_restore', 'off', true);
    end if;
  end loop;
end;
$$;

create function private.weddings_after_insert()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  perform private.create_spouses(new.id);
  return null;
end;
$$;
create trigger weddings_a_spouses after insert on public.weddings
  for each row execute function private.weddings_after_insert();

-- The name of a spouse follows Opzioni. On INSERT the non-blank parts are copied into the spouse of the
-- slot (if any). On UPDATE a part the partner clears goes back to the provisional value ("Partner 1/2"
-- for the first name, none for the last name), so a stale name never stays (REV-15).
create function private.wedding_partners_sync_spouse()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_first text := nullif(btrim(new.first_name), '');
  v_last text := nullif(btrim(new.last_name), '');
  v_prov text := case new.slot when 'A' then 'Partner 1' else 'Partner 2' end;
begin
  if tg_op = 'INSERT' and v_first is null and v_last is null then
    return null;
  end if;
  perform set_config('r2y.spouse_sync', 'on', true);
  if tg_op = 'INSERT' then
    update public.guests g
    set first_name = coalesce(v_first, g.first_name), last_name = coalesce(v_last, g.last_name)
    where g.wedding_id = new.wedding_id and g.spouse = new.slot
      and (g.first_name is distinct from coalesce(v_first, g.first_name)
           or g.last_name is distinct from coalesce(v_last, g.last_name));
  else
    update public.guests g
    set first_name = coalesce(v_first, v_prov), last_name = v_last
    where g.wedding_id = new.wedding_id and g.spouse = new.slot
      and (g.first_name is distinct from coalesce(v_first, v_prov)
           or g.last_name is distinct from v_last);
  end if;
  perform set_config('r2y.spouse_sync', 'off', true);
  return null;
end;
$$;
create trigger wedding_partners_a_sync after insert or update of first_name, last_name on public.wedding_partners
  for each row execute function private.wedding_partners_sync_spouse();

-- ---------------------------------------------------------------------------------------------
-- The 7 existing functions, rebuilt: spouses are skipped and counted
-- ---------------------------------------------------------------------------------------------

-- guests_bulk (from 20261202100000_guests.sql): spouses skipped and counted in `skipped`; `previous`
-- carries `seat`; assign_table seats the people in the order of the array; the target table(s) are
-- locked in id order before any row is written (REV-3).
create or replace function public.guests_bulk(p_ids uuid[], p_op text, p_target uuid default null)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_deleted timestamptz;
  v_prev jsonb;
  v_ids uuid[];
  v_ordered uuid[];
  v_id uuid;
  v_changed integer := 0;
  v_n integer;
  v_skipped integer;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_op is null or p_op not in ('assign_group', 'assign_table', 'delete', 'restore') then
    raise exception 'invalid_op' using errcode = 'P0001';
  end if;
  if p_ids is null or cardinality(p_ids) > 1000 then
    raise exception 'invalid_ids' using errcode = 'P0001';
  end if;

  if p_op = 'assign_group' then
    select g.deleted_at into v_deleted from public.guest_groups g where g.id = p_target;
    if not found then
      raise exception 'invalid_target' using errcode = 'P0001';
    end if;
    if v_deleted is not null then
      raise exception 'group_deleted' using errcode = 'P0001';
    end if;
  elsif p_op = 'assign_table' then
    select t.deleted_at into v_deleted from public.guest_tables t where t.id = p_target;
    if not found then
      raise exception 'invalid_target' using errcode = 'P0001';
    end if;
    if v_deleted is not null then
      raise exception 'table_deleted' using errcode = 'P0001';
    end if;
  end if;

  select count(*)::integer into v_skipped from public.guests g where g.id = any (p_ids) and g.spouse is not null;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'op', p_op, 'group_id', x.group_id, 'table_id', x.table_id,
           'deleted', x.deleted_at is not null, 'seat', x.seat) order by x.id), '[]'::jsonb),
         coalesce(array_agg(x.id), '{}'::uuid[])
  into v_prev, v_ids
  from (
    select g.id, g.group_id, g.table_id, g.deleted_at, g.seat
    from public.guests g
    where g.id = any (p_ids) and g.spouse is null
      and case p_op
        when 'assign_group' then g.deleted_at is null and g.group_id is distinct from p_target
        when 'assign_table' then g.deleted_at is null and g.table_id is distinct from p_target
        when 'delete' then g.deleted_at is null
        else g.deleted_at is not null
      end
    order by g.id
    for update
  ) x;

  -- Tables are locked (id order) after the people, as a plain UPDATE does, and before any write.
  if p_op = 'assign_table' then
    perform 1 from public.guest_tables t where t.id = p_target for no key update;
  elsif p_op = 'restore' then
    perform 1 from public.guest_tables t
    where t.id in (select g.table_id from public.guests g where g.id = any (v_ids)) order by t.id for no key update;
  end if;

  if p_op = 'assign_group' then
    update public.guests set group_id = p_target where id = any (v_ids);
    get diagnostics v_changed = row_count;
  elsif p_op = 'assign_table' then
    -- the people take the seats in the order of the selection
    v_ordered := array(
      select u.id from (select a.id, min(a.o) as o from unnest(p_ids) with ordinality a(id, o) group by a.id) u
      where u.id = any (v_ids) order by u.o);
    foreach v_id in array v_ordered loop
      update public.guests set table_id = p_target where id = v_id;
      get diagnostics v_n = row_count;
      v_changed := v_changed + v_n;
    end loop;
  elsif p_op = 'delete' then
    update public.guests set deleted_at = now() where id = any (v_ids);
    get diagnostics v_changed = row_count;
  else
    update public.guests set deleted_at = null where id = any (v_ids);
    get diagnostics v_changed = row_count;
  end if;
  return jsonb_build_object('previous', v_prev, 'changed', v_changed, 'skipped', v_skipped,
                            'skipped_spouses', v_skipped);
end;
$$;

-- guests_bulk_undo (from 20261202100000_guests.sql): same behaviour; spouses are skipped; the people and
-- the target tables are locked first (id order); assign_table gives back the saved seat if it is free
-- (else the first free one).
create or replace function public.guests_bulk_undo(p_previous jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_restored integer := 0;
  v_n integer;
  v_item record;
  v_cap integer;
  v_free boolean;
  v_skipped integer := 0;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_previous is null or jsonb_typeof(p_previous) <> 'array'
     or jsonb_array_length(p_previous) > 1000
     or exists (
       select 1 from jsonb_array_elements(p_previous) x
       where jsonb_typeof(x) <> 'object'
          or (x ->> 'op') is null
          or (x ->> 'op') not in ('assign_group', 'assign_table', 'delete', 'restore')
          or coalesce(x ->> 'seat', '') !~ '^([1-9][0-9]{0,2})?$' -- a seat is 1..999 or absent
     ) then
    raise exception 'invalid_previous' using errcode = 'P0001';
  end if;

  begin
    select count(*)::integer into v_skipped from public.guests g
    where g.spouse is not null and g.id in (select (x ->> 'id')::uuid from jsonb_array_elements(p_previous) x);
    -- people first, then the target tables (REV-3)
    perform 1 from public.guests g
    where g.id in (select (x ->> 'id')::uuid from jsonb_array_elements(p_previous) x) order by g.id for update;
    -- every table the writes below can touch: the assign_table targets, and the table of each person whose
    -- deletion is undone or redone (the seat trigger locks it), all in one id-ordered statement (REV-12)
    perform 1 from public.guest_tables t
    where t.id in (select nullif(x ->> 'table_id', '')::uuid from jsonb_array_elements(p_previous) x
                   where x ->> 'op' = 'assign_table')
       or t.id in (select g.table_id from public.guests g
                   where g.id in (select (x ->> 'id')::uuid from jsonb_array_elements(p_previous) x
                                  where x ->> 'op' in ('delete', 'restore')))
    order by t.id for no key update;

    with e as (
      select (x ->> 'id')::uuid as id,
             x ->> 'op' as op,
             nullif(x ->> 'group_id', '')::uuid as group_id,
             nullif(x ->> 'table_id', '')::uuid as table_id,
             coalesce((x ->> 'deleted')::boolean, false) as deleted
      from jsonb_array_elements(p_previous) x
    )
    update public.guests g
    set group_id = case when e.op = 'assign_group' then e.group_id else g.group_id end,
        deleted_at = case
          when e.op in ('delete', 'restore') then case when e.deleted then now() else null end
          else g.deleted_at
        end
    from e
    where g.id = e.id and g.spouse is null and e.op <> 'assign_table'
      and case e.op
        when 'assign_group' then g.deleted_at is null and (e.group_id is null or exists (
          select 1 from public.guest_groups gg where gg.id = e.group_id and gg.deleted_at is null))
        else (g.deleted_at is not null) is distinct from e.deleted
      end;
    get diagnostics v_restored = row_count;

    for v_item in
      select (x ->> 'id')::uuid as id, nullif(x ->> 'table_id', '')::uuid as table_id,
             nullif(x ->> 'seat', '')::integer as seat
      from jsonb_array_elements(p_previous) x
      where x ->> 'op' = 'assign_table'
      order by (x ->> 'id')::uuid
    loop
      if not exists (select 1 from public.guests g where g.id = v_item.id and g.deleted_at is null and g.spouse is null)
         or (v_item.table_id is not null and not exists (
               select 1 from public.guest_tables gt where gt.id = v_item.table_id and gt.deleted_at is null)) then
        continue;
      end if;
      if v_item.table_id is null then
        update public.guests set table_id = null where id = v_item.id;
      else
        select t.capacity into v_cap from public.guest_tables t where t.id = v_item.table_id;
        v_free := v_item.seat is not null and v_item.seat <= coalesce(v_cap, 999) and not exists (
          select 1 from public.guests g
          where g.table_id = v_item.table_id and g.seat = v_item.seat and g.deleted_at is null and g.id <> v_item.id);
        perform set_config('r2y.seat_mode', case when v_free then 'on' else 'auto' end, true);
        update public.guests set table_id = v_item.table_id, seat = case when v_free then v_item.seat end
        where id = v_item.id;
        perform set_config('r2y.seat_mode', 'off', true);
      end if;
      get diagnostics v_n = row_count;
      v_restored := v_restored + v_n;
    end loop;
  exception when invalid_text_representation then
    raise exception 'invalid_previous' using errcode = 'P0001';
  end;
  return jsonb_build_object('restored', v_restored, 'skipped', v_skipped, 'skipped_spouses', v_skipped);
end;
$$;

-- rsvp_cover (from 20261203100000_rsvp.sql): spouses are covered by no link.
create or replace function private.rsvp_cover(p_wedding uuid, p_link uuid default null, p_now timestamptz default null)
returns table (link_id uuid, guest_id uuid)
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
#variable_conflict use_column
begin
  if private.rsvp_is_expired(p_wedding, p_now) then
    return;
  end if;
  return query
  select l.id, g.id
  from public.rsvp_links l
  join public.guests g on g.wedding_id = l.wedding_id and g.deleted_at is null and g.spouse is null
  left join public.guest_groups gg on gg.id = g.group_id and gg.wedding_id = g.wedding_id
  where l.wedding_id = p_wedding
    and (p_link is null or l.id = p_link)
    and l.revoked_at is null
    and (
      (l.group_id is not null and g.group_id = l.group_id and gg.deleted_at is null and gg.rsvp_mode = 'together')
      or (l.guest_id is not null and g.id = l.guest_id
          and (gg.id is null or gg.deleted_at is not null or gg.rsvp_mode = 'separate'))
    );
end;
$$;

-- rsvp_create_links (from 20261203100000_rsvp.sql): a spouse is never a recipient (skipped silently).
create or replace function public.rsvp_create_links(p_items jsonb, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_created uuid[] := '{}';
  v_item jsonb;
  v_id uuid;
  v_hash bytea;
  v_group uuid;
  v_guest uuid;
  v_new uuid;
  v_ok boolean;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) > 1000 then
    raise exception 'too_many_items' using errcode = 'P0001';
  end if;
  -- AC12 defence in depth: a link created after the expiry would be dead on arrival.
  if private.rsvp_is_expired(v_wedding, p_now) then
    raise exception 'link_expired' using errcode = 'P0001';
  end if;
  begin
    for v_item in select e from jsonb_array_elements(p_items) e loop
      if jsonb_typeof(v_item) <> 'object' then
        raise exception 'invalid_items' using errcode = 'P0001';
      end if;
      v_id := (v_item ->> 'link_id')::uuid;
      v_hash := (v_item ->> 'token_hash')::bytea;
      v_group := (v_item ->> 'group_id')::uuid;
      v_guest := (v_item ->> 'guest_id')::uuid;
      if v_id is null or v_hash is null or octet_length(v_hash) <> 32 or (v_group is null) = (v_guest is null) then
        raise exception 'invalid_items' using errcode = 'P0001';
      end if;
      if v_group is not null then
        select exists (
          select 1 from public.guest_groups gg
          where gg.id = v_group and gg.wedding_id = v_wedding and gg.deleted_at is null and gg.rsvp_mode = 'together'
        ) into v_ok;
      else
        select exists (
          select 1 from public.guests g
          left join public.guest_groups gg on gg.id = g.group_id and gg.wedding_id = g.wedding_id
          where g.id = v_guest and g.wedding_id = v_wedding and g.deleted_at is null and g.spouse is null
            and (gg.id is null or gg.deleted_at is not null or gg.rsvp_mode = 'separate')
        ) into v_ok;
      end if;
      if not v_ok then
        continue;
      end if;
      v_new := null;
      insert into public.rsvp_links (id, wedding_id, group_id, guest_id, token_hash)
      values (v_id, v_wedding, v_group, v_guest, v_hash)
      on conflict do nothing
      returning id into v_new;
      if v_new is not null then
        v_created := v_created || v_new;
      end if;
    end loop;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'invalid_items' using errcode = 'P0001';
  end;
  return jsonb_build_object('created', to_jsonb(v_created));
end;
$$;

-- rsvp_mark_presence (from 20261204100000_rsvp_couple.sql): spouses are counted in `skipped`.
create or replace function public.rsvp_mark_presence(p_ids uuid[], p_status text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_ids uuid[];
  v_valid uuid[];
  v_id uuid;
  v_cur public.rsvp_responses;
  v_new public.rsvp_responses;
  v_found boolean;
  v_changed jsonb := '[]'::jsonb;
  v_unchanged integer := 0;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform set_config('r2y.rsvp_restore', 'off', true);
  if p_ids is null then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;
  if cardinality(p_ids) > 1000 then
    raise exception 'too_many_items' using errcode = 'P0001';
  end if;
  if p_status is not null and p_status not in ('yes', 'no') then
    raise exception 'invalid_response' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(distinct x), '{}'::uuid[]) into v_ids from unnest(p_ids) x where x is not null;
  select coalesce(array_agg(g.id order by g.id), '{}'::uuid[]) into v_valid
  from public.guests g
  where g.wedding_id = v_wedding and g.deleted_at is null and g.spouse is null and g.id = any (v_ids);
  perform 1 from public.rsvp_responses r where r.wedding_id = v_wedding and r.id = any (v_valid) order by r.id for update;

  foreach v_id in array v_valid loop
    select r.* into v_cur from public.rsvp_responses r where r.id = v_id and r.wedding_id = v_wedding;
    v_found := found;
    if p_status is null then
      if not v_found then
        v_unchanged := v_unchanged + 1;
        continue;
      end if;
      delete from public.rsvp_responses where id = v_id and wedding_id = v_wedding;
      v_changed := v_changed || jsonb_build_object('id', v_id, 'previous', private.rsvp_resp_json(v_cur), 'token', null);
    elsif v_found and v_cur.status = p_status then
      v_unchanged := v_unchanged + 1;
    else
      insert into public.rsvp_responses (id, wedding_id, status, diet, diet_note)
      values (v_id, v_wedding, p_status, '{}', null)
      on conflict (id) do update set status = excluded.status, diet = '{}', diet_note = null
      returning * into v_new;
      v_changed := v_changed || jsonb_build_object('id', v_id,
        'previous', case when v_found then private.rsvp_resp_json(v_cur) end, 'token', v_new.updated_at);
    end if;
  end loop;
  -- `skipped` = the spouses plus the deleted / foreign / unknown ids (as before); `skipped_spouses` = only
  -- the spouses, for the "N sposi saltati" text (REV-14)
  return jsonb_build_object('changed', v_changed, 'unchanged', v_unchanged,
    'skipped', cardinality(v_ids) - cardinality(v_valid),
    'skipped_spouses', (select count(*)::integer from public.guests g
                        where g.wedding_id = v_wedding and g.deleted_at is null and g.spouse is not null
                          and g.id = any (v_ids)));
end;
$$;

-- rsvp_restore_responses (from 20261204100000_rsvp_couple.sql): a spouse is counted in `left`.
create or replace function public.rsvp_restore_responses(p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_item jsonb;
  v_prev jsonb;
  v_id uuid;
  v_token timestamptz;
  v_status text;
  v_diet text[];
  v_note text;
  v_source text;
  v_answered timestamptz;
  v_cur public.rsvp_responses;
  v_found boolean;
  v_restored integer := 0;
  v_left integer := 0;
  v_left_spouses integer := 0;
  v_rows integer;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform set_config('r2y.rsvp_restore', 'off', true);
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) > 1000 then
    raise exception 'too_many_items' using errcode = 'P0001';
  end if;
  begin
    for v_item in
      select e from jsonb_array_elements(p_items) e
      order by case when jsonb_typeof(e) = 'object' and jsonb_typeof(e -> 'id') = 'string' then (e ->> 'id')::uuid end
    loop
      -- `token` is mandatory (REV-51): a missing key is not "no row now"
      if jsonb_typeof(v_item) <> 'object' or jsonb_typeof(v_item -> 'id') is distinct from 'string'
         or coalesce(jsonb_typeof(v_item -> 'token'), '') not in ('string', 'null') then
        raise exception 'invalid_items' using errcode = 'P0001';
      end if;
      v_id := (v_item ->> 'id')::uuid;
      v_token := case when jsonb_typeof(v_item -> 'token') = 'string' then (v_item ->> 'token')::timestamptz end;
      v_prev := case when jsonb_typeof(v_item -> 'previous') = 'object' then v_item -> 'previous' end;
      if v_item ? 'previous' and jsonb_typeof(v_item -> 'previous') not in ('object', 'null') then
        raise exception 'invalid_items' using errcode = 'P0001';
      end if;
      if v_prev is not null then
        if jsonb_typeof(v_prev -> 'status') is distinct from 'string' or (v_prev ->> 'status') not in ('yes', 'no')
           or jsonb_typeof(v_prev -> 'source') is distinct from 'string' or (v_prev ->> 'source') not in ('guest', 'couple')
           or jsonb_typeof(v_prev -> 'answered_at') is distinct from 'string'
           or coalesce(jsonb_typeof(v_prev -> 'diet'), '') not in ('array', 'null')
           or coalesce(jsonb_typeof(v_prev -> 'diet_note'), '') not in ('string', 'null') then
          raise exception 'invalid_items' using errcode = 'P0001';
        end if;
        v_status := v_prev ->> 'status';
        v_source := v_prev ->> 'source';
        v_answered := (v_prev ->> 'answered_at')::timestamptz;
        v_note := case when jsonb_typeof(v_prev -> 'diet_note') = 'string' then v_prev ->> 'diet_note' end;
        if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v_prev -> 'diet') = 'array' then v_prev -> 'diet' else '[]'::jsonb end) d
                   where jsonb_typeof(d) <> 'string') then
          raise exception 'invalid_items' using errcode = 'P0001';
        end if;
        v_diet := array(select d #>> '{}' from jsonb_array_elements(case when jsonb_typeof(v_prev -> 'diet') = 'array' then v_prev -> 'diet' else '[]'::jsonb end) d);
        -- the same rules as the table CHECKs, stated here so a bad item is a clear invalid_items (SEC-11);
        -- answered_at must be finite, sane (>= 2000) and not after the DB now() (SEC-12, P11)
        if not isfinite(v_answered) or v_answered < timestamptz '2000-01-01 00:00:00+00' or v_answered > now()
           or not private.rsvp_diet_ok(v_diet)
           or (v_note is not null and (char_length(btrim(v_note)) < 1 or char_length(v_note) > 200))
           or (v_status = 'no' and (cardinality(v_diet) > 0 or v_note is not null)) then
          raise exception 'invalid_items' using errcode = 'P0001';
        end if;
      end if;

      if not exists (
           select 1 from public.guests g
           where g.id = v_id and g.wedding_id = v_wedding and g.deleted_at is null and g.spouse is null) then
        v_left := v_left + 1;
        if exists (select 1 from public.guests g
                   where g.id = v_id and g.wedding_id = v_wedding and g.deleted_at is null and g.spouse is not null) then
          v_left_spouses := v_left_spouses + 1;
        end if;
        continue;
      end if;
      select r.* into v_cur from public.rsvp_responses r where r.id = v_id and r.wedding_id = v_wedding for update;
      v_found := found;
      if v_token is distinct from (case when v_found then v_cur.updated_at end) then
        v_left := v_left + 1;
        continue;
      end if;
      if v_prev is null then
        if v_found then
          delete from public.rsvp_responses where id = v_id and wedding_id = v_wedding;
        end if;
      else
        perform set_config('r2y.rsvp_restore', 'on', true);
        if v_found then
          update public.rsvp_responses
          set status = v_status, diet = v_diet, diet_note = v_note, source = v_source, answered_at = v_answered
          where id = v_id and wedding_id = v_wedding;
        else
          -- a guest's submit may have inserted the row since the check, or the person may be gone: both
          -- are "left", never a failure of the whole chunk (SEC-11). key share keeps the person in place.
          insert into public.rsvp_responses (id, wedding_id, status, diet, diet_note, source, answered_at)
          select v_id, v_wedding, v_status, v_diet, v_note, v_source, v_answered
          from public.guests g
          where g.id = v_id and g.wedding_id = v_wedding and g.deleted_at is null
          for key share of g
          on conflict (id) do nothing;
          get diagnostics v_rows = row_count;
          if v_rows = 0 then
            perform set_config('r2y.rsvp_restore', 'off', true);
            v_left := v_left + 1;
            continue;
          end if;
        end if;
        perform set_config('r2y.rsvp_restore', 'off', true);
      end if;
      v_restored := v_restored + 1;
    end loop;
  exception when data_exception or integrity_constraint_violation then
    perform set_config('r2y.rsvp_restore', 'off', true);
    raise exception 'invalid_items' using errcode = 'P0001';
  end;
  perform set_config('r2y.rsvp_restore', 'off', true);
  return jsonb_build_object('restored', v_restored, 'left', v_left, 'left_spouses', v_left_spouses);
end;
$$;

-- rsvp_status (from 20261204100000_rsvp_couple.sql): `resend_guest_ids` never lists a spouse (SEC-10): a
-- person marked as spouse keeps an old "Condiviso" snapshot row, but is no recipient any more.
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
        'id', l.id, 'group_id', l.group_id, 'guest_id', l.guest_id,
        'working', exists (select 1 from cover c where c.link_id = l.id),
        'revoked_at', l.revoked_at, 'shared_at', l.shared_at, 'created_at', l.created_at)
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
    'date_notice_dismissed_for', (select s.date_notice_dismissed_for from public.rsvp_settings s where s.wedding_id = v_wedding))
  into v_result;
  return v_result;
end;
$$;

-- location_estimate_counts (from 20261205100000_location_costs.sql): adds `spouses` (live spouses, who
-- are already inside guestList and yes).
create or replace function public.location_estimate_counts()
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
    return null;
  end if;
  select jsonb_build_object(
    'guestList', jsonb_build_object(
      'adult', count(*) filter (where g.category = 'adult'),
      'child', count(*) filter (where g.category = 'child'),
      'infant', count(*) filter (where g.category = 'infant')),
    'yes', jsonb_build_object(
      'adult', count(*) filter (where g.category = 'adult' and r.status = 'yes'),
      'child', count(*) filter (where g.category = 'child' and r.status = 'yes'),
      'infant', count(*) filter (where g.category = 'infant' and r.status = 'yes')),
    'spouses', count(*) filter (where g.spouse is not null))
  into v_result
  from public.guests g
  left join public.rsvp_responses r on r.id = g.id and r.wedding_id = g.wedding_id
  where g.wedding_id = v_wedding and g.deleted_at is null;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- guests_set_seat, rebuilt (REV-13): a swap between two different tables that would move a spouse is
-- refused with its own code `seat_spouse` (before, the guard's `spouses_table_locked` surfaced half way
-- through). A swap inside one table is still allowed; the seat trigger applies BR16 to it.
-- Same signature and grants as in 20261208100000_sala_posti.sql.
-- ---------------------------------------------------------------------------------------------

create or replace function public.guests_set_seat(p_guest uuid, p_table uuid, p_seat integer, p_expected uuid default null)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid;
  v_old_table uuid;
  v_old_seat integer;
  v_now_table uuid;
  v_cap integer;
  v_deleted timestamptz;
  v_n integer;
  v_want integer;
  v_occ uuid;
  v_prev jsonb;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_guest is null or p_table is null then
    raise exception 'invalid_target' using errcode = 'P0001';
  end if;
  if p_seat is null or p_seat < 1 or p_seat > 999 then
    raise exception 'seat_out_of_range' using errcode = 'P0001';
  end if;
  select g.wedding_id, g.table_id into v_wedding, v_old_table
  from public.guests g where g.id = p_guest and g.deleted_at is null;
  if not found then
    raise exception 'invalid_target' using errcode = 'P0001';
  end if;

  -- Lock order = a plain UPDATE's: the people first (id order), then the tables (id order).
  select g.id into v_occ from public.guests g
  where g.table_id = p_table and g.seat = p_seat and g.deleted_at is null and g.id <> p_guest;
  v_want := case when v_occ is null then 1 else 2 end;
  select count(*)::integer into v_n from (
    select g.id from public.guests g
    where g.id in (p_guest, v_occ) and g.deleted_at is null order by g.id for update) l;
  if v_n < v_want then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select g.table_id, g.seat into v_now_table, v_old_seat
  from public.guests g where g.id = p_guest and g.deleted_at is null;
  if not found or v_now_table is distinct from v_old_table then
    raise exception 'invalid_target' using errcode = 'P0001'; -- the person moved meanwhile
  end if;

  v_want := case when v_old_table is null or v_old_table = p_table then 1 else 2 end;
  select count(*)::integer into v_n from (
    select t.id from public.guest_tables t
    where t.wedding_id = v_wedding and t.id in (p_table, v_old_table)
    order by t.id for no key update) l;
  if v_n < v_want then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select t.capacity, t.deleted_at into v_cap, v_deleted from public.guest_tables t where t.id = p_table;
  if v_deleted is not null then
    raise exception 'table_deleted' using errcode = 'P0001';
  end if;
  if p_seat > coalesce(v_cap, 999) then
    raise exception 'seat_out_of_range' using errcode = 'P0001';
  end if;

  -- The occupant may have changed while we waited for the locks: it is then a taken seat.
  if v_occ is distinct from (select g.id from public.guests g
      where g.table_id = p_table and g.seat = p_seat and g.deleted_at is null and g.id <> p_guest) then
    raise exception 'seat_taken' using errcode = 'P0001';
  end if;
  if v_occ is distinct from p_expected then
    raise exception 'seat_taken' using errcode = 'P0001';
  end if;
  if v_occ is not null and v_old_table is null then
    raise exception 'seat_taken' using errcode = 'P0001'; -- nothing to swap with
  end if;
  -- a cross-table swap would move a spouse (either of the two) out of the wedding-party table (or into it)
  if v_occ is not null and v_old_table is distinct from p_table and exists (
       select 1 from public.guests g where g.id in (p_guest, v_occ) and g.spouse is not null) then
    raise exception 'seat_spouse' using errcode = 'P0001';
  end if;

  v_prev := jsonb_build_array(jsonb_build_object('id', p_guest, 'table_id', v_old_table, 'seat', v_old_seat));
  if v_occ is not null then
    v_prev := v_prev || jsonb_build_object('id', v_occ, 'table_id', p_table, 'seat', p_seat);
  end if;

  perform set_config('r2y.seat_mode', 'on', true);
  if v_occ is not null then
    update public.guests set seat = null where id = v_occ;
    get diagnostics v_n = row_count;
    if v_n = 0 then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  end if;
  update public.guests set table_id = p_table, seat = p_seat where id = p_guest;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_occ is not null then
    update public.guests set table_id = v_old_table, seat = v_old_seat where id = v_occ;
  end if;
  perform set_config('r2y.seat_mode', 'off', true);
  return jsonb_build_object('previous', v_prev);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- set_seat_witnesses (INVOKER)
-- ---------------------------------------------------------------------------------------------

-- set_seat_witnesses(table, on, move) -> { previous, previousOn, changed }
-- Only the wedding-party table (`not_spouses_table`). Writes the flag (no version bump). Turning it ON
-- seats the witnesses listed in p_move (live, not spouses, not already here); turning it OFF sends the
-- witnesses seated here to "Senza tavolo". `previous` is in the shape guests_bulk_undo takes (op
-- assign_table, with the table and seat they had); previousOn is the flag before. People first, then
-- the table (the same order as a plain UPDATE).
create function public.set_seat_witnesses(p_table uuid, p_on boolean, p_move uuid[] default '{}')
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid;
  v_party boolean;
  v_old_on boolean;
  v_ids uuid[];
  v_id uuid;
  v_prev jsonb;
  v_visible integer;
  v_n integer;
  v_changed integer := 0;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_table is null or p_on is null then
    raise exception 'invalid_target' using errcode = 'P0001';
  end if;
  if cardinality(coalesce(p_move, '{}'::uuid[])) > 1000 then
    raise exception 'too_many_items' using errcode = 'P0001';
  end if;
  select t.wedding_id, t.spouses, t.seat_witnesses into v_wedding, v_party, v_old_on
  from public.guest_tables t where t.id = p_table and t.deleted_at is null;
  if not found then
    raise exception 'invalid_target' using errcode = 'P0001';
  end if;
  if not v_party then
    raise exception 'not_spouses_table' using errcode = 'P0001';
  end if;

  if p_on then
    v_ids := array(
      select g.id from public.guests g
      where g.id = any (coalesce(p_move, '{}'::uuid[])) and g.wedding_id = v_wedding and g.deleted_at is null
        and g.witness and g.spouse is null and g.table_id is distinct from p_table
      order by g.id);
  else
    v_ids := array(
      select g.id from public.guests g
      where g.table_id = p_table and g.deleted_at is null and g.witness and g.spouse is null
      order by g.id);
  end if;
  select count(*)::integer into v_visible from public.guests g where g.id = any (v_ids);
  select count(*)::integer into v_n from (
    select g.id from public.guests g where g.id = any (v_ids) order by g.id for update) l;
  if v_n < v_visible then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select count(*)::integer into v_n from (
    select t.id from public.guest_tables t where t.id = p_table for no key update) l;
  if v_n = 0 then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'op', 'assign_table', 'group_id', g.group_id, 'table_id', g.table_id,
           'deleted', false, 'seat', g.seat) order by g.id), '[]'::jsonb)
  into v_prev from public.guests g where g.id = any (v_ids);

  update public.guest_tables set seat_witnesses = p_on where id = p_table;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  foreach v_id in array v_ids loop
    update public.guests set table_id = case when p_on then p_table end where id = v_id;
    get diagnostics v_n = row_count;
    v_changed := v_changed + v_n;
  end loop;
  return jsonb_build_object('previous', v_prev, 'previousOn', v_old_on, 'changed', v_changed);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Admin functions (one-off, T16): no role of the app can execute them
-- ---------------------------------------------------------------------------------------------

-- admin_mark_spouse(guest, slot, wedding) -> previous | { unchanged: true }
-- Makes an existing live person the spouse of `slot`: adult, no group, no witness, side = slot if empty,
-- at the wedding-party table (seat 1/2 if free), personal link revoked, answer yes / couple (the
-- preferences of a "yes" stay). Idempotent. `spouse_slot_taken` if another person holds the slot.
-- `previous` has ids and structural values only (no names, notes or preferences).
create function private.admin_mark_spouse(p_guest uuid, p_slot text, p_wedding uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  g public.guests;
  v_table uuid;
  v_resp public.rsvp_responses;
  v_has_resp boolean;
  v_link uuid;
  v_prev jsonb;
begin
  if p_slot is null or p_slot not in ('A', 'B') then
    raise exception 'invalid_slot' using errcode = 'P0001';
  end if;
  select * into g from public.guests where id = p_guest for update;
  if not found or g.wedding_id is distinct from p_wedding then
    raise exception 'guest_not_found' using errcode = 'P0001';
  end if;
  if g.deleted_at is not null then
    raise exception 'guest_deleted' using errcode = 'P0001';
  end if;
  if g.spouse = p_slot then
    return jsonb_build_object('unchanged', true);
  end if;
  if g.spouse is not null then
    raise exception 'already_spouse' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.guests o where o.wedding_id = g.wedding_id and o.spouse = p_slot) then
    raise exception 'spouse_slot_taken' using errcode = 'P0001';
  end if;

  v_table := private.ensure_spouses_table(g.wedding_id);
  perform 1 from public.guest_tables t where t.id = v_table for no key update;
  select * into v_resp from public.rsvp_responses r where r.id = g.id for update;
  v_has_resp := found;
  select l.id into v_link from public.rsvp_links l where l.guest_id = g.id and l.revoked_at is null for update;

  v_prev := jsonb_build_object(
    'guest', g.id, 'wedding', g.wedding_id, 'slot', p_slot,
    'category', g.category, 'group_id', g.group_id, 'witness', g.witness, 'side', g.side,
    'table_id', g.table_id, 'seat', g.seat,
    'response', case when v_has_resp then jsonb_build_object(
      'status', v_resp.status, 'source', v_resp.source, 'answered_at', v_resp.answered_at) end,
    'link', v_link);

  perform set_config('r2y.spouse_admin', 'on', true);
  if v_link is not null then
    update public.rsvp_links set revoked_at = now() where id = v_link;
  end if;
  perform set_config('r2y.rsvp_restore', 'on', true);
  if not v_has_resp then
    insert into public.rsvp_responses (id, wedding_id, status, source) values (g.id, g.wedding_id, 'yes', 'couple');
  elsif v_resp.status <> 'yes' then
    update public.rsvp_responses set status = 'yes', source = 'couple', answered_at = now() where id = g.id;
  end if;
  perform set_config('r2y.rsvp_restore', 'off', true);
  -- seat freed first, so the spouse takes its own seat (or the first free) at the wedding-party table
  perform set_config('r2y.seat_mode', 'auto', true);
  update public.guests
  set spouse = p_slot, category = 'adult', group_id = null, witness = false,
      side = coalesce(side, p_slot), table_id = v_table, seat = null
  where id = g.id;
  perform set_config('r2y.seat_mode', 'off', true);
  perform set_config('r2y.spouse_admin', 'off', true);
  return v_prev;
end;
$$;

-- admin_unmark_spouse(previous, wedding) -> { unmarked: true } | { unchanged: true }
-- Puts back what is still possible without overwriting later changes: fields as they were; the old
-- table (if still alive; its seat if free, else the first free one); a "no" answer only if the "yes" was
-- not touched since; a created answer is deleted only if it has no preferences; the revoked link comes
-- back if the person has no active link. Idempotent. The versions never move.
create function private.admin_unmark_spouse(p_previous jsonb, p_wedding uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  g public.guests;
  v_slot text := p_previous ->> 'slot';
  v_party uuid;
  v_to uuid := nullif(p_previous ->> 'table_id', '')::uuid;
  v_seat integer := nullif(p_previous ->> 'seat', '')::integer;
  v_group uuid := nullif(p_previous ->> 'group_id', '')::uuid;
  v_side text := p_previous ->> 'side';
  v_cap integer;
  v_move boolean;
  v_free boolean := false;
  v_resp public.rsvp_responses;
  v_pr jsonb := p_previous -> 'response';
  v_link uuid := nullif(p_previous ->> 'link', '')::uuid;
begin
  select * into g from public.guests where id = (p_previous ->> 'guest')::uuid for update;
  if found and g.wedding_id is distinct from p_wedding then
    raise exception 'guest_not_found' using errcode = 'P0001';
  end if;
  if not found or g.spouse is null then
    return jsonb_build_object('unchanged', true);
  end if;
  select t.id into v_party from public.guest_tables t where t.wedding_id = g.wedding_id and t.spouses;
  v_move := coalesce(g.table_id = v_party, false) and v_to is distinct from v_party;
  if v_move and v_to is not null then
    select t.capacity into v_cap from public.guest_tables t
    where t.id = v_to and t.wedding_id = g.wedding_id and t.deleted_at is null;
    if not found then
      v_move := false;
    else
      perform 1 from public.guest_tables t where t.id = v_to for no key update;
      v_free := v_seat is not null and v_seat <= coalesce(v_cap, 999) and not exists (
        select 1 from public.guests o where o.table_id = v_to and o.seat = v_seat and o.deleted_at is null and o.id <> g.id);
    end if;
  end if;
  if v_group is not null and not exists (
       select 1 from public.guest_groups gg where gg.id = v_group and gg.wedding_id = g.wedding_id and gg.deleted_at is null) then
    v_group := null;
  end if;

  perform set_config('r2y.spouse_admin', 'on', true);
  perform set_config('r2y.seat_mode', case when v_move and v_to is not null and not v_free then 'auto'
                                           when v_move then 'on' else '' end, true);
  update public.guests
  set spouse = null,
      category = p_previous ->> 'category',
      group_id = v_group,
      witness = coalesce((p_previous ->> 'witness')::boolean, false),
      side = case when g.side is not distinct from coalesce(v_side, v_slot) then v_side else g.side end,
      table_id = case when v_move then v_to else g.table_id end,
      seat = case when v_move and v_free then v_seat when v_move then null else g.seat end
  where id = g.id;
  perform set_config('r2y.seat_mode', 'off', true);

  select * into v_resp from public.rsvp_responses r where r.id = g.id for update;
  if found and v_resp.status = 'yes' and v_resp.diet = '{}' and v_resp.diet_note is null then
    perform set_config('r2y.rsvp_restore', 'on', true);
    if v_pr is null or jsonb_typeof(v_pr) = 'null' then
      if v_resp.source = 'couple' then
        delete from public.rsvp_responses where id = g.id;
      end if;
    elsif v_pr ->> 'status' = 'no' then
      update public.rsvp_responses
      set status = 'no', source = v_pr ->> 'source', answered_at = (v_pr ->> 'answered_at')::timestamptz
      where id = g.id;
    end if;
    perform set_config('r2y.rsvp_restore', 'off', true);
  end if;

  if v_link is not null and not exists (
       select 1 from public.rsvp_links l where l.guest_id = g.id and l.revoked_at is null) then
    update public.rsvp_links set revoked_at = null, revoked_by = null where id = v_link and revoked_at is not null;
  end if;
  perform set_config('r2y.spouse_admin', 'off', true);
  return jsonb_build_object('unmarked', true);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Existing weddings: the wedding-party table only, never a spouse (AC28, BR15)
-- ---------------------------------------------------------------------------------------------

select private.ensure_spouses_table(w.id) from public.weddings w;

-- ---------------------------------------------------------------------------------------------
-- EXECUTE
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.guests_first_free_seat(uuid, uuid, integer, integer),
  private.guest_tables_guard_spouses(),
  private.guests_guard_spouse(),
  private.rsvp_responses_guard_spouse(),
  private.ensure_spouses_table(uuid),
  private.create_spouses(uuid),
  private.weddings_after_insert(),
  private.wedding_partners_sync_spouse(),
  private.admin_mark_spouse(uuid, text, uuid),
  private.admin_unmark_spouse(jsonb, uuid)
from public, anon, authenticated, service_role;
revoke all on function public.set_seat_witnesses(uuid, boolean, uuid[]) from public, anon, authenticated;

grant execute on function public.set_seat_witnesses(uuid, boolean, uuid[]) to authenticated;
