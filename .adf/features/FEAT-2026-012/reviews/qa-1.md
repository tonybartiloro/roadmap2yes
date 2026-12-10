# QA-1 — integration run, FEAT-2026-012 (HEAD ec10008)

Verdict: **pass**, after one stale-test fix (QA-1). No app bug.

## Suites

| Suite | Result |
|---|---|
| pgTAP (`supabase test db`, local) | 36 files, 3470 tests, PASS |
| Integration + acceptance (`vitest --project integration`) | 59 files, 1300 passed, 2 skipped (existing skips) |
| Playwright e2e, all projects, ports 3301/3312 (scratchpad copy rebuilt at HEAD), excluding "500 guests" | 597 planned: 580 passed, 13 skipped, 4 failed (see QA-1); the 4 pass after the fix (rerun 4/4) |
| "500 guests" spec, alone | 1 passed (list ready 519/490/482 ms) |
| WebKit | `webkit-smoke` project included in the full run |

No flaky tests (no retry-only passes). Unit tests not run (coordinator verify).

## Findings

- **QA-1 (should, closed)** `e2e/rsvp.tools.spec.ts` (R-08 CSV tests, lines 363 and 455) predated the new `invito` column. Failures: the reimport row `Nuova;Persona;adulto;;;;;;sì;Vegano` put `sì` in the ninth (`invito`) column, so the preview had no "Importa 1 invitato" button (timeout); the empty-answers row is now `Mario;Verdi;adulto;;;;;;tutto;;`, not `...;;;`. Cause: the test was only half updated in T8 (header already had `invito`). Fix, expected values only, no assertion weakened: reimport row gets the extra `;`, regex becomes `/^Mario;Verdi;adulto;.*;tutto;;$/`. Rerun 4/4 pass. Test titles still say "11 columns" (now 12): cosmetic, left.

## AC coverage (from T15/T16 plus this run)

AC1-AC10 (part 1): `invitati.party.spec.ts` (320 px + desktop), acceptance 34, pgTAP `party_only` (AC10), degraded m2/r03. AC11-AC18 (part 2): `location-costs.spec.ts` (mobile/desktop), acceptance 51, pgTAP `location_costs` and `qa_location_costs_security`, degraded, axe 0 findings. All ✅; the full run changes none of this.

Note: servers were run from the scratchpad copy; port 3300 untouched. A first attempt started from the main repo was stopped within seconds (my own processes only).
