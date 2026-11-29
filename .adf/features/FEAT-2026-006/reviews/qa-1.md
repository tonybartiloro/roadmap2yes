# FEAT-2026-006 — qa review, round 1

<!-- kind: qa. Written by qa-engineer (Sonnet 5.5). Full test plan run once on the integrated branch. -->

Verdict: approved. 0 failures, 0 flaky, 0 app defects, 2 notes (QA-1, QA-2).
Scope: branch `feature/FEAT-2026-006-location-costi`, local stack after `npm run db:reset` (all 9 migrations + seeds), `E2E_PORT=3300 E2E_ALL_SERVERS=1`.

## Results
| Suite | Command | Result |
|---|---|---|
| pgTAP | `npm run db:test` | 30 files, 2550 tests, PASS (incl. `location_costs`, `qa_location_costs_security`, `qa_catalog_matrix`) |
| Unit | `npm run test` | 125 files, 1945 passed |
| Integration + acceptance | `npm run test:integration` | 52 files, 1100 passed, 2 skipped (pre-existing) |
| E2E full | `npm run e2e` | 481 passed, 1 skipped (`a11y` keyboard test, desktop-only by design `test.skip(isMobile)`). Per project: mobile 230, desktop 216, degraded 12, webkit-smoke 9, time 9, email-off 5 (+1 skip) |
| E2E re-run on HEAD after 67998ec | location-costs, budget, degraded, a11y, themes on mobile + desktop + degraded | 117 passed, 1 skipped (same by-design skip) |
| Typecheck | `npm run typecheck` | clean |
| Lint | `npm run lint` | 0 errors, 3 pre-existing warnings (unused vars, none in this feature) |
| Build | `npm run build` | OK, 27 routes |

Re-run of S5 review fixes (commit 67998ec: REV-38..42, 47, 48): all pass, so they are verified by execution (marked in `code-5.md`).

## AC coverage
| AC | Proven by |
|---|---|
| AC1, AC2 | e2e `location-costs` "a new location: hints, three costs, live total…", "delete a cost…", "the limit of 30…"; unit `costs-section.test`, `cost-items.cases`; pgTAP `location_costs` (cost_items cases) |
| AC3 | e2e "Per quante persone? … saves for the wedding … 'Cambiato da'"; integration `location-costs.data`; unit `people` |
| AC4 | unit `location-costs.test` (500 seeded cases vs naive bigint reference, 2^53 limits); e2e "a new location…" |
| AC5, AC6 | e2e "a new location…", "every state…"; unit `views.test`, `text` |
| AC7 | e2e "every state of the total is reachable…"; integration (role without `guests/read`); pgTAP counts (null without `guests/read`) |
| AC8 | e2e "from the guest list: totals follow the guests…"; integration parity with `countGuests`/`presenceCounts` (>1000 rows) |
| AC9 | e2e "Costi a confronto: cheapest first…", "Confronta 2 swaps…" |
| AC10 | e2e "choose, bring…", "two confirmations at once make one item"; acceptance "10 rounds… one item, one 23505"; pgTAP link/unique |
| AC11 | e2e "choose, bring, change a price, the notice, Aggiorna", "the item changed meanwhile… conflict dialog"; `budget.spec` "item linked to a location"; integration `budget.data` |
| AC12 | e2e "reopened, discarded and deleted…", "item deleted from the Budget frees its location; Annulla…"; acceptance "Annulla against a new Porta", "same location_not_chosen" |
| AC13 | e2e "the other partner saved the same location… dialog reads 'Prezzi a persona'"; integration `decisions.actions` |
| AC14 | e2e "the history names the fields, never the amounts…"; pgTAP events, BR7 conversion silent |
| AC15 | pgTAP `qa_location_costs_security` (7 roles) + `location_costs`; acceptance (anon, stranger, immutable link, costs only on location, deleted, `set_config` unreachable) |
| AC16 | e2e "the JSON export carries prices, costs, the number and the link"; integration `export.data` (exact keys, superset, fallback); unit `export.test` |
| NFR compat | e2e `degraded` (old-schema proxy, location mode); acceptance "old code on the new schema" (4 tests); a11y/themes/320 px e2e "320 px: nothing scrolls sideways", webkit-smoke with total > 2^53 |

## Findings
| ID | Severity | Finding |
|---|---|---|
| QA-1 | note | The first re-run of the 5 specs hit `ERR_CONNECTION_REFUSED` on the local test server (local runner, started right after `npm run build` had rewritten `.next`). The same command re-run unchanged passed 117/117; not reproducible, no app or test change. Treat as environment, watch for recurrence. |
| QA-2 | note | The full e2e started before 67998ec landed, so it ran the older versions of 5 specs; they were re-run on HEAD (above). Docs-only 9b44b35 needs no run. |

## Round 2 (HEAD 3fc0163, after the design-check fixes: NBSP after "€", 0-people state, breakdown, live region, Riapri sentence)
DB not reset (designer on port 3400); `E2E_PORT=3300`.
- Unit: 125 files, 1952 passed. Typecheck clean. Lint 0 errors (same 3 old warnings).
- E2E location-costs, budget, scelte, degraded, a11y, themes, cross-browser on mobile, desktop, degraded, webkit-smoke: 138 passed, 1 skipped (a11y keyboard, desktop-only by design), 0 failed. No spec needed changes; no app defects.

Not run: nothing from the plan was skipped. `time` project ran only as part of the full run (the plan says it is not needed for this feature).
