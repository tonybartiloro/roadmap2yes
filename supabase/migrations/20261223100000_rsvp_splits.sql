-- FEAT-2026-026 / T1 (M1) - A group can be divided into several invitations ("Scegli tu", ADR-0011).
-- ADDITIVE for the data: three tables, two nullable columns, two wider checks, new functions. No row is rewritten.
-- Three helpers/RPCs of the gifts are dropped and created again in this same transaction because their shape
-- grows (a column or an optional argument): the callers of today keep working (named arguments, extra key).
--
-- Rules (read before touching):
--   * guest_groups.rsvp_mode also accepts `custom`. together = one link for the group; separate = one per person;
--     custom = one per invitation (rsvp_splits), and one per person for who is in no invitation ("a se'").
--   * WHO A LINK IS FOR IS DECIDED IN ONE PLACE: private.rsvp_targets gives each live person exactly ONE target
--     (group, person or split). rsvp_cover, rsvp_create_links and the couple's reads derive from it, so nobody can
--     be covered by two links. together / separate / no group answer exactly as before (tests/fixtures/rsvp-golden).
--   * State is computed, never copied (ADR-0003): leaving the group, trash, restore and undo touch no row here.
--     A person's row in rsvp_split_people counts only while they are live and in the group of that split.
--   * rsvp_splits.origin_guest_id: the invitation was born around a person who was on their own, and keeps using
--     THAT PERSON'S link and gifts (nobody's link dies because somebody joins them).
--   * A PERSONAL LINK ALWAYS FOLLOWS ITS PERSON (SEC2-2: it must never show somebody else the answers of people it no
--     longer belongs with). The origin counts only while that person is in the invitation and in the group:
--       - moved out of it in rsvp_set_split: origin_guest_id becomes null for good. Their link opens only them if they
--         stay on their own, nobody if they are in another invitation; who is left behind needs a new link (split_id),
--         not marked as sent; the gifts stay with the invitation;
--       - moved to another group: computed, link and gifts are theirs; "Annulla" puts everything back.
--   * A removed invitation keeps its row (removed_at) and the ids it had (removed_people): the history and the gifts
--     reserved by it stay readable. Its link stops working because nobody has it as a target.
--   * "Elimina definitivamente" of the origin person hands link and gifts over to the invitation, if others are still
--     in it; an invitation whose last person is gone for good disappears with its link and gifts.
--   * Two partners: every write goes through rsvp_set_split, on the version of the GROUP (`group_changed`), and
--     rsvp_set_name_order, on the order the caller saw (`order_changed`).
--   * Privacy: ids only in the three tables and in the audit. SELECT for `authenticated` under RLS (guests/read), no
--     direct write. anon and service_role get NOTHING new: production gives service_role no default, the local
--     stack does, so the revokes below name it.
-- Old code on this schema: a `custom` group is shown as "ognuno per se'"; every link, answer and gift works.

do $$
begin
  perform set_config('lock_timeout', '5s', true);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

alter table public.guest_groups drop constraint guest_groups_rsvp_mode_check;
alter table public.guest_groups add constraint guest_groups_rsvp_mode_check
  check (rsvp_mode in ('together', 'separate', 'custom'));

-- One invitation of a group, with a stable id: moving people never changes it.
create table public.rsvp_splits (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  group_id uuid not null,
  origin_guest_id uuid,
  removed_at timestamptz,
  -- ids of the people it had when it was removed (never names)
  removed_people uuid[],
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (id, wedding_id),
  foreign key (group_id, wedding_id) references public.guest_groups (id, wedding_id) on delete cascade,
  foreign key (origin_guest_id, wedding_id) references public.guests (id, wedding_id)
    on delete set null (origin_guest_id)
);
create index rsvp_splits_wedding_idx on public.rsvp_splits (wedding_id);
create index rsvp_splits_group_idx on public.rsvp_splits (group_id);
create index rsvp_splits_origin_idx on public.rsvp_splits (origin_guest_id) where origin_guest_id is not null;
-- the link of a person serves at most one live invitation of the group
create unique index rsvp_splits_one_origin on public.rsvp_splits (group_id, origin_guest_id)
  where removed_at is null and origin_guest_id is not null;

-- A person is in one invitation at most: the primary key says so.
create table public.rsvp_split_people (
  guest_id uuid primary key,
  split_id uuid not null,
  wedding_id uuid not null references public.weddings (id),
  foreign key (guest_id, wedding_id) references public.guests (id, wedding_id) on delete cascade,
  foreign key (split_id, wedding_id) references public.rsvp_splits (id, wedding_id) on delete cascade
);
create index rsvp_split_people_split_idx on public.rsvp_split_people (split_id);
create index rsvp_split_people_wedding_idx on public.rsvp_split_people (wedding_id);

-- Chosen order of the names; a row only for the people of an invitation that was reordered.
create table public.rsvp_name_order (
  guest_id uuid primary key,
  wedding_id uuid not null references public.weddings (id),
  position integer not null check (position between 1 and 1000),
  foreign key (guest_id, wedding_id) references public.guests (id, wedding_id) on delete cascade
);
create index rsvp_name_order_wedding_idx on public.rsvp_name_order (wedding_id);

create trigger rsvp_splits_set_audit_cols before insert on public.rsvp_splits
  for each row execute function private.set_audit_cols();
create trigger rsvp_splits_bump_version before update on public.rsvp_splits
  for each row execute function private.bump_version();
create trigger rsvp_splits_guard before update on public.rsvp_splits
  for each row execute function private.guard_row('group_id');
-- Ids and dates only: nothing to exclude.
create trigger rsvp_splits_audit after insert or update or delete on public.rsvp_splits
  for each row execute function private.audit_row();

alter table public.rsvp_splits enable row level security;
alter table public.rsvp_split_people enable row level security;
alter table public.rsvp_name_order enable row level security;
create policy rsvp_splits_select on public.rsvp_splits for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
create policy rsvp_split_people_select on public.rsvp_split_people for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
create policy rsvp_name_order_select on public.rsvp_name_order for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
revoke all on public.rsvp_splits, public.rsvp_split_people, public.rsvp_name_order
  from public, anon, authenticated, service_role;
grant select on public.rsvp_splits, public.rsvp_split_people, public.rsvp_name_order to authenticated;

-- ---------------------------------------------------------------------------------------------
-- The third target of a link and of a gift reservation
-- ---------------------------------------------------------------------------------------------

alter table public.rsvp_links add column split_id uuid;
alter table public.rsvp_links drop constraint rsvp_links_check;
alter table public.rsvp_links add constraint rsvp_links_check check (num_nonnulls(group_id, guest_id, split_id) = 1);
alter table public.rsvp_links add constraint rsvp_links_split_id_fkey
  foreign key (split_id, wedding_id) references public.rsvp_splits (id, wedding_id) on delete cascade;
create index rsvp_links_split_idx on public.rsvp_links (split_id) where split_id is not null;
create unique index rsvp_links_one_active_split on public.rsvp_links (split_id)
  where split_id is not null and revoked_at is null;
-- rsvp_links is granted column by column (token_hash is not)
grant select (split_id) on public.rsvp_links to authenticated;

alter table public.gift_reservations add column split_id uuid;
alter table public.gift_reservations drop constraint gift_reservations_check;
alter table public.gift_reservations add constraint gift_reservations_check
  check (num_nonnulls(group_id, guest_id, split_id) = 1);
alter table public.gift_reservations add constraint gift_reservations_split_id_fkey
  foreign key (split_id, wedding_id) references public.rsvp_splits (id, wedding_id) on delete cascade;
create unique index gift_reservations_item_split on public.gift_reservations (item_id, split_id) where split_id is not null;
create index gift_reservations_split_idx on public.gift_reservations (split_id) where split_id is not null;

-- The target of a link is immutable, as before, but for the hand-over below (person -> split). The flag counts only
-- when the writer is not an app role (SEC-8).
create function private.rsvp_links_guard_target()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if coalesce(current_setting('r2y.rsvp_handover', true), '') = 'on' and current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if new.guest_id is distinct from old.guest_id or new.split_id is distinct from old.split_id then
    raise exception 'immutable_column' using errcode = '23000', detail = 'guest_id, split_id';
  end if;
  return new;
end;
$$;
drop trigger rsvp_links_guard on public.rsvp_links;
create trigger rsvp_links_guard before update on public.rsvp_links
  for each row execute function private.guard_row('group_id', 'token_hash');
create trigger rsvp_links_guard_target before update on public.rsvp_links
  for each row execute function private.rsvp_links_guard_target();

-- ---------------------------------------------------------------------------------------------
-- The rules, once
-- ---------------------------------------------------------------------------------------------

-- Every live person (spouses excluded) with the ONE target whose link covers them; exactly one of the three is set.
--   * group "together": the group; group "separate", no group or deleted group: the person;
--   * group "custom": the invitation they are in, that is the person it was born around while they are still in
--     it and in the group (in the trash too), else the split itself; nobody's invitation: the person.
create function private.rsvp_targets(p_wedding uuid)
returns table (person_id uuid, group_id uuid, guest_id uuid, split_id uuid)
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select g.id,
    case when gg.rsvp_mode = 'together' then gg.id end,
    case when gg.rsvp_mode = 'together' then null
         when s.id is not null then o.id
         else g.id end,
    case when s.id is not null and o.id is null then s.id end
  from public.guests g
  left join public.guest_groups gg
    on gg.id = g.group_id and gg.wedding_id = g.wedding_id and gg.deleted_at is null
  left join public.rsvp_split_people sp on sp.guest_id = g.id and gg.rsvp_mode = 'custom'
  left join public.rsvp_splits s on s.id = sp.split_id and s.group_id = gg.id and s.removed_at is null
  left join public.rsvp_split_people op on op.guest_id = s.origin_guest_id and op.split_id = s.id
  left join public.guests o on o.id = op.guest_id and o.group_id = s.group_id
  where g.wedding_id = p_wedding and g.deleted_at is null and g.spouse is null;
$$;

-- rsvp_cover (from 20261208200000_sposi_testimoni.sql): same contract, the rule is now rsvp_targets.
create or replace function private.rsvp_cover(p_wedding uuid, p_link uuid default null, p_now timestamptz default null)
returns table (link_id uuid, guest_id uuid)
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
#variable_conflict use_column
begin
  if private.rsvp_is_expired(p_wedding, p_now) then
    return;
  end if;
  return query
  select l.id, t.person_id
  from public.rsvp_links l
  join private.rsvp_targets(p_wedding) t
    on t.group_id = l.group_id or t.guest_id = l.guest_id or t.split_id = l.split_id
  where l.wedding_id = p_wedding
    and (p_link is null or l.id = p_link)
    and l.revoked_at is null;
end;
$$;

-- The one order of the names (BR1): the chosen position, then adults, children, infants, then as they were
-- written, then name. Who has no position goes after who has one: a newcomer is last in a reordered invitation.
-- People in the trash are included (callers filter). p_default = as if nobody had been moved.
create function private.rsvp_people_order(p_wedding uuid, p_default boolean default false)
returns table (person_id uuid, ord integer)
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select g.id, (row_number() over (order by
      case when not p_default then o.position end nulls last,
      case g.category when 'adult' then 1 when 'child' then 2 else 3 end,
      g.created_at, g.first_name, g.id))::integer
  from public.guests g
  left join public.rsvp_name_order o on o.guest_id = g.id
  where g.wedding_id = p_wedding and g.spouse is null;
$$;

-- The live invitations with somebody in them: [{ id, group_id, origin_guest_id, guest_ids }].
-- origin_guest_id is the EFFECTIVE one: not null = this invitation uses the link and the gifts of that person.
-- Given for every live group, whatever its mode (the division is remembered). An invitation whose people are all in
-- the trash or out of the group is left out: rsvp_set_split keeps it as it is.
create function private.rsvp_splits_json(p_wedding uuid, p_group uuid default null)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id, 'group_id', x.group_id, 'origin_guest_id', x.origin, 'guest_ids', x.people)
      order by x.created_at, x.id), '[]'::jsonb)
  from (
    select s.id, s.group_id, s.created_at,
      (select o.id from public.guests o
       join public.rsvp_split_people op on op.guest_id = o.id and op.split_id = s.id
       where o.id = s.origin_guest_id and o.group_id = s.group_id) as origin,
      jsonb_agg(g.id order by po.ord) as people
    from public.rsvp_splits s
    join public.guest_groups gg on gg.id = s.group_id and gg.deleted_at is null
    join public.rsvp_split_people sp on sp.split_id = s.id
    join public.guests g on g.id = sp.guest_id and g.group_id = s.group_id and g.deleted_at is null and g.spouse is null
    join private.rsvp_people_order(p_wedding) po on po.person_id = g.id
    where s.wedding_id = p_wedding and s.removed_at is null and (p_group is null or s.group_id = p_group)
    group by s.id
  ) x;
$$;

-- "Marta, Luca e Leo"; one person alone: first and last name. Null when nobody of the list exists any more.
create function private.rsvp_names(p_wedding uuid, p_people uuid[])
returns text
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select case when max(x.n) = 1 then max(x.full_name)
              else string_agg(x.first_name, ', ' order by x.rn) filter (where x.rn < x.n)
                   || ' e ' || max(x.first_name) filter (where x.rn = x.n) end
  from (
    select g.first_name, g.first_name || coalesce(' ' || g.last_name, '') as full_name,
           row_number() over (order by po.ord) as rn, count(*) over () as n
    from public.guests g
    join private.rsvp_people_order(p_wedding) po on po.person_id = g.id
    where g.wedding_id = p_wedding and g.id = any (p_people)
  ) x;
$$;

-- The names of an invitation: its live people, else everybody it has, else who it had when it was removed.
create function private.rsvp_split_label(p_wedding uuid, p_split uuid)
returns text
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(
    private.rsvp_names(p_wedding, array(
      select g.id from public.rsvp_split_people sp join public.guests g on g.id = sp.guest_id
      where sp.split_id = s.id and g.group_id = s.group_id and g.deleted_at is null)),
    private.rsvp_names(p_wedding, array(select sp.guest_id from public.rsvp_split_people sp where sp.split_id = s.id)),
    private.rsvp_names(p_wedding, s.removed_people))
  from public.rsvp_splits s where s.id = p_split and s.wedding_id = p_wedding;
$$;

-- The gifts an invitation reserved with the link of its origin person become its own: that person moves out of it, or
-- is deleted for good. A gift the invitation already has stays where it is.
create function private.gift_choices_to_split(p_guest uuid, p_split uuid)
returns void
language sql
set search_path = pg_catalog, pg_temp
as $$
  update public.gift_reservations r set guest_id = null, split_id = p_split
  where r.guest_id = p_guest
    and not exists (select 1 from public.gift_reservations x where x.split_id = p_split and x.item_id = r.item_id);
$$;

-- ---------------------------------------------------------------------------------------------
-- "Elimina definitivamente" of a person
-- ---------------------------------------------------------------------------------------------

create function private.guests_rsvp_delete()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_split uuid;
begin
  -- 1. The invitation born around this person goes on for the others with the same link and the same gifts.
  select s.id into v_split from public.rsvp_splits s
  where s.wedding_id = old.wedding_id and s.origin_guest_id = old.id and s.group_id = old.group_id
    and s.removed_at is null
    and exists (select 1 from public.rsvp_split_people sp where sp.split_id = s.id and sp.guest_id = old.id)
    and exists (select 1 from public.rsvp_split_people sp join public.guests g on g.id = sp.guest_id
                where sp.split_id = s.id and sp.guest_id <> old.id and g.group_id = s.group_id);
  if v_split is not null then
    perform set_config('r2y.rsvp_handover', 'on', true);
    update public.rsvp_links l set guest_id = null, split_id = v_split
    where l.guest_id = old.id and l.revoked_at is null
      and not exists (select 1 from public.rsvp_links x where x.split_id = v_split and x.revoked_at is null);
    perform set_config('r2y.rsvp_handover', 'off', true);
    perform private.gift_choices_to_split(old.id, v_split);
  end if;
  -- 2. An invitation with nobody left disappears, with its link and its gifts (AC11 of FEAT-2026-016). "Left" = still
  --    in public.guests and in the group: when one DELETE empties the whole trash, this trigger sees the people already
  --    deleted by it as gone, while their rows in rsvp_split_people go only at the end of the statement (SEC2-1).
  delete from public.rsvp_splits s
  where s.wedding_id = old.wedding_id and s.removed_at is null
    and exists (select 1 from public.rsvp_split_people sp where sp.split_id = s.id and sp.guest_id = old.id)
    and not exists (select 1 from public.rsvp_split_people sp join public.guests g on g.id = sp.guest_id
                    where sp.split_id = s.id and g.id <> old.id and g.group_id = s.group_id);
  update public.rsvp_splits s set removed_people = array_remove(s.removed_people, old.id)
  where s.wedding_id = old.wedding_id and s.removed_at is not null and old.id = any (s.removed_people)
    and cardinality(s.removed_people) > 1;
  delete from public.rsvp_splits s
  where s.wedding_id = old.wedding_id and s.removed_at is not null and s.removed_people = array[old.id];
  return old;
end;
$$;
create trigger guests_rsvp_delete before delete on public.guests
  for each row execute function private.guests_rsvp_delete();

-- ---------------------------------------------------------------------------------------------
-- RPC of the couple
-- ---------------------------------------------------------------------------------------------

-- Can the personal link of this person start an invitation of the group? Only if they are on their own now.
create function private.rsvp_origin_free(p_group uuid, p_person uuid)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select not exists (select 1 from public.rsvp_split_people sp join public.rsvp_splits s on s.id = sp.split_id
                     where sp.guest_id = p_person and s.group_id = p_group and s.removed_at is null);
$$;

-- rsvp_set_split(group, expected version of the group, mode, splits) -> { version, splits }. guests/write.
--   splits = [{ id | null, origin_guest_id | null, guest_ids: [..] }], only with mode `custom`:
--     * null (or absent) = keep the division as it was (going back to `custom`);
--     * an id already there keeps the invitation and its own link, whoever is in it now (origin_guest_id is ignored).
--       If it was using the link of a person who is not in it any more, that link goes away with them: the invitation
--       keeps the gifts and needs a new link;
--     * a missing id = invitation removed: its link stops working, its history stays;
--     * id null and two or more people = a new invitation; origin_guest_id = one of them, on their own until now,
--       whose link and gifts it goes on using (null = it needs a new link);
--     * id null and one person = "a se'", like anybody not listed: they use their own link.
--   The other modes take null or [] and never touch the division: each mode finds its own links again.
-- Errors: group_changed (another partner wrote first, or a person or the group is no longer there: reload),
-- invalid_split (malformed, unknown invitation or person, a person twice, an empty invitation, an origin who is already in one).
create function public.rsvp_set_split(p_group_id uuid, p_expected_version integer, p_mode text, p_splits jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_items jsonb := nullif(p_splits, 'null'::jsonb);
  v_item jsonb;
  v_people uuid[] := '{}';
  v_kept uuid[] := '{}';
  v_ids uuid[];
  v_id uuid;
  v_origin uuid;
  v_n integer := 0;
  v_version integer;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_mode is null or p_mode not in ('together', 'separate', 'custom')
     or (p_mode <> 'custom' and v_items is not null and v_items <> '[]'::jsonb) then
    raise exception 'invalid_split' using errcode = 'P0001';
  end if;

  -- Shape, before any lock.
  if v_items is not null then
    if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) > 200 then
      raise exception 'invalid_split' using errcode = 'P0001';
    end if;
    begin
      for v_item in select e from jsonb_array_elements(v_items) e loop
        if jsonb_typeof(v_item) <> 'object' or jsonb_typeof(v_item -> 'guest_ids') is distinct from 'array' then
          raise exception 'invalid_split' using errcode = 'P0001';
        end if;
        v_ids := array(select x::uuid from jsonb_array_elements_text(v_item -> 'guest_ids') x);
        if cardinality(v_ids) = 0 or array_position(v_ids, null) is not null then
          raise exception 'invalid_split' using errcode = 'P0001';
        end if;
        v_people := v_people || v_ids;
        v_id := (v_item ->> 'id')::uuid;
        v_origin := (v_item ->> 'origin_guest_id')::uuid;
        if v_id is not null then
          v_kept := v_kept || v_id;
        elsif v_origin is not null and not (v_origin = any (v_ids)) then
          raise exception 'invalid_split' using errcode = 'P0001';
        end if;
      end loop;
    exception when data_exception then
      raise exception 'invalid_split' using errcode = 'P0001';
    end;
    if cardinality(v_people) > 1000
       or cardinality(v_people) <> (select count(distinct x) from unnest(v_people) x)
       or cardinality(v_kept) <> (select count(distinct x) from unnest(v_kept) x) then
      raise exception 'invalid_split' using errcode = 'P0001';
    end if;
  end if;

  -- Locks in the order of the bulk actions: the people (id order), then the group.
  perform 1 from public.guests g where g.id = any (v_people) and g.wedding_id = v_wedding order by g.id for key share;
  select gg.version into v_version from public.guest_groups gg
  where gg.id = p_group_id and gg.wedding_id = v_wedding and gg.deleted_at is null for update;
  if not found or v_version is distinct from p_expected_version then
    raise exception 'group_changed' using errcode = 'P0001';
  end if;

  if p_mode = 'custom' and v_items is not null then
    if exists (select 1 from unnest(v_people) x where not exists (
         select 1 from public.guests g where g.id = x and g.wedding_id = v_wedding and g.spouse is null)) then
      raise exception 'invalid_split' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.guests g where g.id = any (v_people)
               and (g.deleted_at is not null or g.group_id is distinct from p_group_id)) then
      raise exception 'group_changed' using errcode = 'P0001';
    end if;
    if exists (select 1 from unnest(v_kept) x where not exists (
         select 1 from public.rsvp_splits s where s.id = x and s.group_id = p_group_id and s.removed_at is null)) then
      raise exception 'invalid_split' using errcode = 'P0001';
    end if;
    if exists (select 1 from jsonb_array_elements(v_items) e
               where (e ->> 'id') is null and jsonb_array_length(e -> 'guest_ids') > 1
                 and (e ->> 'origin_guest_id') is not null
                 and not private.rsvp_origin_free(p_group_id, (e ->> 'origin_guest_id')::uuid)) then
      raise exception 'invalid_split' using errcode = 'P0001';
    end if;

    -- Removed: not listed, among the ones the caller could see. One whose people are all in the trash (or in another
    -- group) was never shown: it stays, and works again if they come back.
    v_ids := array(
      select s.id from public.rsvp_splits s
      where s.group_id = p_group_id and s.removed_at is null and not (s.id = any (v_kept))
        and (not exists (select 1 from public.rsvp_split_people sp where sp.split_id = s.id)
             or exists (select 1 from public.rsvp_split_people sp join public.guests g on g.id = sp.guest_id
                        where sp.split_id = s.id and g.group_id = p_group_id and g.deleted_at is null)));
    update public.rsvp_splits s
    set removed_at = now(),
        removed_people = array(select sp.guest_id from public.rsvp_split_people sp where sp.split_id = s.id order by sp.guest_id)
    where s.id = any (v_ids);
    delete from public.rsvp_split_people sp where sp.split_id = any (v_ids);

    -- The live people of the group start from "a se'"; the ones in the trash keep their place.
    delete from public.rsvp_split_people sp
    using public.rsvp_splits s, public.guests g
    where s.id = sp.split_id and s.group_id = p_group_id
      and g.id = sp.guest_id and g.group_id = p_group_id and g.deleted_at is null;

    -- The invitations that stay.
    insert into public.rsvp_split_people (guest_id, split_id, wedding_id)
    select x::uuid, (e ->> 'id')::uuid, v_wedding
    from jsonb_array_elements(v_items) e, jsonb_array_elements_text(e -> 'guest_ids') x
    where (e ->> 'id') is not null
    on conflict (guest_id) do update set split_id = excluded.split_id;

    -- A personal link follows its person: an invitation they have just left stops using it and keeps the gifts.
    -- (Who is in the trash or in another group still has a place here: nothing was decided about them.)
    v_ids := array(
      select s.id from public.rsvp_splits s
      where s.group_id = p_group_id and s.removed_at is null and s.origin_guest_id is not null
        and not exists (select 1 from public.rsvp_split_people sp where sp.split_id = s.id and sp.guest_id = s.origin_guest_id));
    perform private.gift_choices_to_split(s.origin_guest_id, s.id) from public.rsvp_splits s where s.id = any (v_ids);
    update public.rsvp_splits s set origin_guest_id = null where s.id = any (v_ids);

    for v_item in
      select e.value from jsonb_array_elements(v_items) with ordinality e (value, n)
      where (e.value ->> 'id') is null and jsonb_array_length(e.value -> 'guest_ids') > 1
      order by e.n
    loop
      -- created one microsecond apart, so that "Invito 1, 2, 3" keep the order they were written in
      insert into public.rsvp_splits (wedding_id, group_id, origin_guest_id, created_at)
      values (v_wedding, p_group_id, (v_item ->> 'origin_guest_id')::uuid, now() + v_n * interval '1 microsecond')
      returning id into v_id;
      v_n := v_n + 1;
      insert into public.rsvp_split_people (guest_id, split_id, wedding_id)
      select x::uuid, v_id, v_wedding from jsonb_array_elements_text(v_item -> 'guest_ids') x
      on conflict (guest_id) do update set split_id = excluded.split_id;
    end loop;

    -- Who had a place in another group has left it for good: that invitation no longer waits for their link.
    update public.rsvp_splits s set origin_guest_id = null
    where s.wedding_id = v_wedding and s.group_id <> p_group_id and s.removed_at is null
      and s.origin_guest_id = any (v_people);
  end if;

  -- Always written: every call moves the version, so the other partner's older page cannot overwrite this one.
  update public.guest_groups gg set rsvp_mode = p_mode where gg.id = p_group_id returning gg.version into v_version;
  return jsonb_build_object('version', v_version, 'splits', private.rsvp_splits_json(v_wedding, p_group_id));
end;
$$;

-- rsvp_set_name_order(order seen, order wanted) -> { order: [guest id] }. guests/write. The people of ONE
-- invitation, as the caller saw them: if their order is no longer that one, or somebody is gone, `order_changed`.
-- Going back to the natural order forgets the positions. Errors: order_changed, invalid_order.
create function public.rsvp_set_name_order(p_expected uuid[], p_order uuid[])
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_n integer := coalesce(cardinality(p_order), 0);
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_n = 0 or v_n > 1000 or p_expected is null or cardinality(p_expected) <> v_n
     or array_position(p_order, null) is not null
     or (select count(distinct x) from unnest(p_order) x) <> v_n
     or not (p_order @> p_expected and p_expected @> p_order) then
    raise exception 'invalid_order' using errcode = 'P0001';
  end if;
  -- One reorder at a time per wedding: the second one reads what the first one wrote.
  perform pg_advisory_xact_lock(hashtextextended('rsvp_name_order:' || v_wedding::text, 0));
  if p_expected is distinct from array(
       select po.person_id from private.rsvp_people_order(v_wedding) po
       join public.guests g on g.id = po.person_id
       where g.deleted_at is null and g.id = any (p_order) order by po.ord) then
    raise exception 'order_changed' using errcode = 'P0001';
  end if;
  if p_order = array(select po.person_id from private.rsvp_people_order(v_wedding, true) po
                     where po.person_id = any (p_order) order by po.ord) then
    delete from public.rsvp_name_order o where o.guest_id = any (p_order);
  else
    begin
      insert into public.rsvp_name_order (guest_id, wedding_id, position)
      select x.id, v_wedding, x.n from unnest(p_order) with ordinality x (id, n)
      on conflict (guest_id) do update set position = excluded.position;
    exception when foreign_key_violation then
      raise exception 'order_changed' using errcode = 'P0001'; -- deleted for good meanwhile
    end;
  end if;
  return jsonb_build_object('order', to_jsonb(p_order));
end;
$$;

-- rsvp_status (from 20261208200000_sposi_testimoni.sql): the same keys, plus `split_id` in every link, `splits`
-- (see rsvp_splits_json) and `people_order` (the live people of the wedding in the order of the names).
create or replace function public.rsvp_status(p_now timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_now timestamptz := coalesce(p_now, now());
  v_result jsonb;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  with cover as materialized (select c.link_id, c.guest_id from private.rsvp_cover(v_wedding, null, v_now) c)
  select jsonb_build_object(
    'expires_on', private.rsvp_expires_on(v_wedding),
    'links', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'group_id', l.group_id, 'guest_id', l.guest_id, 'split_id', l.split_id,
        'working', exists (select 1 from cover c where c.link_id = l.id),
        'revoked_at', l.revoked_at, 'shared_at', l.shared_at, 'created_at', l.created_at)
        order by l.created_at, l.id)
      from public.rsvp_links l where l.wedding_id = v_wedding), '[]'::jsonb),
    'resend_guest_ids', coalesce((
      select jsonb_agg(x.guest_id order by x.guest_id)
      from (
        select distinct p.guest_id
        from public.rsvp_link_people p
        join public.guests g on g.id = p.guest_id and g.wedding_id = p.wedding_id and g.deleted_at is null
          and g.spouse is null
        where p.wedding_id = v_wedding
          and not exists (select 1 from cover c where c.guest_id = p.guest_id)
      ) x), '[]'::jsonb),
    'responses_until', (select s.responses_until from public.rsvp_settings s where s.wedding_id = v_wedding),
    'deadline_closed', private.rsvp_deadline_closed(v_wedding, v_now),
    'deadline_version', coalesce((select s.deadline_version from public.rsvp_settings s where s.wedding_id = v_wedding), 0),
    'wedding_date', (select sc.date_from from public.decisions d
                     join public.date_scenarios sc on sc.option_id = d.chosen_option_id and sc.wedding_id = d.wedding_id
                     where d.wedding_id = v_wedding and d.key = 'date' and d.status = 'taken'),
    'date_chosen_at', (select d.chosen_at from public.decisions d
                       where d.wedding_id = v_wedding and d.key = 'date' and d.status = 'taken'),
    'date_notice_dismissed_for', (select s.date_notice_dismissed_for from public.rsvp_settings s where s.wedding_id = v_wedding),
    'splits', private.rsvp_splits_json(v_wedding),
    'people_order', coalesce((
      select jsonb_agg(po.person_id order by po.ord) from private.rsvp_people_order(v_wedding) po
      join public.guests g on g.id = po.person_id and g.deleted_at is null), '[]'::jsonb))
  into v_result;
  return v_result;
end;
$$;

-- rsvp_create_links (from 20261208200000_sposi_testimoni.sql): an item may name a split_id instead of a group or a
-- person. An invitation that uses the link of its origin person gets the link on that person, whichever of the two
-- the caller names. The rest is as before: not a recipient, or a link already there = skipped silently.
create or replace function public.rsvp_create_links(p_items jsonb, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_created uuid[] := '{}';
  v_guests uuid[];
  v_splits uuid[];
  v_item jsonb;
  v_id uuid;
  v_hash bytea;
  v_group uuid;
  v_guest uuid;
  v_split uuid;
  v_origin uuid;
  v_new uuid;
  v_ok boolean;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_items) > 1000 then
    raise exception 'too_many_items' using errcode = 'P0001';
  end if;
  -- AC12 defence in depth: a link created after the expiry would be dead on arrival.
  if private.rsvp_is_expired(v_wedding, p_now) then
    raise exception 'link_expired' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(distinct t.guest_id) filter (where t.guest_id is not null), '{}'::uuid[]),
         coalesce(array_agg(distinct t.split_id) filter (where t.split_id is not null), '{}'::uuid[])
  into v_guests, v_splits from private.rsvp_targets(v_wedding) t;
  begin
    for v_item in select e from jsonb_array_elements(p_items) e loop
      if jsonb_typeof(v_item) <> 'object' then
        raise exception 'invalid_items' using errcode = 'P0001';
      end if;
      v_id := (v_item ->> 'link_id')::uuid;
      v_hash := (v_item ->> 'token_hash')::bytea;
      v_group := (v_item ->> 'group_id')::uuid;
      v_guest := (v_item ->> 'guest_id')::uuid;
      v_split := (v_item ->> 'split_id')::uuid;
      if v_id is null or v_hash is null or octet_length(v_hash) <> 32 or num_nonnulls(v_group, v_guest, v_split) <> 1 then
        raise exception 'invalid_items' using errcode = 'P0001';
      end if;
      if v_split is not null then
        select o.id into v_origin from public.rsvp_splits s
        join public.rsvp_split_people op on op.guest_id = s.origin_guest_id and op.split_id = s.id
        join public.guests o on o.id = op.guest_id and o.group_id = s.group_id
        where s.id = v_split and s.wedding_id = v_wedding and s.removed_at is null;
        if found then
          v_guest := v_origin;
          v_split := null;
        end if;
      end if;
      if v_group is not null then
        select exists (
          select 1 from public.guest_groups gg
          where gg.id = v_group and gg.wedding_id = v_wedding and gg.deleted_at is null and gg.rsvp_mode = 'together'
        ) into v_ok;
      elsif v_guest is not null then
        v_ok := v_guest = any (v_guests);
      else
        v_ok := v_split = any (v_splits);
      end if;
      if not v_ok then
        continue;
      end if;
      v_new := null;
      insert into public.rsvp_links (id, wedding_id, group_id, guest_id, split_id, token_hash)
      values (v_id, v_wedding, v_group, v_guest, v_split, v_hash)
      on conflict do nothing
      returning id into v_new;
      if v_new is not null then
        v_created := v_created || v_new;
        -- The origin person had left the group: from now on the invitation has a link of its own, for good.
        if v_split is not null then
          update public.rsvp_splits set origin_guest_id = null where id = v_split and origin_guest_id is not null;
        end if;
      end if;
    end loop;
  exception when data_exception or integrity_constraint_violation then
    raise exception 'invalid_items' using errcode = 'P0001';
  end;
  return jsonb_build_object('created', to_jsonb(v_created));
end;
$$;

-- rsvp_rotate_link (from 20261203100000_rsvp.sql): the new link keeps the target, a split included.
create or replace function public.rsvp_rotate_link(p_link_id uuid, p_new_id uuid, p_new_hash bytea, p_now timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_old public.rsvp_links;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_old from public.rsvp_links l
  where l.id = p_link_id and l.wedding_id = v_wedding for update;
  if not found or v_old.revoked_at is not null then
    raise exception 'link_not_found' using errcode = 'P0001';
  end if;
  if private.rsvp_is_expired(v_wedding, p_now) then
    raise exception 'link_expired' using errcode = 'P0001';
  end if;
  if p_new_id is null or p_new_hash is null or octet_length(p_new_hash) <> 32 then
    raise exception 'invalid_link' using errcode = 'P0001';
  end if;
  begin
    update public.rsvp_links set revoked_at = now(), revoked_by = auth.uid() where id = v_old.id;
    insert into public.rsvp_links (id, wedding_id, group_id, guest_id, split_id, token_hash)
    values (p_new_id, v_wedding, v_old.group_id, v_old.guest_id, v_old.split_id, p_new_hash);
  exception when data_exception or integrity_constraint_violation then
    raise exception 'invalid_link' using errcode = 'P0001';
  end;
  return jsonb_build_object('link_id', p_new_id);
end;
$$;

-- create_guest_family (from 20261210100000_party_only.sql): the people get a created_at one microsecond apart, in
-- the order they were written (before, one transaction = one time = random order).
create or replace function public.create_guest_family(p_name text, p_side text, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
  v_group uuid;
  v_ids uuid[] := '{}';
  v_row jsonb;
  v_id uuid;
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'invalid_row' using errcode = 'P0001';
  end if;
  -- A family, not an import: a per-call bound (REV-7). NOT a limit on the total number of guests.
  if jsonb_array_length(p_rows) > 100 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  begin
    insert into public.guest_groups (wedding_id, name) values (v_wedding, p_name) returning id into v_group;
    for v_row in select e.value from jsonb_array_elements(p_rows) with ordinality e (value, n) order by e.n loop
      if jsonb_typeof(v_row) <> 'object' then
        raise exception 'invalid_row' using errcode = 'P0001';
      end if;
      -- party_only: absent or null = false; anything but a JSON boolean is an invalid row
      if jsonb_typeof(v_row -> 'party_only') not in ('boolean', 'null') then
        raise exception 'invalid_row' using errcode = 'P0001';
      end if;
      insert into public.guests (wedding_id, first_name, last_name, category, side, phone, email, notes, group_id, party_only, created_at)
      values (
        v_wedding,
        v_row ->> 'first_name',
        v_row ->> 'last_name',
        coalesce(v_row ->> 'category', 'adult'),
        p_side,
        v_row ->> 'phone',
        v_row ->> 'email',
        v_row ->> 'notes',
        v_group,
        coalesce((v_row ->> 'party_only')::boolean, false),
        now() + cardinality(v_ids) * interval '1 microsecond'
      )
      returning id into v_id;
      v_ids := v_ids || v_id;
    end loop;
  -- every row-level data or integrity failure becomes invalid_row (REV-55 of code-11)
  exception when data_exception or integrity_constraint_violation then
    raise exception 'invalid_row' using errcode = 'P0001';
  end;
  return jsonb_build_object('group_id', v_group, 'guest_ids', to_jsonb(v_ids));
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Gifts: the choice belongs to the target of the link, an invitation included (from 20261219100000)
-- ---------------------------------------------------------------------------------------------

drop function private.rsvp_link_target(uuid);
create function private.rsvp_link_target(p_link uuid)
returns table (group_id uuid, guest_id uuid, split_id uuid)
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select l.group_id, l.guest_id, l.split_id from public.rsvp_links l where l.id = p_link;
$$;

drop function private.gift_live_choices(uuid, uuid, uuid);
create function private.gift_live_choices(p_wedding uuid, p_group uuid, p_guest uuid, p_split uuid)
returns integer
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select count(*)::integer
  from public.gift_reservations r
  join public.gift_items i on i.id = r.item_id and i.wedding_id = r.wedding_id
  where r.wedding_id = p_wedding and r.kind = 'item' and i.deleted_at is null
    and (r.group_id = p_group or r.guest_id = p_guest or r.split_id = p_split);
$$;

create or replace function private.rsvp_gifts_json(p_link uuid, p_wedding uuid)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
declare
  v_group uuid;
  v_guest uuid;
  v_split uuid;
  v_items jsonb;
  v_n integer;
begin
  if not coalesce((select s.visible from public.gift_settings s where s.wedding_id = p_wedding), true) then
    return null;
  end if;
  select t.group_id, t.guest_id, t.split_id into v_group, v_guest, v_split from private.rsvp_link_target(p_link) t;

  select jsonb_agg(jsonb_build_object(
      'id', i.id, 'kind', i.kind, 'name', i.name, 'url', i.url,
      'price_cents', case when i.kind = 'item' then i.amount_cents end,
      'state', case
        when i.kind = 'item' then
          case when m.mine then 'mine'
               when private.gift_item_taken(i.id) then 'taken'
               else 'available' end
        else case when m.mine then 'joined' else 'open' end
      end) order by i.created_at, i.id)
  into v_items
  from public.gift_items i
  cross join lateral (
    select exists (select 1 from public.gift_reservations r
                   where r.item_id = i.id
                     and (r.group_id = v_group or r.guest_id = v_guest or r.split_id = v_split)) as mine) m
  where i.wedding_id = p_wedding and i.deleted_at is null;
  if v_items is null then
    return null;
  end if;

  v_n := private.gift_live_choices(p_wedding, v_group, v_guest, v_split);
  return jsonb_build_object('limit_reached', v_n >= private.gift_limit(), 'items', v_items);
end;
$$;

create or replace function public.rsvp_gift_choose(p_token_hash bytea, p_ip_key bytea, p_item_id uuid, p_op text,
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
  select t.group_id, t.guest_id, t.split_id into v_target from private.rsvp_link_target(v_link.link_id) t;
  perform pg_advisory_xact_lock(hashtextextended(
    'gift_target:' || coalesce(v_target.group_id, v_target.guest_id, v_target.split_id)::text, 0));
  select i.id, i.kind, i.promised, i.deleted_at into v_item
  from public.gift_items i where i.id = p_item_id and i.wedding_id = v_link.wedding_id for update;

  if not found or v_item.deleted_at is not null or v_item.kind <> p_kind then
    v_outcome := 'gone';
  elsif p_op = 'cancel' then
    delete from public.gift_reservations r
    where r.item_id = v_item.id
      and (r.group_id = v_target.group_id or r.guest_id = v_target.guest_id or r.split_id = v_target.split_id);
    get diagnostics v_n = row_count;
    v_outcome := case when v_item.kind = 'item' then case when v_n > 0 then 'cancelled' else 'already_free' end
                      else case when v_n > 0 then 'left' else 'already_left' end end;
  elsif exists (select 1 from public.gift_reservations r
                where r.item_id = v_item.id
                  and (r.group_id = v_target.group_id or r.guest_id = v_target.guest_id or r.split_id = v_target.split_id)) then
    v_outcome := case when v_item.kind = 'item' then 'already_mine' else 'already_joined' end;
  elsif v_item.kind = 'item' and private.gift_item_taken(v_item.id) then
    v_outcome := 'taken';
  elsif v_item.kind = 'item'
        and private.gift_live_choices(v_link.wedding_id, v_target.group_id, v_target.guest_id, v_target.split_id)
            >= private.gift_limit() then
    v_outcome := 'limit';
  else
    begin
      insert into public.gift_reservations (wedding_id, item_id, kind, group_id, guest_id, split_id)
      values (v_link.wedding_id, v_item.id, v_item.kind, v_target.group_id, v_target.guest_id, v_target.split_id);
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

-- gift_reservations_list: + `split_id`. The label of an invitation is the names of its people, also when the choice
-- hangs from the person it was born around (their link is the one the invitation uses).
drop function public.gift_reservations_list();
create function public.gift_reservations_list()
returns table (id uuid, item_id uuid, kind text, group_id uuid, guest_id uuid, created_at timestamptz,
               label text, active boolean, split_id uuid)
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
         when r.split_id is not null then private.rsvp_split_label(v_wedding, r.split_id)
         else coalesce(
           (select private.rsvp_names(v_wedding, array_agg(t.person_id))
            from private.rsvp_targets(v_wedding) t where t.guest_id = r.guest_id),
           private.rsvp_names(v_wedding, array[r.guest_id])) end,
    case when not v_guests then null
         else exists (select 1 from public.rsvp_links l join cover c on c.link_id = l.id
                      where l.wedding_id = r.wedding_id
                        and (l.group_id = r.group_id or l.guest_id = r.guest_id or l.split_id = r.split_id)) end,
    r.split_id
  from public.gift_reservations r
  where r.wedding_id = v_wedding
  order by r.created_at, r.id;
end;
$$;

-- gift_reservation_remove: + `split_id` in the answer (what the restore needs).
create or replace function public.gift_reservation_remove(p_id uuid)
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
    'group_id', v_row.group_id, 'guest_id', v_row.guest_id, 'split_id', v_row.split_id);
end;
$$;

-- gift_reservation_restore: + optional p_split_id. One function, not an overload: the call of today (three named
-- arguments) finds this one.
drop function public.gift_reservation_restore(uuid, uuid, uuid);
create function public.gift_reservation_restore(p_item_id uuid, p_group_id uuid, p_guest_id uuid, p_split_id uuid default null)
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
  if num_nonnulls(p_group_id, p_guest_id, p_split_id) <> 1 then
    raise exception 'invalid_target' using errcode = 'P0001';
  end if;
  select i.id, i.kind, i.promised, i.deleted_at into v_item
  from public.gift_items i where i.id = p_item_id and i.wedding_id = v_wedding for update;
  if not found or v_item.deleted_at is not null then
    raise exception 'item_deleted' using errcode = 'P0001';
  end if;
  select r.id into v_id from public.gift_reservations r
  where r.item_id = v_item.id and (r.group_id = p_group_id or r.guest_id = p_guest_id or r.split_id = p_split_id);
  if found then
    return jsonb_build_object('id', v_id);
  end if;
  if v_item.kind = 'item' and private.gift_item_taken(v_item.id) then
    raise exception 'item_taken' using errcode = 'P0001';
  end if;
  begin
    insert into public.gift_reservations (wedding_id, item_id, kind, group_id, guest_id, split_id, created_by)
    values (v_wedding, v_item.id, v_item.kind, p_group_id, p_guest_id, p_split_id, auth.uid())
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
-- EXECUTE: revoke from everybody first, then grant explicitly (create or replace keeps the old grants).
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.rsvp_links_guard_target(),
  private.rsvp_targets(uuid),
  private.rsvp_people_order(uuid, boolean),
  private.rsvp_splits_json(uuid, uuid),
  private.rsvp_names(uuid, uuid[]),
  private.rsvp_split_label(uuid, uuid),
  private.rsvp_origin_free(uuid, uuid),
  private.gift_choices_to_split(uuid, uuid),
  private.guests_rsvp_delete(),
  private.rsvp_link_target(uuid),
  private.gift_live_choices(uuid, uuid, uuid, uuid),
  public.rsvp_set_split(uuid, integer, text, jsonb),
  public.rsvp_set_name_order(uuid[], uuid[])
from public, anon, authenticated, service_role;

-- Same privileges as the two functions they replace.
revoke all on function
  public.gift_reservations_list(),
  public.gift_reservation_restore(uuid, uuid, uuid, uuid)
from public, anon, authenticated;

grant execute on function
  public.rsvp_set_split(uuid, integer, text, jsonb),
  public.rsvp_set_name_order(uuid[], uuid[]),
  public.gift_reservations_list(),
  public.gift_reservation_restore(uuid, uuid, uuid, uuid)
to authenticated;
