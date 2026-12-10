-- FEAT-2026-012 / T10 - Party prices and party headcount (R-10, ADR-0006). Additive only: six nullable columns
-- (same checks as the existing ones), their grants, and `create or replace` of three existing functions (same
-- signature, security mode, owner, search_path and grants). Nothing is dropped, no row is rewritten: every
-- column is null (= no party price, 0 party people), so every estimate stays what it is today (BR6).
-- Independent of 20261210100000_party_only.sql: it reads no column of that migration, except
-- location_estimate_counts, which counts `g.party_only` (so it must run after it, as the file name says).
-- Compatibility (BR8): old code writes only named columns and reads the old keys of the counts, unchanged:
-- `guestList` and `yes` still include the party people.

alter table public.decision_options
  add column party_price_adult_cents bigint check (party_price_adult_cents between 0 and 100000000000),
  add column party_price_child_cents bigint check (party_price_child_cents between 0 and 100000000000),
  add column party_price_infant_cents bigint check (party_price_infant_cents between 0 and 100000000000);

grant insert (party_price_adult_cents, party_price_child_cents, party_price_infant_cents)
  on public.decision_options to authenticated;
grant update (party_price_adult_cents, party_price_child_cents, party_price_infant_cents)
  on public.decision_options to authenticated;

alter table public.location_estimates
  add column manual_party_adults integer check (manual_party_adults between 0 and 9999),
  add column manual_party_children integer check (manual_party_children between 0 and 9999),
  add column manual_party_infants integer check (manual_party_infants between 0 and 9999);

grant insert (manual_party_adults, manual_party_children, manual_party_infants)
  on public.location_estimates to authenticated;
grant update (manual_party_adults, manual_party_children, manual_party_infants)
  on public.location_estimates to authenticated;

-- ---------------------------------------------------------------------------------------------
-- options_before_write (from 20261206100000_location_costs_per_unit.sql): the costs-only-on-location check
-- and the deleted-row tuple include the party prices. BR2 guard and handshake are unchanged.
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
     or new.price_infant_cents is not null or new.cost_items <> '[]'::jsonb
     or new.party_price_adult_cents is not null or new.party_price_child_cents is not null
     or new.party_price_infant_cents is not null then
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
          new.party_price_adult_cents, new.party_price_child_cents, new.party_price_infant_cents)
         is distinct from
         (old.title, old.comune, old.link, old.notes, old.pros, old.cons, old.cost_cents,
          old.price_adult_cents, old.price_child_cents, old.price_infant_cents, old.cost_items,
          old.party_price_adult_cents, old.party_price_child_cents, old.party_price_infant_cents) then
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

-- ---------------------------------------------------------------------------------------------
-- options_after_write (from 20261205100000_location_costs.sql): + history field `party_prices` (the NAME
-- only, never an amount, AC16). An old client drops the key it does not know.
-- ---------------------------------------------------------------------------------------------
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
-- location_estimate_counts (from 20261208200000_sposi_testimoni.sql): + `guestListParty` and `yesParty`,
-- subsets of `guestList` and `yes` (same shape: adult / child / infant) for the people who come only to the
-- party. The old keys are unchanged and still count everybody (BR6). A spouse is never party (check).
-- ---------------------------------------------------------------------------------------------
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
    'spouses', count(*) filter (where g.spouse is not null),
    'guestListParty', jsonb_build_object(
      'adult', count(*) filter (where g.party_only and g.category = 'adult'),
      'child', count(*) filter (where g.party_only and g.category = 'child'),
      'infant', count(*) filter (where g.party_only and g.category = 'infant')),
    'yesParty', jsonb_build_object(
      'adult', count(*) filter (where g.party_only and g.category = 'adult' and r.status = 'yes'),
      'child', count(*) filter (where g.party_only and g.category = 'child' and r.status = 'yes'),
      'infant', count(*) filter (where g.party_only and g.category = 'infant' and r.status = 'yes')))
  into v_result
  from public.guests g
  left join public.rsvp_responses r on r.id = g.id and r.wedding_id = g.wedding_id
  where g.wedding_id = v_wedding and g.deleted_at is null;
  return v_result;
end;
$$;
