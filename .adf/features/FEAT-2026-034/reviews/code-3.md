# FEAT-2026-034 — code review (release 2, AC13 payment reminders), round 1

Verdict: **approved** after the fixes below (words only; closed by the coordinator with the tests)
Scope: `origin/main..d57dc4eb`. Run: `src/domain/reminders`, `tests/unit/email-golden`, `email-preview-parity` (106 pass). Integration, acceptance and e2e not run.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-16 | should | `src/app/(public)/email/disattiva/html.ts:16` | The unsubscribe page still says "Non riceverai più le email con le scadenze dei compiti". The same switch now also stops payment reminders. | Someone who only wants to stop task emails confirms and silently loses the payment ones. | "…le email con le scadenze dei compiti e dei pagamenti. Nell'app…"; update the test that asserts the sentence, if any. | Fixed: "dei compiti e dei pagamenti". | yes |
| REV-17 | minor | `src/features/email-texts/copy.ts:165,199-200`; `preview.ts:78-86` | "Testi delle email > Promemoria" says the subject tells "quali compiti scadono", the fixed part is only the task lists and the button is "Apri il Percorso". The sample has no payment, so preview and "Mandami una prova" never show the new block. | The screen describes the email the couple will get, and is now wrong. | "dice che cosa scade"; add «Pagamenti» and the other buttons to the lines. Optionally one sample payment (then `copy.test.ts` checks the new quoted words). | Fixed: subject line, list of fixed parts, and one sample payment (parity test with the real job). | yes |
| REV-18 | minor | `e2e/inviti.couple.mobile.spec.ts:393-408` | An animation that never starts still fails ("pending"). But an automatic start that always ends in the fallback now passes: the next test proves drawing only with reduced motion and "Rivedi". So "That it does draw is proved by the next test" holds for the manual start only. | The automatic start is no longer required to draw anywhere. | Accept and correct the comment, or require the canvas after the automatic start in a run that is not CPU-bound. | Accepted: comment corrected. Requiring the drawing on the CPU-bound runner is what made it fail. | yes |

## Checked, no finding
- Keys and lists: the four lists and `itemKeys` come from the same slices; 200 shared, today's first; rows under "e altri" are marked, as for tasks.
- One email a day: same `batch_key`; a second run is `already_sent`. The Monday digest stays separate, as for tasks.
- Dates and window: Rome day; 0 and 1..7; D38 and D44 shared with tasks. The 7-day audit window covers every window opening. Only INSERT or a moved `due_date` counts, not paid, deleted or restored.
- Audit read: unchanged query (`payments` was already in it), paged, indexed by wedding and time.
- Filters as the digest: paid, deleted, item deleted or not agreed. Failed supplier read: item's description, only the code logged. A deleted supplier's name is gone (hard delete).
- Escaping: rows escaped in HTML, `singleLine` in subject and text. No new personal data in logs. A saved text of the couple is not touched.

## AC coverage
AC13: covered (planner, job, template, words of the switch, Guida). Gaps: the two texts above.
