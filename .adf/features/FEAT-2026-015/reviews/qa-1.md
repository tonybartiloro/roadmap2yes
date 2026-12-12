# FEAT-2026-015 — QA: verifica

## Step S1

Run once on HEAD after the S1 review, no build, no e2e, no db:reset.

| Suite | Result |
|---|---|
| `npm run db:test` (pgTAP, 40 files) | 3939 tests, all passed (includes `operators.test.sql` and `qa_operators_security.test.sql`, 167 tests) |
| `tests/integration/other-costs*.test.ts` + `tests/acceptance/other-costs-operators.test.ts` + `tests/acceptance/grants.test.ts` | 5 files, 243 tests, all passed |

AC coverage in S1 (QA-owned): AC13 (count matrix, pgTAP + HTTP parity), AC2/AC4/AC14 (atomic RPC, limit 99, optional inside), QA-14 parity domain/RPC. Failures: none. Flaky: none seen.
Not yet run (later steps): old-client contract, e2e, axe, UI components (T5 in progress; `OtherCostsPage.tsx:262` typecheck error was seen earlier on T5's file).
