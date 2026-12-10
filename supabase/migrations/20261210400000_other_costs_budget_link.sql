-- FEAT-2026-013 / T8 (R-11) - Step B: the link of a Budget item to an estimated cost ("Porta nel Budget").
-- ADDITIVE ONLY: one nullable column, one FK, one partial unique index, one check, an insert grant, a new
-- insert guard and `create or replace` of the budget_items update guard (same name). Needs 20261210300000.
-- Old code keeps working: it never writes the column, and the check passes on every existing row (null).
--
-- Rules (read before touching; modelled on budget_items.location_option_id of 20261205100000):
--   * budget_items.other_cost_id: insert only (no update grant), immutable (guard_row), one LIVE item per cost.
--   * An item links to a location OR to a cost, never both (num_nonnulls check).
--   * budget_item_guard_cost (BEFORE INSERT, DEFINER): the cost must be live and counted (included), read FOR
--     SHARE so a concurrent delete or "Solo se lo vuoi" waits for the insert. Every refusal is the same
--     `cost_not_countable` (missing, foreign wedding, no budget/read, deleted, not counted).
--   * The category of the COST does not matter (P8): a cost in a deleted category can be linked to an item in a
--     live category. The item's own category is checked by the existing budget_items rules.
--   * No trigger of this file writes to budget_items or other_costs (BR6): the Budget never changes by itself.

alter table public.budget_items add column other_cost_id uuid;
alter table public.budget_items
  add constraint budget_items_cost_fk
  foreign key (other_cost_id, wedding_id) references public.other_costs (id, wedding_id);

-- At most one link per item: location or cost, not both.
alter table public.budget_items
  add constraint budget_items_one_link check (num_nonnulls(location_option_id, other_cost_id) <= 1);

-- At most one LIVE item per cost: two near-simultaneous "Porta" give one 23505. A deleted item frees the cost;
-- restoring it while another live one exists fails with the same 23505.
create unique index budget_items_one_per_cost on public.budget_items (other_cost_id)
  where other_cost_id is not null and deleted_at is null;

-- Insert only: no update grant, and the guard makes the column immutable.
grant insert (other_cost_id) on public.budget_items to authenticated;
create or replace trigger budget_items_guard before update on public.budget_items
  for each row execute function private.guard_row('location_option_id', 'other_cost_id');

create function private.budget_item_guard_cost()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if new.other_cost_id is null then
    return new;
  end if;
  if not public.has_permission(new.wedding_id, 'budget', 'read') or not exists (
    select 1 from public.other_costs c
    where c.id = new.other_cost_id and c.wedding_id = new.wedding_id
      and c.deleted_at is null and c.included
    for share of c
  ) then
    raise exception 'cost_not_countable' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger budget_items_guard_cost before insert on public.budget_items
  for each row execute function private.budget_item_guard_cost();

revoke all on function private.budget_item_guard_cost() from public, anon, authenticated;
