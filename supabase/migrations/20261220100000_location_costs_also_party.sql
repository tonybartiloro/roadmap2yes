-- FEAT-2026-017 / T2 (R-17) - Location costs "per person" can also count who comes only to the party.
-- ADDITIVE ONLY: `create or replace` of private.cost_item_ok and private.options_before_write (same signature,
-- owner and grants kept), one new function. No column, no table grant, no row read or rewritten.
-- Needs 20261206100000 and 20261212100000.
--
-- Rules (read before touching):
--   * Element shape (one contract with src/domain/location-costs/items.ts): the six keys of R-08, plus
--     `quantity` (R-09, see 20261206100000) and, new, `alsoParty`. `alsoParty` is allowed ONLY on per_person and
--     ONLY with the JSON value `true`; "off" is the key being absent (false, null, "true", 1 are refused). Every
--     list valid before is valid now (the new rules contain the old ones).
--   * P2 guard (UPDATE only), next to the per_unit one: a writer that cannot see `alsoParty` (the old client
--     sends cost_items_writer 1, or 2 when it saw a per_unit) PATCHes the whole list and would silently drop or
--     switch off a lit cost. A lit cost of old.cost_items is "lost" when new.cost_items has no element with the
--     same id and `alsoParty = true` (order does not matter). Lost and cost_items_writer < 3 -> P0001
--     `cost_items_outdated`: nothing is written, the version does not move. The new client sends 3 when its
--     sheet showed a per_unit or a lit cost. Creating a lit cost with writer 1 is allowed (an old client cannot
--     create one). The trigger always stores 1 afterwards (the handshake is per write).
--   * public.location_cost_items_level(): the probe of the new client (3 = this schema knows alsoParty). On an
--     older schema the function is absent and the toggle stays hidden.

create or replace function private.cost_item_ok(e jsonb)
returns boolean
language sql
immutable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(case
    when jsonb_typeof(e) is distinct from 'object' then false
    else (select count(*) from jsonb_object_keys(e) k)
           = 6 + (case when e ? 'quantity' then 1 else 0 end) + (case when e ? 'alsoParty' then 1 else 0 end)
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
      -- new: only per_person, only the value true (absent = off)
      and (not (e ? 'alsoParty') or ((e ->> 'kind') = 'per_person' and (e -> 'alsoParty') = 'true'::jsonb))
  end, false);
$$;

-- Same body as 20261212100000_operators.sql plus the P2 guard clause (marked below).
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

  -- P2 (new, FEAT-2026-017): a lit alsoParty cost cannot be removed or switched off by a writer below level 3.
  if coalesce(new.cost_items_writer, 1) < 3
     and old.cost_items <> '[]'::jsonb
     and jsonb_typeof(new.cost_items) = 'array'
     and exists (
       select 1 from jsonb_array_elements(old.cost_items) o
       where (o -> 'alsoParty') = 'true'::jsonb
         and not exists (
           select 1 from jsonb_array_elements(new.cost_items) n
           where n ->> 'id' = o ->> 'id' and (n -> 'alsoParty') = 'true'::jsonb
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

-- The probe (P4): constant 3, reads nothing. INVOKER, so it needs no definer rights.
-- plpgsql + stable on purpose: an IMMUTABLE SQL function can be folded on a reused prepared statement and skip the EXECUTE check.
create function public.location_cost_items_level()
returns integer
language plpgsql
stable
security invoker
set search_path = pg_catalog, pg_temp
as $$ begin return 3; end $$;

revoke all on function public.location_cost_items_level() from public, anon, authenticated;
grant execute on function public.location_cost_items_level() to authenticated;
