-- FEAT-2026-007 / T1 - Location costs, third kind "A quantita" (`per_unit`). ADDITIVE ONLY: `create or replace`
-- of private.cost_item_ok (same signature, owner and grants kept) and of private.options_before_write (same
-- name), one new column with its update grant. No row is read or rewritten. Needs 20261205100000.
--
-- Rules (read before touching):
--   * Element shape (one contract with src/domain/location-costs/items.ts): the six keys of R-08, plus
--     `quantity` ONLY on per_unit (integer JSON number 0..9999, text `^[0-9]{1,4}$`, childAmountCents null).
--     per_person / one_off accept `quantity: null` too (the new code always writes six keys). per_unit without
--     quantity or with null, and a non-null quantity on the other kinds, are refused. The new rules contain the
--     old ones: every list valid before is valid now.
--   * BR2 guard (UPDATE only): old code PATCHes the whole list and would silently drop a per_unit it cannot read.
--     A per_unit of old.cost_items is "removed" when new.cost_items has no element with the same id AND kind
--     per_unit (per_unit -> one_off counts as removal; order does not matter). Removed and
--     new.cost_items_writer < 2 -> P0001 `cost_items_outdated`: the statement aborts, nothing is written, the
--     version does not move. The new code sends cost_items_writer = 2 only when its sheet showed a per_unit.
--     The trigger then always stores 1 (the handshake is per write, never kept).
--   * The guard applies to EVERY writer, service_role and plain SQL included: a seed or helper that drops a
--     per_unit must send cost_items_writer = 2. A 7-key per_person/one_off with `quantity: null` is valid but
--     is hidden by the R-08 reader and NOT guarded: only the new code writes (six keys); nothing may write it.

-- One cost: the six keys, plus `quantity` for per_unit (and an optional null one for the other kinds).
create or replace function private.cost_item_ok(e jsonb)
returns boolean
language sql
immutable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(case
    when jsonb_typeof(e) is distinct from 'object' then false
    else (select count(*) from jsonb_object_keys(e) k) = 6 + (case when e ? 'quantity' then 1 else 0 end)
      and e ?& array['id', 'name', 'kind', 'amountCents', 'childAmountCents', 'included']
      and jsonb_typeof(e -> 'id') = 'string'
      and (e ->> 'id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and jsonb_typeof(e -> 'name') = 'string'
      and char_length(e ->> 'name') between 1 and 80
      -- no leading or trailing whitespace (the set of JS String.trim); an all-blank name starts with one
      and (e ->> 'name') !~ '^[ \t\n\r\f\v ﻿  -     　]'
      and (e ->> 'name') !~ '[ \t\n\r\f\v ﻿  -     　]$'
      and jsonb_typeof(e -> 'kind') = 'string'
      and (e ->> 'kind') in ('per_person', 'one_off', 'per_unit')
      and private.cents_json_ok(e -> 'amountCents')
      and (jsonb_typeof(e -> 'childAmountCents') = 'null'
           or ((e ->> 'kind') = 'per_person' and private.cents_json_ok(e -> 'childAmountCents')))
      and jsonb_typeof(e -> 'included') = 'boolean'
      and case
        when (e ->> 'kind') = 'per_unit'
          then jsonb_typeof(e -> 'quantity') = 'number' and (e ->> 'quantity') ~ '^[0-9]{1,4}$'
        else not (e ? 'quantity') or jsonb_typeof(e -> 'quantity') = 'null'
      end
  end, false);
$$;

-- The handshake column: 1 = old writer, 2 = the writer saw the per_unit costs. The trigger resets it to 1.
alter table public.decision_options
  add column cost_items_writer smallint not null default 1;

-- Update only (no insert grant: a new row is always 1). Same exposure as cost_items itself.
grant update (cost_items_writer) on public.decision_options to authenticated;

-- Same body as 20261205100000 plus the BR2 guard and the handshake reset.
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
    new.cost_items_writer := 1;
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
