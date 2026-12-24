# FEAT-2026-027: code review, round 1

Verdict: changes requested
Scope reviewed: `9db8d86`, plus the small fix of `f04ba96` (mark renamed to `data-table-mark`). Typecheck green; 735 unit tests of the touched folders green, run on the working tree. No e2e, build or database.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | blocking | `src/features/guests/MapTable.tsx:172-173` | On a phone, tables with 1-4 seats show no mark. Their box is 4 cells, so the inside is 8.4 px (320) to 11.6 px (430), and `bodyFit` asks for a 13 px line. A spouses' table for two gets no heart. Its fit is also measured on the two letters ("Sp"), not on the heart, so the vertical rectangle fails too. Computed with the constants of the code, round and rectangular, at 320, 360, 390 and 430 px. | AC8 not met for the smallest tables, the ones it is about. | Give the mark its own fit: the height of the glyph (about 8 px), not of the line; one glyph for the heart. Test 2, 4 and 8 seats at 320 and 390 px, and the heart. | | |
| REV-2 | should | `src/features/guests/GuestRow.tsx:26-28,37` | `rowColumns` with the group but no tables has no wider template: Gruppo stays 6-7rem at every width, while Nome takes all the rest. It happens in a search or filter before any table exists. | AC6 is only partly met (it names Gruppo too). | Add an `xl:` template to these two cases, as in the others. | | |
| REV-3 | should | `src/features/guests/row-columns.test.ts:18` | The test now reads only the `md` template and drops the rest. No unit or e2e test looks at the `lg`/`xl` ones, so removing them leaves everything green. | AC6 has no test. | Check the `lg`/`xl` templates too: same number of columns as `md`, Gruppo and Tavolo with `1fr`. | | |
| REV-4 | should | `src/features/budget/parts.tsx:103`, `src/features/budget/BudgetOverview.tsx:166-167` | The category bars still use `formatEuro`, with a plain space: "(€ 5.000 pagati)" and "Concordato € … su € …" just above. Only `BudgetBar` was changed. | AC7 is only partly met: large amounts can still break after "€" on a narrow card. | `formatEuroNb` in these places. | | |
| REV-5 | should | `src/features/guests/RoomView.tsx:239-243`, `e2e/layout.spec.ts:106-111` | Nothing guards the ref that puts the tick back: the plan says the fault does not show in Playwright, so the AC4 checks pass without it too. | A later clean-up can remove the ref and nobody notices. | Unit test: server markup, `checked = false` on Sala, then `hydrateRoot`. Tried in a script outside the repository: without the ref Sala stays off, with it Sala is on. | | |
| REV-6 | should | `src/features/guests/MapTable.tsx:62` | "dell'" is not among the skipped words: "Tavolo dell'amicizia" and "Tavolo dell'ufficio" both give "de" (same with ’). | Two tables with the same mark, and it is not from their own name. | Add `dell['’]\s*` and `l['’]\s*`, which need no space after; add the cases to the test. | | |
| REV-7 | nit | `src/features/guests/MapTable.tsx:63` | Other odd names: "Tavolo 1234" gives "234"; an emoji made of several parts is cut; "Zii 2" and "Tavolo 2" both give "2"; "Amici di Anna" and "Amici di Luca" both give "Am". An empty name cannot be saved; only "Tavolo" gives "Ta". | Rare; the full name is in the accessible name and one tap away. | Optional: `Intl.Segmenter` for emoji, `\d+` with a length limit. | | |
| REV-8 | nit | `src/components/AppNav.tsx:83` | On low screens the item is 44 px tall but the active bar still starts at 12 px and is 32 px tall: it ends on the bottom edge, not centred. | Looks only. | `top-1.5` under the same height query. | | |
| REV-9 | nit | `e2e/invitati.mobile.spec.ts:506,519,536,539` | Title and messages still speak of the floating button. | A failure would point to something that no longer exists. | Speak of "fixed elements". | | |

## Checked, no finding
- Name against visible text: the mark is outside the button and `aria-hidden`; the name follows `showCount`; the spouses' table says "Sposi".
- Focus order: title, "Aiuto", "+", then the content. "+" is still absent while selecting and while trying a date.
- Old floating button: no reference left to `item-add-fab`; `task-add` and `category-add` kept; "Aggiungi voce" stays in the category.
- Side menu: 7 items of 44 px plus the padding are 324 px, so they fit in 360 px; below that it scrolls.
- In `9db8d86` the selector `[data-mark]` of the new e2e also matched the seat marks; `f04ba96` fixes it.

## AC coverage
AC1 ✅ (e2e) · AC2 ✅ (e2e) · AC3 ✅ (e2e) · AC4 ✅ code, ref not tested (REV-5) · AC5 ✅ (e2e) · AC6 ❌ partial, no test (REV-2, REV-3) · AC7 ❌ partial (REV-4) · AC8 ❌ (REV-1)

## Questions for the developer
None.

## Answers (coordinator, 2026-12-23)
All fixed in the next commit: the mark's own room rule (tables for 1-4 people and the couple's heart, seen in e2e at 390 and 320 px); Gruppo widens too and `row-columns.test.ts` checks the wide templates; `formatEuroNb` in the whole Budget overview; a `hydrateRoot` test for the ref; "dell'" and "l'" in `shortMark`; the active bar centred on low screens; no more "FAB" in the e2e texts.
