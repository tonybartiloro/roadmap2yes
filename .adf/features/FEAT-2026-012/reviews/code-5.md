# FEAT-2026-012 — code review, round 5 (step S5, T12-T14)

Verdict: approved (round 2: REV-1, REV-2, REV-3 closed by bbd73df and e3992b7; REV-4 and REV-5 are notes left open by decision, no action; unit 239/239 on location-costs and decisions, typecheck clean)
Scope reviewed: cc6af4a (T12), c66eb98 (T13, includes the `cost-form.ts` edit for REV-4, accepted), 4668017 (T14); round 2: bbd73df, e3992b7. Run (round 1): unit (location-costs, decisions, budget, domain/location-costs, domain/export, features/export) 540/540; `npm run typecheck` clean. Integration (DB) and e2e not run (QA, T16).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should | `src/features/location-costs/data.ts:191-216` (`bringToBudget`); no test in `tests/integration/location-costs.*.test.ts` | The new server-side read of the party prices (`partyReady` branch) feeds `canBring`, but no test goes through `bringToBudget` with a party price. Without that read, a location that has only a party price is "empty" and the server refuses it, while the UI (which has the prices) offers the button. | The server check is the only authority for "Porta nel Budget" (BR6/AC15); an untested branch can be dropped silently. | Add one integration case: location with only `party_price_adult_cents`, party people > 0, `bringToBudget` returns ok; and the same call through `withoutParty` still works. | bbd73df: integration case added | ✅ round 2 (the case would fail without the server read; the `withoutParty` variant is optional) |
| REV-2 | note | `CostsSection.tsx` (alert, `Hai {…} persone solo al party`) | With 1 party person the alert read "Hai 1 persone solo al party. Se un costo a quantità le conta già…". The rest of the feature handles the singular. | Copy correctness. | Singular for 1 (coordinator decision). | bbd73df + e3992b7: fully singular sentence ("Hai 1 persona… la conta già, non contarla due volte."), tested | ✅ round 2 |
| REV-3 | note | `reads.ts`, `EstimateSummary.tsx`, `cost-form.ts` (three copies of the "no party price" constant); `decisions/model.ts:842` (`partyReady = true` default) | Three copies of the constant; `comparisonRows` defaulted `partyReady` to `true`, the opposite of every other party default. | A caller that forgets the argument would show a party row on the old schema. | One constant; default `false`. | bbd73df: single `NO_PARTY_PRICES` in `location-costs/types.ts`; default `false`, tests pass `true` explicitly | ✅ round 2 |
| REV-4 | note | `reads.ts` `loadManualParty`; `features/export/data.ts` (two sequential `Promise.all`) | Extra round trips for the party reads; latency only. | None functionally. | Optional. | no action (decision) | left open, not blocking |
| REV-5 | note | `GuestCountDialog.tsx:62` | `usedText` uses `forPeopleText(h).replace(/^per /, "")`. | Depends on another function's wording. | Optional `peopleTotalText`. | no action (decision) | left open, not blocking |

## Closed from round 4
- **code-4 REV-1 (swapped prices): closed.** `computeFor`/`computeEstimate` take `partyPrices` last with a default, and tests use distinct main/party prices (`views.test.tsx` "swapping the two prices gives another total"; `costs-section.test.tsx` "never swapped", 9.750 vs 6.450; `budget-link.test.tsx`; the integration case 80 x 100 + 30 x 50).
- **code-4 REV-4 (`incompleteText` everywhere, party counts in reads): closed.** `EstimateSummary`, `BudgetLinkDialog`, `cost-form.liveTotalText`, `CompareOptions` and `CostCompare` use the helper; `parseCounts` maps `guestListParty`/`yesParty` only with `partyReady`, and `loadEstimateContext` maps the manual party numbers.
- Known decisions accepted: party infant row "× gratis = € 0"; "Manca il prezzo party…" is a hint; T14 per-read fallbacks.

## Checks
- **Old schema / BR8:** `partyReady` probe is independent of `m3`; only "column or table missing" means no, any other code is a loading error (tested with 42501). `setEstimate` and `optionColumns` send party values only with `partyReady` and only when the caller supplies them; an old client's update leaves the party columns untouched (integration test). `loadLinkedLocations` has one `select` per schema level.
- **BR6:** `computeFor` ignores party prices below `partyReady`; "stima cambiata" tests cover party 0 with a party price and the Budget path (`LinkedLocation.partyPrices` flows into `CategoryDetail`).
- **Copy vs design:** items 10-17 of `design.md` match (dialog fieldsets, party price fields and hints, alert, compare rows, Confronta 2 "Prezzo party" with "—", conflict and history label without amounts).
- **Security:** no new entry point; inputs validated by zod (0-9999, cents) and by the DB checks; RLS unchanged; no personal data in logs.
- **Export (T14):** `partyPricePerPerson` for every option (all-null when unset), `manualParty*` null-defaulted, `schemaVersion` untouched; fallback test covers the old schema.

## AC coverage
AC11 ✅ · AC12 ✅ · AC13 ✅ · AC14 ✅ (five surfaces) · AC15 ✅ (compare, Confronta 2, Budget, stima cambiata, server bring) · AC16 ✅ · AC17 ✅ (singular too) · AC18 ✅ (export, old schema, old-client update).

Verdict: approved.
