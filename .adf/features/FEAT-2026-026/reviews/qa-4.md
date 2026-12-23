# QA 4 - FEAT-2026-026, release 3 (chat video, archive, queue), task T23

Code under test: `d7205f8` (the last commit that touches `src`; it includes f565707, REV3-12 to 15). Production build, `E2E_CLOCK=1`, ports 3322-3327. No production code or migration changed.

**Outcome: every requested suite is green. 0 blocking, 0 medium, 2 low.**

## Runs

| Suite | Result |
|---|---|
| pgTAP, after `db:reset` | 5835 passed (51 files) |
| Unit | 4382 passed, 4 skipped |
| Integration and acceptance | 2341 passed, 2 skipped (the two "no build" placeholders); the four files that open the built app repeated on the final build, 81 passed |
| e2e, all 7 normal projects | 799 passed, 36 skipped (tests written for the other viewport), 24.9 min |
| e2e `mobile` + `desktop`, software rendering as on CI | 729 passed, 0 failed, 25.9 min |
| `old-schema` / `old-schema-2` | 4 tests x5 / 4 tests x3, green |
| 12 themes, the test with the queue (`E2E_AXE_MATRIX=1`) | green |

After the two full e2e runs I changed only tests: the stand-in encoder in `support/chat.ts` (cheaper, longer limits) and the request watcher of `inviti.old-schema.spec.ts`. Repeated afterwards: `inviti.chat.mobile` x3 with software rendering, 72/72; the four specs that use that helper, 77/77 in mobile, desktop and WebKit. The full runs were not repeated.

## Tests added or changed

- `supabase/tests/qa_invites_sent.test.sql` (28): the fake guest, from four sends to "Elimina definitivamente" with the partner's own rights; then every table of every schema is searched for name, surname, address, phone, notes and diet: nowhere (BR18).
- `supabase/tests/qa_invites_security.test.sql`: 337 to 448, the two tables and nine functions of the archive.
- `tests/integration/invites.sent.concurrency.test.ts` (11), two real sessions, the second one seen waiting: undo/undo, undo/send, send/permanent deletion in both orders, undo/deletion, two sends at 4999.
- `tests/integration/service-role-grants.test.ts`: the archive, refused also with the local default grants.
- `e2e/inviti.chat.mobile.spec.ts` (24), `e2e/support/{chat,reader}.ts`.
- `e2e/inviti.old-schema-2.spec.ts` (4) and project `old-schema-2`: new code on the release 2 schema.
- `scripts/check-invite-files.ts`.
- Brought up to date: `rsvp.tools`, `rsvp.invitati`, `rsvp.couple`, `cross-browser`, `a11y`, `themes`, `inviti.couple.mobile`, `invitati.sala.desktop`. "Condividi between WhatsApp and Copia" is now proved without the couple's names, the only case where those three buttons remain.

## AC coverage

| AC / BR | Proof |
|---|---|
| AC9 | percentage, Annulla, Prepara il video, browser without encoder; real files below. The 60 s and 5 min limits: unit only |
| AC10, BR16 | file type, size, text and clipboard read from the share; the guest's page while the panel is open; cancelled, failed, second send cancelled; Annulla, also after a reload; download with and without "L'ho mandato" |
| AC11 | queue of three: one skipped, one undone, closed and resumed; switch off; REV3-12; same place for the buttons |
| AC12, BR11 | date and names, reason, sent again, mark gone, same link; order alone is not a change; after a message nothing to resend |
| AC18, BR12, BR18 | "Com'era" after date, names, style and time changed; message only; sender; read-only; deleted person |
| AC19, BR4 | no date, no couple names, address in the phrase (REV3-15) |
| BR1 | 13 names, division from sheet and queue |
| BR13 | two partners: the queue skips who was sent meanwhile; one cancels the other's send |

## Real videos (`npx tsx scripts/check-invite-files.ts`)

This Mac, Chrome 159 and Playwright's WebKit 27.2 (Safari's engine, not Safari). All 12: 720x900, 12.30 s, H.264 baseline (`avc1.42e01f`), no sound, index first, last 1.9 s still, last frame equal to the scene at rest. System fonts, not the invitation's.

| MB (time to make) | Ceralacca | Fioritura | Fedi | Nero e oro | Champagne | Luci |
|---|---|---|---|---|---|---|
| Chrome | 5.01 (1.6 s) | 5.37 (1.5 s) | 4.54 (2.2 s) | 5.21 (1.5 s) | 5.35 (1.4 s) | 5.21 (1.4 s) |
| WebKit | 5.18 (0.8 s) | 5.45 (0.7 s) | 4.89 (1.2 s) | 5.24 (0.7 s) | 5.38 (0.6 s) | 5.28 (0.6 s) |

Two of the twelve last frames were also looked at by eye (Fedi, Nero e oro): readable.

## Findings

| ID | Severity | Evidence | Finding | Proposal |
|---|---|---|---|---|
| QA4-1 | low (T22) | `src/features/rsvp/QueueInvites.tsx`, `guard` on `onClickCapture`; "Annulla" is drawn by `QueueSlot` through a portal, so React sends its click there too | In the first 600 ms after a send, "Annulla" of "Appena segnato" does nothing and says nothing. It is not where a double tap lands. Found by a test faster than a finger | Leave it, or let the strip's own buttons through |
| QA4-2 | low (T18, note) | trace of the sheet with software rendering: server answer in 20 ms, page still for about 4.7 s | Without a graphics card, preparing the scene holds the page when the sheet opens. Same cause as in release 2; not seen with a GPU | Watch it on the oldest phone (manual check 24) |

## Failures met, all on the test side

1. `inviti.old-schema`: a request dropped when the login page goes away counted as a problem, sometimes. It now uses `watchProblems`, which leaves out only aborted requests.
2. `rsvp.tools`, queue: Annulla tapped inside the 600 ms (QA4-1). `queueAt` waits for the page's clock to pass that window.
3. Chat spec with software rendering: 13 failures after the stand-in became cheaper, because QA4-2 fell inside the 5 s limit. The limit is 30 s there, every wait is still for a state.
4. Three specs gave and took away the same rows of `role_permissions` for the read-only member and could disturb each other: now one at a time, on a database lock.

## CI lines proposed (`e2e-full`, step "New code on the old schema")

```yaml
          npx supabase db reset --version 20261223200000
          npx playwright test --project=old-schema-2 --reporter=list --output=test-results-old-schema-2
          npx supabase db reset --version 20261222200000
          npx playwright test --project=old-schema --reporter=list --output=test-results-old-schema
```

Add `test-results-old-schema-2/` to the uploaded paths. No other project list changes. Extra time here: about 3 min of `e2e-mobile` with two workers and no GPU, before the split in two (plan: +5).

## Only a real phone can prove

The share panel of iPhone and Android; whether the mark leaves while it is open; the caption in WhatsApp and Telegram; the video played there; time and heat on an old phone; a locked screen half way; a panel that never answers. `manual-checks.md`, release 3.
