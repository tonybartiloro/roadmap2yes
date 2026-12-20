-- FEAT-2026-018 (R-18): remove the guest import, its undo and the export stamp.
--
-- ONE-TIME EXCEPTION to the "additive migrations only" rule (migrate.yml): this migration DROPS 3 functions.
-- Why: the app no longer exports or imports (B5, D4). Leaving them would keep 3 dead SECURITY DEFINER functions,
-- one of which (undo_guest_import) hard-deletes guests, the only function allowed to do so.
--
-- No `cascade`: a hidden dependency makes the migration FAIL instead of silently dropping something else.
-- No data is touched. Kept on purpose (D4): the columns guests.import_batch_id, guest_groups.import_batch_id and
-- user_wedding_state.last_export_at, the 2 partial indexes, the guard_row('import_batch_id') triggers and the
-- 'export' branch of private.touch_state (now unreachable).
-- Rollback: a new migration re-creating the 3 functions from their last definitions (party_only.sql,
-- gift_reservations.sql, core.sql) with their grants (guests_import.sql, core.sql).
drop function if exists public.import_guests(jsonb);
drop function if exists public.undo_guest_import(uuid);
drop function if exists public.record_export();
