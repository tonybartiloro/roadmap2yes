# FEAT-2026-039: code review of the column estimates and the invitation on a computer

Verdict: approved (round 2: REV-1 to REV-4 closed, nothing open)
Scope reviewed: `c2ae9c4a`, `ff8ebe12`, `66dc2862` on `feat/pagina-matrimonio`. Not reviewed: the uncommitted e2e, CI and stand-in files.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | blocking | `src/features/invites/public/invite.module.css:344-347`; `early.ts:33` | [run] `container-type: size` on `.layer` (window ≥ 560×560) meets the `<noscript>` rule `height:auto!important`: size containment makes the height ignore the content, so it is **0**. Measured with the real CSS and rules, JavaScript off: layer 0 px and page starting at y=0 at 1280×800 and 1920×1080; 776 px at 390×844. The card is painted over the RSVP page. Also the trial page. | Without JavaScript on a computer the guest sees the invitation on top of the form, which it covers (the column is positioned). The mobile no-JS tests cannot see it. | Add `container-type:normal!important` to the first rule of `NO_SCRIPT_CSS` (run: 492 px, page flows below; `cqh` then falls back to the window). Add a no-JavaScript check at a desktop size. | Fixed as proposed, unit test on the rule (`InviteStage.test.tsx`). Looked, JavaScript off, 1280×800, 1920×1080, 1366×650, 390×844: layer static, the page starts where it ends, "Invia le risposte" is the top element. Scripts blocked or never answering: the layer covers as designed (full height), and the early script gives the form back ("Salta", or "Apri" then "Rispondi"). The desktop e2e check is left to the e2e owner. | Closed (round 2): [run] JavaScript off, committed CSS and rules: at 560×600, 1280×800, 1366×650, 1920×1080 and 390×844 the page starts where the layer ends and the send button takes the click. The unit test guards the rule; a desktop layout check in e2e is still to be written. |
| REV-2 | nit | `src/features/rsvp/public/RsvpClosed.tsx:98-102`; `GuestPageView.tsx:199-210` | [read] The closed view never passes `photosButton`. That is the view in which uploads open (from the day before), so the photo card is estimated 62 px short. | The estimate this commit set out to make true; the columns may be shared wrongly. | Pass `Boolean(card?.button)` through `RsvpClosed`, as `momentLines` is. | Fixed: `photosButton` passed by `GuestPageView` through `RsvpClosedGate` and `RsvpClosed`. | Closed (round 2): the prop reaches `arrange`. |
| REV-3 | nit | `invite.module.css:348-362` | [run] From 560 to about 700 px with two invitations the button row wraps: at 600 px high the panel is at 474-588 and the picture ends at 496, so it covers its foot by 22 px; in `immagini-finali/invito/dopo-champagne-560x600.png` (still card) the panel is cut at the bottom and needs a scroll. | `--foot: 104px` assumes one row. Only background and petals are covered in what I saw. | A taller `--foot` (and column margin) below about 720 px when there are two invitations. | Fixed: at 560-739 px with two invitations `--foot` 148 px and 200 px kept under the column (floor 230 px). At 600 px high: 560 wide, card ends at 468, row at 474; 700, 739, 740 wide: card ends at 518, row at 524; no scroll. | Closed (round 2): [run] with a full-height card stand-in, the picture ends above the panel at 560×560, 560, 700 and 739×600. With the longest month and "al matrimonio" the row may still wrap just above 739 px (22 px of the picture foot, fallback font): not worth a change. |
| REV-4 | nit | `src/features/rsvp/public/columns.test.ts:68-69` | [read] "Real heights, so the empty band is checked and not only the choice": the two tests assert only the arrangement. | The comment promises a protection that is not there. | Reword the comment. | Reworded. | Closed (round 2). |

## What was checked

- [run] Unit tests of `features/rsvp/public` and `features/invites/public`: 273 pass. Headless Chromium on a static copy of the layer with the real stylesheet (scripts in the session scratchpad; no server).
- [read] Columns: `arrange`, `inviteLines`, `programmeLines` are pure, fed by server props and saved state only, so server and browser agree and nothing moves while someone types. After an answer a programme, story, dress or photo card may change column and be remounted: none holds state; answers (with the form and the focus) and gifts never change parent. Without JavaScript the same code runs on the server. Reading and focus order: as before (answers first in the code, phone order by CSS), accepted in the plan.
- [read] Layer: phones and landscape phones keep their layout (the new layout rules need 560×560; only the fade timing of the envelope is for all), as does 200% zoom on a laptop; long names wrap and the still card scrolls; reduced motion and the second invitation use the same rules; the trial page's band is counted by `100cqh`. No renamed selector. The stylesheet is imported only by `InviteStage`, `InviteCard` and `art`, and every new rule is under `.layer`: previews, save the date thumbnails and the video, postcard and GIF renders are untouched.
- Pictures seen: `rev/col-*` (four) and `invito/` (eight). `c2ae9c4a`: two class changes, nothing to say.
- Not run: e2e, build, `check:invite`, typecheck, a real phone.

## Round 2 (`66dc2862..9a1dfd61`)

- [run] The same unit tests: 273 pass. `tsc --noEmit`: clean. Headless Chromium on a static copy, as above.
- [read] The diff. `.layer:has(.also)` comes after the rule it overrides, with the same weight.
- Not run: e2e, build, `check:invite`, a real phone.

## Questions for the developer

None.
