# FEAT-2026-005 PR2: QA, integrated run (S7)

Run on HEAD cb0ed87 (includes 972ba03 copy fixes, c6adb1c focus return, 8c996b7 docs), one pass (QA-36). Local Supabase stack reset first (`npm run db:reset`), fresh production build (`npm run build`), e2e on free ports 3310 / 3321 / 3322 (a `next dev` and an old `next start` of other sessions were running on 3300 / 3201: Playwright reuses an existing server, so they were avoided).

## Results per level
| Level | Command | Result |
|---|---|---|
| pgTAP | `npm run db:test` on the reset DB | 28 files, 2180 tests: **PASS** (incl. `rsvp_couple`, `rsvp_public`, `qa_rsvp_couple_security`) |
| Unit | `npm test` | 120 files, 1732 tests pass |
| Unit, time zones | `npm run test:tz` (UTC, Los Angeles) | 1732 + 1732 pass |
| Typecheck, lint | `npm run typecheck`, `npm run lint` | clean |
| Integration + acceptance | `npm run test:integration` (SMTP env, `HEADERS_REQUIRED=1`, built app) | 49 files, 1029 pass, 2 skipped |
| e2e, all projects as `e2e-full` | `E2E_ALL_SERVERS=1 playwright test --workers=2` (mobile, desktop, time, webkit-smoke, degraded, email-off) | 433 tests: **432 pass, 1 skipped (the keyboard-order test is desktop-only by design), 0 failed**, 14.1 min |

No test needed a rerun: there were no failures. No flakes seen.

## AC coverage (PR2)
| AC | Proven by |
|---|---|
| AC4 manual answer, also with the deadline closed | `rsvp.couple.spec` (manual answer, surname-only save), pgTAP `rsvp_couple`, integration `rsvp.couple` |
| AC5 conflict between partners / the guest | `rsvp.couple.spec` (two contexts, "Il tuo partner" / "L'invitato"), `rsvp.concurrency` (same token: one wins, loser's `current` is the winner) |
| AC6 preferences cleared, Annulla restores origin and date | `rsvp.couple.spec`, pgTAP restore, `rsvp.concurrency` |
| AC7 Segna presenza, Annulla, In attesa | `rsvp.couple.spec` (numbers, toast, undo), `rsvp.concurrency` (mark vs restore), integration batches |
| AC9 deadline, "today", both partners, `deadline_changed` | `rsvp.couple.spec`, `rsvp.time.spec` (23:30 / 00:30, summer and winter), pgTAP boundaries |
| AC10 / AC11 public page open, closed, late submit | `rsvp.deadline.test` (HTTP, no JS, nothing written, limiter untouched), `rsvp.public.spec` (with and without JS), `rsvp.time.spec` |
| AC13 queue with closed answers, WhatsApp "entro" | `rsvp.couple.spec`, `rsvp.tools.spec` |
| AC14 date notice | `rsvp.couple.spec` (both partners, same date again, reset) |
| AC15 no health data in logs / audit / Novità / network | `rsvp.logs`, `home.data`, `rsvp.couple.spec`/`rsvp.tools.spec` (no request carries the note), T20 matrix |
| P12 new code on the old schema | `degraded.spec` (proxy drops the new keys: writes hidden, no error) |
| NFR axe / 12 themes at night / WebKit | `a11y.spec`, `themes.spec`, `cross-browser.spec` (all green) |

## Findings
None open. Earlier findings of this feature are closed: the no-JS late-submit banner (fixed in 3ff862c, its two tests now pass), the PR1 spec fixes (QA-2 of qa-1).

## Test-only changes made during S7 (listed as asked)
`e2e/rsvp.time.spec.ts` ("Risposte chiuse il 12 giu" copy); `e2e/rsvp.invitati.spec.ts` (person sheet is editable fields now); the deadline specs pin "today" with the test clock and accept the article "il" / "l'" (REV-86/87); `playwright.config.ts` header comment on `setNow` outside `*.time.spec.ts` (REV-90, ownership granted).

## Left for Gate C (manual, iPhone and Android)
- Real iPhone: home indicator and safe area under the selection bar (2×2 buttons) and the sticky filter bar; keyboard over the note field of the guest sheet; native date input of the deadline sheet.
- Real share sheet and WhatsApp hand-off and return to the queue; clipboard in Safari; the closed guest page from the WhatsApp in-app browser.
- VoiceOver / TalkBack on the Presenze toggles, the deadline sheet, "Segna presenza" progress and the date notice ("Avviso nascosto").
- Read-only member: cannot exist in e2e (only the partner role holds `guests` permissions); component tests cover the hidden writes.
- Not run: "Segna presenza" on 5000 people end to end in a browser (integration covers 2500 and the 1000-batches; the 5-chunk undo is a unit/integration case).
