# FEAT-2026-007 — QA run on the integrated result (HEAD at fac1fb8 plus T6/T7, local stack)

Verdict: all green. 0 failures, 0 flaky, 0 findings open.

## Runs (once, full plan)
| Suite | Command | Result |
|---|---|---|
| pgTAP | `db:reset` then `db:test` | 30 files, 2618 tests, PASS |
| Unit | `npm test` | 126 files, 2026 tests, pass (includes the frozen R-08 reader, 5) |
| Integration + acceptance | `test:integration` | 52 files, 1113 pass, 2 skipped (existing), includes 6 new HTTP R-08 tests |
| E2E, all projects | `E2E_PORT=3300 E2E_ALL_SERVERS=1 playwright test` | 487 passed, 1 skipped (a11y keyboard order, desktop-only by design), 0 failed (the `AuthRetryableFetchError` lines are the degraded server, expected) |
| After REV-13/15 | `playwright test --project=mobile --project=desktop e2e/location-costs.spec.ts` | 44 passed (the full e2e above ran before this one added test) |

`webkit-smoke` ran as part of the full run (no failure); per-project counts are not printed by the dot reporter.

## AC coverage
| AC / BR | Proven by |
|---|---|
| AC1 three kinds, none preselected | e2e main flow (radiogroup, 3 radios, none checked); component tests |
| AC2 quantity and price rules, errors | e2e main flow (empty, 3.5); unit cases 0/9999/10000/-1; pgTAP shared cases |
| AC3 live row, total with people | e2e main flow (30 × € 40 = € 1.200, € 9.750 per 90 persone) |
| AC4 0 people text | component/unit state table; e2e "Solo una volta" (new copy) |
| AC5 calculation, card | e2e main flow (calculation row, card total) |
| AC6 Costi fissi | e2e main flow; views tests; e2e Costi a confronto (`Costi fissi € 2.000`) |
| AC7 Confronta 2 | e2e main flow (`Ospiti solo al party · 30 × € 40`) |
| AC8 conflict, quantity change | e2e conflict test (another session adds a per_unit; "Torta 30 × € 40"); integration QA-8 |
| AC9 export `quantity` | e2e export (null on old kinds, 30, keys 6/6/6/7); integration export |
| AC10 old kinds stay six keys, bounds | pgTAP, HTTP (6-key payloads save; per_head, per_unit without quantity, quantity on old kinds refused 23514), e2e 2^53 (30 × 9999 × 1e11) |
| AC11 new code on R-08 data | pgTAP, integration, components (no e2e proxy, QA-3) |
| BR1 totals exact | unit; e2e 2^53 card, Budget command disabled |
| BR2 old code cannot drop per_unit | frozen R-08 reader (unit), HTTP (`cost_items_outdated`, row intact, writer honoured once), pgTAP G1-G10, e2e removal with handshake and with the secret key |
| BR3 history without amounts | e2e history (no names, no quantity) |
| NFR 320 px, axe, themes | e2e 320 px with per_unit at maximum (REV-13); axe 4 and themes 2, all green with the per_unit card in the seeds |

## Findings
None. QA-1..10 of the F2 round are closed by the tests above. Not run: staging (F5), real WebKit device checks.
