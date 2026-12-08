-- FEAT-2026-009 / T2 - Lista nozze: wishlist items/funds and received gifts (plan "Dati").
--
-- Additive only. Two wedding-scoped tables, area `gifts` (partner: read, write; NO delete, D11),
-- direct writes with column grants + RLS, no RPC, nothing for `anon`.
--
-- Personal data rules (ADR-0002): audit_row EXCLUDES name, url, notes, promised_by (gift_items) and
-- giver, what, notes (gifts_received). NEW COLUMN = CLASSIFY IT: gifts_model.test.sql fails (allowlist
-- of the structural columns) until the author decides.
--
-- Soft delete keeps the link (P2): a received gift of a deleted item keeps item_id ("off list" is
-- computed by the app). Business errors are P0001 with a stable code (item_deleted, amount_required,
-- item_already_received, kind_locked); the checks are 23514.
--
-- Locking (no deadlock): a request locks its own row plus ONE item (the destination); the kind guard
-- reads the received gifts without locking them. Whoever comes second re-reads after the lock and
-- gets the stable code. Single-row statements only: a multi-row UPDATE through the API could still
-- lock items in opposite order and deadlock with itself (own wedding, self-inflicted).

insert into private.role_permissions (role, area, action)
select 'partner', 'gifts', x.action
from (values ('read'), ('write')) as x (action);

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

-- kind 'item' = a gift (at most one live received); 'fund' = a contribution fund (many received).
-- amount_cents: price for an item, goal for a fund. 0 is allowed (P8).
create table public.gift_items (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  kind text not null check (kind in ('item', 'fund')),
  name text not null check (char_length(btrim(name)) between 1 and 80 and char_length(name) <= 80),
  -- same expression as zod (P9): case-insensitive scheme, no whitespace
  url text check (char_length(url) <= 2000 and url ~* '^https?://\S+$'),
  amount_cents bigint check (amount_cents between 0 and 100000000000),
  notes text check (char_length(notes) <= 500),
  promised boolean not null default false,
  promised_by text check (char_length(btrim(promised_by)) >= 1 and char_length(promised_by) <= 120),
  deleted_at timestamptz,
  deleted_by uuid,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, wedding_id),
  check (kind = 'item' or not promised),
  check (promised or promised_by is null)
);
create index gift_items_wedding_idx on public.gift_items (wedding_id) where deleted_at is null;

-- item_id null = off list ("Cosa" in `what`); with an item, `what` is null.
create table public.gifts_received (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  item_id uuid,
  giver text not null check (char_length(btrim(giver)) between 1 and 120 and char_length(giver) <= 120),
  what text check (char_length(btrim(what)) >= 1 and char_length(what) <= 80),
  amount_cents bigint check (amount_cents between 1 and 100000000000),
  received_on date not null,
  thanked_on date,
  notes text check (char_length(notes) <= 500),
  deleted_at timestamptz,
  deleted_by uuid,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  -- composite FK: a received gift can never point to an item of another wedding
  foreign key (item_id, wedding_id) references public.gift_items (id, wedding_id),
  check ((item_id is null) = (what is not null)),
  check (thanked_on is null or thanked_on >= received_on)
);
create index gifts_received_wedding_idx on public.gifts_received (wedding_id);
create index gifts_received_item_idx on public.gifts_received (item_id);

-- ---------------------------------------------------------------------------------------------
-- Guards (SECURITY DEFINER only so they do not depend on the caller's privileges; they only raise)
-- ---------------------------------------------------------------------------------------------

create function private.gifts_received_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_kind text;
  v_deleted timestamptz;
begin
  -- Runs before RLS WITH CHECK: a caller without write access to this wedding must get the same
  -- 42501 as RLS, before any item state is read (QA-17). Service role (no auth.uid()) is trusted.
  if (select auth.uid()) is not null and not public.has_permission(new.wedding_id, 'gifts', 'write') then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if new.item_id is null then
    return new; -- off list
  end if;
  select i.kind, i.deleted_at into v_kind, v_deleted
  from public.gift_items i where i.id = new.item_id and i.wedding_id = new.wedding_id for update;
  if not found then
    return new; -- a missing or foreign item: the composite FK answers
  end if;

  -- a NEW or CHANGED link to a deleted item is refused; an existing one stays editable (BR4)
  if v_deleted is not null and (tg_op = 'INSERT' or new.item_id is distinct from old.item_id) then
    raise exception 'item_deleted' using errcode = 'P0001';
  end if;

  if new.deleted_at is null then
    if v_kind = 'fund' and new.amount_cents is null then
      raise exception 'amount_required' using errcode = 'P0001';
    end if;
    if v_kind = 'item' and (tg_op = 'INSERT' or new.item_id is distinct from old.item_id
                            or old.deleted_at is not null) then
      if exists (select 1 from public.gifts_received r
                 where r.item_id = new.item_id and r.deleted_at is null and r.id <> new.id) then
        raise exception 'item_already_received' using errcode = 'P0001';
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- The kind cannot change while a live received gift points to the item. The UPDATE already holds the
-- item row lock, which serializes with gifts_received_guard (it locks the same row FOR UPDATE).
create function private.gift_items_guard_kind()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if (select auth.uid()) is not null and not public.has_permission(old.wedding_id, 'gifts', 'write') then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if new.kind is distinct from old.kind
     and exists (select 1 from public.gifts_received r where r.item_id = old.id and r.deleted_at is null) then
    raise exception 'kind_locked' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------------------------

create trigger gift_items_set_audit_cols before insert on public.gift_items
  for each row execute function private.set_audit_cols();
create trigger gift_items_bump_version before update on public.gift_items
  for each row execute function private.bump_version();
create trigger gift_items_guard before update on public.gift_items
  for each row execute function private.guard_row();
create trigger gift_items_soft_delete before update on public.gift_items
  for each row execute function private.guests_stamp_soft_delete();
create trigger gift_items_guard_kind before update of kind on public.gift_items
  for each row execute function private.gift_items_guard_kind();

create trigger gifts_received_set_audit_cols before insert on public.gifts_received
  for each row execute function private.set_audit_cols();
create trigger gifts_received_bump_version before update on public.gifts_received
  for each row execute function private.bump_version();
create trigger gifts_received_row_guard before update on public.gifts_received
  for each row execute function private.guard_row();
create trigger gifts_received_soft_delete before update on public.gifts_received
  for each row execute function private.guests_stamp_soft_delete();
create trigger gifts_received_guard before insert or update on public.gifts_received
  for each row execute function private.gifts_received_guard();

-- Audit WITHOUT personal data: the excluded columns are never copied.
create trigger gift_items_audit after insert or update or delete on public.gift_items
  for each row execute function private.audit_row('name', 'url', 'notes', 'promised_by');
create trigger gifts_received_audit after insert or update or delete on public.gifts_received
  for each row execute function private.audit_row('giver', 'what', 'notes');

-- ---------------------------------------------------------------------------------------------
-- RLS and grants (no delete policy, no delete grant, nothing for anon)
-- ---------------------------------------------------------------------------------------------

alter table public.gift_items enable row level security;
alter table public.gifts_received enable row level security;

create policy gift_items_select on public.gift_items for select to authenticated
  using (public.has_permission(wedding_id, 'gifts', 'read'));
create policy gift_items_insert on public.gift_items for insert to authenticated
  with check (public.has_permission(wedding_id, 'gifts', 'write'));
create policy gift_items_update on public.gift_items for update to authenticated
  using (public.has_permission(wedding_id, 'gifts', 'write'))
  with check (public.has_permission(wedding_id, 'gifts', 'write'));

create policy gifts_received_select on public.gifts_received for select to authenticated
  using (public.has_permission(wedding_id, 'gifts', 'read'));
create policy gifts_received_insert on public.gifts_received for insert to authenticated
  with check (public.has_permission(wedding_id, 'gifts', 'write'));
create policy gifts_received_update on public.gifts_received for update to authenticated
  using (public.has_permission(wedding_id, 'gifts', 'write'))
  with check (public.has_permission(wedding_id, 'gifts', 'write'));

grant select on public.gift_items, public.gifts_received to authenticated;

grant insert (wedding_id, kind, name, url, amount_cents, notes, promised, promised_by)
  on public.gift_items to authenticated;
grant update (kind, name, url, amount_cents, notes, promised, promised_by, deleted_at)
  on public.gift_items to authenticated;

grant insert (wedding_id, item_id, giver, what, amount_cents, received_on, thanked_on, notes)
  on public.gifts_received to authenticated;
grant update (item_id, giver, what, amount_cents, received_on, thanked_on, notes, deleted_at)
  on public.gifts_received to authenticated;

revoke all on function private.gifts_received_guard(), private.gift_items_guard_kind()
  from public, anon, authenticated;
