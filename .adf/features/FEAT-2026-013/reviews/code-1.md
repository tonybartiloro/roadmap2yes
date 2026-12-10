# FEAT-2026-013 — code review, rounds 1-2

Verdict (round 2): approved (step A)
Scope reviewed: round 1 `git diff c7e7843..d6708f5`; round 2 `git diff d6708f5..2a7ec31` (src, supabase, tests; QA specs excluded). Not run: suites (the coordinator runs `adf verify`).

Security summary (round 1, unchanged): the migration is sound. `other_costs_guard` is DEFINER with `search_path = pg_catalog, pg_temp`, the permission check comes first (42501 before any read), the advisory lock comes before the count (insert and restore), the category is read `for share`, and only `deleted_at` passes in a deleted category (P8). RLS is split by area `budget` read/write; grants are column-level with no delete and nothing for `anon`; function EXECUTE revoked; audit logs the name as approved in P7. Round 2 touched no SQL.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | blocking | `reads.ts` summary, `grand-total.ts`, `CostsLink.tsx` | The card printed "€ 0" at first use (no costs, no location, or only optional costs). | AC1 "Da inserire", AC10/D8 never "€ 0". | `to_enter` state, `totalCents: null`, card "Da inserire", tests. | Fixed T2 0e1dcbe, T3 83e7a30, T5 1f53992, T4 2a7ec31. Verified: `grandTotal` returns `to_enter` with `total: null`; integration test covers no costs and only-optional; card test uses `to_enter`; page `GrandTotal` follows the state. | ✅ |
| REV-2 | should | `CostsLink.tsx` | Any null total said "Da inserire", also with costs present. | The reason for a withheld total (D8) was hidden. | Short reason from `state`. | Fixed T5. Verified: `SHORT_REASON` map, accessible name follows, new test ("Incompleta", "Numero non disponibile", "Location non disponibile"). | ✅ |
| REV-3 | should | `total.ts`, `grand-total.ts` | A counted per-person cost with nobody added 0 silently ("€ 0" or a partial total). | Same rule as the location's `hasTotal`; D8. | Flag and withhold. | Fixed T2. Verified: `perPersonNoPeople`/`hasCounted`, state `no_people` before the total, also in `perCandidate` (group `incomplete`), unit tests for none and chosen location. | ✅ |
| REV-4 | should | `scelte/[key]/page.tsx` | The Scelte link ran the whole costs load and any error hid it. | Cost and the "only table missing = old schema" rule. | Cheap probe. | Fixed T3/T5. Verified: `probeCostsReady` head select, false only for PGRST205/42P01, else throws; page uses it with `.catch(() => false)` for location decisions only (an error hides the link, never breaks the page); test added. | ✅ |
| REV-5 | note | `GrandTotal.tsx`, `text.ts` | No-location top figure unlabelled. | A reader could take it as the full total. | Label. | Fixed T2/T4: "Altri costi € X (senza la location)", unit test. | ✅ |
| REV-6 | note | `budget/data.ts` | `loadCostCounts` swallowed every error. | Quiet failure. | Silent only for table missing. | Fixed T5: other errors are logged with `console.error` (error object only, no personal data) and give no counts. | ✅ |
| REV-7 | note | `data.ts:147` | False "soft-delete trigger" comment. | Misleading. | Fix comment. | Fixed T3. | ✅ |
| REV-8 | note | `actions.ts`, actions test | `revalidatePath("/")` out of scope. | Scope. | Drop; assert `/budget/[id]`. | Fixed T3: removed, test asserts the three planned paths. | ✅ |
| REV-9 | note | `text.ts`, dialog | `costConflictText` dead code; AC13 text. | Dead code. | Remove; QA confirms per-field text. | Removed T2. The per-field dialog text stays for QA to confirm against AC13. | ✅ (AC13 wording: QA) |
| REV-10 | note | `OtherCostSheet.tsx`, `sheet-form.ts` | Hint stayed after choosing; error text differed from BR5. | Copy. | Hint only while empty; "Scegli una nuova categoria". | Fixed T4, test added; the field error is cleared on choice. | ✅ |
| REV-11 | note | `export/data.ts` | 42501 treated as "table missing"; `kind` coerced. | The export is the only backup. | `NOT_MIGRATED_CODES` only; no coercion. | Fixed T6 c50bf03, test for 42501 and XX000 failing. | ✅ |

New findings in round 2: none blocking. One cosmetic remark, no action required: with no location chosen the Budget card shows the costs-only figure without the "senza la location" label that the page now has; acceptable for a one-line card whose name is "Costi stimati".

## AC coverage (step A)
AC1 ✅ · AC2 ✅ · AC3 ✅ · AC4 ✅ · AC5 ✅ · AC6 ✅ · AC7 ✅ · AC8 ✅ · AC9 ✅ · AC10 ✅ ("€ 0" cases closed) · AC13 ✅ (integration; per-field dialog text for QA) · AC14 ✅ (pgTAP, catalog and cross-wedding oracle) · AC15 ✅ step A (`otherCostId` is step B) · BR1 ✅ · BR2 ✅ · BR5 ✅ · BR6 ✅.
Routing: `/budget/costi` is a static segment next to `[id]`, `AppNav` marks Budget active by prefix; not run, left to QA-6 e2e.

## Questions for the developer
None open (answered by the coordinator: nobody counted is withheld; no-location figure is labelled).
