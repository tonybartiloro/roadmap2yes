# FEAT-2026-039: code review of the themed loading and the complete test page (security round)

Verdict: approved (round 3: the fix of the stuck fade, no finding; REV-1 to REV-8 closed). No security defect found. pgTAP and e2e not run by the reviewer.
Scope reviewed: `origin/main..d085c8be` (`c6abb7b5`, `390f7050`, `70a557f9`, `fdbdc8bc`) on `feat/caricamento-e-prova`; round 2: `d085c8be..91fa8bbc`.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should-fix | `src/features/invites/public/InviteLayer.tsx:395-397`; `invite.module.css:260-262` | [run] While the loading is there "Apri" is `visibility:hidden`, but `checkVisibility()` without options is still true for it, so it is the last Tab stop. Chromium, same DOM and handler: `layer -> Salta -> BODY -> Salta`. Shift+Tab on the first stop is swallowed. | The keyboard leaves the modal dialog: the case the trap exists for. New with this change. | `checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true })` in the filter; e2e: Tab during the held engine stays in the layer. | Fixed (`0d425d6c`): property passed to the filter, Shift+Tab from the dialog kept in; unit and e2e. | Closed (round 2): [run] Chromium, same static page: `layer -> Salta` and it stays there on Tab and Shift+Tab. |
| REV-2 | should-fix | `src/features/invites/couple/InvitePreview.tsx:192-220`, `:64` | [run] The couple's preview has no time limit: an engine that never answers leaves the loading for ever and the still card at `opacity-0` (probe: after 10 minutes). A stalled download does not call `onFail`. | Before, the card stayed visible with a spinner. The request keeps the still picture as fallback for a slow download. | A timer of `LOAD_LIMIT_MS` that does `setWait(null)` (the phase can stay `loading`); unit test. | Fixed (`0d425d6c`): after `LOAD_LIMIT_MS` the still card; a late animation is still shown. | Closed (round 2): [run] unit test. The late animation replacing the card is what the preview did before; documented. |
| REV-3 | should-fix | `docs/technical/architettura.md:208-210`; `docs/functional/inviti.md:412-417` | [read] The docs still say the page shows the closed envelope with the names, and that the engine starts "when the envelope is visible". Themed loading, the 10 s arrival limit, data saving and scripts not arriving are nowhere. | Docs must say what the guest sees (project docs rule). | One paragraph in each: loading per style, when the flat envelope takes its place. | Fixed (`0d425d6c`). | Closed (round 2): [read] both documents. |
| REV-4 | should-fix | `supabase/tests/test_page.test.sql:87-90` | [read] "day, place and deadline are those of the page": no location is decided and no deadline set, so place and deadline compare null with null. No case on `test_page` for a place saved for another location, programme off or gift list hidden. | The assertion does not prove what it says. These are the switches that keep content off a test link (today covered only through the shared SQL). | Decide the location and set a deadline; add the three "off" cases. | Fixed (`91fa8bbc`): location and deadline set, three "off" cases. | Closed (round 2): [read] only; pgTAP not run (database being rebuilt). |
| REV-5 | nit | `InvitePreview.tsx:204-215` | [run] Content changed inside the 700 ms window: the new `onReady` reveals at once but the old timers stay, so the loading comes back over the animation (`played` 1, loading true) and it restarts (`played` 2). | A visible flash and replay. | `handOver.current.forEach(clearTimeout)` at the start of `reveal`. | Fixed (`0d425d6c`). | Closed (round 2): [run] unit test. |
| REV-6 | nit | `InviteLayer.tsx:418-427`; `invite.module.css:268-270` | [run] `data-flat`, set by the early script, stays on the node after `switch`: state says loading (`data-wait="loading"`), CSS hides it and shows the flat envelope. Only: scripts later than 10 s, "Apri" tapped before React, two invitations. | State and picture disagree. | Remove the attribute in `seeOther`. | Fixed (`0d425d6c`). | Closed (round 2): [run] unit test. |
| REV-7 | nit | `src/app/(public)/rsvp/prova/[ticket]/page.tsx:54-64`; `src/features/invites/test/answer-action.ts:31-32` | [read] The page shows today's deadline, the answer uses the ticket's. Deadline moved or removed after the test was made: open form with the new date, then "closed" with the old one. ADR-0020 records it. | The test behaves unlike the guest page. | Hand the live deadline to `answerWithDay` in the same closure as the programme. | Fixed (`91fa8bbc`): the page's deadline goes to the answer in the same closure. | Closed (round 2): [run] unit test; same rule as the database (`today > on`). |
| REV-8 | nit | `src/features/invites/test/prepare.ts:150-154`; `docs/functional/inviti.md:202` | [read] The doc says "if something is off the sheet says so"; the line covers only map, story and clothes. Cover, programme, gifts, photos and a place no longer confirmed give no line. | The user's question was about map and programme: with the programme off there is no hint and nothing after the yes. | Add the programme (and cover) to the line, or name the three parts in the doc. | Fixed (`91fa8bbc`): place, map, programme, story, clothes, cover, by the guest page's rules. | Closed (round 2): [run] unit cases; [read] same rules as the SQL, readable with `guests/read`. |

## Security of the test page: what was checked, all as intended

- Ticket opened again in page, photo route, calendar route and answer; altered, expired or old tickets read nothing. The wedding id is sealed by the server from the user's own RLS read, never taken from the browser.
- [run] `r2y-prove`, `pg_proc`: `test_page*` executable by `service_role` only, private functions by nobody else, `search_path` set on all. `create or replace` keeps grants; results of `rsvp_page`, `rsvp_info*`, `rsvp_programme`, `photo_card` read as unchanged (`photo_card` cannot become null: `photo_link` already needs `enabled`).
- Wedding id not in HTML, address or calendar; logs are fixed lines; `Referrer-Policy: same-origin`, `no-store`; photos cached privately as on real links. The programme travels in the action closure, encrypted by Next.
- Parts off and unconfirmed place use the same SQL as real links. Party test gets party and common moments only. No guest data: names come from the ticket, gifts are never "mine". Nothing writes: forms of the gift list go to a no-op.
- No rate limit on reads with a valid ticket: acceptable. Only a member with `guests/write` can make one, it lasts 72 hours, and successful reads of a real link are not counted either. A removed member keeps reading for those 72 hours (no revocation, ADR-0015).
- New code on old schema: page of the ticket alone. Old code on new schema: additive.

## What else was checked

- [run] Unit: `features/invites/public`, `invites/test`, `InvitePreview`, `rsvp/prova`, `public-rpc`, `service-role-grants`: 321 pass. Probes for REV-1, 2, 5, 6 on a scratch copy and a static page.
- [read] Reducer and timers (tap before hydration, ready during the fade, "Salta" during the loading, second invitation, "Rivedi", unmount), music only after a tap, no-JS and reduced motion (loading hidden, form not covered). Public repo: only invented names in the diff.
- Not run: pgTAP, e2e, build, `check:invite`, typecheck, a real phone or screen reader.

## Round 2 (`d085c8be..91fa8bbc`)

- [run] Unit: `features/invites/public`, `invites/test`, `InvitePreview`, `rsvp/prova`: 271 pass. `npm run typecheck`: clean.
- [read] The diff. `deadline` in the closure is encrypted like the programme. `answerTest` is a public action, so its new fourth argument can be forged: it only changes the answer given to that caller, nothing is read or saved.
- [read] Focus after the fade unchanged: "Apri" takes it only if it is still on the dialog; who has tabbed to "Salta" keeps it.
- Not run: pgTAP, e2e, build, `check:invite`, a real phone or screen reader.

## Round 3 (`91fa8bbc..d2e72ec4`, `src` and `e2e`): approved

- [read] `show` now draws one still picture; the loop starts only with `idle()` or `play()`. Layer: `idle` when the engine turns `ready` (arrival, "Rivedi", second invitation, flat fallback) and on a reload already on screen; a tap while waiting works in either effect order. Preview: every way to `ready` goes through `reveal`, which calls it (first time, reload, late after the limit, reduced-motion "Rivedi").
- [read] Hidden: `show` cancels the loop; a resize draws one frame, no loop. Context loss and resize errors do not depend on the loop. No time jump: `run` restarts the clock; the quality governor treats a gap as a fresh start or settles again. `freeze` still wins over `idle`.
- [read] `090ba232`: padding of the notice box only.
- [run] `features/invites`, `features/rsvp`, the two guests tests of the invitations: 1519 pass, 9 fail only because I ran them from another folder (music files); `features/invites/files` from the worktree: 92 pass.
- Not run: e2e (so the slow-machine fix itself is not reproduced by me), pgTAP, build, typecheck.

## Questions for the developer

1. 10 s limit on arrival: answered, intended (one picture swapped for another is disliked; "Rivedi l'invito" tries again).
2. ADR-0020: answered, stays `proposed` until the user's yes, asked together with the publication. ADR-0015 to be annotated then.
