-- FEAT-2026-038 (R-23): "Suggerimenti per i tavoli". The proposal is computed in the app; these
-- two functions write what the couple accepted, and take it back (ADR-0005, ADR-0006).
-- Additive: two new functions; no table, column, trigger or existing function changes and no row
-- is touched. Both are INVOKER: the user's own permissions and RLS decide.

-- guests_accept_seats([{id, table_id}]) -> { seated: [{id, table_id, seat}] }
-- All or nothing. After locking the people (id order) and then the tables (id order), as
-- guests_set_seat does, EVERY condition of the proposal must still hold, else `seats_changed` and
-- nothing is written. Conditions, not versions: the version also goes up for a phone number and
-- does not for a seat. The seats are given by the trigger, in the order of the array.
create function public.guests_accept_seats(p_items jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ids uuid[];
  v_tables uuid[];
  v_locked uuid[];
  v_visible integer;
  v_n integer;
  v_seated jsonb;
  i integer;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 1 and 1000
     or exists (select 1 from jsonb_array_elements(p_items) x
                where jsonb_typeof(x) <> 'object' or x ->> 'id' is null or x ->> 'table_id' is null) then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;
  begin
    select array_agg((x.item ->> 'id')::uuid order by x.n), array_agg((x.item ->> 'table_id')::uuid order by x.n)
      into v_ids, v_tables
    from jsonb_array_elements(p_items) with ordinality x(item, n);
  exception when invalid_text_representation then
    raise exception 'invalid_items' using errcode = 'P0001';
  end;
  if (select count(distinct u) from unnest(v_ids) u) <> cardinality(v_ids) then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;

  -- Locked with them: the adults of their children's groups already at those tables, whom the
  -- children rule below relies on.
  v_locked := array(
    select g.id from public.guests g where g.id = any (v_ids)
    union
    select a.id
    from unnest(v_ids, v_tables) item(id, table_id)
    join public.guests c on c.id = item.id and c.category <> 'adult'
    join public.guests a on a.group_id = c.group_id and a.category = 'adult' and a.table_id = item.table_id);

  -- A person we can see but not lock means a read-only member: forbidden (SEC-5).
  v_visible := cardinality(v_locked);
  select count(*)::integer into v_n from (
    select g.id from public.guests g where g.id = any (v_locked) order by g.id for update) l;
  if v_n < v_visible then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- the couple's table too: its witnesses switch decides where a witness may go
  perform 1 from (
    select t.id from public.guest_tables t
    where t.id = any (v_tables)
       or (t.spouses and t.wedding_id in (select g.wedding_id from public.guests g where g.id = any (v_ids)))
    order by t.id for no key update) l;

  -- Every person: found, live, neither a spouse nor party only, without a live table, not a "no",
  -- going to a live table of their wedding that has a capacity and is not the couple's.
  if exists (
       select 1 from unnest(v_ids, v_tables) item(id, table_id)
       where not exists (
         select 1 from public.guests g
         join public.guest_tables t on t.id = item.table_id and t.wedding_id = g.wedding_id
         where g.id = item.id and g.deleted_at is null and g.spouse is null and not g.party_only
           and t.deleted_at is null and not t.spouses and t.capacity is not null
           and not exists (select 1 from public.guest_tables old
                           where old.id = g.table_id and old.deleted_at is null)
           and not exists (select 1 from public.rsvp_responses r where r.id = g.id and r.status = 'no')))
  then
    raise exception 'seats_changed' using errcode = 'P0001';
  end if;
  -- Every table: who is there (also without a seat, also who said no) plus who arrives fits.
  if exists (
       select 1 from public.guest_tables t
       where t.id = any (v_tables) and t.capacity <
         (select count(*) from public.guests g where g.table_id = t.id and g.deleted_at is null)
         + (select count(*) from unnest(v_tables) u where u = t.id))
  then
    raise exception 'seats_changed' using errcode = 'P0001';
  end if;

  -- A witness stays for the couple's table while its switch is on (BR7).
  if exists (
       select 1 from public.guests g
       join public.guest_tables t on t.wedding_id = g.wedding_id
       where g.id = any (v_ids) and g.witness and t.spouses and t.seat_witnesses and t.deleted_at is null)
  then
    raise exception 'seats_changed' using errcode = 'P0001';
  end if;
  -- A child or infant only with a coming adult of their group, there already or arriving (BR6).
  if exists (
       select 1 from unnest(v_ids, v_tables) item(id, table_id)
       join public.guests c on c.id = item.id and c.category <> 'adult'
       where not exists (
         select 1 from public.guests a
         where a.group_id = c.group_id and a.category = 'adult' and a.deleted_at is null and not a.party_only
           and not exists (select 1 from public.rsvp_responses r where r.id = a.id and r.status = 'no')
           and (a.table_id = item.table_id
                or exists (select 1 from unnest(v_ids, v_tables) other(id, table_id)
                           where other.id = a.id and other.table_id = item.table_id))))
  then
    raise exception 'seats_changed' using errcode = 'P0001';
  end if;

  for i in 1 .. cardinality(v_ids) loop
    update public.guests set table_id = v_tables[i] where id = v_ids[i];
    get diagnostics v_n = row_count;
    if v_n = 0 then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  end loop;

  select jsonb_agg(jsonb_build_object('id', g.id, 'table_id', g.table_id, 'seat', g.seat) order by item.n)
    into v_seated
  from unnest(v_ids) with ordinality item(id, n)
  join public.guests g on g.id = item.id;
  return jsonb_build_object('seated', v_seated);
end;
$$;

-- guests_undo_accept_seats([{id, table_id}]) -> { removed, kept }
-- "Annulla": whoever is still at the table the acceptance gave them (any seat) is left without a
-- table; who was moved, removed or deleted in the meantime stays as is and is counted in `kept`.
create function public.guests_undo_accept_seats(p_items jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_ids uuid[];
  v_tables uuid[];
  v_visible integer;
  v_n integer;
  v_removed integer := 0;
  i integer;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 1 and 1000
     or exists (select 1 from jsonb_array_elements(p_items) x
                where jsonb_typeof(x) <> 'object' or x ->> 'id' is null or x ->> 'table_id' is null) then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;
  begin
    select array_agg((x.item ->> 'id')::uuid order by x.n), array_agg((x.item ->> 'table_id')::uuid order by x.n)
      into v_ids, v_tables
    from jsonb_array_elements(p_items) with ordinality x(item, n);
  exception when invalid_text_representation then
    raise exception 'invalid_items' using errcode = 'P0001';
  end;
  if (select count(distinct u) from unnest(v_ids) u) <> cardinality(v_ids) then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;

  select count(*)::integer into v_visible from public.guests g where g.id = any (v_ids);
  select count(*)::integer into v_n from (
    select g.id from public.guests g where g.id = any (v_ids) order by g.id for update) l;
  if v_n < v_visible then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform 1 from (
    select t.id from public.guest_tables t where t.id = any (v_tables) order by t.id for no key update) l;

  for i in 1 .. cardinality(v_ids) loop
    update public.guests set table_id = null
    where id = v_ids[i] and table_id = v_tables[i] and deleted_at is null;
    get diagnostics v_n = row_count;
    v_removed := v_removed + v_n;
  end loop;
  return jsonb_build_object('removed', v_removed, 'kept', cardinality(v_ids) - v_removed);
end;
$$;

revoke all on function
  public.guests_accept_seats(jsonb),
  public.guests_undo_accept_seats(jsonb)
from public, anon, authenticated, service_role;

grant execute on function
  public.guests_accept_seats(jsonb),
  public.guests_undo_accept_seats(jsonb)
to authenticated;
