-- FEAT-2026-010 (R-06) / M1: Sala e posti. Forward-only, additive (ADR-0005).
-- Atomic with NO explicit begin/commit: `supabase db push` runs the file and its history insert as one
-- implicit transaction (proved with a failing probe, see reviews/code-1.md REV-1); a `commit;` here
-- would end it early. Hence the lock below is taken inside a DO block.
--   * guest_tables: shape gains 'rect_v'; (pos_x, pos_y) are both set or both null, integer cells inside
--     the fixed 48 x 30 room (BR1). The grid lives in the check: changing it needs a migration.
--   * guests.seat: 1..999, unique per table among the live people, only with a table (BR7).
--   * private.bump_version_except(cols): when ONLY the listed columns change, version/updated_* stay
--     (BR9, last write wins). Replaces bump_version on guests ('seat') and guest_tables ('pos_x','pos_y').
--   * Trigger guests_a_seat (BEFORE, DEFINER) assigns/frees/restores the seat on EVERY write path
--     (insert, bulk, family, import, restore, old code, FK set null). It takes the table lock
--     FOR NO KEY UPDATE first, so the later FOR SHARE of guests_guard_refs never promotes a lock.
--   * AFTER UPDATE OF capacity: seats above the new capacity become null ("Senza posto", AC25).
--   * RPC (INVOKER): guests_set_seat (swap, seat_taken) and guests_restore_seats (undo).
--   * Backfill (BR14): people already seated get seats in last-name order, up to the capacity.
-- Old code on this schema keeps working: it never sends `seat`, the trigger assigns it.
-- A direct UPDATE that changes table_id and sends the SAME seat number as before is read as "seat not
-- touched" and gets the first free seat of the new table; moving with a chosen seat goes through
-- guests_set_seat (REV-8). Lock order: a plain UPDATE locks the guest row, then the table (trigger);
-- guests_set_seat locks tables first (in id order); the capacity trim locks the table, then the guests.
-- These orders can cross in rare races (40P01): the app retries once (T7), see the plan risk row.
-- Transaction flag r2y.seat_mode (local): 'on' = the seat is exactly as written (RPC), 'auto' = a null
-- seat is assigned the first free one. Anything else = the default rules of the trigger.

-- Fail fast instead of stalling the app behind a stuck writer (the push can be re-run).
do $$
begin
  perform set_config('lock_timeout', '5s', true);
  lock table public.guests, public.guest_tables in share row exclusive mode;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- guest_tables: forms and coordinates
-- ---------------------------------------------------------------------------------------------

alter table public.guest_tables drop constraint guest_tables_shape_check;
alter table public.guest_tables add constraint guest_tables_shape_check
  check (shape in ('round', 'rect', 'rect_v'));
-- numeric stays (old code may send numbers): integers only; NaN fails the between checks.
alter table public.guest_tables
  add constraint guest_tables_pos_pair_check check ((pos_x is null) = (pos_y is null)),
  add constraint guest_tables_pos_x_check check (pos_x is null or (pos_x = trunc(pos_x) and pos_x between 0 and 47)),
  add constraint guest_tables_pos_y_check check (pos_y is null or (pos_y = trunc(pos_y) and pos_y between 0 and 29));

-- ---------------------------------------------------------------------------------------------
-- Version per column
-- ---------------------------------------------------------------------------------------------

create function private.bump_version_except()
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
  -- Only a change confined to the excluded columns keeps the version; a no-op still bumps, as before.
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

drop trigger guests_bump_version on public.guests;
create trigger guests_bump_version before update on public.guests
  for each row execute function private.bump_version_except('seat');
drop trigger guest_tables_bump_version on public.guest_tables;
create trigger guest_tables_bump_version before update on public.guest_tables
  for each row execute function private.bump_version_except('pos_x', 'pos_y');

-- ---------------------------------------------------------------------------------------------
-- guests.seat
-- ---------------------------------------------------------------------------------------------

alter table public.guests
  add column seat integer,
  add constraint guests_seat_range_check check (seat between 1 and 999),
  add constraint guests_seat_needs_table_check check (seat is null or table_id is not null);

-- BR14: people already seated, live ones (also at a deleted table), by last name then first name then
-- id, up to the capacity (no capacity: up to 999). Before the unique index and the seat trigger exist;
-- bump_version_except keeps version/updated_* (one audit row per person, by design).
-- The numbering lives in ONE function that the migration calls and the pgTAP test calls too (REV-5),
-- so the test checks the real statement. Only people without a seat are numbered (re-runnable).
create function private.guests_backfill_seats(p_wedding uuid default null)
returns integer
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
declare
  v_n integer;
begin
  update public.guests g
  set seat = x.rn
  from (
    select s.id, s.rn, t.capacity
    from (
      select g2.id, g2.table_id, g2.wedding_id,
             row_number() over (
               partition by g2.table_id
               order by lower(g2.last_name) nulls last, lower(g2.first_name), g2.id) as rn
      from public.guests g2
      where g2.deleted_at is null and g2.table_id is not null
        and (p_wedding is null or g2.wedding_id = p_wedding)
    ) s
    join public.guest_tables t on t.id = s.table_id and t.wedding_id = s.wedding_id
  ) x
  where g.id = x.id and g.seat is null and x.rn <= coalesce(x.capacity, 999);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
select private.guests_backfill_seats(null);

create unique index guests_table_seat_key on public.guests (table_id, seat)
  where deleted_at is null and seat is not null;

-- ---------------------------------------------------------------------------------------------
-- Seat assignment trigger
-- ---------------------------------------------------------------------------------------------

-- First free seat (lowest number) of a table within its capacity (null = up to 999), or null.
-- VOLATILE on purpose: inside a bulk UPDATE each row must see the seats given to the rows before it,
-- which needs a fresh snapshot per call (a STABLE function would reuse the caller's). Same limit (999)
-- as seats.ts SEAT_MAX.
create function private.guests_first_free_seat(p_table uuid, p_exclude uuid, p_cap integer)
returns integer
language sql
volatile
security definer
set search_path = pg_catalog, pg_temp
as $$
  select s
  from generate_series(1, least(coalesce(p_cap, 999), 1 + (
         select count(*)::integer from public.guests g
         where g.table_id = p_table and g.deleted_at is null and g.seat is not null and g.id <> p_exclude))) s
  where not exists (
    select 1 from public.guests g
    where g.table_id = p_table and g.deleted_at is null and g.seat = s and g.id <> p_exclude)
  order by s
  limit 1;
$$;

create function private.guests_a_seat()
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
begin
  -- No table, no seat (BR7): also the FK `set null (table_id)` cascade.
  if new.table_id is null then
    new.seat := null;
    return new;
  end if;
  -- A deleted person keeps the seat (the unique index ignores them); changing table drops it.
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
    return new; -- nothing seat-related changed
  elsif tg_op = 'UPDATE' and v_mode <> 'on' and new.seat is not distinct from old.seat then
    -- table changed (or restore) and the writer did not touch the seat
    v_kind := case when v_restore and not v_moved then 'restore' else 'auto' end;
  else
    v_kind := 'explicit';
  end if;

  select t.capacity into v_cap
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
    return new; -- a taken seat is the unique index's 23505
  elsif v_kind = 'restore' then
    if new.seat <= coalesce(v_cap, 999) and not exists (
         select 1 from public.guests g
         where g.table_id = new.table_id and g.seat = new.seat and g.deleted_at is null and g.id <> new.id) then
      return new; -- its own seat, still free (BR11)
    end if;
  end if;
  new.seat := private.guests_first_free_seat(new.table_id, new.id, v_cap);
  return new;
end;
$$;

create trigger guests_a_seat before insert or update of table_id, seat, deleted_at on public.guests
  for each row execute function private.guests_a_seat();

-- Lowering the capacity: seats above it become null, version untouched (AC25).
create function private.guest_tables_trim_seats()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  update public.guests set seat = null where table_id = new.id and seat > new.capacity;
  return null;
end;
$$;

create trigger guest_tables_trim_seats after update of capacity on public.guest_tables
  for each row when (new.capacity is not null and new.capacity is distinct from old.capacity)
  execute function private.guest_tables_trim_seats();

-- ---------------------------------------------------------------------------------------------
-- RPC (SECURITY INVOKER: RLS and column grants apply)
-- ---------------------------------------------------------------------------------------------

-- guests_set_seat(guest, table, seat, expected) -> { previous: [{id, table_id, seat}] }
-- Puts the guest at (table, seat). A seat held by someone else is refused with `seat_taken` unless that
-- person is `p_expected`: then the two swap (the other takes the guest's old table and seat), in 3
-- statements. Locks: the people in id order, then the tables in id order (as a plain UPDATE does), so
-- opposite swaps cannot deadlock with each other nor with a plain UPDATE of the same person.
create function public.guests_set_seat(p_guest uuid, p_table uuid, p_seat integer, p_expected uuid default null)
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

-- guests_restore_seats(previous) -> { restored }   (Annulla: the last save wins)
-- Takes the `previous` array of guests_set_seat. All the seats are freed first (so an undone swap does
-- not collide with itself), then each person goes back to their table and seat; a seat taken in the
-- meantime (or above the capacity) becomes the first free one. Skips people deleted or whose table was
-- deleted meanwhile.
create function public.guests_restore_seats(p_previous jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_item jsonb;
  v_id uuid;
  v_table uuid;
  v_seat integer;
  v_cap integer;
  v_wedding uuid;
  v_ids uuid[];
  v_movers uuid[];
  v_visible integer;
  v_n integer;
  v_restored integer := 0;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_previous is null or jsonb_typeof(p_previous) <> 'array' or jsonb_array_length(p_previous) > 1000
     or exists (select 1 from jsonb_array_elements(p_previous) x
                where jsonb_typeof(x) <> 'object'
                   or coalesce(x ->> 'seat', '') !~ '^([1-9][0-9]{0,2})?$') then -- a seat is 1..999 or absent
    raise exception 'invalid_previous' using errcode = 'P0001';
  end if;
  begin
    v_ids := array(select (x ->> 'id')::uuid from jsonb_array_elements(p_previous) x);
    -- Locks as a plain UPDATE: the people (id order), then the tables (id order). A person we can see
    -- but not lock means a read-only member: forbidden, like guests_set_seat (SEC-5).
    select count(*)::integer into v_visible from public.guests g where g.id = any (v_ids) and g.deleted_at is null;
    select count(*)::integer into v_n from (
      select g.id from public.guests g where g.id = any (v_ids) and g.deleted_at is null
      order by g.id for update) l;
    if v_n < v_visible then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    perform 1 from (
      select t.id from public.guest_tables t
      where t.id in (select nullif(x ->> 'table_id', '')::uuid from jsonb_array_elements(p_previous) x)
      order by t.id for no key update) l;
    perform set_config('r2y.seat_mode', 'on', true);
    -- Free the seats of the people who WILL be moved (a skipped person keeps theirs, REV-4): live, and
    -- going to no table or to a live table of their wedding.
    v_movers := array(
      select g.id from public.guests g
      join jsonb_array_elements(p_previous) x on (x ->> 'id')::uuid = g.id
      where g.deleted_at is null and (
        nullif(x ->> 'table_id', '') is null or exists (
          select 1 from public.guest_tables t
          where t.id = (x ->> 'table_id')::uuid and t.wedding_id = g.wedding_id and t.deleted_at is null)));
    update public.guests set seat = null where id = any (v_movers) and seat is not null;
    for v_item in select x from jsonb_array_elements(p_previous) x loop
      v_id := (v_item ->> 'id')::uuid;
      v_table := nullif(v_item ->> 'table_id', '')::uuid;
      v_seat := nullif(v_item ->> 'seat', '')::integer;
      select g.wedding_id into v_wedding from public.guests g where g.id = v_id and g.deleted_at is null;
      if not found then
        continue;
      end if;
      if v_table is null then
        update public.guests set table_id = null where id = v_id;
      else
        select t.capacity into v_cap from public.guest_tables t
        where t.id = v_table and t.wedding_id = v_wedding and t.deleted_at is null;
        if not found then
          continue;
        end if;
        if v_seat is not null and v_seat <= coalesce(v_cap, 999) and not exists (
             select 1 from public.guests g
             where g.table_id = v_table and g.seat = v_seat and g.deleted_at is null and g.id <> v_id) then
          update public.guests set table_id = v_table, seat = v_seat where id = v_id;
        elsif v_seat is null then
          update public.guests set table_id = v_table, seat = null where id = v_id;
        else
          perform set_config('r2y.seat_mode', 'auto', true);
          update public.guests set table_id = v_table, seat = null where id = v_id;
          perform set_config('r2y.seat_mode', 'on', true);
        end if;
      end if;
      get diagnostics v_n = row_count;
      v_restored := v_restored + v_n;
    end loop;
    perform set_config('r2y.seat_mode', 'off', true);
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'invalid_previous' using errcode = 'P0001';
  end;
  return jsonb_build_object('restored', v_restored);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Grants and EXECUTE
-- ---------------------------------------------------------------------------------------------

-- seat is writable only through update (insert always assigns it); version, pos_x/pos_y rules as before.
grant update (seat) on public.guests to authenticated;

revoke all on function
  private.bump_version_except(),
  private.guests_backfill_seats(uuid),
  private.guests_first_free_seat(uuid, uuid, integer),
  private.guests_a_seat(),
  private.guest_tables_trim_seats(),
  public.guests_set_seat(uuid, uuid, integer, uuid),
  public.guests_restore_seats(jsonb)
from public, anon, authenticated;

grant execute on function
  public.guests_set_seat(uuid, uuid, integer, uuid),
  public.guests_restore_seats(jsonb)
to authenticated;
