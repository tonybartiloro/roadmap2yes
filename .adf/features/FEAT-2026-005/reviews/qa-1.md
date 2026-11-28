# FEAT-2026-005 PR1: QA, integrated run (S3)

Run on bd05a24 + docs (HEAD 0dc707e), local Supabase stack, production build, one pass (QA-36).

## Results per level
| Level | Command | Result |
|---|---|---|
| pgTAP | `npm run db:test` | 25/26 files pass; **1 failure, environmental** (QA-1): `rsvp_public.test.sql` test 59. Passes on a clean `private.rsvp_attempts` |
| Unit | `npm test` | 117 files, 1626 tests pass |
| Unit, time zones | `npm run test:tz` (UTC, Los Angeles) | 1626 + 1626 pass |
| Typecheck, lint | `npm run typecheck`, `npm run lint` | clean |
| Integration + acceptance | `npm run test:integration` (SMTP env, `HEADERS_REQUIRED=1`) | 46 files, 952 pass, 2 skipped |
| e2e (all projects, as `e2e-full`) | `E2E_ALL_SERVERS=1 playwright test --workers=2`, ports 3310/3321/3322 | 400 tests: 396 pass, 1 skipped, **3 failed**, all in R-04 specs, fixed (QA-2); rerun of the 3 + siblings: 20/20 pass |

New T6 specs in the run, all green: `rsvp.tools` (mobile, desktop, 320 px), `rsvp.tools.time` (time), `a11y` (couple's tools, light/dark, 2 themes), `themes` (12 themes at night), `cross-browser` (WebKit card + queue).

## Findings
| ID | Severity | What | Owner | Status |
|---|---|---|---|---|
| QA-1 | low | `supabase/tests/rsvp_public.test.sql:159`: `is(count(*) from private.rsvp_attempts, :base_n)` fails with "have 1, want 93" on a database that earlier e2e/integration runs filled (93 limiter rows; the gate purges old rows between the two reads). Not a PR1 regression (no migration). After `delete from private.rsvp_attempts` the file passes. CI starts from a fresh DB so it stays green there; locally it fails after e2e. | developer (R-04 test; PR2 touches the file in T10) | open, suggestion: compare against rows of the test's own wedding/key, not the table count |
| QA-2 | medium | PR1 broke three R-04 e2e assertions (strict-mode locators): `rsvp.invitati.spec.ts:85` `getByText("Nessun link")` now also matches the card line "Non hai ancora mandato nessun link" (mobile, desktop); `rsvp.time.spec.ts:133` the expiry sentence is now in two menu entries ("Crea link per tutti" and "Invia i link"). App behaviour is right (design §1.4 asks for the sentence on both). | qa-engineer | **fixed** in the specs (scoped to `guest-group`; count 2 + `Invia i link` disabled); 20/20 pass |

## Flakes
None seen: the 3 failures were deterministic and the T6 specs passed in this run and in the earlier targeted runs (mobile, desktop, WebKit, time).
Environment note: a `next dev` server on port 3300 (and an old `next start` on 3201) were running on this machine and Playwright reuses an existing server; the run used free ports 3310/3321/3322 so it tested the fresh build.

## Not covered here (Gate C, manual, iPhone and Android)
- Real iPhone: home indicator and safe area under the sticky filter bar and the queue sheet (REV-30), keyboard over "Modifica il messaggio".
- Real share sheet (`navigator.share` "Condividi"), WhatsApp app hand-off and the return to the queue, clipboard permission in Safari (WebKit in Playwright does not grant it).
- VoiceOver / TalkBack on the Presenze toggles ("Sì 30, mostra solo loro") and the queue announcements.
- Read-only member: cannot exist in e2e (only the partner role has `guests` permissions); component tests cover the hidden actions.
