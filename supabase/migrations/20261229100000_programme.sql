-- FEAT-2026-037 / T1 (R-22) - The programme of the day for the guests. ADDITIVE ONLY: two new tables and their
-- functions; no existing table, function or row is touched.
--
-- Rules (read before touching):
--   * programme_moments: written directly by the couple under RLS, area `guests` (column grants, soft delete only).
--     The texts are one line (`note` may break lines), trimmed, without control or direction characters.
--   * programme_moments_guard (BEFORE INSERT OR UPDATE OF deleted_at, DEFINER, only raises): guests/write else
--     42501, then at most 40 LIVE moments per wedding under an advisory lock, also on restore (too_many_moments).
--   * The texts may contain names (BR11): they are never copied into audit_log.
--   * programme_settings: no row = HIDDEN from the guests. Select only; written by programme_set_visible.
--   * rsvp_programme (secret key only) is the one public read. The filter by audience is HERE, never in the
--     browser: who comes only to the party must not receive the rest, nor any sign that there is a rest (AC7).
--   * No table grant to service_role.

create table public.programme_moments (
  id uuid primary key default gen_random_uuid(),
  wedding_id uuid not null references public.weddings (id),
  starts_at time not null check (starts_at < '24:00' and extract(second from starts_at) = 0),
  title text not null check (
    char_length(btrim(title)) between 1 and 80 and char_length(title) <= 80
    and title !~ '[\u0001-\u001F\u007F-\u009F\u061C\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069]'),
  -- all = everybody, wedding = only who is invited to everything, party = only who is invited to the party only
  audience text not null default 'wedding' check (audience in ('all', 'wedding', 'party')),
  -- null = the location of the wedding, which the guests already read at the top of their page
  place text check (
    char_length(btrim(place)) between 1 and 120 and char_length(place) <= 120
    and place !~ '[\u0001-\u001F\u007F-\u009F\u061C\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069]'),
  note text check (
    char_length(btrim(note, E' \n')) between 1 and 300 and char_length(note) <= 300
    and note !~ '[\u0001-\u0009\u000B-\u001F\u007F-\u009F\u061C\u200E\u200F\u2028\u2029\u202A-\u202E\u2066-\u2069]'),
  deleted_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index programme_moments_wedding_idx on public.programme_moments (wedding_id) where deleted_at is null;

create table public.programme_settings (
  wedding_id uuid primary key references public.weddings (id),
  visible boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- ---------------------------------------------------------------------------------------------
-- Guard (DEFINER so it counts past RLS; it only raises)
-- ---------------------------------------------------------------------------------------------

create function private.programme_moments_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_live integer;
begin
  -- Before RLS WITH CHECK: the same 42501, before any row is counted. No auth.uid() = the service role, trusted.
  if (select auth.uid()) is not null and not public.has_permission(new.wedding_id, 'guests', 'write') then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  -- The limit, when a row becomes live (insert or restore). Held to the end of the transaction.
  if new.deleted_at is null and (tg_op = 'INSERT' or old.deleted_at is not null) then
    perform pg_advisory_xact_lock(hashtextextended('programme_moments:' || new.wedding_id::text, 0));
    select count(*) into v_live from public.programme_moments m
    where m.wedding_id = new.wedding_id and m.deleted_at is null and m.id <> new.id;
    if v_live >= 40 then
      raise exception 'too_many_moments' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------------------------

create trigger programme_moments_set_audit_cols before insert on public.programme_moments
  for each row execute function private.set_audit_cols();
create trigger programme_moments_bump_version before update on public.programme_moments
  for each row execute function private.bump_version();
create trigger programme_moments_row_guard before update on public.programme_moments
  for each row execute function private.guard_row();
create trigger programme_moments_guard before insert or update of deleted_at on public.programme_moments
  for each row execute function private.programme_moments_guard();
create trigger programme_moments_audit after insert or update or delete on public.programme_moments
  for each row execute function private.audit_row('title', 'place', 'note');

create trigger programme_settings_set_audit_cols before insert on public.programme_settings
  for each row execute function private.set_audit_cols();
create trigger programme_settings_bump_version before update on public.programme_settings
  for each row execute function private.bump_version();
create trigger programme_settings_guard before update on public.programme_settings
  for each row execute function private.guard_row();
create trigger programme_settings_audit after insert or update or delete on public.programme_settings
  for each row execute function private.audit_row();

-- ---------------------------------------------------------------------------------------------
-- RLS and grants (no delete policy, no delete grant, nothing for anon)
-- ---------------------------------------------------------------------------------------------

alter table public.programme_moments enable row level security;
alter table public.programme_settings enable row level security;

create policy programme_moments_select on public.programme_moments for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));
create policy programme_moments_insert on public.programme_moments for insert to authenticated
  with check (public.has_permission(wedding_id, 'guests', 'write'));
create policy programme_moments_update on public.programme_moments for update to authenticated
  using (public.has_permission(wedding_id, 'guests', 'write'))
  with check (public.has_permission(wedding_id, 'guests', 'write'));
create policy programme_settings_select on public.programme_settings for select to authenticated
  using (public.has_permission(wedding_id, 'guests', 'read'));

revoke all on public.programme_moments from public, anon, authenticated, service_role;
grant select on public.programme_moments to authenticated;
grant insert (wedding_id, starts_at, title, audience, place, note) on public.programme_moments to authenticated;
grant update (starts_at, title, audience, place, note, deleted_at) on public.programme_moments to authenticated;

revoke all on public.programme_settings from public, anon, authenticated, service_role;
grant select on public.programme_settings to authenticated;

-- ---------------------------------------------------------------------------------------------
-- programme_set_visible(visible) -> { visible }. guests/write. An explicit value: idempotent.
-- ---------------------------------------------------------------------------------------------

create function public.programme_set_visible(p_visible boolean)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_wedding uuid := private.current_wedding_id();
begin
  if auth.uid() is null or v_wedding is null or not public.has_permission(v_wedding, 'guests', 'write') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_visible is null then
    raise exception 'invalid_value' using errcode = 'P0001';
  end if;
  insert into public.programme_settings as s (wedding_id, visible) values (v_wedding, p_visible)
  on conflict (wedding_id) do update set visible = excluded.visible
  where s.visible is distinct from excluded.visible;
  return jsonb_build_object('visible', p_visible);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The programme of one link: null (hidden, nobody covered has a yes, or no moment for them), else
-- { moments: [{ starts, title, place, note, for }] } and NOTHING else.
--   everything = a covered person with yes invited to everything; party = one with yes invited to the party only.
--   `for` says for whom a moment is, only when the link COVERS both kinds of guests, whatever they answered, and
--   the moment is not for all (BR2): who comes only to the party must not take the ceremony as theirs.
--   Order: the small hours (before 06:00) come last.
-- ---------------------------------------------------------------------------------------------

create function private.rsvp_programme_json(p_link uuid, p_wedding uuid, p_now timestamptz)
returns jsonb
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  with who as (
    select coalesce(bool_or(not g.party_only) filter (where r.status = 'yes'), false) as everything,
           coalesce(bool_or(g.party_only) filter (where r.status = 'yes'), false) as party,
           coalesce(bool_or(g.party_only) and bool_or(not g.party_only), false) as both_kinds
    from private.rsvp_cover(p_wedding, p_link, p_now) c
    join public.guests g on g.id = c.guest_id and g.wedding_id = p_wedding
    left join public.rsvp_responses r on r.id = g.id and r.wedding_id = g.wedding_id
  ),
  shown as (
    select jsonb_agg(jsonb_build_object(
        'starts', to_char(m.starts_at, 'HH24:MI'), 'title', m.title, 'place', m.place, 'note', m.note,
        'for', case when w.both_kinds and m.audience <> 'all' then m.audience end)
      order by (m.starts_at < '06:00'), m.starts_at, m.created_at, m.id) as moments
    from who w
    join public.programme_settings s on s.wedding_id = p_wedding and s.visible
    join public.programme_moments m on m.wedding_id = p_wedding and m.deleted_at is null
      and ((m.audience = 'all' and (w.everything or w.party))
        or (m.audience = 'wedding' and w.everything)
        or (m.audience = 'party' and w.party))
  )
  select case when x.moments is not null then jsonb_build_object('moments', x.moments) end from shown x;
$$;

-- rsvp_programme(token_hash, now) -> { ok:false } | { ok:true, programme }
-- No hit on the attempts' limits: the server calls it only after rsvp_page or rsvp_submit, which count,
-- answered for the same link.
create function public.rsvp_programme(p_token_hash bytea, p_now timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_link record;
begin
  select * into v_link from private.rsvp_resolve(p_token_hash, p_now);
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true,
    'programme', private.rsvp_programme_json(v_link.link_id, v_link.wedding_id, p_now));
end;
$$;

revoke all on function private.programme_moments_guard() from public, anon, authenticated, service_role;
revoke all on function public.programme_set_visible(boolean) from public, anon, authenticated, service_role;
revoke all on function private.rsvp_programme_json(uuid, uuid, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.rsvp_programme(bytea, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.programme_set_visible(boolean) to authenticated;
grant execute on function public.rsvp_programme(bytea, timestamptz) to service_role;

notify pgrst, 'reload schema';
