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
