# FEAT-2026-034 — code review (security), round 1

Verdict: **approved** (0 blocking, 0 should, 4 minor)
Scope reviewed: 29b0ce56, dda2e9a3, 680b2cb5, 3b3199f6; in d9d32a49 only `updateItemSupplier` and its action. Tests not run.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | minor | `supabase/migrations/20261227100000_suppliers.sql:151` | `save_supplier` locks the supplier `for update`, then the item (`:196`). Partner B, at the same instant, gives that unlinked item to the same supplier (`updateItemSupplier`): B holds the item and its FK check wants `for key share` on the supplier; A holds the supplier and waits for the item. | Deadlock: one of the two gets 40P01, shown as the generic error. Nothing is corrupted; the window is tiny. From lock rules, not reproduced. | Use `for no key update` here: it still serialises two saves and a delete, and lets the FK check pass. Leave `delete_supplier` as is. | fixed, `for no key update` | ✅ |
| REV-2 | minor | `supabase/migrations/20261227100000_suppliers.sql:242` | `delete_supplier` (DEFINER, no RLS) locks the row before asking any permission: a signed-in user of another wedding who knows the uuid takes a short row lock, or waits on one, before getting `supplier_gone`. | A definer function should not touch a row the caller cannot see. No data leaks and ids are random. | `where s.id = p_id and public.has_permission(s.wedding_id, 'budget', 'read') for update`; keep the two errors as they are. | fixed, permission in the `where` | ✅ |
| REV-3 | minor | `src/features/budget/data.ts:564-576` | `updateItemSupplier` does not look at `deleted_at`. Anna deletes "Torta"; Bruno picks a supplier for it: conflict, and "save anyway" (or a sheet with the current version) writes onto the deleted item and says saved. `save_supplier` refuses the same case (`item_changed`). | A success that changes nothing visible; the two write paths disagree. | When the current row is deleted, answer "Questa voce non c'è più" (put `deleted_at` in the check, not in the dialog), with one integration case. | fixed, `not_found`, with an integration case | ✅ |
| REV-4 | minor (outside these commits) | `src/features/suppliers/ContactButtons.tsx:22` (working tree) | `mailto:${email}` is not encoded, and the email rule (app and DB) accepts `ordini?bcc=altri@example.test`: the link then carries a hidden copy. | Output encoding: an address pasted from a supplier's page can change the message the couple sends. | Encode the address (`encodeURIComponent`, `@` kept), or refuse `?&#%` in the supplier's email schema. Check in the T6 review. | fixed in 140e8a69, with a test | ✅ |

## Checked, no finding
- RLS and grants (also read on the local database): `anon` nothing; `authenticated` no delete, no `id`/`version` writes; `service_role` only `id, wedding_id, name`; EXECUTE only to `authenticated`; `search_path` set on all four functions.
- Cross-wedding: composite FK; every id in the three RPCs is filtered by wedding; missing and unreadable look the same.
- All-or-nothing and mass assignment: only named jsonb keys are read; one transaction; repeats stopped by `request_key` or version.
- "Annulla" payload: re-validated by the action, inserts named columns in the caller's wedding, relinks only free items.
- `on delete set null`: the item triggers allow it on deleted and cancelled items (pgTAP expects all four linked items).
- Personal data: excluded from `audit_log`; suppliers not in `AUDIT_TABLES`; logs carry codes only; the email gets the name only; committed pages read id and name, not contacts.
- Sites: `javascript:`, `data:`, credentials and dotless hosts refused; the DB allows only http(s).
- Money: deposit and balance within the price in form and schema; previsto and description decided by the server.
- No table yet: reads answer `off`, Home and the job go on without names; the job's new `status` column has a table-level grant.

## AC coverage (server side only)
AC3, AC5, AC7, AC10, AC11, AC12, BR2, BR5, BR7, BR8: code present, with pgTAP, integration or unit tests (read, not run). Screens are not part of this round.

## Questions for the developer
None.
