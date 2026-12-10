# FEAT-2026-013 — QA review 1

## Step A run, 2026-12-10 (after fixes 65e5f55, 41052f2, 71b311f; fresh `npm run build`, port 3312)

| Suite | Result |
|---|---|
| Acceptance `other-costs.test.ts` | 18/18 |
| Acceptance `rls-api` + `grants` (with `other_costs`) | 516/516 |
| Acceptance `old-client.contract` | 29/29 |
| E2E `other-costs.spec.ts`, mobile + desktop | 36/36 |
| E2E `degraded` project (whole, once) | 27/27 |
| E2E `a11y` step A (`-g "estimated costs"`, mobile) | 2/2 |

AC coverage: see `qa-plan.md` (AC1-AC10, AC13, AC14, AC15 and BR5, step A part, all covered by passing tests). AC11, AC12 and the B part of AC14/AC15 belong to step B. No flaky test seen in the final runs.

## Findings

| ID | Severity | Where | Result |
|---|---|---|---|
| QA-1 | medium | T5: `probeCostsReady` (HEAD select) said "ready" on the old schema, so Scelte showed "Altri costi della coppia" | Closed: degraded "AC1, AC15…" passes |
| QA-2 | serious | T5: `CostsLink` aria-label did not contain the visible subtitle (axe `label-content-name-mismatch`) | Closed: a11y "the Budget card…" passes |

Open observations (no action required): the conflict dialog lists only the changed field (AC13 example wording shows the whole line); `/budget/<non-uuid>` answers 200 with the not-found view (streaming), `/budget/costi/x` answers 404.

## Step B run, 2026-12-10 (T14; build with T12 8c450df)

| Suite | Result |
|---|---|
| Acceptance `other-costs.test.ts` (step A + B) | 32/32 (one step A test fixed: it deleted a random row, not a live one) |
| Acceptance `old-client.contract` | 31/31; `rls-api` + `grants` 516/516 |
| E2E `other-costs.spec.ts` mobile + desktop | 50/52 |
| E2E degraded "migration A only" | 2/2 |
| E2E a11y step B (mobile) | 1/1 |

| ID | Severity | Where | Result |
|---|---|---|---|
| QA-3 | medium | T11: after 'Porta' is refused with `cost_not_countable` (cost made optional by the partner meanwhile) the dialog shows the reason but the page is not refreshed: the row keeps a working "Porta nel Budget" even after the dialog is closed (still there 3 s later). Test: "'Porta' on a cost that stopped counting meanwhile" (2 failures) | open |

Observation: the bring dialog says "per 92 persone" (infants included in the text) while the amount counts adults and children only (80 × € 6 + 10 × € 4 = € 520); same wording as the location.

## Step B re-run, 2026-12-10 (after aff5b51, 63603be, 5c15e63, a9e052a)

E2E `other-costs.spec.ts` mobile + desktop 54/54 (new case: the number changes under an open "Porta" → `amount_changed` "L'importo è cambiato: ora è € 640…", no item, confirming again brings € 640; the "per 92 persone" assertion is now "per 90 persone"); degraded (step A + step B) 6/6; a11y (step A + B) 3/3; acceptance `other-costs.test.ts` 32/32. QA-3 closed (the refused "Porta" now refreshes the row to only "Prima contalo nel totale"); the "92 persone" observation is closed.

## Run integrato, 2026-12-10 (HEAD 7a2b528, fresh build, no db reset)

| Suite | Result |
|---|---|
| pgTAP `npx supabase test db` | 37 files ok, 1 FAIL: `other_costs.test.sql` ran 78 of 84 (see QA-4) |
| `npm run test:integration` (integration + whole acceptance) | 62 files, 1379 passed, 2 skipped, 0 failed |
| Full e2e, all servers (mobile, desktop, webkit-smoke, time, degraded, email-off, themes incl. the 12-theme axe pass) | 648 passed, 16 skipped (by design: mobile-only passes on desktop), 0 failed, 0 flaky (no retries needed) |

| ID | Severity | Where | Result |
|---|---|---|---|
| QA-4 | low | T1 pgTAP `other_costs.test.sql:242` `select created_by from other_costs where name = 'Fotografo'` is not scoped to the test wedding: with `Fotografo` costs left in the local DB by the acceptance and e2e suites it returns more than one row ("more than one row returned by a subquery"), the script dies and 6 assertions do not run. Not a product defect. Fix: filter by `wedding_id` (or id). It passes on a freshly reset DB, which I did not do (designer is on the same DB); pgTAP of the other 37 files and `other_costs_budget_link.test.sql` pass | open, needs developer, then rerun after a `db:reset` |

No flaky test in this run.

## Rerun dopo design-1, 2026-12-10 (after 6ef80a4, 0e7ae02, bd3c43e, 5c8ba08; fresh build; DB reset by T1)

E2E mobile + desktop of `other-costs.spec.ts`, `budget.spec.ts`, `a11y.spec.ts` (step A and B cases included) and `themes.spec.ts` (12-theme axe): 143 passed, 7 skipped (mobile-only passes on desktop), 0 failed, 0 flaky. Degraded other-costs cases (step A + B): 6/6. No assertion needed changing.
