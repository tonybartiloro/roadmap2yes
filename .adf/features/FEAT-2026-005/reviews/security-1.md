# FEAT-2026-005 — security review, round 1

Verdict: approved, all closed (0 blocking)
Scope reviewed: step S1, health data in the guests CSV (export in the browser and in Opzioni), the import that ignores the two columns, `summary.ts`/`view.ts` (T1, T2). Standard: `security.md`, BR2, AC12, AC15. Closure verified on `8fc0a96`.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| SEC-1 | should | `src/domain/guests/csv-export.test.ts:140-155` | Note tests covered `= + - @` only; TAB, CR, leading space, `'=ok` and the labels-plus-note cell were untested. | Formula injection is the main risk of a file with third parties' health data and guest-typed text. | Add those cases. | Fixed in `8fc0a96` | ✅ verified: `\t=1+1`, `\r@x`, ` =1+1`, `'=ok` -> `''=ok`, and `Vegano; =x` without prefix |
| SEC-2 | nit | `src/domain/guests/csv-import.ts:491,521`, `ImportPreview.tsx:37`, `ImportSheet.tsx:199` | `ImportRow.source` echoes the ignored diet text of a row in error, on screen and in "Copia le righe saltate". | Minimisation. | Optional: cut `source` to 8 cells. | Rejected (accepted risk): the couple's own file and device, never sent or logged; trimming hides the real line from the copy. Plan should say so. | ✅ accepted |

## Checked, no finding
- **Neutralisation.** `csv.ts:14-16`: `/^'*[=+\-@\t\r]/` covers `= + - @ TAB CR` and apostrophe-prefixed starts. Quoting is applied after the prefix, so `;`, `"`, CR/LF cannot split the row. `presenza` is a fixed word. A note after the labels is not at the cell start.
- **Never logged or leaked.** No `console`, logger or error text in the CSV, import, `build.ts`, `summary.ts`, `view.ts`, `ExportButton.tsx`. Opzioni: `gatherRsvp` throws a fixed error without cause; `record_export` receives no content; `console.error` logs only the code (`export/data.ts:460`); no cache or tag. The screen export is generated in the browser (BR2).
- **Import never reads the ignored values.** `cell(column)` only looks up the 8 known names, so indexes 8-9 cannot be read; header-less, only the emptiness of cells 9-10 sets `ignoredColumns`. `ImportRowPayload` has no RSVP field.
- **Round trip.** An 8-column export is byte-identical; the 10-column export reimports to the same people. Intended change: a first line `nome;presenza` is now a header.
- **Memory of the data.** Diet data lives in the `RsvpIndex` Map only; `WeakMap` caches do not outlive the arrays.
- **For T7 (docs):** the avviso that the CSV holds health data goes in `esportazione.md` and `conferme-di-presenza.md`.
