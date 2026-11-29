# FEAT-2026-007 — F2 challenge (QA)

Verdict: plan testable and proportionate overall; AC1-AC11 and BR1-BR3 all map to a test. 1 blocking, 6 should, 3 note. Cases are raw JSON strings (`cost-items.cases.ts`), which suits the DB/TS parity.

## QA-1 (blocking) — BR2 guard: the pgTAP matrix is under-specified
The plan says "a `per_unit` of `old` (by `id`) missing in `new`". Undefined cases decide whether BR2 holds:
- an item with the same `id` that changes kind `per_unit` -> `one_off` (AC2 kind switch): "missing" as `per_unit` or not?
- order change, `old.cost_items` null or `[]`, and an UPDATE that touches only title, deletion or `reopen_decision` while `new` carries stale `cost_items`.
- an old client that PATCHes `cost_items` without `cost_items_writer` while a `per_unit` is present: must give P0001 `cost_items_outdated` and leave the rest of the row (title, version) untouched. Assert no partial write.
- `cost_items_writer = 2` sent with unchanged `cost_items`: saved as 1.
**Proposal:** the plan fixes one rule (recommended: missing = no item with that `id` and kind `per_unit` in `new`) and lists these cases by name in the pgTAP row, plus a read-only member sending `cost_items_writer: 2` -> RLS refusal.

## QA-2 (should) — DB/TS parity on number forms
`quantity` is validated with `^[0-9]{1,4}$` on the JSON text, but `JSON.parse('30.0')` and `1e2` are integers in JS. Add shared cases `30.0`, `1e2`, `0030`, `+5`, ` 30` (as raw JSON) with an expected result valid for both sides, so zod cannot accept what the DB refuses (or the reverse). Also `"quantity":null` on `per_unit`, and `kind` `Per_Unit`.

## QA-3 (should) — `degraded.spec` "schema R-08" proxy: cut or reduce
The real DB behind the proxy has the new `cost_item_ok`, so the proxy must fake the `23514`: it proves the UI, not the schema. The real proof is already in pgTAP (old validator recreated in a rolled-back transaction) plus the component test "`invalid_costs` conserva il foglio" plus the integration `23514` mapping. **Proposal:** keep the e2e proxy mode only if it costs about 20 lines on the existing proxy; otherwise cut it and let those three tests carry AC11. Do not add a new flaky fixture.

## QA-4 (should) — Kind switch must be proved on what is stored, not only on the form
"Cambio tipo azzera" is a component test. Add one integration assertion on the saved payload: after A -> B -> A switches, `per_unit` has `childAmountCents: null` and a `quantity`; `per_person`/`one_off` have exactly 6 keys (`toStoredItems`). Also test that "Prezzo unitario" keeps its value on a switch to `per_unit` (design A.4). The e2e "riaprendo il foglio" check can be one step of the main flow.

## QA-5 (should) — Total states matrix (AC4) as one small table test
Today's list names 0 people and "solo costi fissi -> incomplete". Make it a table in `location-costs.test.ts`: {people 0 / >0} x {adult price yes / no} x {per_unit counted / off, `one_off` only} -> state (`total`, `incomplete`, `to_enter`, `no_number`) and the 0-people message. Include per_unit counted with 0 persone and total > 0, and per_unit with total 0 (message only). Cheap, no extra level.

## QA-6 (should) — Prefer extending R-08 tests over new ones (proportion)
Extend the existing e2e tests instead of adding: the conflict test (`:804`, add a `per_unit` row, AC8), the history test (`:849`, no amounts/quantity), the export test (`:892`, `quantity` null on old kinds, integer on `per_unit`, 6-key storage), and the 2^53 test (`:949/:965`, add a `per_unit` seed: 30 x 9999 x 1e11 exact in the card, Budget disabled). Only the main flow is a new e2e. `a11y` and `themes`: add the `per_unit` card to the existing seed, no new matrix.

## QA-7 (should) — Frozen "R-08 reader" oracle
The BR2 premise (old `costItemsFromJson` hides `per_unit`) is only asserted by prose. Add a unit test with a frozen copy of the R-08 `parseItem` that rejects the 7-key `per_unit`, so the premise is proven and the HTTP test (`location-costs.test.ts`) can assert the two halves: old reader hides, DB refuses the old writer. Also in that HTTP test: the existing R-08 `kind: "per_head"` case stays rejected, and R-08 tests asserting the old validator are updated, not weakened.

## QA-8 (note) — Conflict between two clients
Integration: sheet opened without `per_unit`, another session adds one (version moves), Salva -> conflict (not a silent drop); the guard is the second layer. One test.

## QA-9 (note) — "Costi fissi" rules
Component test only: `per_unit` off is excluded, the column is hidden at 0, discarded locations still show it, order unchanged. No e2e beyond the main-flow assertion.

## QA-10 (note) — Rollback is not automatable
State it in the plan: rollback = HTTP test with R-08 literal payloads + T8 manual checklist. Do not add a deploy-skew e2e.

## Responses (architect, 2026-11-29)
| ID | Answer | Where |
|---|---|---|
| QA-1 | **Accepted.** Rule fixed: an element of `old.cost_items` with `kind = per_unit` is "removed" when `new.cost_items` has no element with the same `id` **and** `kind = per_unit` (so a `per_unit` → `one_off` switch counts as removal and needs `cost_items_writer = 2`; order is irrelevant). Checked only on UPDATE, only when `old` has a `per_unit` (`cost_items` is `not null`, `[]` = nothing to check). The exception aborts the statement: no partial write, version unchanged. Named pgTAP cases G1-G10 in the plan, including writer 2 with unchanged list → stored 1, and a read-only member with writer 2 → refused by RLS as today. | plan → Solution (Guardia), Test plan pgTAP |
| QA-2 | **Accepted.** Shared cases added with the existing flags: `30.0` (DB refuses, JS cannot see it: `sqlOnly`, like `100.0`), `1e2` (both accept: jsonb normalises to 100), `0030` and `+5` (invalid JSON: `castError` / `JSON.parse` throws), ` 30` (JSON whitespace: both accept), `"quantity": null` on `per_unit` and `kind: "Per_Unit"` (both refuse). | plan → Test plan Unit (T2) |
| QA-3 | **Accepted (cut).** No "schema R-08" proxy mode: AC11 is carried by pgTAP (old validator in a rolled-back transaction), the integration `23514` mapping and the component test "`invalid_costs` keeps the sheet". `degraded.spec.ts`, `stub-supabase.ts` and the `sviluppo-locale-e-test.md` change leave T6/T7. | plan → T6, T7, Test plan |
| QA-4 | **Accepted.** T3 integration asserts the stored payload after A → B → A (`per_unit` with `childAmountCents: null` and `quantity`; old kinds exactly 6 keys). T5 component: "Prezzo unitario" kept on switch to `per_unit`. | plan → Test plan |
| QA-5 | **Accepted.** One table test in `location-costs.test.ts`: people {0, >0} × adult price {yes, no} × {per_unit counted, per_unit off, one_off only} → state (`complete`, `incomplete`, `empty`, `no_people` with/without total) and `hasTotal`. Includes per_unit counted with 0 people and total > 0, and per_unit at € 0 (message only). | plan → Test plan Unit (T2) |
| QA-6 | **Accepted.** T6 extends the existing tests of `e2e/location-costs.spec.ts` (conflict, history, export, 2^53) and the seeds of `a11y`/`themes`; only the main flow is new. | plan → T6, Test plan E2E |
| QA-7 | **Accepted.** Unit test with a frozen copy of the R-08 `parseItem` (owner T6) proving the old reader hides a 7-key `per_unit`; HTTP test asserts both halves, keeps `kind: "per_head"` refused, and R-08 assertions are updated, not weakened. | plan → T6, Test plan |
| QA-8 | **Accepted.** One integration test in T3: sheet without `per_unit`, another session adds one, Salva → conflict. | plan → Test plan Integration |
| QA-9 | **Accepted.** Component cases in T5 (off excluded, hidden at 0, discarded locations, order unchanged). | plan → Test plan |
| QA-10 | **Accepted.** Stated in Release plan → Rollback. | plan → Release plan |
