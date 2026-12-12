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

### Not run
S2 cases (logged header, /email/disattiva, RSVP logo, axe under the header): code not landed.
