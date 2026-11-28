# FEAT-2026-005 — code review, round 7 (step S7: QA tests, docs, PR2 release checklist, final app fixes)

Verdict: approved (0 blocking; all 11 findings closed).
Scope reviewed: `6b510c6` + `f8f6006` (T17), `ec1af7f` (T18), `22ac2cb` (T19) and the fixes `e6144e6`, `c652e79`, `7efb608`, `8c996b7`, `c6adb1c`, `de990b3`, plus the final app fixes `3ff862c` (no-JS late-submit refusal) and `972ba03` (design review 2), against brief AC4-AC15, plan T17-T19, P11-P13. I did not run any test; QA's integrated PR2 run on `cb0ed87` (`reviews/qa-2.md`) is green, including the two no-JS late-submit tests. REV-76/77 of code-6 are closed (`66b8b81`).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-80 | nit | `conferme-di-presenza.md` | Annulla's in-memory limit not stated. | A promise by omission. | One sentence in both sections. | Fixed in `e6144e6` | ✅ verified |
| REV-81 | should | `conferme-di-presenza.md:81` | Old bullet "Le risposte non hanno una scadenza". | The Guida contradicted itself. | Reword. | Fixed in `e6144e6` | ✅ verified |
| REV-82 | should | `invitati.md:52` | "in sola lettura" false since T13. | Docs describe shipped behaviour. | Reword. | Fixed in `e6144e6` | ✅ verified |
| REV-83 | should | `conferme-di-presenza.md` ("Segna presenza") | Failure text described the old partial design. | Wrong error path. | Rewrite with the three cases. | Fixed in `e6144e6` | ✅ verified |
| REV-84 | should | ADR-0003 end | Follow-up heading inserted before the last two original bullets. | The ADR's original text must stay in place. | Move them. | Fixed in `e6144e6` | ✅ verified |
| REV-85 | should | `ambienti-e-rilascio.md` PR2 checks | No preparation step; check 37 leaves a real deadline on production. | Executable, no side effect. | Preparation; remove at once. | Fixed in `c652e79` | ✅ verified |
| REV-86 | nit | couple, a11y, themes, cross-browser specs | "Today" deadlines depended on the real clock. | Clock rule. | Pin with `setNow`. | Fixed in `7efb608` | ✅ verified |
| REV-87 | nit | couple spec, cross-browser, hard-coded versions | Loose assertions, hard-coded `deadline_version`. | Hidden regressions. | Exact texts; read the version. | Fixed in `7efb608` | ✅ verified |
| REV-88 | should | `whatsappText` (`972ba03`), docs line 91, design §2, brief AC10 | The message became one "Rispondi" sentence but docs, design and brief still described the old one. | The Guida must describe what is sent; the approved brief records the deviation. | Update docs, design, brief and the plan's change log. | Fixed in `8c996b7`: guide ("Rispondi da qui entro il 12 giugno, ci vuole un minuto: …", with the 8 and 11 forms), brief AC10 (marked "formulazione aggiornata in F3, DES-113"), design §2 D9 line (DES-113, DES-110), plan change log. Left as is, correctly: brief D2 summary and design §7 describe the public page line "Rispondi entro il …", which did not change | ✅ verified |
| REV-89 | nit | `GuestSheet.tsx` `onCloseAutoFocus` | Fallback matched the row by name text and read a test id. | Right person, no look-alike. | `data-guest-id`. | Fixed in `c6adb1c`: `GuestRow` button has `data-guest-id`, the sheet matches on the id; same-name test added | ✅ verified |
| REV-90 | nit | `playwright.config.ts` header | Header said clock cases are only in the time project. | The header is the config/spec contract. | Update it. | Fixed in `de990b3`: any spec may pin "now" with `setNow` (cookie per context); specs that move the clock across instants stay in `*.time.spec.ts` | ✅ verified |

## Final app fixes, checked
- **`3ff862c`.** `RsvpClosedGate` holds a `useActionState` on the same bound action and tree position as the open form, so a form posted without JavaScript gets `closed` rendered as the `role="alert"` banner first; a plain load stays the `note`. The unit test covers the idle state; the refused path is proven by the no-JS e2e and acceptance tests, which pass in QA's run. Edge accepted: an answer posted at 23:59:59 and re-rendered after midnight shows the closed page without a "saved" line.
- **`972ba03`.** `withArticle` is the one place for every deadline string (only 8 and 11 take the elided form); one "Rispondi" in the message; `SelectionBar` 2x2 grid from 768 px; the guest sheet returns focus to its opener, then to its row.

## Checked in round 1, no finding
Fake data only; clock seam; the old-schema proxy; role- or test-id-scoped locators; concurrency assertions valid in either order; `rsvp.invitati.spec.ts` edit justified; R-03 specs via "Assegna…"; T18 pages match the code; checklist 34-41 covers P13 and the plan's seven controls.

## After PR #10's red CI (`f7b90aa`, `41e9c91`), checked, no finding
- **`41e9c91` (app).** The undo toast id counter is now module level in `use-presence-actions.ts`: a remounted hook (the dialog is mounted only while open) no longer restarts at 1 and reuses the id of a toast Sonner has just dismissed, which swallowed the new toast with its "Annulla" (found by `rsvp.couple.spec.ts`). Correct and minimal; a regression test makes two marks across hook instances and asserts two distinct ids, and the older test reads the last toast call instead of the first.
- **`f7b90aa` (e2e).** The streamed test ids (`presence-card`, `date-notice`, `rsvp-summary`, `rsvp-closed-banner`, `rsvp-deadline`, `diet-summary`, `presence-*`) are now matched with `.filter({ visible: true })`, which is the right fix for the hidden streamed copy (the same pattern the repo uses elsewhere). The `toHaveCount(0)` / `toBeHidden` cases now mean "none visible", which is what they assert; no assertion text changed.
