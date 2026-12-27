# FEAT-2026-039: code review of the gentle animations (quality and security)

Verdict: approved (round 3: REV-1 closed; REV-2, REV-3, Q-1 closed before; the nit REV-4 waits for the merge). No blocking finding, no security defect.
Scope reviewed: `origin/main..3748d52c`; merged with `feat/velocita-e-animazioni` (`5c614274`, no conflict) for the runs; round 2: `3748d52c..b1dd507b`, merged with `352a7c19` (no conflict).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should-fix | `src/components/motion/tick.ts:83-115` | [run] Two ticks 100 ms apart: at the second one "Tre", held at y=342, jumps to y=275 at once, under the drawing of the second ticked line, and slides again 400 ms later. The new held animation replaces the first one, but its offset is measured with the first still applied. The first timeout also clears `minHeight` while the second line is shown (read). Same path if a write fails inside the 340 ms (read). | Ticking two tasks in a row is normal; rows overlap and jump, and a third tap aims at a moving row. | Keep the pending closing in a module variable and end it (cancel, clear `minHeight` and timer) at the start of `tickTask`, before measuring; e2e with two ticks in a row. | Fixed in b1dd507b: a new tick ends the pending closing first (filled by the reviewer). | Open (round 2): [run] at 100 ms fixed. At 370 and 420 ms, during the 220 ms slide, the drawing still covers the next row (59 and 30 px): `release` sets `finish = null` before the two `slide` calls. Fix, tried on a copy (no overlap at 100, 370, 420): `slide` returns its animations and after them `finish = () => closing.forEach((a) => a.cancel())`; e2e with a second tick during the slide. Closed (round 3, `0537f397`): [run] second tick at 100, 370 and 420 ms: the next row starts where the drawing ends, phone and computer. |
| REV-2 | nit | `src/components/motion/new-yes.ts:6,17-21` | [run] One key for the whole device: after account A opened the app, account B of another wedding gets the celebration for answers written before. | "Each yes once" is per wedding, not per browser. | Put the wedding id in the key, or keep the value per wedding. | Fixed in b1dd507b: seen list per wedding, keyed by the first spouse's guest id. | Closed (round 2): [run] a second account with old answers: no celebration; one key each. |
| REV-3 | nit | `new-yes.ts:9,14`; `PeoplePane.tsx` (`NewYes`) | [run] Home, then Invitati within 3 s: the same yes is celebrated twice (Home 2 elements with `data-play`, Invitati 1). The cache meant for the two elements of one Home also answers the next page. | Intent: celebrated once. | Tie the cache to the look (for example the pathname in the key, or clear it on navigation). | Fixed in b1dd507b: the page is part of the look. | Closed (round 2): [run] new yes on the Home (2 marks), Invitati right after: none. |
| REV-4 | nit | `src/app/(app)/invitati/catering/loading.tsx` (branch of the catering sheet) | [read] The new skeleton has no `<Arrive />`; the other routes do. | The one page that would pop after the merge. | Add it when the two branches meet. | Left to the coordinator, at the merge. | Open until the merge. |
| Q-1 | question | `src/components/motion/motion.ts:43,52-57` | [read] Going back fades the page from opacity 0. With the swipe-back gesture of an iPhone, Safari first shows its picture of the previous page: does the content then blink? Not reproducible in Chromium. | A blink on every swipe would be "in the way". | Try on a phone; if it blinks, no movement for `back`. | b1dd507b: no fade when the browser already showed the step, or on a phone that cannot say. | Closed (round 2): [run] unit cases, e2e back and forward. The swipe on a real iPhone is still to try. |

## Checked and found as intended

- [run] `e2e/animazioni.spec.ts` on phone and computer: 12 pass (tap during the movement, two bar taps, back/forward, ticked line held, reduced motion, new yes). Unit `components`, `features/home`, `features/timeline`, `app/(app)` on the merged tree: 443 pass.
- [run] Merged build: `check:app` within every budget; `check:invite` OK, guest page 205.4 KB of 206 (0.6 KB left).
- [run] Tablet (820 px): `max-lg:overflow-x-clip` cuts nothing on the Home. Burst on the guest page covers no words.
- [read] No `fill` on page, skeleton and card animations, so a cancelled or never started one leaves the page as it is; the two held ones of the tick are cancelled by a timer. CSS ones use `backwards` under `no-preference`; dots rest invisible, the heart stays.
- [read] Decorations take no tap and are `aria-hidden`; the words of the ticked line are CSS content. No server/client mismatch found. No view transition, no new library, `will-change` nowhere.
- [read] Storage holds guest ids only, no names. No new data access, no new entry point.
- [read] Kept pages and prefetch of the other branch: movements follow `usePathname`, nothing keeps an old page mounted.
- Not run: WebKit, a real phone or screen reader, print of the app pages, lint, typecheck, pgTAP.

## Round 2 (`3748d52c..b1dd507b`)

- [run] Merged tree rebuilt: `e2e/animazioni.spec.ts` 14 pass (phone and computer); unit `components`, `features/home`, `timeline`, `guests`, `rsvp`, `app/(app)`: 1450 pass; typecheck clean.
- [run] `check:invite` OK, guest page 205.3 KB of 206; `check:app` within every budget. The CSS heart shows on the guest page and the built CSS has `-webkit-mask`.
- [read] The rest of the diff: no new defect. A line that comes back releases the card; the `popstate` flag is cleared by the next change of page.
- Not run: lint, WebKit, a real phone.

## Round 3 (`b1dd507b..9557d542`, REV-1 only)

- [run] Merged tree rebuilt: `e2e/animazioni.spec.ts` 14 pass, my two-tick probe 6 pass, unit `components/motion` 24 pass, typecheck clean.
- [run] The new unit test proves the fix: without the `finish` line after the slides it fails (`[]` instead of `[220, 220]`). It checks that the slides are ended, not that this comes before measuring; the figures above do.
