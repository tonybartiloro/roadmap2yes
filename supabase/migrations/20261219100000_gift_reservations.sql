-- FEAT-2026-016 / T1 (R-15) - Gift list on the guests' public RSVP page: "Lo regalo io" (ADR-0008).
-- ADDITIVE ONLY. Two tables, a unique key on gift_items, two guards, five new functions, and `create or
-- replace` of three existing ones (same signature, security mode, search_path), each starting from the CURRENT
-- body: rsvp_page (20261204100000_rsvp_couple.sql), gift_items_guard_kind (20261207100000_gifts.sql) and
-- undo_guest_import (20261203100000_rsvp.sql). No backfill: no gift_settings row = list ON for everybody.
--
-- Model: a reservation belongs to the RECIPIENT of a link (group XOR person, like rsvp_links), never to the
-- link: "Nuovo link", revoke and expiry do not touch it. A Regalo (kind 'item') has at most one reservation, a
-- Quota (kind 'fund') one per recipient. Rows are only inserted or deleted (no history, no `version`: a
-- reservation never changes the `version` of the item, BR9). The kind is copied from the item and tied by a
-- composite FK, so the unique indexes can tell a Regalo from a Quota.
--
-- Privacy (ADR-0008): the public page gets the list ONLY from the `gifts` block of rsvp_page / rsvp_gift_choose,
-- only when the switch is on, with a CLOSED key set: id, kind, name, url, price_cents (Regalo only), state, and
-- `limit_reached`. Promised, reserved by others and received are the same `taken`. Never notes, promised_by,
-- received gifts, goals or other recipients.
--
-- Locking (no deadlock, plan P4): the guest locks the recipient (advisory) and then the item (FOR UPDATE); the
-- couple only ever locks the item (UPDATE or FOR UPDATE), never the recipient; a request touches ONE item. Who
-- comes second re-reads after the item lock (READ COMMITTED) and gets the stable outcome.
--
-- Errors of the couple's RPCs are P0001 with a stable code (item_deleted, item_taken, target_gone,
-- already_removed, invalid_target, invalid_value, item_reserved, kind_locked); 42501 when not allowed.

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

-- One row per wedding; no row = on (visible to guests). Not personal data: audited completely.
create table public.gift_settings (
  wedding_id uuid primary key references public.weddings (id),
  visible boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- Unique key the reservations point to (the kind travels with the reference, ARC-7).
alter table public.gift_items add constraint gift_items_id_wedding_id_kind_key unique (id, wedding_id, kind);

create table public.gift_reservations (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  item_id uuid not null,
  kind text not null check (kind in ('item', 'fund')),
  group_id uuid,
  guest_id uuid,
  created_at timestamptz not null default now(),
  -- null = the guest did it through the public function
  created_by uuid,
  check ((group_id is null) <> (guest_id is null)),
  -- No cascade: items are never really deleted (soft delete keeps the reservation, hidden with the item).
  foreign key (item_id, wedding_id, kind) references public.gift_items (id, wedding_id, kind),
  -- "Elimina definitivamente" of the group or the person deletes their choices (AC11).
  foreign key (group_id, wedding_id) references public.guest_groups (id, wedding_id) on delete cascade,
  foreign key (guest_id, wedding_id) references public.guests (id, wedding_id) on delete cascade
);
create unique index gift_reservations_one_per_item on public.gift_reservations (item_id) where kind = 'item';
create unique index gift_reservations_item_group on public.gift_reservations (item_id, group_id) where group_id is not null;
create unique index gift_reservations_item_guest on public.gift_reservations (item_id, guest_id) where guest_id is not null;
create index gift_reservations_group_idx on public.gift_reservations (group_id) where group_id is not null;
create index gift_reservations_guest_idx on public.gift_reservations (guest_id) where guest_id is not null;
create index gift_reservations_wedding_idx on public.gift_reservations (wedding_id);
-- Plain index: the lookups by item alone (the partial unique ones cannot serve them).
create index gift_reservations_item_idx on public.gift_reservations (item_id);

create trigger gift_settings_set_audit_cols before insert on public.gift_settings
  for each row execute function private.set_audit_cols();
create trigger gift_settings_bump_version before update on public.gift_settings
  for each row execute function private.bump_version();
create trigger gift_settings_guard before update on public.gift_settings
  for each row execute function private.guard_row();
create trigger gift_settings_audit after insert or update or delete on public.gift_settings
  for each row execute function private.audit_row();

-- Ids only: the audit is complete (no name, no token). actor_id null = "invitato".
create trigger gift_reservations_audit after insert or update or delete on public.gift_reservations
  for each row execute function private.audit_row();

alter table public.gift_settings enable row level security;
alter table public.gift_reservations enable row level security;
create policy gift_settings_select on public.gift_settings for select to authenticated
  using (public.has_permission(wedding_id, 'gifts', 'read'));
create policy gift_reservations_select on public.gift_reservations for select to authenticated
  using (public.has_permission(wedding_id, 'gifts', 'read'));
grant select on public.gift_settings, public.gift_reservations to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Guards on gift_items
-- ---------------------------------------------------------------------------------------------

-- A Regalo with a reservation cannot be marked "promised" (BR10). The UPDATE already holds the item lock, which
-- serializes with the guest (rsvp_gift_choose locks the item FOR UPDATE and re-reads).
create function private.gift_items_guard_promised()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  if (select auth.uid()) is not null and not public.has_permission(old.wedding_id, 'gifts', 'write') then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if new.promised and not old.promised
     and exists (select 1 from public.gift_reservations r where r.item_id = old.id) then
    raise exception 'item_reserved' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger gift_items_guard_promised before update of promised on public.gift_items
  for each row execute function private.gift_items_guard_promised();

-- gift_items_guard_kind (from 20261207100000_gifts.sql): the kind is also locked by reservations (BR10).
create or replace function private.gift_items_guard_kind()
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
     and (exists (select 1 from public.gifts_received r where r.item_id = old.id and r.deleted_at is null)
          or exists (select 1 from public.gift_reservations x where x.item_id = old.id)) then
    raise exception 'kind_locked' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Private helpers (nobody but the definers below reach them)
-- ---------------------------------------------------------------------------------------------

-- The recipient of a link: exactly one of the two is not null.
create function private.rsvp_link_target(p_link uuid)
returns table (group_id uuid, guest_id uuid)
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select l.group_id, l.guest_id from public.rsvp_links l where l.id = p_link;
$$;

-- The rules, once (BR3, BR7, BR10). A Regalo is "taken" when promised, received alive or reserved (by anybody:
-- callers check "mine" first). The limit of Regali per recipient is a constant, like rsvp_limits().
create function private.gift_limit()
returns integer
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$ select 5; $$;

create function private.gift_item_taken(p_item uuid)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select exists (select 1 from public.gift_items i where i.id = p_item and i.promised)
      or exists (select 1 from public.gifts_received g where g.item_id = p_item and g.deleted_at is null)
      or exists (select 1 from public.gift_reservations r where r.item_id = p_item);
$$;

-- Live Regali (of live items) a recipient holds.
create function private.gift_live_choices(p_wedding uuid, p_group uuid, p_guest uuid)
returns integer
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select count(*)::integer
  from public.gift_reservations r
  join public.gift_items i on i.id = r.item_id and i.wedding_id = r.wedding_id
  where r.wedding_id = p_wedding and r.kind = 'item' and i.deleted_at is null
    and (r.group_id = p_group or r.guest_id = p_guest);
$$;

-- The `gifts` block of the page, and of the choose answer: nothing but these keys (AC12).
-- null = switch off, or no live item. Regalo state: mine (own choice, even if received, BR3) | taken (promised,
-- received alive or reserved by others: one and the same, D3) | available. Quota: joined | open.
-- price_cents is the price of a Regalo; NEVER a goal (D1): null for a Quota.
create function private.rsvp_gifts_json(p_link uuid, p_wedding uuid)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
declare
  v_group uuid;
  v_guest uuid;
  v_items jsonb;
  v_n integer;
begin
  if not coalesce((select s.visible from public.gift_settings s where s.wedding_id = p_wedding), true) then
    return null;
  end if;
  select t.group_id, t.guest_id into v_group, v_guest from private.rsvp_link_target(p_link) t;

  select jsonb_agg(jsonb_build_object(
      'id', i.id, 'kind', i.kind, 'name', i.name, 'url', i.url,
      'price_cents', case when i.kind = 'item' then i.amount_cents end,
      'state', case
        when i.kind = 'item' then
          case when exists (select 1 from public.gift_reservations r
                            where r.item_id = i.id and (r.group_id = v_group or r.guest_id = v_guest)) then 'mine'
               when private.gift_item_taken(i.id) then 'taken'
               else 'available' end
        else
          case when exists (select 1 from public.gift_reservations r
                            where r.item_id = i.id and (r.group_id = v_group or r.guest_id = v_guest)) then 'joined'
               else 'open' end
      end) order by i.created_at, i.id)
  into v_items
  from public.gift_items i
  where i.wedding_id = p_wedding and i.deleted_at is null;
  if v_items is null then
    return null;
  end if;

  v_n := private.gift_live_choices(p_wedding, v_group, v_guest);
  return jsonb_build_object('limit_reached', v_n >= private.gift_limit(), 'items', v_items);
end;
$$;

-- One action on the list of a link (D10): its own counter, same numbers as the answers.
create function private.rsvp_hit_gifts(p_link uuid)
returns table (allowed boolean, retry_after_seconds integer)
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  select h.allowed, h.retry_after_seconds
  from private.rsvp_limits() l,
       private.rsvp_hit(extensions.digest('gifts:' || p_link::text, 'sha256'), l.max_link, l.win, l.lock_for) h;
$$;

-- ---------------------------------------------------------------------------------------------
-- Public surface (service_role only): rsvp_page + `gifts`, rsvp_gift_choose
-- ---------------------------------------------------------------------------------------------

-- rsvp_page (from 20261204100000_rsvp_couple.sql): the same closed key set + `gifts`, ALWAYS present in
-- { ok:true } (null = off, empty or only deleted items). The neutral answer stays exactly { ok:false }.
create or replace function public.rsvp_page(p_token_hash bytea, p_ip_key bytea default null, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
  v_w uuid;
  v_until date;
begin
  if p_ip_key is not null and octet_length(p_ip_key) <> 32 then
    raise exception 'invalid_key' using errcode = 'P0001';
  end if;
  select * into v_link from private.rsvp_resolve(p_token_hash, p_now);
  if not found then
    perform private.rsvp_attempts_gc();
    if p_ip_key is not null then
      perform private.rsvp_hit_ip(p_ip_key);
    end if;
    return jsonb_build_object('ok', false);
  end if;
  v_w := v_link.wedding_id;
  select s.responses_until into v_until from public.rsvp_settings s where s.wedding_id = v_w;
  return jsonb_build_object(
    'ok', true,
    'couple', jsonb_build_array(
      (select p.first_name from public.wedding_partners p where p.wedding_id = v_w and p.slot = 'A'),
      (select p.first_name from public.wedding_partners p where p.wedding_id = v_w and p.slot = 'B')),
    'date', (select s.date_from from public.decisions d
             join public.date_scenarios s on s.option_id = d.chosen_option_id and s.wedding_id = d.wedding_id
             where d.wedding_id = v_w and d.key = 'date' and d.status = 'taken'),
    'location', (select jsonb_build_object('name', o.title, 'comune', o.comune) from public.decisions d
                 join public.decision_options o on o.id = d.chosen_option_id and o.wedding_id = d.wedding_id
                 where d.wedding_id = v_w and d.key = 'location' and d.status = 'taken'),
    'theme_id', (select w.theme_id from public.weddings w where w.id = v_w),
    'deadline', case when v_until is null then null
                else jsonb_build_object('on', v_until, 'closed', private.rsvp_deadline_closed(v_w, p_now)) end,
    'people', private.rsvp_people_json(v_link.link_id, v_w, p_now),
    'gifts', private.rsvp_gifts_json(v_link.link_id, v_w));
end;
$$;

-- rsvp_gift_choose(token_hash, ip_key, item_id, op, kind, now)
-- kind = 'item' | 'fund' is the kind the guest's page SHOWED: if the item is now of the other kind (the couple
-- changed it), nothing is written and the answer is `gone` (AC6: never a silent different effect).
--   -> { ok:false } | { ok:false, blocked:true, retry_after_seconds } | { ok:true, outcome, gifts }
-- op = 'reserve' | 'cancel', explicit and idempotent. The list ignores the answers' deadline (D4): only a
-- WORKING link counts. outcome: reserved, already_mine, cancelled, already_free, taken, limit (Regalo);
-- joined, already_joined, left, already_left (Quota); gone (missing, foreign or deleted item); list_off.
create function public.rsvp_gift_choose(p_token_hash bytea, p_ip_key bytea, p_item_id uuid, p_op text,
                                        p_kind text, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
  v_hit record;
  v_target record;
  v_item record;
  v_outcome text;
  v_n integer;
begin
  if p_ip_key is not null and octet_length(p_ip_key) <> 32 then
    raise exception 'invalid_key' using errcode = 'P0001';
  end if;
  select * into v_link from private.rsvp_resolve(p_token_hash, p_now);
  if not found then
    perform private.rsvp_attempts_gc();
    if p_ip_key is not null then
      perform private.rsvp_hit_ip(p_ip_key);
    end if;
    return jsonb_build_object('ok', false);
  end if;
  if p_item_id is null or p_op is null or p_op not in ('reserve', 'cancel')
     or p_kind is null or p_kind not in ('item', 'fund') then
    raise exception 'invalid_choice' using errcode = 'P0001';
  end if;

  perform private.rsvp_attempts_gc();
  select * into v_hit from private.rsvp_hit_gifts(v_link.link_id);
  if not v_hit.allowed then
    return jsonb_build_object('ok', false, 'blocked', true, 'retry_after_seconds', v_hit.retry_after_seconds);
  end if;

  if not coalesce((select s.visible from public.gift_settings s where s.wedding_id = v_link.wedding_id), true) then
    return jsonb_build_object('ok', true, 'outcome', 'list_off', 'gifts', null);
  end if;

  -- Locks, always in this order: the recipient, then the item.
  select t.group_id, t.guest_id into v_target from private.rsvp_link_target(v_link.link_id) t;
  perform pg_advisory_xact_lock(hashtextextended(
    'gift_target:' || coalesce(v_target.group_id, v_target.guest_id)::text, 0));
  select i.id, i.kind, i.promised, i.deleted_at into v_item
  from public.gift_items i where i.id = p_item_id and i.wedding_id = v_link.wedding_id for update;

  if not found or v_item.deleted_at is not null or v_item.kind <> p_kind then
    v_outcome := 'gone';
  elsif p_op = 'cancel' then
    delete from public.gift_reservations r
    where r.item_id = v_item.id and (r.group_id = v_target.group_id or r.guest_id = v_target.guest_id);
    get diagnostics v_n = row_count;
    v_outcome := case when v_item.kind = 'item' then case when v_n > 0 then 'cancelled' else 'already_free' end
                      else case when v_n > 0 then 'left' else 'already_left' end end;
  elsif exists (select 1 from public.gift_reservations r
                where r.item_id = v_item.id and (r.group_id = v_target.group_id or r.guest_id = v_target.guest_id)) then
    v_outcome := case when v_item.kind = 'item' then 'already_mine' else 'already_joined' end;
  elsif v_item.kind = 'item' and private.gift_item_taken(v_item.id) then
    v_outcome := 'taken';
  elsif v_item.kind = 'item'
        and private.gift_live_choices(v_link.wedding_id, v_target.group_id, v_target.guest_id) >= private.gift_limit() then
    v_outcome := 'limit';
  else
    begin
      insert into public.gift_reservations (wedding_id, item_id, kind, group_id, guest_id)
      values (v_link.wedding_id, v_item.id, v_item.kind, v_target.group_id, v_target.guest_id);
      v_outcome := case when v_item.kind = 'item' then 'reserved' else 'joined' end;
    exception
      when unique_violation then
        v_outcome := 'taken'; -- safety net: the unique index
      when foreign_key_violation then
        return jsonb_build_object('ok', false); -- the recipient is gone: like a dead link
    end;
  end if;

  return jsonb_build_object('ok', true, 'outcome', v_outcome,
    'gifts', private.rsvp_gifts_json(v_link.link_id, v_link.wedding_id));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- RPC of the couple (authenticated; the wedding is the caller's, never a parameter)
-- ---------------------------------------------------------------------------------------------

-- gifts_set_visible(visible) -> { visible }. gifts/write. An explicit value: idempotent (Annulla = the opposite).
create function public.gifts_set_visible(p_visible boolean)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'gifts', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_visible is null then
    raise exception 'invalid_value' using errcode = 'P0001';
  end if;
  insert into public.gift_settings as s (wedding_id, visible) values (v_wedding, p_visible)
  on conflict (wedding_id) do update set visible = excluded.visible
  where s.visible is distinct from excluded.visible;
  return jsonb_build_object('visible', p_visible);
end;
$$;

-- gift_reservations_list() -> every choice of the wedding (also of deleted items: they come back with the item).
-- `label` (BR6: group name, or first and last name, read now) and `active` (a link that covers the recipient
-- today: the rule of rsvp_cover) only with guests/read, else null (P3).
create function public.gift_reservations_list()
returns table (id uuid, item_id uuid, kind text, group_id uuid, guest_id uuid, created_at timestamptz,
               label text, active boolean)
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_guests boolean;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'gifts', 'read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_guests := public.has_permission(v_wedding, 'guests', 'read');
  return query
  with cover as materialized (
    select c.link_id from private.rsvp_cover(v_wedding, null, now()) c group by c.link_id)
  select r.id, r.item_id, r.kind, r.group_id, r.guest_id, r.created_at,
    case when not v_guests then null
         when r.group_id is not null then (select gg.name from public.guest_groups gg
                                           where gg.id = r.group_id and gg.wedding_id = r.wedding_id)
         else (select g.first_name || coalesce(' ' || g.last_name, '') from public.guests g
               where g.id = r.guest_id and g.wedding_id = r.wedding_id) end,
    case when not v_guests then null
         else exists (select 1 from public.rsvp_links l join cover c on c.link_id = l.id
                      where l.wedding_id = r.wedding_id
                        and (l.group_id = r.group_id or l.guest_id = r.guest_id)) end
  from public.gift_reservations r
  where r.wedding_id = v_wedding
  order by r.created_at, r.id;
end;
$$;

-- gift_reservation_remove(id) -> { item_id, kind, group_id, guest_id }. gifts/write. Locks the item only.
-- Already removed: P0001 already_removed (the UI treats it as a fact).
create function public.gift_reservation_remove(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_item uuid;
  v_row public.gift_reservations;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'gifts', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select r.item_id into v_item from public.gift_reservations r where r.id = p_id and r.wedding_id = v_wedding;
  if not found then
    raise exception 'already_removed' using errcode = 'P0001';
  end if;
  perform 1 from public.gift_items i where i.id = v_item and i.wedding_id = v_wedding for update;
  delete from public.gift_reservations r where r.id = p_id and r.wedding_id = v_wedding returning r.* into v_row;
  if not found then
    raise exception 'already_removed' using errcode = 'P0001';
  end if;
  return jsonb_build_object('item_id', v_row.item_id, 'kind', v_row.kind,
    'group_id', v_row.group_id, 'guest_id', v_row.guest_id);
end;
$$;

-- gift_reservation_restore(item, group, guest) -> { id }. gifts/write (the "Annulla" of a removal). Locks the
-- item only. Deleted item: item_deleted. A Regalo meanwhile promised, received or reserved by others:
-- item_taken (never overwrites, AC9). Deleted recipient: target_gone. NO limit of 5 (BR7). Idempotent: the same
-- choice already there answers with its id.
create function public.gift_reservation_restore(p_item_id uuid, p_group_id uuid, p_guest_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_item record;
  v_id uuid;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'gifts', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if (p_group_id is null) = (p_guest_id is null) then
    raise exception 'invalid_target' using errcode = 'P0001';
  end if;
  select i.id, i.kind, i.promised, i.deleted_at into v_item
  from public.gift_items i where i.id = p_item_id and i.wedding_id = v_wedding for update;
  if not found or v_item.deleted_at is not null then
    raise exception 'item_deleted' using errcode = 'P0001';
  end if;
  select r.id into v_id from public.gift_reservations r
  where r.item_id = v_item.id and (r.group_id = p_group_id or r.guest_id = p_guest_id);
  if found then
    return jsonb_build_object('id', v_id);
  end if;
  if v_item.kind = 'item' and private.gift_item_taken(v_item.id) then
    raise exception 'item_taken' using errcode = 'P0001';
  end if;
  begin
    insert into public.gift_reservations (wedding_id, item_id, kind, group_id, guest_id, created_by)
    values (v_wedding, v_item.id, v_item.kind, p_group_id, p_guest_id, auth.uid())
    returning id into v_id;
  exception
    when foreign_key_violation then
      raise exception 'target_gone' using errcode = 'P0001';
    when unique_violation then
      raise exception 'item_taken' using errcode = 'P0001';
  end;
  return jsonb_build_object('id', v_id);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- undo_guest_import (from 20261203100000_rsvp.sql): a person with choices, or in a group with choices, stays
-- (and counts in `skipped`): the people stay, so the group is never left empty and never deleted (AC11).
-- ---------------------------------------------------------------------------------------------
create or replace function public.undo_guest_import(p_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_guests integer := 0;
  v_groups integer := 0;
  v_skipped integer := 0;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'delete') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_batch_id is null then
    return jsonb_build_object('guests', 0, 'groups', 0, 'skipped', 0);
  end if;

  with cand as (
    select g.id,
           (exists (select 1 from public.rsvp_responses r where r.id = g.id)
            or exists (select 1 from public.rsvp_links l where l.guest_id = g.id and l.revoked_at is null)
            or exists (select 1 from public.rsvp_link_people p where p.guest_id = g.id)
            or exists (select 1 from public.gift_reservations x
                       where x.guest_id = g.id or (g.group_id is not null and x.group_id = g.group_id))) as protected
    from public.guests g
    where g.wedding_id = v_wedding and g.import_batch_id = p_batch_id
      and g.version = 1 and g.deleted_at is null and g.table_id is null
  ), del as (
    delete from public.guests g using cand
    where g.id = cand.id and not cand.protected
    returning g.id
  )
  select (select count(*) from del), (select count(*) from cand where cand.protected)
  into v_guests, v_skipped;

  -- A batch group left with no member but holding choices stays too, and counts as skipped.
  v_skipped := v_skipped + (select count(*)::integer from public.guest_groups gg
    where gg.wedding_id = v_wedding and gg.import_batch_id = p_batch_id
      and not exists (select 1 from public.guests m where m.group_id = gg.id and m.wedding_id = gg.wedding_id)
      and exists (select 1 from public.gift_reservations x where x.group_id = gg.id));

  delete from public.guest_groups gg
  where gg.wedding_id = v_wedding and gg.import_batch_id = p_batch_id
    and not exists (select 1 from public.guests m where m.group_id = gg.id and m.wedding_id = gg.wedding_id)
    and not exists (select 1 from public.gift_reservations x where x.group_id = gg.id);
  get diagnostics v_groups = row_count;

  return jsonb_build_object('guests', v_guests, 'groups', v_groups, 'skipped', v_skipped);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- EXECUTE: revoke from everybody first, then grant explicitly.
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.gift_items_guard_promised(),
  private.gift_limit(),
  private.gift_item_taken(uuid),
  private.gift_live_choices(uuid, uuid, uuid),
  private.rsvp_link_target(uuid),
  private.rsvp_gifts_json(uuid, uuid),
  private.rsvp_hit_gifts(uuid),
  public.rsvp_gift_choose(bytea, bytea, uuid, text, text, timestamptz),
  public.gifts_set_visible(boolean),
  public.gift_reservations_list(),
  public.gift_reservation_remove(uuid),
  public.gift_reservation_restore(uuid, uuid, uuid)
from public, anon, authenticated;

grant execute on function public.rsvp_gift_choose(bytea, bytea, uuid, text, text, timestamptz) to service_role;
grant execute on function
  public.gifts_set_visible(boolean),
  public.gift_reservations_list(),
  public.gift_reservation_remove(uuid),
  public.gift_reservation_restore(uuid, uuid, uuid)
to authenticated;
