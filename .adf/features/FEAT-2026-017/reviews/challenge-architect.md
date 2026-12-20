# FEAT-2026-017 — F1 challenge (architect), 2026-12-20

Verdict: feasible within the existing patterns, no new dependency or service. 1 blocking, 5 should, 2 note; 1 `question-for-developer`.
Cheapest path: `partyAmountCents` inside the `cost_items` element (as `quantity` in R-09) + a nullable `other_costs.party_amount_cents`; one shared `itemLine`; the R-09 handshake/guard extended for AC13.

## ARC-1 (blocking) AC13: the old client loses the whole cost, not only the party amount
- **Evidence:** the old reader drops any element whose key count is not 6 (+`quantity`): `src/domain/location-costs/items.ts:74-77`, tolerant read skips it `items.ts:171-181`. The old writer always PATCHes the whole list, even for a title edit: `src/features/decisions/data.ts:582-587`. The BR2 guard only protects `per_unit`: `supabase/migrations/20261212100000_operators.sql:248-259`. So, on rollback (the only realistic "old code on new schema": migrations stay, `vercel promote` goes back), the old app hides every cost that has a party amount (row and total) and its next save deletes it silently.
- **Proposal:** (a) the new code writes `partyAmountCents` only when set (absent = empty; `null` refused), so costs without it stay 6-key and readable by the old app; (b) `cost_item_ok` accepts the key only on `per_person` (create or replace, rules contain the old ones); (c) the guard in `options_before_write` also raises the same `cost_items_outdated` when an old element with the key has no new element with the same id and the key, unless `cost_items_writer >= 3`; the new code sends 3. Same exception code, so the old app shows its own text (`src/features/decisions/model.ts:74-75`). Rewrite AC13 (location): "il vecchio codice non mostra i costi con importo party e non salva la location (messaggio esistente, che parla di costi «A quantità»); nulla si perde". The new code's text for `cost_items_outdated` becomes neutral ("costi che questa pagina non conosce").
- **question-for-developer:** after a rollback, locations with a party amount stay read-only and those costs are hidden in the old version until the new one is back. Acceptable? **Proposed answer:** yes; rollback is rare and no data is lost. (Alternative: separate column `cost_items_party` id→cents, old app keeps seeing the cost; rejected: second source of truth, cross-column trigger, new history/conflict field, more cost.)

## ARC-2 (should) AC13 for "Costi stimati": the old app cannot show a specific message
- **Evidence:** the old update writes named columns without the new one (`src/features/other-costs/data.ts:80-88`), so the party amount **stays** on a normal edit. A kind change per_person→other hits the new CHECK `kind = 'per_person' or party_amount_cents is null` (same as `supabase/migrations/20261210300000_other_costs.sql:40`) and the old app maps it to `GENERIC_ERROR` (`data.ts:46-62`): there is no "outdated" text in the Budget.
- **Proposal:** AC13 for costi stimati: "resta; cambiando tipo il salvataggio si ferma con il messaggio di errore generico". No trigger that nulls the field (that would be the silent loss).

## ARC-3 (should) New code on old schema: four explicit select lists and one RPC
- **Evidence:** `party_amount_cents` would be selected in `src/features/other-costs/reads.ts:57`, `src/features/other-costs/data.ts:206`, `src/features/budget/data.ts:175`, `src/features/export/data.ts:368`, and sent to `create_other_cost_with_operators` (`src/features/other-costs/operators-data.ts:186`, `20261212100000_operators.sql:155-172`): on the old schema each fails and takes the Budget down. The location key would be refused by the old `cost_item_ok`.
- **Proposal:** one probe `partyAmountsReady` (column exists), as `partyReady`/`operatorsReady` (`decisions/data.ts:583`); not ready → field hidden, key never written, selects without the column. The RPC, `other_costs_guard` deleted-row tuple (`other_costs.sql:81-83`) and the insert/update grants (`other_costs.sql:122-124`) are extended in the same additive migration.

## ARC-4 (should) BR2 is not frozen for party > 0
- **Evidence:** the golden set covers only party 0 (`src/domain/location-costs/estimate.golden.ts:2-9`). D4 with party people (`estimate.ts:158-159`, `fullCount`) is only in ordinary tests that this feature will edit.
- **Proposal:** first task: add golden cases with party > 0 and no party amount, frozen from main before `itemLine` changes; then change the signature `itemLine(item, main, party: People)` (`estimate.ts:137`, callers `estimate.ts:213`, `src/domain/other-costs/total.ts:37,42`), and `nobody` in `total.ts:43` must count party people when P is set (AC6).

## ARC-5 (should) Who is "30 solo al party" in the row
- **Evidence:** `LinePart.who` has no party part for a cost (`estimate.ts:15-23`); `fullCount` includes infants (`estimate.ts:159`) and "per … + 30 solo al party" counts party infants (`src/domain/location-costs/text.ts:116-122`), while AC3 never counts party infants. With 2 party infants AC4 reads "+ 32 solo al party: … 30 solo al party × € 5".
- **Proposal:** new part `party_people` (count = party adults + children); `design.md` fixes the header count (recommended: the same number as the part) and AC4 gets an edge case with party infants. Not a developer question.

## ARC-6 (should) AC11 vs the raw export of location costs
- **Evidence:** location `costItems` are exported as the raw jsonb (`src/features/export/data.ts:491,512`), as `quantity` today.
- **Proposal:** AC11: location costs have `partyAmountCents` only when set (absent = empty, as `quantity`); costi stimati always have it (null). `schemaVersion` stays 1 (additive).

## ARC-7 (note) What comes for free
"La stima è cambiata" recomputes live against the planned amount (`src/features/location-costs/EstimateChangedHint.tsx:202-231`): no stored input, no `budget_items` change (AC8). The decision history already logs `cost_items` as a field without amounts (`20261212100000_operators.sql:347`): `options_after_write` is unchanged (AC10). Conflict texts go through `itemText` (`text.ts:195-206`) and `costFields` (`other-costs/data.ts:67-77`).

## ARC-8 (note) Size
One additive migration (column + CHECK + grants, `create or replace` of `cost_item_ok`, `options_before_write`, `other_costs_guard`, the RPC), domain, two sheets, texts, export, docs, e2e: upper end of M. Keep it M by reusing the "Importo bambini" field component and the shared case table `src/domain/location-costs/cost-items.cases.ts` for TS + pgTAP.

## Risposte (product owner, 2026-12-20)
- ARC-1 (blocking) → accettata: AC13 riscritta (la vecchia versione nasconde i costi con importo e non salva la location, messaggio esistente reso neutro; nulla si perde); AC12 rifiuta il valore nullo scritto nella location; la domanda è D7 (proposta: sì).
- ARC-2 (should) → accettata: AC13, nei Costi stimati l'importo resta e il cambio di tipo si ferma con l'errore generico; nessun azzeramento automatico.
- ARC-3 (should) → accettata come dettaglio di piano; a livello di AC resta solo "codice nuovo su schema vecchio: campo nascosto, Budget e totali come oggi" (AC13).
- ARC-4 (should) → accettata come requisito di test (NFR Test), nessuna AC nuova.
- ARC-5 (should) → accettata: AC4 e BR1, la parte conta adulti + bambini solo al party, stesso numero in testa e nella parte, neonati mai nella riga.
- ARC-6 (should) → accettata: AC11.
- ARC-7, ARC-8 (note) → prese in carico.

**Aggiornamento dopo la correzione dello sviluppatore (2026-12-20, D0):** scelta sì/no sui soli costi della location, niente importo e niente colonna nei Costi stimati.
- ARC-1 → resta accettata: chiave scritta solo se accesa (assente = spento, altro valore rifiutato), stessa guardia `cost_items_outdated` (AC10-AC11, D6).
- ARC-2 → non più applicabile: i Costi stimati restano fuori (D1).
- ARC-3 → ridotta alla sola chiave della location (`cost_item_ok`); nessuna colonna, RPC o select nuova nei Costi stimati.
- ARC-5 → resta: "30 solo al party" = adulti + bambini party, neonati mai (AC3).
- ARC-6 → AC9: solo i costi della location, chiave presente solo se accesa.
