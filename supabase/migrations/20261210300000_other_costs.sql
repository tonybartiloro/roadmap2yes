-- FEAT-2026-013 / T1 (R-11) - Costs beyond the location: one row per estimated cost ("Costi stimati"), area
-- `budget`. ADDITIVE ONLY: one new table, one guard function, nothing existing is touched. Step B
-- (20261210400000) adds budget_items.other_cost_id later; this file works alone (the code probes the table).
--
-- Rules (read before touching):
--   * Money is bigint cents 0..1e11 (BR1). Three kinds: per_person (adult price, optional child price),
--     one_off, per_unit (quantity 0..9999). The CHECKs say which fields go with which kind.
--   * other_costs_guard (BEFORE INSERT OR UPDATE, DEFINER) runs in this order: (a) budget/write, else 42501,
--     before any row is read (the service role, with no auth.uid(), is trusted); (b) at most 100 LIVE costs
--     per wedding, under an advisory lock per wedding, also when a deleted cost is restored (too_many_costs);
--     (c) a cost cannot be written into a deleted category (category_deleted): insert and every field change,
--     `included` too, are refused; only a change of `deleted_at` goes through, so delete and restore stay
--     possible (P8). Moving a cost OUT of a deleted category into a live one is a field change into a live
--     category, so it is allowed. The category row is read FOR SHARE: it serializes with the category delete.
--   * Deleting a category never touches its costs: they stay, and the app shows them in "Senza categoria".
--   * Audit: the cost name IS logged (P7), like the description of Budget items.
--   * No trigger of this file writes to budget_items (BR6): the Budget never changes by itself.

create table public.other_costs (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  category_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 80 and char_length(name) <= 80),
  kind text not null check (kind in ('per_person', 'one_off', 'per_unit')),
  amount_cents bigint not null check (amount_cents between 0 and 100000000000),
  -- only for per_person; null = same as the adult price
  child_amount_cents bigint check (child_amount_cents between 0 and 100000000000),
  -- only for per_unit
  quantity integer check (quantity between 0 and 9999),
  -- true = counted in the total; false = "Solo se lo vuoi"
  included boolean not null default true,
  deleted_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, wedding_id),
  foreign key (category_id, wedding_id) references public.budget_categories (id, wedding_id),
  check (kind = 'per_person' or child_amount_cents is null),
  check ((kind = 'per_unit') = (quantity is not null))
);
create index other_costs_wedding_idx on public.other_costs (wedding_id, created_at, id) where deleted_at is null;

-- ---------------------------------------------------------------------------------------------
-- Guard (DEFINER so it counts and reads past RLS; it only raises)
-- ---------------------------------------------------------------------------------------------

create function private.other_costs_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_cat_deleted timestamptz;
  v_live integer;
begin
  -- (a) Runs before RLS WITH CHECK: a caller without budget/write gets the same 42501 as RLS, before any
  -- row is read. Service role (no auth.uid()) is trusted.
  if (select auth.uid()) is not null and not public.has_permission(new.wedding_id, 'budget', 'write') then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;

  -- (b) The limit, when the row becomes live (insert or restore). The lock is per wedding and held to the end of
  -- the transaction: two concurrent inserts at 99 cannot both pass.
  if new.deleted_at is null and (tg_op = 'INSERT' or old.deleted_at is not null) then
    perform pg_advisory_xact_lock(hashtextextended('other_costs:' || new.wedding_id::text, 0));
    select count(*) into v_live from public.other_costs c
    where c.wedding_id = new.wedding_id and c.deleted_at is null and c.id <> new.id;
    if v_live >= 100 then
      raise exception 'too_many_costs' using errcode = 'P0001';
    end if;
  end if;

  -- (c) The category the row will be in. A missing or foreign one is left to the composite FK.
  select c.deleted_at into v_cat_deleted from public.budget_categories c
  where c.id = new.category_id and c.wedding_id = new.wedding_id for share;
  if found and v_cat_deleted is not null
     and (tg_op = 'INSERT'
          or (new.category_id, new.name, new.kind, new.amount_cents, new.child_amount_cents, new.quantity, new.included)
             is distinct from
             (old.category_id, old.name, old.kind, old.amount_cents, old.child_amount_cents, old.quantity, old.included)) then
    raise exception 'category_deleted' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------------------------

create trigger other_costs_set_audit_cols before insert on public.other_costs
  for each row execute function private.set_audit_cols();
create trigger other_costs_bump_version before update on public.other_costs
  for each row execute function private.bump_version();
create trigger other_costs_row_guard before update on public.other_costs
  for each row execute function private.guard_row();
create trigger other_costs_guard before insert or update on public.other_costs
  for each row execute function private.other_costs_guard();
-- Audit WITH the name (P7): the same as budget_items.description. Amounts are not personal data.
create trigger other_costs_audit after insert or update or delete on public.other_costs
  for each row execute function private.audit_row();

-- ---------------------------------------------------------------------------------------------
-- RLS and grants (no delete policy, no delete grant, nothing for anon)
-- ---------------------------------------------------------------------------------------------

alter table public.other_costs enable row level security;

create policy other_costs_select on public.other_costs for select to authenticated
  using (public.has_permission(wedding_id, 'budget', 'read'));
create policy other_costs_insert on public.other_costs for insert to authenticated
  with check (public.has_permission(wedding_id, 'budget', 'write'));
create policy other_costs_update on public.other_costs for update to authenticated
  using (public.has_permission(wedding_id, 'budget', 'write'))
  with check (public.has_permission(wedding_id, 'budget', 'write'));

revoke all on public.other_costs from anon, authenticated;
grant select on public.other_costs to authenticated;
grant insert (wedding_id, category_id, name, kind, amount_cents, child_amount_cents, quantity, included)
  on public.other_costs to authenticated;
grant update (category_id, name, kind, amount_cents, child_amount_cents, quantity, included, deleted_at)
  on public.other_costs to authenticated;

revoke all on function private.other_costs_guard() from public, anon, authenticated;
