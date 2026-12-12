# QA review 1, FEAT-2026-014

## Step S1 (T2-T5), run 2026-12-12, local, port 3312, after `npm run build`

| Run | Result |
|---|---|
| `e2e/{brand,a11y,altro}.spec.ts --grep "\[S1\]"`, projects mobile and desktop | 18/18 passed |
| `login`, `guida`, `export`, `rsvp.tools`, `invitati.import.mobile` (existing, mention "roadmap2yes"), mobile and desktop | 129/129 passed |

No failures, no flaky tests seen (single run).

### AC coverage in S1

| AC | Tests | State |
|---|---|---|
| AC2 | brand: /accesso and onboarding (one img "roadmap2yes", before the h1, 320 px no sideways scroll); a11y: axe /accesso light/dark, Giardino and Velluto | covered (PublicShell). Static HTML: S2 |
| AC3 (Info) | altro: decorative logo next to the name, text name kept, no named img; a11y: axe Info light/dark, two themes | covered. Logged header: S2 |
| AC6 | brand: colour = `--primary` on /accesso in Velluto light and dark (and differs from Giardino) | covered for PublicShell; logged and RSVP: S2 |
| AC7 | brand: icon (ico, svg) and apple-touch read from the HTML, served 200 with the right type; manifest 192, 512, 512 maskable served, PNG sizes checked | covered |
| AC8 | brand: same-origin requests only on /accesso | covered (fonts/SVG content: unit) |
| AC4, AC5 | rsvp.public (S2); email: unit (T9a) | pending |

Not covered by e2e (by plan): maskable safe zone and tab legibility (T12 visual).

### Findings
None.

### Not run in S1
S2 cases: code had not landed yet (see below).

## Step S2 (T6-T9b), run 2026-12-12, local, port 3312, after `npm run build`

| Run | Result |
|---|---|
| `brand` + `a11y` `--grep "\[S2\]"`, mobile + desktop | 13 passed, 3 skipped by design (320 px cases only in mobile, desktop case only in desktop) |
| `rsvp.public -g "only what AC3 allows"`, mobile + desktop | 2/2 passed |
| `brand` "email [S2]" (partner invitation in Mailpit, Velluto wedding: 1 img, absolute `/brand/email/logo-velluto.png`, `alt="roadmap2yes"`), mobile + desktop | 2/2 passed |
| Full e2e, projects mobile + desktop | 625 passed, 19 skipped (existing), 1 failed then passed |

### AC coverage after S2
AC2 (static HTML /email/disattiva), AC3 (10 logged routes at 320 px, desktop alignment), AC4 (RSVP logo before the h1, `--muted-foreground`), AC5 (invitation email, theme file, alt), AC6 (logged header in Velluto light/dark) are all covered by passing tests. The 429 page is covered by unit tests and `tests/acceptance/rsvp.test.ts:371`.

### Findings
- QA-8 (low, flaky): `invitati.mobile.spec.ts:299` ("delete a person ...") failed once in the full run (9 workers): axe `color-contrast` on `li[data-index="1"] > div[data-content] > div[data-title]` with the sheet open (line 365). Re-run alone, 5/5 passed. The node is a list row behind the sheet, not the header or the logo; probably a sheet fade-in still running under load. Not caused by this feature as far as seen, but not proven (not run on `main`). A flaky test is a bug: the developer who owns Invitati should wait for animations to end before axe there (`getAnimations().length === 0`, as `a11y.spec.ts` does).

- QA-8 fixed: `invitati.mobile.spec.ts` waits for finite animations before axe in the two sheet cases (50/50 over 5 repeats on mobile).

## Rerun dopo design-1 (12de589, 74db5b3), 2026-12-12

`e2e/altro.spec.ts` now expects the decorative `Mark` (viewBox 64x64) on Info. After `npm run build`, mobile + desktop, port 3312: `altro` + `brand` (S1+S2) + `invitati.mobile` 51 passed, 3 skipped by design; `a11y` brand cases 8/8 passed. No failures.
