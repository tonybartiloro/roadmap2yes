# FEAT-2026-038 — qa review, round 1

Verdict: approved for the feature; QA-4 to be seen on CI
Scope reviewed: T1-T3 and review fixes (63212ea9), local build and local database, 2026-12-26

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| QA-1 | note | `ProposalSheet.tsx` `leftOutText`, `no_adult` | A child or infant **without a group** reads "a tavola non c'è un adulto del suo gruppo" | There is no group to speak of (BR6 has both cases) | Without a group: "non è in un gruppo con un adulto. Scegliete voi il posto." | sì, corretto: "bambino senza gruppo" | ✅ |
| QA-2 | note | screenshot, Sala at 320 px | "Crea tavolo", "Proponi i posti", "Stampa" take three rows of different widths | Allowed by design ("va a capo"), but it pushes the map down | Developer's taste; leave or shorten the gap | sì: sul telefono i pulsanti riempiono la riga | ✅ |
| QA-3 | note | `e2e/invitati.mobile.spec.ts:495` | Flaky: "Annullato: 3 persone ripristinate" not shown twice (in the batch and alone), passed on the third run. Code not touched by this diff | A flaky test is a bug | Own fix, outside this feature | no: prova più vecchia, fuori da questa feature | ❌ |
| QA-4 | should | `e2e/invitati.desktop.spec.ts:165`, `e2e/nuova-grafica.spec.ts:359` | Fail alone too: list of 500 guests ready in 4.3-4.8 s (limit 1 s); Home does not show the partner's new task title after "Fatto". The diff touches neither path; **not verified on `main`** (loaded machine, shared database) | The complete e2e must be green | Run on CI (`e2e-full`); if red, compare with `main` | si guarda in CI | ❌ |

## Checks run
- New e2e: `invitati.proposta.mobile` (1), `invitati.proposta.desktop` (3), `degraded` FEAT-2026-038 (1): 5/5 pass on the rebuilt `.next`, no retries.
- Alignment measured within 1 px, Elenco and Sala toolbars and the preview, at 320, 390, 1024, 1280, 1440, 1680, light and dark, with 1 table / 1 person and 20 tables / about 150 people: no misalignment, no icon above its word, nothing sideways, footer in view. axe clean at 320 and 1280 (preview).
- Existing: phone `invitati.tavoli`, `invitati.sala`, `invitati` (23/23 of that batch apart from QA-3); computer `invitati.sala`, `sala.axe`, `invitati.desktop`, `invitati.party`, `layout`, `nuova-grafica`, `nuova-grafica-2` (36 pass, 51 skipped by the specs' own project rules, 2 fail: QA-4).
- `proposal.test.ts` and `proposal.test.tsx` 34/34; typecheck and lint without errors.
- Not run here: pgTAP, integration and parallel tests, the complete e2e, the other `degraded` tests, `themes` and `a11y`.

## AC coverage
- AC1 ✅ phone e2e (Elenco, Sala, nothing written on close, focus back); computer "AC1, AC7" (from the Sala)
- AC2 ✅ phone e2e (who said no); unit `proposal.test.ts`
- AC3, AC4, AC9 ✅ by plan at unit, pgTAP and integration level (unit run here)
- AC5 ✅ phone e2e; computer alignment tests (divided group, notes, left out, unused tables)
- AC6 ✅ phone e2e (one person out; both adults out takes the child out, with the note, and back)
- AC7 ✅ computer "AC1, AC7" (partner seats someone: nothing written, new proposal, ticks kept); `degraded` (functions missing)
- AC8 ✅ phone e2e ("Annulla"); "who was moved stays" at pgTAP and integration level

## Questions for the developer
None.
