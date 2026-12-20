-- FEAT-2026-019: drop the leftover export/import columns that FEAT-2026-018 (R-18) kept on purpose (its D4).
--
-- SECOND ONE-TIME EXCEPTION to the "additive migrations only" rule (migrate.yml; the first was R-18's
-- 20261220200000_drop_export_import.sql). Decision D1: the app no longer exports or imports, and no code reads or
-- writes these columns, so they are dead weight in the schema, the types and the tests.
-- DROPS 3 columns: guests.import_batch_id, guest_groups.import_batch_id, user_wedding_state.last_export_at,
-- plus their 2 partial indexes. Also removed: the unreachable 'export' branch of private.touch_state (and the
-- last_export_at key it returned) and the 'import_batch_id' argument of the 2 guard_row triggers.
--
-- Order keeps every intermediate state compatible with the R-18 code: function and triggers first, then indexes,
-- then columns. Triggers are re-created with the SAME names, so their execution order does not change; without the
-- argument they still guard id, wedding_id, created_at, created_by.
-- No `cascade`, no `if exists` (P1): a hidden dependency or a different schema makes the migration FAIL instead of
-- silently dropping something else.
-- B1: every value is empty in production (checked read-only right before the merge); nothing to migrate.
-- Rollback: the data cannot come back, but it was all empty. A new migration can re-add the columns (nullable uuid /
-- timestamptz), the indexes, the trigger argument and the 'export' branch. Code rollback only to an R-18 or later
-- deploy: pre-R-18 code reads last_export_at.

-- 1. touch_state without the 'export' branch and the last_export_at key (same signature and attributes;
--    create or replace keeps owner and privileges). 'seen' -> visit, anything else -> welcome dismissed, as today.
create or replace function private.touch_state(p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_wedding uuid := private.current_wedding_id();
  v_row public.user_wedding_state%rowtype;
begin
  if v_uid is null or v_wedding is null or not public.has_permission(v_wedding, 'wedding', 'read') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.user_wedding_state (user_id, wedding_id) values (v_uid, v_wedding)
  on conflict (user_id, wedding_id) do nothing;

  if p_kind = 'seen' then
    update public.user_wedding_state
    set previous_seen_at = last_seen_at, last_seen_at = now()
    where user_id = v_uid and wedding_id = v_wedding returning * into v_row;
  else
    update public.user_wedding_state set welcome_dismissed_at = coalesce(welcome_dismissed_at, now())
    where user_id = v_uid and wedding_id = v_wedding returning * into v_row;
  end if;

  return jsonb_build_object(
    'last_seen_at', v_row.last_seen_at,
    'previous_seen_at', v_row.previous_seen_at,
    'welcome_dismissed_at', v_row.welcome_dismissed_at
  );
end;
$$;

-- 2. Guard triggers without the dead argument (same names, same timing).
drop trigger guests_guard on public.guests;
create trigger guests_guard before update on public.guests
  for each row execute function private.guard_row();
drop trigger guest_groups_guard on public.guest_groups;
create trigger guest_groups_guard before update on public.guest_groups
  for each row execute function private.guard_row();

-- 3. Partial indexes, then the columns.
drop index public.guests_import_batch_idx;
drop index public.guest_groups_import_batch_idx;
alter table public.guests drop column import_batch_id;
alter table public.guest_groups drop column import_batch_id;
alter table public.user_wedding_state drop column last_export_at;
