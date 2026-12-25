-- FEAT-2026-034 / T1 - Suppliers and their contacts (R-20). ADDITIVE ONLY: one table, one nullable column on
-- budget_items, one guard, three RPCs. No existing function, column or row changes.
--
-- Rules (read before touching):
--   * A supplier is identity and contacts only: money and category stay in budget_items and payments (BR1).
--   * The contacts are third parties' personal data: never copied to audit_log, deleted for real (no `deleted_at`,
--     no delete grant: only delete_supplier deletes). Deleting frees the items, it never touches their money.
--   * The id is always made by the database; `request_key` only recognises a repeated save.
--   * At most 100 suppliers per wedding (`too_many_suppliers`), counted under an advisory lock.
--   * The job's secret key reads id, wedding_id and name, nothing else.

do $$
begin
  perform set_config('lock_timeout', '5s', true);
end;
$$;

-- Optional texts are null, never blank.
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  request_key uuid not null default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  name text not null check (char_length(btrim(name)) between 1 and 120 and char_length(name) <= 120),
  contact_name text check (char_length(btrim(contact_name)) >= 1 and char_length(contact_name) <= 80),
  phone text check (phone ~ '^[0-9+()./ -]{6,20}$' and btrim(phone) <> ''),
  email text check (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  site text check (char_length(site) <= 2000 and site ~* '^https?://[^[:space:]]+$'),
  notes text check (char_length(btrim(notes)) >= 1 and char_length(notes) <= 1000),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, wedding_id),
  unique (wedding_id, request_key)
);
create index suppliers_wedding_idx on public.suppliers (wedding_id, created_at, id);

-- DEFINER so it counts past RLS; it only raises.
create function private.suppliers_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  -- Same 42501 as RLS, before any row is read.
  if (select auth.uid()) is not null and not public.has_permission(new.wedding_id, 'budget', 'write') then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('suppliers:' || new.wedding_id::text, 0));
  if (select count(*) from public.suppliers s where s.wedding_id = new.wedding_id) >= 100 then
    raise exception 'too_many_suppliers' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger suppliers_set_audit_cols before insert on public.suppliers
  for each row execute function private.set_audit_cols();
create trigger suppliers_guard before insert on public.suppliers
  for each row execute function private.suppliers_guard();
create trigger suppliers_bump_version before update on public.suppliers
  for each row execute function private.bump_version();
create trigger suppliers_row_guard before update on public.suppliers
  for each row execute function private.guard_row();
-- The log says that a supplier was added, changed or deleted, never its data (BR5).
create trigger suppliers_audit after insert or update or delete on public.suppliers
  for each row execute function private.audit_row('name', 'contact_name', 'phone', 'email', 'site', 'notes');

alter table public.suppliers enable row level security;

create policy suppliers_select on public.suppliers for select to authenticated
  using (public.has_permission(wedding_id, 'budget', 'read'));
create policy suppliers_insert on public.suppliers for insert to authenticated
  with check (public.has_permission(wedding_id, 'budget', 'write'));
create policy suppliers_update on public.suppliers for update to authenticated
  using (public.has_permission(wedding_id, 'budget', 'write'))
  with check (public.has_permission(wedding_id, 'budget', 'write'));

revoke all on public.suppliers from public, anon, authenticated, service_role;
grant select on public.suppliers to authenticated;
grant insert (wedding_id, request_key, name, contact_name, phone, email, site, notes) on public.suppliers to authenticated;
grant update (name, contact_name, phone, email, site, notes) on public.suppliers to authenticated;
grant select (id, wedding_id, name) on public.suppliers to service_role;

revoke all on function private.suppliers_guard() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- budget_items.supplier_id: who an item is for. Changeable and not unique (AC7).
-- ---------------------------------------------------------------------------------------------

alter table public.budget_items add column supplier_id uuid;
alter table public.budget_items
  add constraint budget_items_supplier_fk
  foreign key (supplier_id, wedding_id) references public.suppliers (id, wedding_id)
  on delete set null (supplier_id);
create index budget_items_supplier_idx on public.budget_items (supplier_id) where supplier_id is not null;

grant insert (supplier_id) on public.budget_items to authenticated;
grant update (supplier_id) on public.budget_items to authenticated;

-- ---------------------------------------------------------------------------------------------
-- save_supplier(p_supplier, p_item, p_payments) -> { supplier_id, item_id, repeated }
-- Supplier, Soldi item and payments in ONE transaction. SECURITY INVOKER: RLS, guards and checks apply row by row.
--   p_supplier: new = { wedding_id, request_key, name, contact_name, phone, email, site, notes };
--               existing = { wedding_id, id, version } (the contacts are not rewritten here).
--   p_item:     null (contacts only) or { mode, ... }:
--               new   = { category_id, description, planned_cents, agreed_cents, location_option_id, other_cost_id };
--                       without agreed_cents it stays 'planned', only from a source and with no payments;
--               agree = { id, version, agreed_cents, from_supplier_id }: 'planned' or 'cancelled' becomes 'agreed';
--               link  = { id, version, from_supplier_id }: only the supplier.
--               An item of another supplier is taken only when `from_supplier_id` names exactly that one.
--   p_payments: null or [{ kind: deposit|balance, amount_cents, due_date, paid, paid_on }], with new and agree only.
-- ---------------------------------------------------------------------------------------------

create function public.save_supplier(p_supplier jsonb, p_item jsonb, p_payments jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := (p_supplier ->> 'wedding_id')::uuid;
  v_key uuid := coalesce((p_supplier ->> 'request_key')::uuid, gen_random_uuid());
  v_supplier uuid := (p_supplier ->> 'id')::uuid;
  v_mode text := p_item ->> 'mode';
  v_agreed bigint := (p_item ->> 'agreed_cents')::bigint;
  v_payments jsonb := case when jsonb_typeof(p_payments) = 'array' then p_payments else '[]'::jsonb end;
  v_count integer;
  v_version integer;
  v_row public.budget_items%rowtype;
  v_item uuid;
begin
  if not public.has_permission(v_wedding, 'budget', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('suppliers:' || v_wedding::text, 0));

  if v_supplier is null then
    -- A repeated save of the same sheet writes nothing.
    select s.id into v_supplier from public.suppliers s where s.wedding_id = v_wedding and s.request_key = v_key;
    if found then
      return jsonb_build_object('supplier_id', v_supplier, 'item_id', null, 'repeated', true);
    end if;
    insert into public.suppliers (wedding_id, request_key, name, contact_name, phone, email, site, notes)
    values (v_wedding, v_key, p_supplier ->> 'name', p_supplier ->> 'contact_name', p_supplier ->> 'phone',
      p_supplier ->> 'email', p_supplier ->> 'site', p_supplier ->> 'notes')
    returning id into v_supplier;
  else
    select s.version into v_version from public.suppliers s
    where s.id = v_supplier and s.wedding_id = v_wedding for no key update; -- lets the FK check of an item pass
    if not found then
      raise exception 'supplier_gone' using errcode = 'P0001';
    end if;
    if v_version is distinct from (p_supplier ->> 'version')::integer then
      raise exception 'supplier_changed' using errcode = 'P0001';
    end if;
    -- Raises the version: the same sheet sent again is refused above.
    update public.suppliers set name = name where id = v_supplier;
  end if;

  v_count := jsonb_array_length(v_payments);
  if p_item is null or jsonb_typeof(p_item) = 'null' then
    if v_count > 0 then
      raise exception 'invalid_payments' using errcode = 'P0001';
    end if;
    return jsonb_build_object('supplier_id', v_supplier, 'item_id', null, 'repeated', false);
  end if;
  if v_mode is null or v_mode not in ('new', 'agree', 'link') then
    raise exception 'invalid_item' using errcode = 'P0001';
  end if;
  if (v_mode = 'agree' and v_agreed is null)
     or (v_mode = 'new' and v_agreed is null
         and (v_count > 0 or p_item ->> 'planned_cents' is null
              or num_nonnulls(p_item ->> 'location_option_id', p_item ->> 'other_cost_id') = 0)) then
    raise exception 'invalid_item' using errcode = 'P0001';
  end if;
  if v_count > 0 and (
    v_mode = 'link'
    or v_count <> (select count(distinct e ->> 'kind') from jsonb_array_elements(v_payments) e
                   where e ->> 'kind' in ('deposit', 'balance'))
  ) then
    raise exception 'invalid_payments' using errcode = 'P0001';
  end if;

  if v_mode = 'new' then
    insert into public.budget_items (wedding_id, category_id, description, status, planned_cents, agreed_cents,
      supplier_id, location_option_id, other_cost_id)
    values (v_wedding, (p_item ->> 'category_id')::uuid, p_item ->> 'description',
      case when v_agreed is null then 'planned' else 'agreed' end,
      coalesce((p_item ->> 'planned_cents')::bigint, v_agreed), v_agreed, v_supplier,
      (p_item ->> 'location_option_id')::uuid, (p_item ->> 'other_cost_id')::uuid)
    returning id into v_item;
  else
    select * into v_row from public.budget_items i
    where i.id = (p_item ->> 'id')::uuid and i.wedding_id = v_wedding for update;
    if not found or v_row.deleted_at is not null
       or v_row.version is distinct from (p_item ->> 'version')::integer
       -- Another supplier's item is taken only from the one the page names (REV-5).
       or (v_row.supplier_id is not null and v_row.supplier_id <> v_supplier
           and v_row.supplier_id is distinct from (p_item ->> 'from_supplier_id')::uuid)
       or (v_mode = 'agree' and v_row.status = 'agreed') then
      raise exception 'item_changed' using errcode = 'P0001';
    end if;
    v_item := v_row.id;
    if v_mode = 'link' then
      update public.budget_items set supplier_id = v_supplier where id = v_item;
    else
      -- The old payments of an item agreed again count again: no second deposit or balance.
      if v_count > 0 and exists (
        select 1 from public.payments p where p.item_id = v_item and p.deleted_at is null
      ) then
        raise exception 'item_has_payments' using errcode = 'P0001';
      end if;
      update public.budget_items set status = 'agreed', agreed_cents = v_agreed, supplier_id = v_supplier
      where id = v_item;
    end if;
  end if;

  insert into public.payments (wedding_id, item_id, kind, amount_cents, due_date, paid, paid_on)
  select v_wedding, v_item, e ->> 'kind', (e ->> 'amount_cents')::bigint, (e ->> 'due_date')::date,
    coalesce((e ->> 'paid')::boolean, false), (e ->> 'paid_on')::date
  from jsonb_array_elements(v_payments) e;

  return jsonb_build_object('supplier_id', v_supplier, 'item_id', v_item, 'repeated', false);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- delete_supplier(p_id, p_version) -> { supplier, item_ids }: a real delete; the FK frees the items.
-- Returns what "Annulla" needs. DEFINER: there is no delete grant.
-- ---------------------------------------------------------------------------------------------

create function public.delete_supplier(p_id uuid, p_version integer)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_row public.suppliers%rowtype;
  v_items uuid[];
begin
  -- Missing and unreadable look the same, and a row of another wedding is not even locked.
  select * into v_row from public.suppliers s
  where s.id = p_id and public.has_permission(s.wedding_id, 'budget', 'read') for update;
  if not found then
    raise exception 'supplier_gone' using errcode = 'P0001';
  end if;
  if not public.has_permission(v_row.wedding_id, 'budget', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_row.version is distinct from p_version then
    raise exception 'supplier_changed' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(i.id order by i.id), '{}') into v_items
  from public.budget_items i where i.supplier_id = p_id and i.wedding_id = v_row.wedding_id;
  delete from public.suppliers s where s.id = p_id;
  return jsonb_build_object('supplier', to_jsonb(v_row), 'item_ids', to_jsonb(v_items));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- restore_supplier(p_supplier, p_item_ids) -> { supplier_id, relinked }: "Annulla". A new id, so a sheet left open
-- on the old one cannot overwrite; only the items still without a supplier go back to it. `relinked` counts the
-- ones of `p_item_ids` that are its own, so a repeated "Annulla" answers as the first one.
-- ---------------------------------------------------------------------------------------------

create function public.restore_supplier(p_supplier jsonb, p_item_ids uuid[])
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := (p_supplier ->> 'wedding_id')::uuid;
  v_key uuid := coalesce((p_supplier ->> 'request_key')::uuid, gen_random_uuid());
  v_id uuid;
  v_relinked integer;
begin
  if not public.has_permission(v_wedding, 'budget', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('suppliers:' || v_wedding::text, 0));
  select s.id into v_id from public.suppliers s where s.wedding_id = v_wedding and s.request_key = v_key;
  if not found then
    insert into public.suppliers (wedding_id, request_key, name, contact_name, phone, email, site, notes)
    values (v_wedding, v_key, p_supplier ->> 'name', p_supplier ->> 'contact_name', p_supplier ->> 'phone',
      p_supplier ->> 'email', p_supplier ->> 'site', p_supplier ->> 'notes')
    returning id into v_id;
    update public.budget_items set supplier_id = v_id
    where id = any (p_item_ids) and wedding_id = v_wedding and supplier_id is null;
  end if;
  select count(*) into v_relinked from public.budget_items i
  where i.id = any (p_item_ids) and i.wedding_id = v_wedding and i.supplier_id = v_id;
  return jsonb_build_object('supplier_id', v_id, 'relinked', v_relinked);
end;
$$;

revoke all on function public.save_supplier(jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.delete_supplier(uuid, integer) from public, anon, authenticated, service_role;
revoke all on function public.restore_supplier(jsonb, uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.save_supplier(jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.delete_supplier(uuid, integer) to authenticated;
grant execute on function public.restore_supplier(jsonb, uuid[]) to authenticated;
