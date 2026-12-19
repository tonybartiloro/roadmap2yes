# FEAT-2026-016 — QA, round 2 (integration, parts not covered by `adf verify --with-e2e`)

Verdict: no failures. Local stack only, E2E_PORT=3312. App code untouched.

## Run

| What | Result |
|---|---|
| 12 themes x light/dark, guests' gift section (list, "Già presi" open, status line, alert line, list with my choice), axe | 1 test, pass (new, `e2e/themes.spec.ts`) |
| 12 themes x light/dark, `/regali` with guests' choices (Regalo reserved by a family, Quota joined, both tabs), axe + no sideways scroll | 1 test, pass (new, `e2e/themes.spec.ts`) |
| Playwright `time`, `degraded`, `email-off` | 46 passed, 0 failed |
| `npm run db:test` (after `db:reset`) | 42 files, 4367 tests, pass |
| `test:integration` (acceptance + integration) | 65 files, 1509 passed, 2 skipped, 0 failed |

## Notes

- QA-10 (process): the first `db:test` ran on a database dirtied by the e2e runs and failed 6 pgTAP assertions that count rows
  globally (`gift_reservations`, `qa_gift_reservations_security`, `guests_import`). They pass on a freshly reset database; they are not
  product failures. Run `db:reset` before `db:test` after any e2e run.
- The 12-theme matrix did not exist for the new states (the plan puts it in F4); I added the two tests above. One wedding and one link
  per theme in the public-list test (3 actions per link, under the limiter of 20).
- Not run: nothing from the plan is left out; `time`/`degraded` server errors in the log are the intended stubs.
