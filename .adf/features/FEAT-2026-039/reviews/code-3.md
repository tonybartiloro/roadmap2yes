# FEAT-2026-039: review of the open-family block in narrow lists (Persone)

Verdict: changes requested (one should-fix, in the test; the UI code is correct)
Scope reviewed: `git diff origin/main -- src/features/guests e2e/nuova-grafica-2.spec.ts` (uncommitted).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should-fix | `e2e/nuova-grafica-2.spec.ts:1650,1660-1661` | The test does not prove the band exists. Without the `h2` class (`GroupHeader.tsx:193`) `band` is transparent: still different from `block`, and equal between the two groups. All asserts pass. | The band is what parts two open groups in a row; it can be lost with a green test. | Add `expect(open.band).not.toBe(none)`. | | |
| REV-2 | nit | `e2e/nuova-grafica-2.spec.ts:1643` | Only 320 and 390 are tried: "wide lists unchanged" and "Senza gruppo unchanged" are not asserted. | A lost `@max-[400px]:` prefix would tint the desktop list unnoticed. | One wide width with an open group: block and `h2` transparent, no 8 px strip. | | |
| REV-3 | nit | `src/features/guests/GuestList.tsx:271` | Tapping a closed group right after an open one removes its strip, so its name jumps up 8 px under the finger. | Small layout shift; follows from "no strip between two open groups". | Accept, or keep in mind for the phone check. | | |

## What was checked
- Scoping: every new section and `h2` class is `@max-[400px]:` (complement of `@min-[400px]:`). The unprefixed avatar classes sit inside `@min-[400px]:hidden`. "Senza gruppo": no `data-open`, no band, not a sibling of the groups. Wide lists unchanged.
- Merging: `border-muted` replaces `border-card`, `border-2` stays; `border-t-muted` and `border-t-8` both stay. The `[data-open]+&` rule outweighs `divide-y` (zero specificity).
- Defaults: closed (phone, or above 100 people) gives no tint and no strip. A narrow list on a screen from 768 px opens by default and is tinted, consistent.
- Contrast, computed for 4 themes, light and dark: text on the band and on the tint is at least 5.0:1 (lowest: muted text, giardino light); input borders (checkbox, outline button) at least 3.1:1 on both.
- Current row, hover, "Sposi"/"Testimone" pills: still `bg-muted`, now about 1.1:1 on the tint (1.2:1 on card). The current row keeps its 3 px primary bar. Acceptable.
- Selection mode and "Scegli tu" rows: no colour or layout problem found. No horizontal edge moves.
- Look: tint and strip are deliberately light (strip against tint about 1.1:1, against the closed row about 1.2:1). Worth one phone screenshot for the user, light and dark.
- Not run: e2e, build. Axe in the new test covers only the seeded theme; the other themes rest on the computed ratios.

## Questions for the developer
None.
