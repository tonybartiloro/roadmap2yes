# FEAT-2026-007 — code review, round 3 (S3, UI part)

Verdict: approved, closed (0 blocking, 0 should, 3 notes, all fixed)
Scope reviewed: b3e5392 (T5 sheet and views), fac1fb8 (Confronta 2 in compare style), against `design.md` and AC1-AC8, AC11; plus the S2 open item (`unitCostsSeen` wiring). `npx tsc --noEmit` clean; unit run `src/features/location-costs`, `src/features/decisions`, `src/domain` = 635 passed. e2e and docs: see code-4.md.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-10 | note (QA) | `e2e/location-costs.spec.ts:415,458` | The R-08 e2e still asserts the old copy: "…conta solo ciò che si paga una volta sola." and "Una volta sola € 2.000". Both strings were replaced by this feature ("contano solo i costi che non dipendono dal numero.", "Costi fissi € 2.000"). | The e2e will fail on the first run. | QA updates both while extending the spec (plan QA-6). | Fixed in 9a032f4. | ✅ verified (both assertions now carry the new copy) |
| REV-11 | note (T5) | `OptionFormSheet.tsx:714-723` | The conflict "Salva comunque" builds the first step with a spread and a trailing `as Step` cast. | The cast hides a type error if `Step` changes. | Build the option step explicitly (`first.entity === "option" ? { ...first, version, unitCostsSeen } : { ...first, version }`) and drop the cast. Optional. | Fixed: step built explicitly, cast removed. | ✅ verified in 28442f2 (`const forced: Step = …`, no cast) |
| REV-12 | note (T5) | `OptionFormSheet.tsx:222-262,602-609` | `outdated` is cleared only when a save starts, and shown only when no other `general` error exists. If the user edits the costs and the client validation fails first, the old `cost_items_outdated` text can stay beside a new error. | Cosmetic, rare (the new code should not meet this error: the version check goes first). | Clear `outdated` in the validation-failure branch of the submit handler too. | Fixed: `setOutdated(null)` in the validation-failure branch. | ✅ verified in 28442f2 |

## S2 open item: `unitCostsSeen` wiring (closed)
- `DecisionDetail.tsx:513-520` passes `form.option`, a snapshot taken when the sheet opens, and the sheet is mounted with `key`. So `version` and `costItems` at submit time come from the same snapshot, and `unitCostsSeen = hasUnitCost(option.costItems)` (`OptionFormSheet.tsx:353`) always describes the list the form was built from. A partner's concurrent per-unit cost therefore hits the version check (conflict) and never a silent drop.
- Conflict: the dialog shows the per-unit cost (test), and "Salva comunque" re-sends with the new version and `unitCostsSeen || hasUnitCost(current.costItems)`: a deliberate overwrite, as the plan says. Test asserts first call `false`, second `true`. Only `updateOption` writes `cost_items`, so no other path needs the flag.

## Checked and fine
- **AC1/AC2:** three radios, none preselected, `sm:grid-cols-3`; "Prezzo unitario" (MoneyInput, hint "Per ogni unità, ad esempio 40" only when empty) and "Quantità" (`Label htmlFor`, `type=text`, `inputMode=numeric`, `autoComplete=off`, hint "Un numero da 0 a 9999" when empty, `aria-invalid`, `aria-describedby` on error and hint); no "Importo bambini". `quantityOf` uses the DB regex `^[0-9]{1,4}$` then `isQuantity`: "", "3,5", "3.5", "-1", "10000", "abc" give the two design messages verbatim; 0, 9999 and price 0 are valid. First error is focused (the sheet's `[aria-invalid]` query reaches the quantity). `rowForKind` keeps name and price, clears child amount or quantity as design A4 says; a stray quantity on another kind is never stored (no `quantity` key).
- **AC3-AC6:** live row "30 × € 40 = € 1.200" (BigInt, not a live region, `break-words tabular-nums`), shown only when both fields are readable; note "Non cambia con il numero di persone."; `liveTotalText` keeps "per N persone" and, with 0 people, the new message plus total and extras; `EstimateSummary` uses `NO_PEOPLE_MESSAGE` (no other copy of the old text in `src`); "Incompleta" and the people-independence of the amount are tested; "Costi fissi" uses `fixedCents` (old `oneOffTotal` removed); Confronta 2 uses the compare style ("nome · 30 × € 40", "(solo se lo vuoi)").
- **AC8/AC11:** conflict summary reads "Ospiti solo al party 30 × € 40"; history untouched; `invalid_costs` keeps the sheet open with the typed text and `role=alert`; `cost_items_outdated` goes into `errors.general` (`role=alert`, `data-form-error`), takes focus, sheet stays open, no generic banner (test).
- Layout: `md:grid-cols-2` for the two fields, stacked below; no new horizontal width at 320 px by construction (visual check stays with e2e, see code-4 REV-13).

## AC coverage
AC1 ✅ · AC2 ✅ · AC3 ✅ · AC4 ✅ · AC5 ✅ (card/sheet breakdown test, live row) · AC6 ✅ · AC7 ◐ (total flows through `estimate`; `EstimateChangedHint` is not changed and has no per-unit test, the e2e main flow covers it) · AC8 ✅ · AC11 ✅ client side.

## Questions for the developer
None.
