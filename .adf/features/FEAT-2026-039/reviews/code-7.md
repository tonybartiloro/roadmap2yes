# FEAT-2026-039: code review of follow-up 6, "liquid glass" in the app and the shared public pages

Verdict: changes requested (2 should-fix, 5 nit, no blocker)
Scope reviewed: commit `774fb961` (range `e4096e6a..774fb961`)

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should-fix | `src/features/guests/SeatMenu.tsx:44` (comment at line 40) | The seat menu still uses `bg-popover`, which now means `--glass-sheet` (86% of card), with no blur. The names and buttons of the seat list show through it, sharp, both in the table panel and in the phone sheet. The comment "it is `fixed`, so nothing clips it" is also no longer true in the sheet: `backdrop-filter` makes `glass-sheet` the containing block of fixed children, and the sheet has `overflow-y-auto`. | The only popover left translucent and unblurred. The others got `glass-sheet`. | Use `glass-sheet` (drop `bg-popover` and `shadow-bar`) or `bg-surface`. Open the menu of the last seat in the phone sheet to see it is not cut, and fix the comment. | | |
| REV-2 | should-fix | `src/themes/glass.test.ts:62-70`; `src/themes/glass.ts:12` | Over a filled button the test checks only `foreground` on the bar. Other pairs that are rendered there fail 4.5:1. Current menu entry (`primary` on `tint` on float) over `primary`: 3.80-4.13 (velluto both modes, mediterraneo both, giardino and provenza dark). `muted-foreground` (preview banner, selection bar) over `primary` in dark: 3.70 giardino, 4.11 mediterraneo. `destructive` in dark over `primary`: 4.31 giardino. Computed from `themes.css` with a solid colour under the glass: the worst case, the blur dilutes small buttons. | The doc says texts are checked on the colour really painted. Full-width filled buttons scroll under the menu and the bars. | Add these pairs to the "over a filled button" test and raise `float` until they pass (mostly dark, about 0.84). Or keep the values and write in the doc that it holds only while content scrolls under. | | |
| REV-3 | nit | `src/features/photos/public/gallery/Gallery.tsx:232` | The sticky day title keeps `bg-background`, a flat band. Behind it the page now has the coloured lights. | A visible stripe across the guests' gallery, also when not stuck. | `glass-float` (without the shadow) or `glass-foot`. | | |
| REV-4 | nit | `src/features/guests/SelectionBar.tsx:200`; `src/features/photos/couple/PhotosScreen.tsx:679`; `src/components/ThemeGallery.tsx:218` | `shadow-lg` / `shadow-md` come after `glass-float` in the built CSS and replace its `box-shadow`. | These three bars lose the light rim and the common bar shadow. | Remove the `shadow-*` class. | | |
| REV-5 | nit | `src/components/HelpLink.tsx:50`; `PageHeader.tsx:36`; `BrandLink.tsx:19`; `features/guests/GuestsScreen.tsx:697` | `glass-float` (real blur) on header buttons that scroll with the page: nothing passes under them. Up to 3 more blur layers on a phone page. | Against the rule written in `architettura.md` ("blur only on what floats"). Phone cost. | `bg-card shadow-card`, as the other things lying on the page. | | |
| REV-6 | nit | `src/app/globals.css:300` | The full-colour fallback does not list `forced-colors: active`. Forced colours keep the alpha of backgrounds, and a custom palette does not match `prefers-contrast: more`, so sheets and menus stay see-through. | Accessibility fallback. | Add `(forced-colors: active)` to the media query. | | |
| REV-7 | nit | `src/features/decisions/CompareOptions.tsx:16` | From 768 px the label column is still `bg-surface`, a full white column inside a glass card, though nothing passes under it there. | Looks like a mistake beside the glass columns. | Add `md:bg-transparent`. | | |

## What was checked

- `bg-card`, `bg-background`, sticky, fixed, negative margins: apart from REV-1 and REV-3, what overlaps content uses `bg-surface` or a glass class. Toasts use `--card`; select, date, scenario and help popovers are portaled.
- Built CSS: variant utilities come after `gel` and `glass-float`, so `focus-visible:ring-*`, `target:ring-2` and the hover backgrounds win. `-webkit-backdrop-filter` is emitted. The fallback block survives the build with its three attributes, so it wins over `themes.css`; gallery previews with their own `data-theme` get it too.
- Fixed children under `backdrop-filter`: none besides the seat menu. Full screen preview uses the top layer.
- Invitations and save the date: the invite styles do not import the themes, the invitation layer paints its own ground. Reference emails: 43 files, only three hex colours changed (the darker tokens).
- Prettier also reformatted several touched files; read with `-w`, no change of behaviour seen.
- Run here: `glass.test.ts`, `css.test.ts`, `contrast.test.ts`, 61 pass. Not run by me: build, e2e, and no look in a browser.
- For information: Safari does not implement `prefers-reduced-transparency`; on an iPhone only "increase contrast" gives full colours.

## Questions for the developer

None.
