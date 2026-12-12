# FEAT-2026-014 — code review, round 1

Verdict: approved (round 2: all findings closed; REV-7 width rounding left as a non-blocking note)
Scope reviewed: step S1, `78abaa2..37c8323` (T2 3c52679, T3 91e3db1, T4 37c8323, T5 9a4bd70), against brief AC1-AC3/AC6-AC8, plan T2-T5, design.md. Round 2: `37c8323..5d16083` (e953c8e, bd453dd, 5d16083).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | blocking | `scripts/gen-icons.ts:59-62`, `scripts/icons.ts:22-25`, `scripts/icons.test.ts:70`; `public/brand/logo-*.png` | The 12 email PNGs were written to `public/brand/logo-{id}.png` (served at `/brand/logo-{id}.png`), but the plan (Solution 3, Test plan, T9a) and `e2e/brand.spec.ts:148` use `/brand/email/logo-{id}.png`. | The URL is a contract between T3, T9a (`src` in the email) and T10; `brand.spec.ts` would get a 404. | Write to `public/brand/email/`, move the 12 files, update the unit test path. | Fixed (e953c8e), see Risposte T3 | ✅ verified: files under `public/brand/email/`; script and test paths match plan and e2e |
| REV-2 | should | `public/brand/`; plan T3 line 52 | `public/brand/logo.svg` and `mark.svg` (AC1) were not generated. | AC1: "il logo è un SVG nel repository"; `proposte/` is a design artefact. | Generate them in `gen-icons.ts` with `svgString` and test equality. | Fixed (5d16083) | ✅ `logo.svg`/`mark.svg` named, Giardino primary, equal to `brandSvg()` by test |
| REV-3 | should | `src/app/(app)/altro/info/page.tsx:36-39` | At 320 px the Info row could overflow (about 279 px of content in a 254 px row). | AC3: nothing cut at 320 px. | `min-w-0 flex-wrap`, or a 24 px logo. | Fixed (bd453dd), see Risposte T5 | ✅ `min-w-0 flex-wrap justify-end`, logo 24 px `shrink-0`; 320 px to be confirmed by the T10 e2e |
| REV-4 | should | `scripts/icons.test.ts`, `scripts/icons.ts:4-7` | Committed `icon.svg` never compared with `iconSvg()`; Giardino colours hard-coded. | Generated files and the catalog could drift without any test noticing. | Equality test; derive colours from `getTheme("giardino")`. | Fixed (5d16083) | ✅ colours from `getTheme(DEFAULT_THEME_ID)`; `icon.svg`, `logo.svg`, `mark.svg` compared with generators |
| REV-5 | note | `scripts/icons.test.ts` | Weak maskable and ICO assertions. | A wrong offset or a mark outside the safe circle would pass. | Farthest-corner test; per-entry ICO checks. | Fixed (5d16083) | ✅ safe-circle corner test and per-entry ICO checks (PNG signature, IHDR, RGBA). The RGBA encoder (e953c8e, fixes the build) is dev-only, with its own test |
| REV-6 | note | `scripts/icons.ts`, plan | Names differ from the plan (`iconSvg`/`tileSvg`/`buildIco`, `icon-512-maskable.png`, `svgString` options, `Logo` `size`). | Later tasks and docs read the plan. | Record in the plan change log. | Names kept; coordinator records them in plan/log | ✅ accepted |
| REV-7 | note | `src/components/brand/Logo.tsx:54`, `PublicShell.tsx:18` | Fractional svg width (`120.1666…`); inline svg gap in the header; no `size` means no width/height. | Cosmetic and a footgun for later callers. | Round width; `block` on the PublicShell logo. | `block` added and asserted; width rounding not done (`Logo.tsx` not owned by T5) | ✅ closed as note (rounding optional for the T2 owner) |

## Checked and fine
- Accessible name exactly once: `role="img"` + `aria-label`, no `<title>`; `decorative` gives `aria-hidden` with no role or label (real counts, not vacuous).
- No ids, `<text>`, `<image>`, `href`, `opacity`; only `currentColor`/`none`; geometry equals `proposte/logo-4-finale.svg` (stroke 2.6 >= 2.2, guarded by test).
- `svgString`: colour validated by a strict regex, tested with an injection string; other values are constants; no injection path.
- `icon.svg` swaps Giardino light/dark primary with `prefers-color-scheme`; no external reference; maskable mark inside the 80% circle (now tested); ICO valid with RGBA PNG entries.
- No new dependency; `gen:icons` is a dev script (`scripts -> src`, not the opposite), Chromium only for regeneration.
- Next 16 file conventions (`icon.svg`, `favicon.ico`, `apple-icon.png` in `src/app/`), manifest icons point to existing files; proxy matcher excludes `.svg/.png/.ico`; CSP untouched.
- `PublicShell`: `Logo` has no hooks or server API, so the client `error.tsx` files still work.

## AC coverage
AC1 ✅ (geometry, stroke, `public/brand/*.svg`) · AC2 ✅ (PublicShell unit; e2e and static HTML in S2/T10) · AC3 Info ✅ (decorative logo + name as text; 320 px confirmed by T10; header is T6) · AC6 ✅ for components (visual check T12) · AC7 ✅ · AC8 ✅.

## Questions for the developer
Answered: path is `/brand/email/` (plan wins); Info logo is 24 px.

## Risposte T3
- REV-1: fixed. Logos moved to `public/brand/email/logo-{id}.png` (script, test, `git mv` equivalent).
- REV-2: fixed. `gen-icons.ts` writes `public/brand/logo.svg` and `mark.svg` (`svgString`, Giardino primary, named); test asserts the files equal `brandSvg()`.
- REV-4: fixed. Colours come from `getTheme(DEFAULT_THEME_ID)`; test asserts committed `icon.svg` equals `iconSvg()` (so it is now uppercase hex, as in the catalog).
- REV-5: fixed. Maskable test computes the farthest drawn-mark corner from the centre (<= 0.4 of the side); ICO test reads each entry's offset/length and checks PNG signature and IHDR size and RGBA.
- REV-6: names kept (`iconSvg`, `tileSvg`, `buildIco`, `icon-512-maskable.png`): manifest, its test and e2e already use `icon-512-maskable.png`. Plan names to be updated in the next change log entry (coordinator).

## Risposte T5
- REV-3 fixed: Info `dd` is `min-w-0 flex-wrap justify-end gap-x-2 gap-y-1`, logo reduced to 24 px with `shrink-0`, name `min-w-0 break-words` (about 245 px of 254 even on one line; wraps otherwise). No unit assertion for the async server page; to be seen in the 320 px e2e/screenshot.
- REV-7 partly: `block` added to the PublicShell logo, asserted in `PublicShell.test.tsx`. Width rounding is in `Logo.tsx` (not my file).
