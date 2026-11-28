# FEAT-2026-005 — code review, round 3 (step S3, PR1)

Verdict: approved (0 blocking; all 11 findings closed)
Scope reviewed: `4f0c356` (T6 e2e), `905db41` (D1, D2), `63c62c8` + `f1c4843` (T7 docs), `c67f36e` (T8); fixes `3d5ba71`, `bcdd8a3`, `58b587d`, `bd05a24`, `7a525cb`; design-check fixes `fa8d889` (DES-99..103). e2e not executed by me.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-30 | should | `FiltersSheet.tsx` sticky bar | No bottom padding on the sticky "Mostra N" bar (safe area). | Primary action under the iPhone home indicator. | `pb` + matching `-mb` with the safe-area max. | Fixed in `3d5ba71`; offset refined in `fa8d889` (DES-99: `bottom` = minus the same padding, so the bar sits at the edge and not 24 px above it) | ✅ consistent; I cannot judge the rendering, the e2e `toBeInViewport` and Gate C on iPhone cover it |
| REV-31 | should | `rsvp.tools.spec.ts`, `cross-browser.spec.ts` | Soft assertions left after D1/D2 were fixed. | Stale comments, weaker contract. | Make them hard. | Fixed in `bcdd8a3` | ✅ verified (axe on the card, "Mostra N" twice, WebKit one) |
| REV-32 | should | `invitati.md:7` | Riepilogo alimentare placed "accanto a Per lato". | The Guida must match the screen. | Reorder the sentence. | Coordinator, `58b587d`: "Sotto il riepilogo (con Per lato) c'è la scheda Presenze ... e, sotto ancora, il Riepilogo alimentare" | ✅ verified |
| REV-33 | should | `ambienti-e-rilascio.md:339-346` | Checks need a fake guest with link and Sì; preview line unclear. | Checklist must be executable. | Add preparation; say what the preview proves. | Coordinator, `58b587d`: preparation paragraph (create guest, "Crea link", answer Sì with a preference in a private window, reload); preview line now says it only proves the page loads | ✅ verified |
| REV-34 | nit | `rsvp.tools.spec.ts:406` | Conditional assertion. | Hides regressions. | Assert unconditionally. | Fixed in `bcdd8a3` | ✅ |
| REV-35 | nit | `rsvp.tools.spec.ts:220` | Weak `toContainText("2")`. | Weak assertion. | `"(2)"`. | Fixed in `bcdd8a3` | ✅ |
| REV-36 | nit | `networkidle` waits | Flakiness source. | Determinism. | Wait for the visible result. | Removed in the queue test (`bcdd8a3`); kept before axe passes like the rest of the repo | ✅ accepted |
| REV-37 | nit | `esportazione.md:14` | "quando le risposte sono lette" is false for Opzioni. | Accuracy. | Say Opzioni vs Altro. | Coordinator, `58b587d`: Opzioni always, Altro only if the answers were read | ✅ verified |
| REV-38 | should | `src/features/rsvp/DietSummary.tsx:100-104` (DES-102, `fa8d889`) | "Mostra nell'elenco" disappeared when `inList` was true, dropping the focus to `body`. | WCAG 2.4.3. | Keep an element in its place and move the focus. | Fixed in `bd05a24`: the button becomes the line "Nell'elenco vedi solo loro" (`tabIndex=-1`); if the button was just pressed, focus moves to that line. Test checks it is not on `body`. | ✅ verified (the `pressed` ref is consumed once, so an external filter change does not steal focus) |
| REV-39 | nit | `FiltersSheet.tsx:~155-160` (DES-101) | "Filtri" found with a `data-testid` query from production code. | Rename-fragile. | Pass a ref. | Fixed in `bd05a24`: `triggerRef` / `returnFocus`, held in `GuestsScreen`; no `querySelector` | ✅ verified |
| REV-40 | nit | e2e expiry test | Clock test outside `*.time.spec.ts`. | Config naming contract. | Move it. | Fixed in `7a525cb`: new `e2e/rsvp.tools.time.spec.ts` (serial, `time` project) | ✅ verified |

## Checked, no finding
- Fake data only, inert canary, T6 covers every AC of PR1 listed in the plan; D1 text `Sì 30`; T7 documents only PR1 with the health warning in the three pages; T8 has no migration, merge = production, rollback.
- `fa8d889`: DES-100 chevron on "Modifica il messaggio" is decorative (`aria-hidden`), no name change; DES-103 stacks icon and word without changing the accessible name (`textContent` stays "Sì 30"); DES-102 has a unit test; DES-101 has a unit test of the focus order.
