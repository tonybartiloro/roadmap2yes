# FEAT-2026-005 — code review, round 6 (step S6, couple UI)

Verdict: approved (0 blocking, 0 should-fix open). Two nits stay open for the author's judgement: REV-76 and REV-77. No security round for this step.
Scope reviewed: `b9cfc1b` (T13), `dea9114` + `3267e93` (T14), `1fd1415` (T16), `b85937e` (T15) and the fixes `8d851d4`, `bb6ccf8`, `9677e9f`, `cd07db9` (T15 follow-up), against AC4-AC7, AC9, AC13, AC14, D2/D4/D6/D7/D9/D10, BR3/BR7-BR10, design §1.1, §3-§6, §8, §9, plan T13-T16, DES-85/86/90, PO-1. I did not run the tests.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-70 | should | `GuestSheet.tsx` `send`, `afterGuest` | The person was written even when only the answer changed (version bump, audit row, false person conflict); the answer-only error text was dead. | Design §3 "anagrafica se cambiata". | Skip the person write when nothing changed; test. | Fixed in `8d851d4`: `personChanged` compares the form with `initialForm`; answer-only goes to `writeResponse(false)` (presence text); nothing changed closes with the toast; tests added, older tests edit the surname first | ✅ verified |
| REV-71 | should | `use-presence-actions.ts` | A thrown batch was reported as "nobody marked", without refresh. | The person must be told the truth. | Always refresh, say it is unknown. | Fixed in `bb6ccf8`: "Non so se l'ultimo gruppo è stato salvato. Ricarica la pagina e controlla.", refresh also for the first batch, earlier batches still rolled back; two tests | ✅ verified (see REV-76) |
| REV-72 | nit | `DeadlineSheet.tsx` | Empty date showed the 3-year text. | Say what to do. | Own text. | Fixed in `bb6ccf8`: `DEADLINE_EMPTY` "Scegli una data." | ✅ |
| REV-73 | nit | `DateNotice.tsx` | A failed "Ho capito" did not refresh; focus by DOM query. | Honest state, no markup coupling. | Refresh on failure; focus through a prop. | Fixed in `bb6ccf8` + `cd07db9`: refresh on failure; `onFocusTarget` is wired to a ref on the "Presenze" title (`titleRef`, `tabIndex=-1`) | ✅ verified |
| REV-74 | nit | `SelectionBar.tsx` | "Assegna…" is a hand-made Sheet, not `ActionMenu`. | One menu pattern. | Use `ActionMenu`. | Rejected: `ActionMenu` has an icon-only trigger, the bar needs a labelled button | ✅ accepted |
| REV-75 | nit | `LinkSheet`, `QueueSheet` `now` | Deadline text judged with the browser clock; nothing in the link sheet once closed. | Injectable clock; AC9. | Pass `now`; D9 note when closed. | Fixed in `9677e9f` + `cd07db9`: `LinkSheet` shows the D9 note when `closed` and takes `now`; `GuestsScreen` passes `closed` and the server `now` to `LinkSheet` and `now` to `QueueSheet` (`rsvpNow`); test where the passed `now` beats the browser clock | ✅ verified |
| REV-76 | nit | `use-presence-actions.ts:166` (REV-71 fix) | The "call threw" marker is `code: "unknown"`, which is also what `mapDbError` returns for an unclassified server failure (`guests/data.ts:135,148`). A server failure the database already rolled back also reads "Non so se l'ultimo gruppo è stato salvato" and loses the "Riprova" text. | A client-only sentinel must not collide with a server code. | Use a code the server never sends (`"network"`, as before) for the thrown case. | | ❌ |
| REV-77 | nit | `PresenceCard.tsx` `deadlineRowText` (design §1.1) | "Risposte aperte fino al 12 giu" (open through the 12th) and afterwards "Risposte chiuse dal 12 giu" (closed from the 12th) disagree by a day on the same date; the public page says "si sono chiuse il 12 giugno". The texts are those of the design and the brief, so it is not a coding fault. | Two readings of one day confuse the couple. | Ask the designer: "Risposte chiuse il 12 giu" for the closed row. | | ❌ |

## T15 (`b85937e`, `cd07db9`), no finding
- `canWriteRsvp = guests/write AND writesReady` gates "Segna presenza", the deadline menu entry and row button, the notice button and the sheet fields; read-only people see the deadline row text and the notice text only; on the old schema no deadline row and no write control (P12, tested).
- "Scadenza delle risposte" sits after "Invia i link" in Altro (design §1.4); the row follows design §1.1; `deadlineRowText` uses the effective day (links expiry first) and "closed" from the database; `today` comes from `rsvpNow` (injectable).
- The row button's `aria-label` equals its visible text (WCAG 2.5.3) and is also the focus-return label of `DeadlineSheet` (the opener still wins when present).
- `MarkPresenceDialog` gets the selection and the snapshot and leaves selection mode with `onDone`; `DateNotice` sits under the card with the live count; the link message gets the effective deadline unless closed.

## Copy judged
Annulla failure in the sheet ("La risposta è cambiata nel frattempo: non l'ho ripristinata."), the full name in the warning, the skipped sentence: accepted. Annulla kept in memory only is right (BR2); the Guida (T18) should say "Annulla vale finché non ricarichi la pagina".

## Checked, no finding
T13 fields shared with the public form, sequential save and both conflict orders, partial retry, Annulla only when preferences were cleared; T14 dialog, batches, all-or-nothing rollback, chunked Annulla with PO-1's text, `DeadlineSheet`, `DateNotice`; T16 D9 note and the deadline sentence; focus returns to the opener (`useFocusReturn`).
