-- FEAT-2026-015 / T1 (R-14) - Operators of the estimated costs ("Costi stimati") and the location operator
-- price. ADDITIVE ONLY: one new table with its guard, one nullable column on decision_options, one counting
-- function, one RPC, and `create or replace` of two existing trigger functions (same signature, security mode,
-- owner, search_path). No row is rewritten: every price is null, every supplier has 0 operators, so every
-- estimate stays what it is today (BR3).
--
-- Limit rule (D11-D12), one sentence for brief, plan, guard and UI: at most 99 operators per wedding. The limit
-- counts the LIVE operators of LIVE costs, "Solo se lo vuoi" ones included. The database refuses only the INSERT
-- of a new operator when there are already 99 or more (`too_many_operators`); it never blocks the edit, the
-- delete or the restore of an operator, nor the restore of a cost, even beyond 99. 99 is a consistency cap, not
-- a storage quota: deleted rows are not counted (same soft-delete model as the rest of the schema).
--
-- other_cost_operators_guard (BEFORE INSERT OR UPDATE, DEFINER), in this order:
--   (a) budget/write, else 42501, before any row is read (service role, no auth.uid(), is trusted);
--   (b) on a DELETED supplier only the delete of an operator goes through: insert, change of the role and
--       restore give `supplier_deleted`. The supplier row is read FOR SHARE (serializes with its delete);
--       a missing or foreign supplier is left to the composite FK. A supplier restore rewrites no operator;
--   (c) INSERT only: the limit above, under an advisory lock per wedding (two inserts at 98 cannot both pass).
-- `other_cost_id` is NOT NULL and immutable (private.guard_row): a role is never moved to another supplier (D13).
-- A cost in a deleted category is a live cost: its operators stay editable and counted (D15).
-- Audit: the role IS logged (no person names, D10), like the cost names; it never enters the decision history.
--
-- location_operator_count() (DEFINER, decisions/read, integer only) lets the Scelte area read the counted
-- number without any `budget` row (AC13). Never stored (D7, D8): live operators of live, counted costs.
--
-- Compatibility: old code ignores the table and the price, so nothing is lost and the count stays right. New code
-- on the old schema: the probe `operatorsReady` fires only for "absent"; then everything is hidden.

create table public.other_cost_operators (
  id uuid primary key default gen_random_uuid(),
  -- typed order (the RPC creates several roles in one transaction, so created_at is the same): never granted
  seq bigint generated always as identity,
  wedding_id uuid not null references public.weddings (id),
  other_cost_id uuid not null,
  role text not null check (char_length(btrim(role)) between 1 and 60 and char_length(role) <= 60),
  deleted_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  foreign key (other_cost_id, wedding_id) references public.other_costs (id, wedding_id)
);
create index other_cost_operators_cost_idx on public.other_cost_operators (wedding_id, other_cost_id, seq)
  where deleted_at is null;

-- ---------------------------------------------------------------------------------------------
-- Guard (DEFINER so it counts and reads past RLS; it only raises)
-- ---------------------------------------------------------------------------------------------

create function private.other_cost_operators_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_cost_deleted timestamptz;
  v_n integer;
begin
  -- (a) Same 42501 as RLS, before any row is read.
  if (select auth.uid()) is not null and not public.has_permission(new.wedding_id, 'budget', 'write') then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;

  -- (b) The supplier. Only the delete of an operator is allowed on a deleted one.
  select c.deleted_at into v_cost_deleted from public.other_costs c
  where c.id = new.other_cost_id and c.wedding_id = new.wedding_id for share;
  if found and v_cost_deleted is not null
     and (tg_op = 'INSERT'
          or new.role is distinct from old.role
          or (old.deleted_at is not null and new.deleted_at is null)) then
    raise exception 'supplier_deleted' using errcode = 'P0001';
  end if;

  -- (c) The limit, on INSERT only. The lock is per wedding, held to the end of the transaction.
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('other_cost_operators:' || new.wedding_id::text, 0));
    select count(*) into v_n
    from public.other_cost_operators o
    join public.other_costs c on c.id = o.other_cost_id and c.wedding_id = o.wedding_id
    where o.wedding_id = new.wedding_id and o.deleted_at is null and c.deleted_at is null;
    if v_n >= 99 then
      raise exception 'too_many_operators' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger other_cost_operators_set_audit_cols before insert on public.other_cost_operators
  for each row execute function private.set_audit_cols();
create trigger other_cost_operators_bump_version before update on public.other_cost_operators
  for each row execute function private.bump_version();
create trigger other_cost_operators_row_guard before update on public.other_cost_operators
  for each row execute function private.guard_row('other_cost_id');
create trigger other_cost_operators_guard before insert or update on public.other_cost_operators
  for each row execute function private.other_cost_operators_guard();
create trigger other_cost_operators_audit after insert or update or delete on public.other_cost_operators
  for each row execute function private.audit_row();

-- ---------------------------------------------------------------------------------------------
-- RLS and grants (area budget; no delete policy, no delete grant, nothing for anon)
-- ---------------------------------------------------------------------------------------------

alter table public.other_cost_operators enable row level security;

create policy other_cost_operators_select on public.other_cost_operators for select to authenticated
  using (public.has_permission(wedding_id, 'budget', 'read'));
create policy other_cost_operators_insert on public.other_cost_operators for insert to authenticated
  with check (public.has_permission(wedding_id, 'budget', 'write'));
create policy other_cost_operators_update on public.other_cost_operators for update to authenticated
  using (public.has_permission(wedding_id, 'budget', 'write'))
  with check (public.has_permission(wedding_id, 'budget', 'write'));

revoke all on public.other_cost_operators from anon, authenticated;
grant select on public.other_cost_operators to authenticated;
grant insert (wedding_id, other_cost_id, role) on public.other_cost_operators to authenticated;
grant update (role, deleted_at) on public.other_cost_operators to authenticated;

revoke all on function private.other_cost_operators_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- location_operator_count(): the counted operators, an integer, for decisions/read (AC13)
-- ---------------------------------------------------------------------------------------------

create function public.location_operator_count()
returns integer
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_n integer;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'decisions', 'read') then
    return null;
  end if;
  select count(*)::integer into v_n
  from public.other_cost_operators o
  join public.other_costs c on c.id = o.other_cost_id and c.wedding_id = o.wedding_id
  where o.wedding_id = v_wedding and o.deleted_at is null and c.deleted_at is null and c.included;
  return v_n;
end;
$$;

revoke all on function public.location_operator_count() from public, anon, authenticated;
grant execute on function public.location_operator_count() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- create_other_cost_with_operators(p_cost, p_roles): a new cost and its operators in ONE transaction (P5).
-- SECURITY INVOKER: RLS, the guards and the limit apply row by row; any failure rolls everything back.
-- p_cost keys: wedding_id, category_id, name, kind, amount_cents, child_amount_cents, quantity, included.
-- Returns the id of the new cost.
-- ---------------------------------------------------------------------------------------------

create function public.create_other_cost_with_operators(p_cost jsonb, p_roles text[])
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_id uuid;
  v_wedding uuid := (p_cost ->> 'wedding_id')::uuid;
  v_role text;
begin
  insert into public.other_costs (wedding_id, category_id, name, kind, amount_cents, child_amount_cents, quantity, included)
  values (v_wedding, (p_cost ->> 'category_id')::uuid, p_cost ->> 'name', p_cost ->> 'kind',
    (p_cost ->> 'amount_cents')::bigint, (p_cost ->> 'child_amount_cents')::bigint,
    (p_cost ->> 'quantity')::integer, coalesce((p_cost ->> 'included')::boolean, true))
  returning id into v_id;
  foreach v_role in array coalesce(p_roles, '{}'::text[]) loop
    insert into public.other_cost_operators (wedding_id, other_cost_id, role) values (v_wedding, v_id, v_role);
  end loop;
  return v_id;
end;
$$;

revoke all on function public.create_other_cost_with_operators(jsonb, text[]) from public, anon, authenticated;
grant execute on function public.create_other_cost_with_operators(jsonb, text[]) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- decision_options.operator_price_cents: price per operator of a location option (null = not set, 0 = free)
-- ---------------------------------------------------------------------------------------------

alter table public.decision_options
  add column operator_price_cents bigint check (operator_price_cents between 0 and 100000000000);

grant insert (operator_price_cents) on public.decision_options to authenticated;
grant update (operator_price_cents) on public.decision_options to authenticated;

-- options_before_write (from 20261210200000_party_prices.sql): the costs-only-on-location check and the
-- deleted-row tuple include the operator price. BR2 guard and cost_items_writer handshake are IDENTICAL.
create or replace function private.options_before_write()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_status text;
  v_type text;
begin
  -- Costs only on a location option (AC15).
  if new.price_adult_cents is not null or new.price_child_cents is not null
     or new.price_infant_cents is not null or new.cost_items <> '[]'::jsonb
     or new.party_price_adult_cents is not null or new.party_price_child_cents is not null
     or new.party_price_infant_cents is not null or new.operator_price_cents is not null then
    select d.type into v_type
    from public.decisions d where d.id = new.decision_id and d.wedding_id = new.wedding_id;
    if v_type is distinct from 'location' then
      raise exception 'costs_location_only' using errcode = 'P0001';
    end if;
  end if;

  if tg_op = 'INSERT' then
    select d.status into v_status
    from public.decisions d where d.id = new.decision_id and d.wedding_id = new.wedding_id;
    -- Candidates exist only while the decision is open.
    if v_status = 'taken' then
      raise exception 'decision_taken' using errcode = 'P0001';
    end if;
    new.cost_items_writer := 1;
    return new;
  end if;

  -- A deleted option stays as it is: only restoring it may change it (status is excluded on purpose:
  -- reopen_decision writes it on deleted rows too). The cost conversion is the one exception.
  if old.deleted_at is not null and new.deleted_at is not null
     and coalesce(current_setting('r2y.cost_convert', true), '') <> 'on'
     and (new.title, new.comune, new.link, new.notes, new.pros, new.cons, new.cost_cents,
          new.price_adult_cents, new.price_child_cents, new.price_infant_cents, new.cost_items,
          new.party_price_adult_cents, new.party_price_child_cents, new.party_price_infant_cents,
          new.operator_price_cents)
         is distinct from
         (old.title, old.comune, old.link, old.notes, old.pros, old.cons, old.cost_cents,
          old.price_adult_cents, old.price_child_cents, old.price_infant_cents, old.cost_items,
          old.party_price_adult_cents, old.party_price_child_cents, old.party_price_infant_cents,
          old.operator_price_cents) then
    raise exception 'option_deleted' using errcode = 'P0001';
  end if;

  -- BR2: a per_unit cost cannot be removed (or changed kind) by a writer that did not see it. A new list that
  -- is not an array is left to the CHECK (23514).
  if coalesce(new.cost_items_writer, 1) < 2
     and old.cost_items <> '[]'::jsonb
     and jsonb_typeof(new.cost_items) = 'array'
     and exists (
       select 1 from jsonb_array_elements(old.cost_items) o
       where o ->> 'kind' = 'per_unit'
         and not exists (
           select 1 from jsonb_array_elements(new.cost_items) n
           where n ->> 'id' = o ->> 'id' and n ->> 'kind' = 'per_unit'
         )
     ) then
    raise exception 'cost_items_outdated' using errcode = 'P0001';
  end if;
  new.cost_items_writer := 1;

  if (old.deleted_at is null) <> (new.deleted_at is null) then
    if new.deleted_at is not null then
      if old.status = 'chosen' then
        raise exception 'option_chosen' using errcode = 'P0001';
      end if;
      new.deleted_at := now();
      new.deleted_by := auth.uid();
    else
      -- Restore: candidates exist only while the decision is open, and a restored option is
      -- always a candidate (never a dead "discarded" one on an open decision).
      select d.status into v_status from public.decisions d where d.id = new.decision_id;
      if v_status = 'taken' then
        raise exception 'decision_taken' using errcode = 'P0001';
      end if;
      new.status := 'candidate';
      new.deleted_by := null;
    end if;
  else
    new.deleted_at := old.deleted_at;
    new.deleted_by := old.deleted_by;
  end if;
  return new;
end;
$$;

-- options_after_write (from 20261210200000_party_prices.sql): + history field `operator_price` (the NAME
-- only, never an amount). An old client drops the key it does not know.
create or replace function private.options_after_write()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_fields text[] := '{}';
  v_type text;
begin
  if tg_op = 'UPDATE' and coalesce(current_setting('r2y.cost_convert', true), '') = 'on' then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform private.log_decision_event(new.decision_id, new.wedding_id, 'option_added', new.id, null,
      jsonb_build_object('title', new.title));
    return null;
  end if;

  if old.deleted_at is null and new.deleted_at is not null then
    perform private.log_decision_event(new.decision_id, new.wedding_id, 'option_removed', new.id, null,
      jsonb_build_object('title', new.title));
    -- A deleted scenario cannot stay the manual reference: back to automatic.
    update public.weddings set manual_reference_option_id = null
    where id = new.wedding_id and manual_reference_option_id = new.id;
    -- A deleted location unlinks the dates that pointed to it (each unlink logs option_updated).
    select d.type into v_type from public.decisions d where d.id = new.decision_id;
    if v_type = 'location' then
      update public.date_scenarios set location_option_id = null
      where wedding_id = new.wedding_id and location_option_id = new.id;
    end if;
    perform private.sync_timeline_for(new.wedding_id);
  elsif old.deleted_at is not null and new.deleted_at is null then
    perform private.log_decision_event(new.decision_id, new.wedding_id, 'option_added', new.id, null,
      jsonb_build_object('title', new.title, 'restored', true));
    perform private.sync_timeline_for(new.wedding_id);
  else
    if new.title is distinct from old.title then v_fields := v_fields || 'title'::text; end if;
    if new.comune is distinct from old.comune then v_fields := v_fields || 'comune'::text; end if;
    if new.link is distinct from old.link then v_fields := v_fields || 'link'::text; end if;
    if new.notes is distinct from old.notes then v_fields := v_fields || 'notes'::text; end if;
    if new.pros is distinct from old.pros then v_fields := v_fields || 'pros'::text; end if;
    if new.cons is distinct from old.cons then v_fields := v_fields || 'cons'::text; end if;
    if new.cost_cents is distinct from old.cost_cents then v_fields := v_fields || 'cost_cents'::text; end if;
    if new.price_adult_cents is distinct from old.price_adult_cents
       or new.price_child_cents is distinct from old.price_child_cents
       or new.price_infant_cents is distinct from old.price_infant_cents then
      v_fields := v_fields || 'per_person_prices'::text;
    end if;
    if new.party_price_adult_cents is distinct from old.party_price_adult_cents
       or new.party_price_child_cents is distinct from old.party_price_child_cents
       or new.party_price_infant_cents is distinct from old.party_price_infant_cents then
      v_fields := v_fields || 'party_prices'::text;
    end if;
    if new.operator_price_cents is distinct from old.operator_price_cents then
      v_fields := v_fields || 'operator_price'::text;
    end if;
    if new.cost_items is distinct from old.cost_items then v_fields := v_fields || 'cost_items'::text; end if;
    if cardinality(v_fields) > 0 then
      perform private.log_decision_event(new.decision_id, new.wedding_id, 'option_updated', new.id, null,
        jsonb_build_object('fields', to_jsonb(v_fields)));
    end if;
  end if;
  return null;
end;
$$;
