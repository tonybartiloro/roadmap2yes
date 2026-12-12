# FEAT-2026-015 — QA: verifica

## Step S1

Run once on HEAD after the S1 review, no build, no e2e, no db:reset.

| Suite | Result |
|---|---|
| `npm run db:test` (pgTAP, 40 files) | 3939 tests, all passed (includes `operators.test.sql` and `qa_operators_security.test.sql`, 167 tests) |
| `tests/integration/other-costs*.test.ts` + `tests/acceptance/other-costs-operators.test.ts` + `tests/acceptance/grants.test.ts` | 5 files, 243 tests, all passed |

AC coverage in S1 (QA-owned): AC13 (count matrix, pgTAP + HTTP parity), AC2/AC4/AC14 (atomic RPC, limit 99, optional inside), QA-14 parity domain/RPC. Failures: none. Flaky: none seen.
Not yet run (later steps): old-client contract, e2e, axe, UI components (T5 in progress; `OtherCostsPage.tsx:262` typecheck error was seen earlier on T5's file).

## Step S2

Run on HEAD with S2 code (T6 9d1b234/8775b84, T7 fa6ef39, T8 1b86a5f, 20a124a), after `npm run build`; e2e on port 3312.

New QA tests
- `tests/acceptance/old-client.contract.test.ts` (+4): the pre-R-14 client. Supplier edit, delete and restore leave every operator row unchanged (role, version, updated_at, deleted_at) and add no audit row; the old explicit select of `other_costs` answers; option insert, save, delete and restore keep `operator_price_cents` (null on an old insert); the history carries the field name, no amount. QA-6 note: the number of operators is not a stored column (counted from the table), so there is no estimate column to protect.
- `tests/acceptance/location-costs.test.ts` (+2): AC9-AC11, QA-5. Guest CSV, guest rows, `location_estimate_counts` and `countPeople` are byte-identical before and after adding 3 operators and an operator price; the total is people x price + N x operator price for the real RPC reader, follows optional/deleted suppliers (2, 5, 3), and is `incomplete` when the price is null.
- `e2e/other-costs.spec.ts` (+1, one path at 320 px, mobile + desktop): new supplier with two operators typed before the first Salva (nothing saved before it), 44 px targets, location "Prezzo operatori" -> card "€ 8.100", Scelte summary "2 operatori contati nei totali", Porta nel Budget (planned 810000), supplier made optional -> "non contati", Budget item "stima della location è cambiata: € 8.050 (nel Budget € 8.100)", summary gone at 0; no horizontal scroll at each stop.
- `e2e/a11y.spec.ts` (+1, 320 px, mobile): axe on the supplier Operatori section (list, open editor, role error, optional note), the location sheet with "Prezzo operatori" and the Scelte summary.
- `degraded.spec.ts`: no new test; the old-schema case is covered by integration and the existing degraded project runs green.

Results
| Suite | Result |
|---|---|
| vitest: old-client + location-costs + other-costs-operators | 3 files, 69 tests, all passed |
| e2e new (mobile + desktop, x2 repeat) | 6 passed, 2 skipped by design (axe is mobile-only), no flake |
| e2e regression: location-costs, other-costs, scelte, a11y, budget, export (mobile + desktop) | 212 tests: 204 passed, 8 skipped by design, 0 failed |
| e2e degraded project | 29 passed |
| `npm run typecheck` | clean |

Findings
- QA-20 (low, T8, not blocking): in the location sheet a tap on "Salva" issued immediately after typing the price operatori was lost once (the "Manca il prezzo operatori" hint disappears on input and the layout moves under the tap); it works after a short pause. The test waits for the hint to go away. Worth a look only if testers report a missed first tap.
- No failures. No product defect against AC1-AC15 found in the checks run. Not run: 12-theme axe (F4), staging.

## Integration

After the design fixes (0a47111 summary under the people line inside "Costi a confronto", bf692b9, c500013) the 3 failures of `adf verify --with-e2e` (`e2e/other-costs.spec.ts` operators path, mobile + desktop, and `e2e/a11y.spec.ts` operators axe) were stale selectors only. Updated, nothing weakened: the card still shows "2 operatori"; the test now opens "Costi a confronto" (closed with one priced location), asserts "2 operatori" on the people line, the roles "Banda: Cantante, Chitarrista" and the link "Modifica nei Costi stimati"; axe runs on the card, then on the open box with the summary, the supplier section and the location sheet.

Run after `npm run build`, port 3312, mobile + desktop, repeat x2: 6 passed, 2 skipped by design (axe is mobile-only), 0 failed, no flake.
