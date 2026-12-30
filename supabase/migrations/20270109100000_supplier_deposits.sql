-- FEAT-2026-039, follow-up 18: a supplier can be saved with more than one deposit.
--
-- `save_supplier` accepted one payment of each kind. Now any number of `deposit` and at most one `balance`:
-- everything else is the function of 20261227100000_suppliers.sql, word for word. No table, row or grant changes
-- (`create or replace` keeps them), and the code before this one, which sends one deposit, works as it did.

create or replace function public.save_supplier(p_supplier jsonb, p_item jsonb, p_payments jsonb)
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
    or exists (select 1 from jsonb_array_elements(v_payments) e
               where e ->> 'kind' is null or e ->> 'kind' not in ('deposit', 'balance'))
    or (select count(*) from jsonb_array_elements(v_payments) e where e ->> 'kind' = 'balance') > 1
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
