-- FEAT-2026-012 / T1 - Guests "solo al party" (R-10, ADR-0006). Additive only: one column, one check,
-- one trigger, and `create or replace` of existing functions (same signature, security mode, owner,
-- search_path and grants). Nothing is dropped and no row is rewritten: every person stays "Tutto"
-- (`party_only = false`), so every number stays what it is today (BR6).
--
-- Rules (read before touching this file):
--   * A person who comes only to the party has no table and no seat, ever (BR4), and is never a spouse
--     (BR2). The rule lives in the database so it holds on every path: form, bulk RPCs, Annulla, witnesses,
--     old code during the deploy (`migrate.yml` runs in parallel with Vercel). Two layers:
--       - check `guests_party_only_check`: `not party_only or (table_id is null and spouse is null)`;
--       - BEFORE trigger `guests_a_party` (it sorts before `guests_a_seat`) with stable P0001 codes
--         `party_only_table` and `party_only_spouse`, so a client can show a readable message.
--   * guests_bulk gets the ops `party_on` / `party_off` (p_target ignored). `party_on` writes
--     `party_only = true, table_id = null` in ONE update (the seat trigger clears the seat), also for a
--     person whose table_id points to a DELETED table (P2 of FEAT-2026-010: a deleted table keeps its
--     people, the check would refuse them). `assign_table` SKIPS party-only people and reports
--     `skipped_party`; the other ops (assign_group, delete, restore) do not care.
--   * guests_bulk_undo gets the op `party` (the shape guests_bulk puts in `previous`): flag back to the
--     previous value; if it was false, the table is given back only if it is still live (as assign_table
--     does), the same seat if free else the first free one (`seat_moved` counts the ones that moved); if
--     it was true, the flag is put back only if the person is not seated. Deleted people and spouses are
--     skipped. assign_table items of people now at the party are skipped.
--   * set_seat_witnesses skips party-only people in `p_move`. guests_set_seat and guests_restore_seats are
--     NOT redefined: the trigger refuses them with `party_only_table`.
--   * private.admin_mark_spouse (one-off, no app role can run it) is NOT redefined: on a party-only person it
--     fails with `party_only_spouse` (the trigger). Whoever runs it must first set party_only = false.
--   * Audit: `party_only` is structural like `category` (BR7): it enters audit_log (audit_row only
--     excludes the personal columns); guests_model.test.sql lists it in the allowlist.
--   * The public page gets ONE boolean per person (`party_only` in private.rsvp_people_json), only for the
--     people covered by the link (rsvp_cover is untouched: party-only people must be able to answer).
--   * create_guest_family / import_guests read `party_only` from the row (absent or null = false); a value
--     that is not a JSON boolean is `invalid_row`.
-- Compatibility (BR8): old code writes only named columns, so it never touches the flag.

alter table public.guests add column party_only boolean not null default false;

grant insert (party_only) on public.guests to authenticated;
grant update (party_only) on public.guests to authenticated;

alter table public.guests add constraint guests_party_only_check
  check (not party_only or (table_id is null and spouse is null));

create function private.guests_a_party()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if new.party_only then
    if new.spouse is not null then
      raise exception 'party_only_spouse' using errcode = 'P0001';
    end if;
    if new.table_id is not null then
      raise exception 'party_only_table' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.guests_a_party() from public, anon, authenticated;

create trigger guests_a_party before insert or update of party_only, table_id, spouse on public.guests
  for each row execute function private.guests_a_party();

-- ---------------------------------------------------------------------------------------------
-- guests_bulk (from 20261208200000_sposi_testimoni.sql): + party_on / party_off, assign_table skips
-- party-only people (skipped_party). `previous` also carries party_only.
-- ---------------------------------------------------------------------------------------------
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
  v_skipped_party integer := 0;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_op is null or p_op not in ('assign_group', 'assign_table', 'delete', 'restore', 'party_on', 'party_off') then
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
  if p_op = 'assign_table' then
    select count(*)::integer into v_skipped_party from public.guests g
    where g.id = any (p_ids) and g.party_only and g.deleted_at is null;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'op', case when p_op in ('party_on', 'party_off') then 'party' else p_op end,
           'group_id', x.group_id, 'table_id', x.table_id,
           'deleted', x.deleted_at is not null, 'seat', x.seat, 'party_only', x.party_only) order by x.id), '[]'::jsonb),
         coalesce(array_agg(x.id), '{}'::uuid[])
  into v_prev, v_ids
  from (
    select g.id, g.group_id, g.table_id, g.deleted_at, g.seat, g.party_only
    from public.guests g
    where g.id = any (p_ids) and g.spouse is null
      and case p_op
        when 'assign_group' then g.deleted_at is null and g.group_id is distinct from p_target
        when 'assign_table' then g.deleted_at is null and not g.party_only and g.table_id is distinct from p_target
        when 'party_on' then g.deleted_at is null and not g.party_only
        when 'party_off' then g.deleted_at is null and g.party_only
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
  elsif p_op = 'party_on' then
    -- table and flag in ONE statement (the check); the seat trigger clears the seat
    update public.guests set party_only = true, table_id = null where id = any (v_ids);
    get diagnostics v_changed = row_count;
  elsif p_op = 'party_off' then
    update public.guests set party_only = false where id = any (v_ids);
    get diagnostics v_changed = row_count;
  elsif p_op = 'delete' then
    update public.guests set deleted_at = now() where id = any (v_ids);
    get diagnostics v_changed = row_count;
  else
    update public.guests set deleted_at = null where id = any (v_ids);
    get diagnostics v_changed = row_count;
  end if;
  return jsonb_build_object('previous', v_prev, 'changed', v_changed, 'skipped', v_skipped,
                            'skipped_spouses', v_skipped, 'skipped_party', v_skipped_party);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- guests_bulk_undo (from 20261208200000_sposi_testimoni.sql): + op `party`, assign_table skips people
-- now at the party, `seat_moved` counts the seats that could not be given back.
-- ---------------------------------------------------------------------------------------------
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
  v_seat_moved integer := 0;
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
          or (x ->> 'op') not in ('assign_group', 'assign_table', 'delete', 'restore', 'party')
          or coalesce(x ->> 'seat', '') !~ '^([1-9][0-9]{0,2})?$' -- a seat is 1..999 or absent
          or ((x ->> 'op') = 'party' and jsonb_typeof(x -> 'party_only') is distinct from 'boolean') -- a JSON boolean, not "true"
     ) then
    raise exception 'invalid_previous' using errcode = 'P0001';
  end if;

  begin
    select count(*)::integer into v_skipped from public.guests g
    where g.spouse is not null and g.id in (select (x ->> 'id')::uuid from jsonb_array_elements(p_previous) x);
    -- people first, then the target tables (REV-3)
    perform 1 from public.guests g
    where g.id in (select (x ->> 'id')::uuid from jsonb_array_elements(p_previous) x) order by g.id for update;
    -- every table the writes below can touch: the assign_table / party targets, and the table of each person
    -- whose deletion is undone or redone (the seat trigger locks it), all in one id-ordered statement (REV-12)
    perform 1 from public.guest_tables t
    where t.id in (select nullif(x ->> 'table_id', '')::uuid from jsonb_array_elements(p_previous) x
                   where x ->> 'op' in ('assign_table', 'party'))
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
    where g.id = e.id and g.spouse is null and e.op not in ('assign_table', 'party')
      and case e.op
        when 'assign_group' then g.deleted_at is null and (e.group_id is null or exists (
          select 1 from public.guest_groups gg where gg.id = e.group_id and gg.deleted_at is null))
        else (g.deleted_at is not null) is distinct from e.deleted
      end;
    get diagnostics v_restored = row_count;

    for v_item in
      select (x ->> 'id')::uuid as id, x ->> 'op' as op, nullif(x ->> 'table_id', '')::uuid as table_id,
             nullif(x ->> 'seat', '')::integer as seat, (x ->> 'party_only') = 'true' as party
      from jsonb_array_elements(p_previous) x
      where x ->> 'op' in ('assign_table', 'party')
      order by (x ->> 'id')::uuid
    loop
      if v_item.op = 'party' then
        -- the flag goes back only for a live non-spouse person whose value differs; `true` needs "no table"
        update public.guests set party_only = v_item.party
        where id = v_item.id and deleted_at is null and spouse is null
          and party_only is distinct from v_item.party and (not v_item.party or table_id is null);
        get diagnostics v_n = row_count;
        if v_n = 0 then
          continue;
        end if;
        v_restored := v_restored + 1;
        -- the table comes back only if it is still live (as assign_table); a deleted one stays "Senza tavolo"
        if v_item.party or v_item.table_id is null or not exists (
             select 1 from public.guest_tables gt where gt.id = v_item.table_id and gt.deleted_at is null) then
          continue;
        end if;
      else
        if not exists (select 1 from public.guests g
                       where g.id = v_item.id and g.deleted_at is null and g.spouse is null and not g.party_only)
           or (v_item.table_id is not null and not exists (
                 select 1 from public.guest_tables gt where gt.id = v_item.table_id and gt.deleted_at is null)) then
          continue;
        end if;
        if v_item.table_id is null then
          update public.guests set table_id = null where id = v_item.id;
          get diagnostics v_n = row_count;
          v_restored := v_restored + v_n;
          continue;
        end if;
      end if;
      select t.capacity into v_cap from public.guest_tables t where t.id = v_item.table_id;
      v_free := v_item.seat is not null and v_item.seat <= coalesce(v_cap, 999) and not exists (
        select 1 from public.guests g
        where g.table_id = v_item.table_id and g.seat = v_item.seat and g.deleted_at is null and g.id <> v_item.id);
      perform set_config('r2y.seat_mode', case when v_free then 'on' else 'auto' end, true);
      update public.guests set table_id = v_item.table_id, seat = case when v_free then v_item.seat end
      where id = v_item.id;
      get diagnostics v_n = row_count;
      perform set_config('r2y.seat_mode', 'off', true);
      if v_item.op = 'assign_table' then
        v_restored := v_restored + v_n;
      end if;
      if v_item.seat is not null and not v_free then
        v_seat_moved := v_seat_moved + 1;
      end if;
    end loop;
  exception when invalid_text_representation then
    raise exception 'invalid_previous' using errcode = 'P0001';
  end;
  return jsonb_build_object('restored', v_restored, 'skipped', v_skipped, 'skipped_spouses', v_skipped,
                            'seat_moved', v_seat_moved);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- set_seat_witnesses (from 20261208200000_sposi_testimoni.sql): party-only people in p_move are skipped.
-- ---------------------------------------------------------------------------------------------
create or replace function public.set_seat_witnesses(p_table uuid, p_on boolean, p_move uuid[] default '{}')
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
        and g.witness and g.spouse is null and not g.party_only and g.table_id is distinct from p_table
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
-- create_guest_family (from 20261202100000_guests.sql): reads party_only from each row.
-- ---------------------------------------------------------------------------------------------
create or replace function public.create_guest_family(p_name text, p_side text, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_group uuid;
  v_ids uuid[] := '{}';
  v_row jsonb;
  v_id uuid;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'invalid_row' using errcode = 'P0001';
  end if;
  -- A family, not an import: a per-call bound (REV-7). NOT a limit on the total number of guests.
  if jsonb_array_length(p_rows) > 100 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  begin
    insert into public.guest_groups (wedding_id, name) values (v_wedding, p_name) returning id into v_group;
    for v_row in select e from jsonb_array_elements(p_rows) e loop
      if jsonb_typeof(v_row) <> 'object' then
        raise exception 'invalid_row' using errcode = 'P0001';
      end if;
      -- party_only: absent or null = false; anything but a JSON boolean is an invalid row
      if jsonb_typeof(v_row -> 'party_only') not in ('boolean', 'null') then
        raise exception 'invalid_row' using errcode = 'P0001';
      end if;
      insert into public.guests (wedding_id, first_name, last_name, category, side, phone, email, notes, group_id, party_only)
      values (
        v_wedding,
        v_row ->> 'first_name',
        v_row ->> 'last_name',
        coalesce(v_row ->> 'category', 'adult'),
        p_side,
        v_row ->> 'phone',
        v_row ->> 'email',
        v_row ->> 'notes',
        v_group,
        coalesce((v_row ->> 'party_only')::boolean, false)
      )
      returning id into v_id;
      v_ids := v_ids || v_id;
    end loop;
  -- every row-level data or integrity failure becomes invalid_row (REV-55 of code-11)
  exception when data_exception or integrity_constraint_violation then
    raise exception 'invalid_row' using errcode = 'P0001';
  end;
  return jsonb_build_object('group_id', v_group, 'guest_ids', to_jsonb(v_ids));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- import_guests (from 20261202200000_guests_import.sql): reads party_only from each row.
-- ---------------------------------------------------------------------------------------------
create or replace function public.import_guests(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_batch uuid := gen_random_uuid();
  v_groups jsonb := '{}'::jsonb;  -- normalized group name -> group id
  v_row jsonb;
  v_name text;
  v_key text;
  v_group uuid;
  v_guests integer := 0;
  v_new_groups integer := 0;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'invalid_row' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  if octet_length(p_rows::text) > 960000 then
    raise exception 'payload_too_large' using errcode = 'P0001';
  end if;

  begin
    for v_row in select e from jsonb_array_elements(p_rows) e loop
      if jsonb_typeof(v_row) <> 'object' then
        raise exception 'invalid_row' using errcode = 'P0001';
      end if;
      -- party_only: absent or null = false; anything but a JSON boolean is an invalid row
      if jsonb_typeof(v_row -> 'party_only') not in ('boolean', 'null') then
        raise exception 'invalid_row' using errcode = 'P0001';
      end if;
      v_group := null;
      v_name := nullif(private.guest_trim_ws(v_row ->> 'group'), '');
      if v_name is not null then
        v_key := private.guest_group_key(v_name);
        if v_groups ? v_key then
          v_group := (v_groups ->> v_key)::uuid;
        else
          select g.id into v_group
          from public.guest_groups g
          where g.wedding_id = v_wedding and g.deleted_at is null
            and private.guest_group_key(g.name) = v_key
          order by g.created_at, g.id
          limit 1;
          if v_group is null then
            insert into public.guest_groups (wedding_id, name, import_batch_id)
            values (v_wedding, v_name, v_batch)
            returning id into v_group;
            v_new_groups := v_new_groups + 1;
          end if;
          v_groups := v_groups || jsonb_build_object(v_key, v_group);
        end if;
      end if;

      insert into public.guests
        (wedding_id, first_name, last_name, category, side, phone, email, notes, group_id, import_batch_id, party_only)
      values (
        v_wedding,
        v_row ->> 'first_name',
        v_row ->> 'last_name',
        coalesce(v_row ->> 'category', 'adult'),
        v_row ->> 'side',
        v_row ->> 'phone',
        v_row ->> 'email',
        v_row ->> 'notes',
        v_group,
        v_batch,
        coalesce((v_row ->> 'party_only')::boolean, false)
      );
      v_guests := v_guests + 1;
    end loop;
  -- every row-level data or integrity failure is collapsed: no Postgres message (and no DETAIL with
  -- the failing row) ever reaches the caller, even for an unlisted SQLSTATE (REV-55)
  exception when data_exception or integrity_constraint_violation then
    raise exception 'invalid_row' using errcode = 'P0001';
  end;
  return jsonb_build_object('batch_id', v_batch, 'guests', v_guests, 'groups', v_new_groups);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- private.rsvp_people_json (from 20261203200000_rsvp_public.sql): + `party_only`, only for the people
-- covered by the link (the rows come from rsvp_cover), used by rsvp_page and rsvp_submit.
-- ---------------------------------------------------------------------------------------------
create or replace function private.rsvp_people_json(p_link uuid, p_wedding uuid, p_now timestamptz)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', g.id, 'first_name', g.first_name, 'last_name', g.last_name, 'category', g.category,
      'status', r.status, 'diet', coalesce(to_jsonb(r.diet), '[]'::jsonb), 'diet_note', r.diet_note,
      'answered_at', r.answered_at, 'party_only', g.party_only) order by g.created_at, g.id), '[]'::jsonb)
  from private.rsvp_cover(p_wedding, p_link, p_now) c
  join public.guests g on g.id = c.guest_id and g.wedding_id = p_wedding
  left join public.rsvp_responses r on r.id = g.id and r.wedding_id = g.wedding_id;
$$;
