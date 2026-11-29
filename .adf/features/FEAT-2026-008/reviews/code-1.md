# FEAT-2026-008 — code review, round 1

Verdict: approved
Scope reviewed: `git diff 101c5b0..4dfc4f9` (src/features/guests, e2e/invitati.mobile.spec.ts, docs/functional); `npx vitest run --project unit src/features/guests` green (9 files, 141 tests). e2e not run.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | note | `docs/functional/invitati.md:3` | "raggruppati in gruppi (per esempio una famiglia)" is a little redundant. | Readability of the Guida only. | Optional: "organizzate in gruppi (per esempio una famiglia)". | | |
| REV-2 | note | `docs/technical/modello-dati.md:10,92,291` | Technical docs still say "Famiglie e gruppi" / "RPC di famiglia". | Out of the R-13 scope (UI and Guida); table/RPC names are not renamed. Mentioned only for awareness. | None required. | | |

## Checks
- No user-facing "famiglia" naming the group concept is left in src (guests, rsvp, public pages), e2e or docs/functional. What remains is couple-chosen example names ("Famiglia Rossi" in placeholders, seeds, tests, docs examples), the "famiglia" prefix parser in `FamilySheet.suggestedSurname`, and technical docs.
- Grammar and gender agree: "Nuovo gruppo", "Lato di tutto il gruppo", "Salva il gruppo", "Gruppo aggiunto: N persone.", "Un gruppo può avere al massimo N persone.", "Una persona o un gruppo intero."
- Locator collisions: in the add sheet the only buttons are "Una persona" and "Un gruppo", so the Playwright substring match is unique. The "Aggiungi un gruppo intero" button lives in the table sheets, which are never open together with the add sheet. Heading "Nuovo gruppo" is scoped to the family form. The GroupPicker "Nuovo gruppo…" is an `<option>`, not a heading. "Salva il gruppo", "Nome del gruppo" and "Lato di tutto il gruppo" appear only in FamilySheet. Vitest names are exact matches.
- No behaviour change: only strings and comments. Both `too_many_rows` messages (schemas.ts, data.ts) were updated consistently. No test asserts them (as before).
- Changelog rows were added to the three Guida pages and the README.

## AC coverage
No brief/plan for this XS change; scope in `log.md` and `.adf/roadmap.md` R-13 is fully covered (UI, tests, Guida).

## Questions for the developer
None.
