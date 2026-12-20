# FEAT-2026-019 — code review, round 1

Verdict: approved (0 blocking, 0 should, 3 notes)
Scope reviewed: `3d7f85a..HEAD` (b0d936a T1, bb69959 T2): migration, `database.types.ts`, 4 pgTAP files, `old-client.contract.test.ts`, `home.time.spec.ts`. Docs (T3) not yet in the diff, so not reviewed.

Checks done (all OK)
- `touch_state`: diffed against `core.sql:1155-1191`. Signature `(p_kind text) returns jsonb`, plpgsql, `security definer`, `search_path = pg_catalog, pg_temp`, declare block and permission guard are identical. Only the `elsif 'export'` branch and the `last_export_at` key are gone. `'seen'` and the default ('welcome') branches are byte-identical. It is defined only in `core.sql`, so `create or replace` keeps owner and ACL, and no new grant is needed (private schema).
- Triggers: same names, `before update`, `for each row`, no `when` or `of` list, same function. Names are unchanged, so firing order against `guests_a_spouse`, `guests_bump_version`, `guests_soft_delete` and `guests_guard_refs` is unchanged (Postgres orders by name). Without arguments, `guard_row` (`core.sql:84`) still guards `id`, `wedding_id`, `created_at`, `created_by` (`coalesce(tg_argv, '{}')`).
- Drops: no `cascade` and no `if exists`. Order is function, triggers, indexes, columns, so every intermediate state works with R-18 code. The 3 columns and 2 indexes are the only ones in `migrations/` (grep). No view and no publication names them. Column grants (`guests.sql:243-248`) never listed them, so no grant is widened or lost.
- Function bodies that still name `import_batch_id` in old migrations (`party_only`, `gift_reservations`, `rsvp`, `guests_import`) are all `import_guests` / `undo_guest_import`, dropped by `20261220200000`. The catalog check (0 bodies) holds.
- Header: states D1, second exception, no cascade, B1, rollback limits (data cannot return but was empty; code rollback only to R-18 or later). Matches the plan.
- pgTAP counts re-added: `guests_model` 154 -> 167 (+3 net for the 4 guard cases replacing 1; +5 hasnt; +5 catalog/trigger checks = +13), `core_login` 30 -> 32 (+2 key checks), `guests_rls` 72 -> 71 (-1). All match.
- No assertion weakened beyond the columns: `import_batch_id` immutability is replaced by 4 `immutable_column` cases (created_by, wedding_id, on guests and guest_groups). The `guests_rls` immutability of `wedding_id` is kept. The allowlists, the audit-keys check and the 1200-row marker (`last_name = 'Scala1200'`) only lose the column. `core_login` "not directly writable" keeps its intent (42501) on another column.
- Failing-first: before the migration the 5 `hasnt_*`, the function-body count (1: `touch_state`), the trigger-arg count (2), `tgnargs = 0` (1,1) and the key checks (4 keys) are red. So they are meaningful.
- Contract test AC6: `STATE_COLUMNS` equals `home/data.ts:85`. The block checks the 3 exact keys of both RPCs, the state `select`, and edit, delete, restore of a guest and of a group. The AC9 block is removed as planned. No unused imports left (`randomUUID`, `makeTable`, `newLink`, `submitRpc` are still used). The `state()` helper counts rows instead of reading the dropped column.
- Release window: `rg import_batch|last_export_at` on `src`, `e2e`, `tests`, `supabase/tests`, `scripts` leaves only the new negative checks and one comment in `core_login.test.sql:82`. R-18 code and the new code never touch the columns. Security: no policy, grant, or definer attribute changed; nothing widened.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | note | `guests_model.test.sql:353-358` | The view and policy checks are 0 before and after (nothing names the columns), so they can never fail-first. They are guards for the future, not proof for this change. | Honest reading of "failing-first" in the QA report. | No change. In the T4 report, list them as regression guards, not red-then-green. | | |
| REV-2 | note | `old-client.contract.test.ts:966` | `STATE_COLUMNS` is a literal copy of `home/data.ts:85` (not exported). If R-16 or later adds a column to the Home query, the contract keeps testing the old list. | Drift between "the client in production" and its replica. | Acceptable as is (it is the frozen R-18 contract). Optional comment saying it mirrors R-18. | | |
| REV-3 | note | `.claude/worktrees/funny-kare-61b6e8/` (untracked) | An old worktree still holds the pre-drop sources and tests. A bare `rg` or test glob from the repo root matches them. | False positives for the AC5 `rg` in T4; stray tests if a runner globs from root. | Run the AC5 `rg` on the named folders only (as in the plan). Keep `.claude/` uncommitted. | | |

## AC coverage
AC1 OK (hasnt_column x3, hasnt_index x2, catalog checks) · AC2 OK (4 `immutable_column` cases, `tgnargs = 0`, existing grant/RLS cases kept) · AC3 OK (`core_login` exact keys, contract test; Home e2e/unit untouched) · AC4 not testable in the diff (prod check before merge, per Release plan) · AC5 code, tests, e2e OK (`docs/` is T3, still names the columns) · AC6 OK (contract block; `src` grep clean).

## Questions for the developer
None. Reminder for the release: B1 read-only counts right before the merge; run `npm run test:integration` locally (lesson R-17).
