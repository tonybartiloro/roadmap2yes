-- FEAT-2026-006 / T2 - Location costs: three per-person prices and a list of "other costs" on a location
-- option, the number of people for the estimate, a counts-only RPC, and the link of a Budget item to the
-- chosen location. ADDITIVE ONLY: new columns, one new table, new functions, `create or replace` of the two
-- option triggers (same names) and of the budget_items guard. Nothing is dropped or rewritten, and
-- `decision_options.cost_cents` keeps its column, grants and values (the code in production still writes it).
-- Needs 20261201200000 and 20261201300000.
--
-- Rules (read before touching):
--   * Money is bigint cents 0..1e11 (BR1). `cost_items` is validated here (private.cost_items_ok) with the
--     same rules as src/domain/location-costs/items.ts: exactly the six keys, uuid text ids (lowercase),
--     name 1..80 code points already trimmed (JS trim whitespace set), integer JSON numbers only.
--   * Costs live only on `location` decisions (`costs_location_only`); a deleted option cannot be edited
--     except to restore it (`option_deleted`; `status` is not checked because reopen_decision writes it).
--   * Transaction flag `r2y.cost_convert` (like r2y.internal / r2y.rsvp_restore): while 'on' the history
--     trigger writes nothing and the deleted-option guard lets the write through. Only
--     private.convert_cost_cents() raises it, around its own update, and lowers it again.
--   * budget_items.location_option_id: insert only, immutable, one live item per location. The insert
--     trigger answers `location_not_chosen` to EVERY refusal (missing option, other wedding, no
--     decisions/read, not a location, not chosen, deleted): nothing about the option leaks.
--   * location_estimate_counts() returns aggregates only and null without guests/read: no guest row, name or
--     diet leaves the Guests area.
--   * No trigger of this file writes to budget_items (BR6): the Budget never changes by itself.

-- ---------------------------------------------------------------------------------------------
-- Validation of cost_items (model: rsvp_diet_ok)
-- ---------------------------------------------------------------------------------------------

-- An integer JSON number 0..1e11 (the text of the number must be digits only: 100.0 and "100" are refused).
create function private.cents_json_ok(v jsonb)
returns boolean
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select case
    when jsonb_typeof(v) = 'number' and (v #>> '{}') ~ '^[0-9]{1,12}$' then (v #>> '{}')::bigint <= 100000000000
    else false
  end;
$$;

-- One cost: exactly {id, name, kind, amountCents, childAmountCents, included}.
create function private.cost_item_ok(e jsonb)
returns boolean
language sql
immutable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(case
    when jsonb_typeof(e) is distinct from 'object' then false
    else (select count(*) from jsonb_object_keys(e) k) = 6
      and e ?& array['id', 'name', 'kind', 'amountCents', 'childAmountCents', 'included']
      and jsonb_typeof(e -> 'id') = 'string'
      and (e ->> 'id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and jsonb_typeof(e -> 'name') = 'string'
      and char_length(e ->> 'name') between 1 and 80
      -- no leading or trailing whitespace (the set of JS String.trim); an all-blank name starts with one
      and (e ->> 'name') !~ '^[ \t\n\r\f\v ﻿    -   　]'
      and (e ->> 'name') !~ '[ \t\n\r\f\v ﻿    -   　]$'
      and jsonb_typeof(e -> 'kind') = 'string'
      and (e ->> 'kind') in ('per_person', 'one_off')
      and private.cents_json_ok(e -> 'amountCents')
      and (jsonb_typeof(e -> 'childAmountCents') = 'null'
           or ((e ->> 'kind') = 'per_person' and private.cents_json_ok(e -> 'childAmountCents')))
      and jsonb_typeof(e -> 'included') = 'boolean'
  end, false);
$$;

-- The list: an array of at most 30 valid costs with distinct ids.
-- DEFINER: the CHECK runs as the writing user, who has no USAGE on schema private (the inner calls need it).
create function private.cost_items_ok(p jsonb)
returns boolean
language sql
immutable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(case
    when jsonb_typeof(p) is distinct from 'array' then false
    when jsonb_array_length(p) > 30 then false
    else not exists (select 1 from jsonb_array_elements(p) e where not private.cost_item_ok(e))
      and (select count(distinct e ->> 'id') from jsonb_array_elements(p) e) = jsonb_array_length(p)
  end, false);
$$;

-- ---------------------------------------------------------------------------------------------
-- decision_options: prices and costs (ARC-3)
-- ---------------------------------------------------------------------------------------------

alter table public.decision_options
  add column price_adult_cents bigint check (price_adult_cents between 0 and 100000000000),
  add column price_child_cents bigint check (price_child_cents between 0 and 100000000000),
  add column price_infant_cents bigint check (price_infant_cents between 0 and 100000000000),
  add column cost_items jsonb not null default '[]'::jsonb
    constraint decision_options_cost_items_ok check (private.cost_items_ok(cost_items));

grant insert (price_adult_cents, price_child_cents, price_infant_cents, cost_items)
  on public.decision_options to authenticated;
grant update (price_adult_cents, price_child_cents, price_infant_cents, cost_items)
  on public.decision_options to authenticated;

-- ---------------------------------------------------------------------------------------------
-- decision_options triggers (create or replace: same names, same signatures)
-- ---------------------------------------------------------------------------------------------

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
     or new.price_infant_cents is not null or new.cost_items <> '[]'::jsonb then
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
    return new;
  end if;

  -- A deleted option stays as it is: only restoring it may change it (status is excluded on purpose:
  -- reopen_decision writes it on deleted rows too). The cost conversion is the one exception.
  if old.deleted_at is not null and new.deleted_at is not null
     and coalesce(current_setting('r2y.cost_convert', true), '') <> 'on'
     and (new.title, new.comune, new.link, new.notes, new.pros, new.cons, new.cost_cents,
          new.price_adult_cents, new.price_child_cents, new.price_infant_cents, new.cost_items)
         is distinct from
         (old.title, old.comune, old.link, old.notes, old.pros, old.cons, old.cost_cents,
          old.price_adult_cents, old.price_child_cents, old.price_infant_cents, old.cost_items) then
    raise exception 'option_deleted' using errcode = 'P0001';
  end if;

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

-- History: the field NAMES only, never amounts or cost names (AC14), so the payload stays tiny (< 4000 bytes
-- with any number of costs). The conversion of cost_cents (flag on) writes nothing (BR7).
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
    if new.cost_items is distinct from old.cost_items then v_fields := v_fields || 'cost_items'::text; end if;
    if cardinality(v_fields) > 0 then
      perform private.log_decision_event(new.decision_id, new.wedding_id, 'option_updated', new.id, null,
        jsonb_build_object('fields', to_jsonb(v_fields)));
    end if;
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- BR7: a defensive conversion of the old single "Costo indicativo" (cost_cents) into a cost
-- ---------------------------------------------------------------------------------------------

-- Returns the number of rows converted. Location options (deleted ones too) with a cost_cents and no costs
-- yet get ONE counted one-off cost with the same amount; cost_cents is left untouched, so running it again
-- changes nothing (idempotent). The version goes up on purpose: an open sheet gets the conflict. No
-- history event (flag on). No EXECUTE for the API: the migration calls it, and pgTAP calls it on old-style
-- rows it inserts, through the same triggers.
create function private.convert_cost_cents()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_rows integer;
begin
  perform set_config('r2y.cost_convert', 'on', true);
  update public.decision_options o
  set cost_items = jsonb_build_array(jsonb_build_object(
    'id', gen_random_uuid()::text, 'name', 'Costo indicativo', 'kind', 'one_off',
    'amountCents', o.cost_cents, 'childAmountCents', null, 'included', true))
  from public.decisions d
  where d.id = o.decision_id and d.wedding_id = o.wedding_id and d.type = 'location'
    and o.cost_cents is not null and o.cost_items = '[]'::jsonb;
  get diagnostics v_rows = row_count;
  perform set_config('r2y.cost_convert', 'off', true);
  return v_rows;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- location_estimates: the number of people for the estimate, one row per wedding (ARC-5)
-- ---------------------------------------------------------------------------------------------

create table public.location_estimates (
  wedding_id uuid primary key references public.weddings (id),
  source text not null check (source in ('guest_list', 'rsvp_yes', 'manual')),
  -- "Scrivo io i numeri" keeps its numbers while another source is chosen (BR5)
  manual_adults integer check (manual_adults between 0 and 9999),
  manual_children integer check (manual_children between 0 and 9999),
  manual_infants integer check (manual_infants between 0 and 9999),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create trigger location_estimates_set_audit_cols before insert on public.location_estimates
  for each row execute function private.set_audit_cols();
create trigger location_estimates_bump_version before update on public.location_estimates
  for each row execute function private.bump_version();
create trigger location_estimates_guard before update on public.location_estimates
  for each row execute function private.guard_row();
-- Numbers of people, no personal data: the audit is complete. The setting is NOT in the decision history.
create trigger location_estimates_audit after insert or update or delete on public.location_estimates
  for each row execute function private.audit_row();

alter table public.location_estimates enable row level security;
create policy location_estimates_select on public.location_estimates for select to authenticated
  using (public.has_permission(wedding_id, 'decisions', 'read'));
create policy location_estimates_insert on public.location_estimates for insert to authenticated
  with check (public.has_permission(wedding_id, 'decisions', 'write'));
create policy location_estimates_update on public.location_estimates for update to authenticated
  using (public.has_permission(wedding_id, 'decisions', 'write'))
  with check (public.has_permission(wedding_id, 'decisions', 'write'));

revoke all on public.location_estimates from anon, authenticated;
grant select on public.location_estimates to authenticated;
grant insert (wedding_id, source, manual_adults, manual_children, manual_infants)
  on public.location_estimates to authenticated;
grant update (source, manual_adults, manual_children, manual_infants)
  on public.location_estimates to authenticated;
-- no delete policy and no delete grant

-- ---------------------------------------------------------------------------------------------
-- location_estimate_counts(): aggregates for "La lista invitati" and "Chi ha detto sì" (ARC-2)
-- ---------------------------------------------------------------------------------------------

-- null when the caller has no guests/read on their wedding (the UI shows "Numero non disponibile").
-- Otherwise {"guestList": {adult, child, infant}, "yes": {adult, child, infant}}: guestList = live guests
-- per category (countGuests), yes = those with a 'yes' answer (presenceCounts.yesAdults/Children/Infants).
-- One scan, one row out: no guest row, name or preference is ever returned.
create function public.location_estimate_counts()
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
      'infant', count(*) filter (where g.category = 'infant' and r.status = 'yes')))
  into v_result
  from public.guests g
  left join public.rsvp_responses r on r.id = g.id and r.wedding_id = g.wedding_id
  where g.wedding_id = v_wedding and g.deleted_at is null;
  return v_result;
end;
$$;

revoke all on function public.location_estimate_counts() from public, anon, authenticated;
grant execute on function public.location_estimate_counts() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- budget_items.location_option_id: the item "brought" from the chosen location (D12)
-- ---------------------------------------------------------------------------------------------

alter table public.budget_items add column location_option_id uuid;
alter table public.budget_items
  add constraint budget_items_location_fk
  foreign key (location_option_id, wedding_id) references public.decision_options (id, wedding_id);

-- At most one LIVE item per location (AC10, AC12): two near-simultaneous "Porta" give one 23505. A deleted
-- item frees the location; restoring it while another live one exists fails with the same 23505.
create unique index budget_items_one_per_location on public.budget_items (location_option_id)
  where location_option_id is not null and deleted_at is null;

-- Insert only: no update grant, and the guard makes the column immutable.
grant insert (location_option_id) on public.budget_items to authenticated;
create or replace trigger budget_items_guard before update on public.budget_items
  for each row execute function private.guard_row('location_option_id');

-- The link is possible only to a live, chosen option of a `location` decision of the same wedding, and only
-- for who can read decisions. Every refusal is the SAME error (QA-4): the caller learns nothing about the
-- option. DEFINER because a user with budget/write may lack decisions/read. The option row is locked in
-- share mode, so a concurrent reopen or delete waits for this insert.
create function private.budget_item_guard_location()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if new.location_option_id is null then
    return new;
  end if;
  if not public.has_permission(new.wedding_id, 'decisions', 'read') or not exists (
    select 1
    from public.decision_options o
    join public.decisions d on d.id = o.decision_id and d.wedding_id = o.wedding_id
    where o.id = new.location_option_id and o.wedding_id = new.wedding_id
      and o.deleted_at is null and o.status = 'chosen' and d.type = 'location'
    for share of o
  ) then
    raise exception 'location_not_chosen' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger budget_items_guard_location before insert on public.budget_items
  for each row execute function private.budget_item_guard_location();

revoke all on function
  private.cents_json_ok(jsonb),
  private.cost_item_ok(jsonb),
  private.cost_items_ok(jsonb),
  private.convert_cost_cents(),
  private.budget_item_guard_location()
from public, anon, authenticated;

-- The CHECK of decision_options runs as the writing user, who needs EXECUTE on the entry validator (the
-- only private function the API roles can execute; the inner ones are reached through its DEFINER rights).
-- service_role (secret key: seeds, jobs, acceptance tests) writes decision_options too.
grant execute on function private.cost_items_ok(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Data step (BR7): the last statement, after every trigger above is in place. Expected in production: 0 rows.
-- ---------------------------------------------------------------------------------------------

select private.convert_cost_cents();
