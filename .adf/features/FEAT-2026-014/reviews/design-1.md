# FEAT-2026-014 — design review, round 1 (visual check, T12)

Verdict: approved (no blocking findings; 2 should, 4 notes)
Scope reviewed: built feature on `feature/FEAT-2026-014-logo-favicon`, dev server on 3302, built-in browser, local fake user and local Supabase/Mailpit. Viewports 320x640 and 1280x800 (desktop for header on Budget and /accesso). Themes: Giardino light/dark, Sera light/dark, Art déco dark.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Owner | Response (author) | Closed |
|---|---|---|---|---|---|---|---|---|
| DES-V1 | should | `/altro/info` at 320 px: logo (mark + wordmark, 24 px) sits next to the text name "roadmap2yes" | The app name is read twice side by side ("roadmap2yes roadmap2yes"). design.md asked for a 32 px decorative logo next to the name | Looks like a duplicate on the one screen that is about the app name | Use the mark only (32 px) next to the text name, or drop the text and keep the logo with `aria-label` | T5 (Info) | | ❌ |
| DES-V2 | should | Mailpit message "Mario ti ha invitato" (Sera): `<img ... style="...font:700 18px/33px Georgia">`; with a broken image URL, Chrome shows the broken-image icon and clips the alt text under it | design.md says alt style 15 px; built 18 px on a 33 px box. In Chrome the alt text is cut; real "images blocked" in Gmail/Apple Mail was not tested | The fallback must keep the name readable | Use 15 px as in design.md (or `font:700 14px/33px`), keep `display:block`; check once in a real client | T9a | | ❌ |
| DES-V3 | note | Email with Sera logo: terracotta logo over a green title and button | Expected (D9: palette stays Giardino until R-16); mixed accent colours in one email | Cosmetic, known | None now; solved by R-16 | T9a | accepted: R-16 | ✅ |
| DES-V4 | note | `favicon.ico` 48x48 has a solid green background, `icon.svg` is transparent | The two favicons look different in a light tab | Minor consistency | Fine as is; if desired, give the .ico a transparent background | T3 | | ❌ |
| DES-V5 | note | RSVP header: logo has `mb-2` (8 px); plan said `mb-4` | Gap between logo and couple names is small but looks balanced at 320 px | None | Keep | T7 | | ✅ |
| DES-V6 | note | Tab order: skip link, 6 nav links, then "roadmap2yes, home" | The logo link comes after the navigation (nav is first in DOM) | Keyboard users pass 7 links before it; acceptable and consistent with the existing shell | Keep | T6 | | ✅ |

## What was checked (all as designed unless listed above)
- Logged header, 320 px: Home, Percorso, Invitati, Budget, Scelte, Regali, Altro, Info: 44 px high, link `roadmap2yes, home` to `/`, logo 24 px, aligned to the 16 px content margin, h1 at y 56-62 (about 32 px lower than before), no overlap with `PercorsoHeader` (second `header` at y 56), no horizontal scroll. Desktop (Budget, 1280 px): header aligned with the content column, rail untouched.
- Focus ring on the header link: visible (2 px ring in the theme colour, rounded). Colours follow the theme: Giardino `#43573f`/`#a9c3a5`, Sera light/dark, Art déco dark.
- /accesso at 320 px (Giardino dark): logo 28 px above the h1, no link, accessible name "roadmap2yes", h1 not displaced. Desktop: logo top-left, form centred (as the old text name).
- RSVP page (guest link created from the app, Sera light and dark, 320 px): logo 24 px, `text-muted-foreground`, no link, couple names and date stay the protagonists.
- `/email/disattiva` (invalid token, light): inline logo, readable; its CSS has the dark variant (`prefers-color-scheme`).
- Icons: `manifest.webmanifest` lists 192, 512 and 512 maskable; `apple-icon.png` 180, `icon-192/512/512-maskable.png`, `icon.svg` (light/dark colours inside), `favicon.ico` all load, square, mark centred; maskable mark sits well inside the 80% circle.
- Email: Sera theme gave `logo-sera.png` (200, 140x33, colour `#9C4A3A`), the other palette stays Giardino; the older invite shows `logo-giardino.png`. The 12 PNGs exist in `public/brand/email`.

## Not checked
- Onboarding (uses the same `PublicShell` as /accesso, not rendered: needs an account without a wedding), `/servizio`, `/su-invito`, `/invito/{token}` (logged-in redirect; same shell), the blocked RSVP page (needs triggering the rate limiter) and the neutral RSVP 404 (intentionally without logo).
- /guida and sub-pages (not measured), light mode on /accesso (emulation did not switch the stored mode), a real "images blocked" email client, favicon in a real tab strip (the pane has none), iOS home-screen icon.
- Test data left in the local DB: guest "Prova Logo" with an RSVP link, and an email invite to `logo-check@example.test` (pending, revocable). Theme restored to Giardino, mode "Come il dispositivo"; the browser session was logged out.

## Questions for the developer
None.
