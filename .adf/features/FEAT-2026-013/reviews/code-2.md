# FEAT-2026-013 — code review, step B (rounds 1-2)

Verdict (round 2): approved (step B)
Scope reviewed: round 1 `git diff 20e6608..8c450df`; round 2 `git diff 8c450df..63603be` (src, tests/integration, supabase; QA acceptance/e2e excluded). Not run: suites (the coordinator runs `adf verify`).

Security summary (round 1, unchanged; round 2 touched no SQL): migration B is sound and mirrors the location link. `other_cost_id` is insert-only and immutable (`budget_items_guard` recreated with both columns; old field list still passes). FK `(other_cost_id, wedding_id)`, partial unique index (one live item per cost; 23505 on a second "Porta" and on a restore), `num_nonnulls(...) <= 1`. `budget_item_guard_cost` is DEFINER with fixed `search_path`, permission first, cost read `for share`, one uniform `cost_not_countable`; EXECUTE revoked; no `anon`. Server amounts: now `expectedCents` (check only, never written) plus a server recompute; `no_people`/`unavailable` refused before any write. Probes: `costLinkReady` false only for 42703; export link in its own select with fallback.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-12 | should-fix | `other-costs/data.ts` bring, `BudgetLinkDialog.tsx`, `OtherCostRow.tsx` | Confirmed amount not compared with the server's; client figure published as stored. | BR4: the Budget gets only amounts the user saw. | `expectedCents` check or return the stored amount. | T10 aff5b51 / T11 63603be. Verified: `currentAmount` recomputes; `amount_changed` ("L'importo è cambiato: ora è € Y…") before any insert; block reasons come first; success returns `planned_cents` read back from the insert and `BringDialog` publishes it; after a refresh the open dialog shows and sends the new figure (`last`/`shown`); integration (:212, :278) and component cases. | ✅ |
| REV-13 | note | `BudgetLinkDialog.tsx` | Deleted category kept in state; location-only "creo quelle predefinite" for a cost. | Generalised dialog. | Reset; cost-specific text. | T11. Verified: render-time reset to "" when the id is gone, "Porta" off; `seedsCategories={false}` gives "Nel Budget non c'è nessuna categoria: creane una dal Budget." and keeps "Porta" off; location default unchanged; test. | ✅ |
| REV-14 | note | migration, plan | Plan said INVOKER, migration DEFINER. | Plan is the contract. | Fix plan text. | Plan text fixed by the coordinator. | ✅ |
| REV-15 | note | `data.ts` | `?? 0n` fallback. | D8. | Narrow. | T10. Verified: `currentAmount` returns `unavailable` if no line; insert uses `now.cents`. | ✅ |
| REV-16 | note | `CategoryDetail.tsx` | `"x"` sentinel; note without `role=status`. | Readability, a11y parity. | Real value; role. | T12 5c15e63 / a9e052a. Verified: `LinkedCostView.deletedAt` from the loader, named `GONE` epoch for a missing cost; `role="status"` added. (The `GONE` JSDoc now sits above the wrong declaration, cosmetic.) | ✅ |
| REV-17 | question | `data.ts` update path | Aggiorna wrote the client amount. | BR4. | Decision: confirmed amount + server check. | T10. Verified: `updatePlannedFromCost` recomputes via `currentAmount` and refuses `amount_changed` on mismatch, then `updateItemPlanned` (Budget conflict unchanged); `CostChangedHint` refreshes on `amount_changed` and the block codes; test. | ✅ |
| REV-18 | note | tests | Weak family assertion; no row-level `no_people` case. | Tests pass for the right reason. | Assert code; add case. | T10/T11. Verified: family asserts `cost_not_countable` and no link; `no_people` asserted even with "0" expected; row-level disabled case added (components.test.tsx:588). | ✅ |
| REV-19 | note | plan Tasks | T11/T10 touched files outside their lists. | Ownership. | Log it. | Accepted and logged by the coordinator. | ✅ |

New in round 2 (no action required): (1) `BringControl` now keeps the dialog open when `allowed` turns false, for the location too (was `allowed.ok && open`); the server still refuses, so safe, and the dialog shows the refusal instead of vanishing, but a location whose estimate becomes `empty` would show a "Previsto € 0" figure inside an open dialog until closed. Rare; accept. (2) QA-3 fix (all block codes refresh, "per N persone" without infants for costs) read and sound.

## AC coverage (step B)
AC11 ✅ · AC12 ✅ · AC14 ✅ step B · AC15 ✅ · BR2 ✅ · BR4 ✅ · BR7 ✅ · D4 ✅ · D9 ✅. Location regression: none found.

## Questions for the developer
None open.
