# FEAT-2026-039: code review of the words under the location's commands (code and security)

Verdict: approved (three optional nits; no blocking or should-fix finding). No security defect found.
Scope reviewed: `origin/main..4ba39281` on `feat/spiega-pulsanti`.

| ID    | Severity | Evidence                                                    | Finding                                                                                                                                                                                                                                      | Why it matters                                                                                                                                       | Proposal                                                                                                                              | Response (author) | Closed                   |
| ----- | -------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ------------------------ |
| REV-1 | nit      | `BudgetLinkControl.tsx:157`; `budget-link.test.tsx:733-785` | [read] No new test asserts that a `BringControl` without `help` (the rows of Costi stimati) shows no line and no `aria-describedby`.                                                                                                         | "Rows unchanged" is a requirement of this step; a change of the default or of the `help !== null` guard is only partly guarded.                      | One case: `BringControl` without `help`, assert no `commands-help` and no `aria-describedby` on both commands.                        | Added (c4040c74)  | Closed (round 2): [run]. |
| REV-2 | nit      | `BudgetLinkControl.tsx:81`; `SupplierSheet.tsx:131-141`     | [read] Once in Soldi the line says "salva nome e contatti". For a previsto item without payments (the usual state right after "Porta in Soldi") the sheet also takes the agreed price, deposit and balance, and the item becomes Concordato. | True, but it leaves out that the price can be written there. It cannot be promised always: with payments, or once agreed, the figures do not change. | Optional: "... salva nome e contatti su questa spesa (e il prezzo, se non è ancora concordata né pagata)", or keep it short as it is. |                   |                          |
| REV-3 | nit      | `BudgetLinkControl.tsx:157`                                 | [read] While "Porta in Soldi" is off (no prices yet, number not available), "Aggiungi come fornitore" stays active and has no explanation; only the reason for "Porta" shows.                                                                | The request was to understand the two buttons; this is the state of a location just chosen with no costs. Documented as intended in `budget.md:208`. | Optional: under the reason, "Aggiungi come fornitore salva contatti e prezzo concordato."                                             |                   |                          |

## Checked and fine

- [read] Truth, complete estimate: with no price the sheet writes a Previsto item linked to the location, same description and estimate as "Porta" (`model.ts:153-161`, `suppliers/data.ts:110-126`, `save_supplier` mode `new`); with a price, Concordato. "fa lo stesso" and "ne basta uno" hold. The Fornitori layout seeds missing categories for writers; with no "Location" category the sheet asks for one and writes nothing without it.
- [read] Incomplete estimate: no price saves contacts only, a price creates the expense. The sentence promises neither.
- [read] Already in Soldi: previsto with or without price, with payments, agreed, cancelled (box off or on), incomplete estimate: the sheet matches the item by location and only agrees or links it, never a second one (`SupplierSheet.tsx:79-94`, `model.ts:96-105`).
- [read] With no supplier command (off, no permission) or "Vedi il fornitore", only the "Porta" sentence, or no line once in Soldi.
- [read] Accessibility: every `aria-describedby` points at an element rendered in the same condition (`reasonId` with `!allowed.ok`, `helpId` with `helped`). Without `help`, classes and attributes of `OtherCostRow` are as before.
- [read] Docs match the code. Invented data only in the tests. No new entry point, input, query or dependency.
- [run] `budget-link.test.tsx`: 67 pass. The new cases would fail on a changed sentence, a lost description or a line shown in the wrong state. [read] The e2e covers before and after "Porta" at 4 widths.

## Noted, not findings

- Existing behaviour: with an incomplete estimate, a supplier saved with no price leaves no link, so the card offers "Aggiungi come fornitore" again and a second contact can be created.
- Not run: e2e, build, typecheck, lint, a browser, a screen reader.

## Round 2 (`c4040c74`, `796c859d`): approved

- REV-1 closed: the new case renders `BringControl` without `help` and asks for no line and no `aria-describedby` on both commands. [run] `budget-link.test.tsx`: 68 pass. REV-2 and REV-3 stay optional.
- [read] `email_service.test.sql` is stronger, not weaker: `coalesce` brings in the INSERT and DELETE rows that `NULL` concatenation skipped. A leaked bytea is 80 hex digits (`to_jsonb`), so eight of them catch all four test ciphertexts; addresses, names and the excluded keys (test 128) are still checked.
- [read] A timestamp cannot match (at most six digits in a row). A random uuid can only if its first or last group holds that exact run: a few in a billion per id, against about 1 in 1,000 before. The comment's "never" and "a uuid cannot match" mean "practically never".
- [read] The log is true on the code: `audit_row` leaves `old_data` null on INSERT and `new_data` null on DELETE. The CI failure and the author's database run were not checked here.
- Noted, older than this commit: `YWJh` is base64 of the text "aba", not of the test bytes (`q6ur`, `zc3N`, `7++v`, `EhIS`). The audit writes bytea as hex, so no leak goes unseen today; optional to add them.
- Not run: the database test (no database), e2e, build, typecheck, lint.
