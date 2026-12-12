# FEAT-2026-014 — code review, round 2

Verdict: approved with should-fix items (no blocking findings)
Scope reviewed: step S2, `5d16083..4e4ea0f` (T6 158f4e8, T7 47e3395, T8 5f3d6f9, T9a 1cd59a0, T9b 4e4ea0f) plus the test-only commit b78dcbb (`accounts.invite-flow`), against brief AC2 (static pages), AC3-AC6, AC8, BR2, BR3, BR6, D2, D4, D5, D7-D11, plan T6-T9b and design.md. e2e (T10) not reviewed.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-8 | should | `src/lib/email/templates/layout.ts:40-46`, `templates.test.ts` | The planned check "the light `primary` of every theme has contrast >= 3:1 with the Giardino email card" (Test plan, Unit email) is not in any test (`scripts/icons.test.ts` has none either). The explicit `siteUrl` option is also untested. | The PNG colour and the `alt` colour come from the catalogue but sit on a fixed Giardino card (palette stays Giardino); a future theme could be unreadable with no failing test (AC5, AC6). | Add `it.each(APPROVED_THEME_IDS)` with `contrastRatio(getTheme(id).light.primary, DEFAULT_PALETTE.card) >= UI_MIN`, and one case passing `siteUrl`. Owner T9a. | | |
| REV-9 | should | `src/features/invitations/actions.ts:42-49` | `deps()` now always awaits `getActiveThemeId()` (cookies, headers, one DB query, timeout up to 1.5 s), even when `emailOn` is false. In production emails are off, so every invite, resend, change-email and temporary-code action pays for a value never used. | Needless latency and a DB round trip on the path that today is the live one; the plan only needs the theme when an email is sent. | `themeId: emailOn ? await getActiveThemeId() : undefined` (compute `emailOn` first), and keep the test for the email-on case. Owner T9b. | | |
| REV-10 | should | `src/features/jobs/supabase-job-db.ts:244,307`, `tests/integration/cron.job.test.ts` | The new `weddings.theme_id` query and its swallow-on-error are covered only by the fake db (`run-daily-job.test.ts`). The real loader is run by `cron.job.test.ts`, which has no theme assertion. A wrong filter or column would give `undefined` silently, so every email would be Giardino with all tests green. The error is not logged. | AC5 "tema del matrimonio, scelto all'invio" would be unverified end to end; a silent fallback hides regressions. | In `cron.job.test.ts` (or a loader test) set a non-default `theme_id` on the test wedding and assert it reaches the sent HTML; log the failed read with a value-free message if the job already has a logger. Owner T9b. | | |
| REV-11 | note | `layout.ts:38,43`, `invite.ts`, `reminders.ts`, `security-notices.ts`, `invitations/service.ts` | `LayoutInput.siteUrl` is never passed (plan: templates forward it like `palette`). The logo host therefore comes from the environment, while links use the injected `deps.siteUrl` / `ctx.siteUrl`. In `accounts.invite-flow.test.ts` the invite link uses `SITE` but the logo uses `localhost`. The local `alt` constant holds the style (`altStyle` would say so). | Same value in production (both call `readSiteUrl()`), so no bug, but two sources for one host and a dead option. | Forward `siteUrl` from the three call sites, or delete the option and its comment; rename `alt` to `altStyle`. Owner T9a. | | |
| REV-12 | note | `src/features/invitations/actions.ts:170,196` | `await deps(),parsed.data...` (missing space after the comma): not prettier-formatted. `format:check` is not in CI, but the repo is prettier-formatted. | Noise in later diffs. | Run `npm run format` on the files touched in S2. Owner T9b. | | |
| REV-13 | note | `blocked-html.ts:18`, `email/disattiva/html.ts:32` | The static pages show the logo at 32 px (`header svg{height:32px}`); design.md and the plan say 28 px (`PublicShell` uses 28). | Spec and code disagree; 32 is fine visually (width auto, nothing overflows at 320 px: about 137 px). | Keep 32 and update design.md at T12, or use 28. Owner T8. | | |

## Checked and fine
- AppHeader: one `<header>` in a `div`, so one banner (the other `<header>` elements in the signed-in area sit inside `main` and are not banners); one link with `aria-label="roadmap2yes, home"` to `/`, logo `aria-hidden` (name read once, no `img`, no heading); `h-11` target, same `px`/`max-w` as `main`; no `sticky`/`fixed` (asserted); `print:hidden`; focus ring is the repo's `focus-visible:ring-2 ring-ring` pattern; `main` `pt-6` to `pt-3`; `h1` untouched. Skip link still targets `#contenuto`. 320 px and the single-banner count are T10 e2e.
- RsvpHeader: logo is an inline `svg` with no link, no request, 24 px `text-muted-foreground` above the `h1`, not inside it; the test checks one named img, before the `h1`, no `<a>`, one heading. Used once per page (form or closed view).
- Static pages: inline SVG only, no `<img>`/`<script>`/URL other than the `xmlns` (asserted), no style attribute, so the existing CSP (`'unsafe-inline'`, no nonce in R1, `next.config.ts:19-29`) is unaffected; `--primary` light and dark from Giardino, 3:1 against `--bg` computed with `contrast.ts`; logo above the `<h1>` for all four disattiva pages and the 429; `APP_NAME` still used (title, button), so no dead import.
- Email URL safety: `themeId` is accepted only if `isApprovedThemeId` (exact match against the catalogue ids, so no `__proto__`, path or markup), else Giardino; `src` and `alt` are `escapeHtml`-ed; the style colour is a catalogue hex; user text never reaches the image. Tests cover `"><script>`, `../../x`, `GIARDINO`, empty and `undefined`, and `expectOnlyLogoImg` requires exactly one `<img` of fixed shape (not vacuous: counts and regexp on the `src`).
- `readSiteUrl()` throwing: every sending path already called it before rendering (`run-daily-job.ts:105`, `invitations/actions.ts:46`, `auth/actions.ts:309`), and the only other callers are tests (NODE_ENV test gives localhost; the template test stubs `NEXT_PUBLIC_SITE_URL`). No path that worked before can now fail: production, preview (`VERCEL_BRANCH_URL`), local and the cron job are unchanged. No other renderer outside `src/` (the worktree copy is ignored).
- Remote image privacy: URL static per theme, no token, no query, no recipient data; text name stays in the footer.
- Theme read failure: job (`weddingRow.error` to `undefined`) and `getActiveThemeId()` (documented never to throw, 1.5 s budget, falls back to cookie then Giardino) never stop sending; in `changeEmailAction` the call is inside the existing best-effort `try`.
- `deps()` async: all five call sites await it (`invitations/actions.ts:120,158,170,196,223`); no other `deps()` of that module exists.
- Tests: job test checks both reminder and digest (2 messages, each contains the theme file); auth test and `b78dcbb` cover temp-code, invite (theme and Giardino default) and the change-email notice. `expectOnlyLogoImg` replaced the old `not.toContain("<img")`.
- No new dependency, no schema or RLS change.

## AC coverage
AC2 static pages ✅ (unit; e2e in T10) · AC3 ✅ for the component (banner count, 320 px in T10) · AC4 ✅ · AC5 ✅ for URL, alt, fallback and theme flow, with REV-8 and REV-10 open · AC6 ✅ for static pages and components (RSVP/AppHeader colours are tokens already tested at >= 4.5) · AC8 ✅ · BR2, BR3, BR6 ✅ · D2, D4, D5, D7-D11 ✅.

## Questions for the developer
REV-13: is 32 px on the static pages intended (plan and design say 28)?

## Risposte T8
REV-13: fixed. Both static pages now use `header svg{height:28px}` (as PublicShell); a unit assertion on the 28 px rule was added to both test files.

## Risposte T9a
REV-8: fixed. Test "light primary of every approved theme >= 3:1 on the Giardino email card" added (`contrastRatio`, `UI_MIN`). No explicit-`siteUrl` case: see REV-11.
REV-11: dropped the unused `siteUrl` option (templates take no siteUrl, so nothing to forward); the logo host comes from `readSiteUrl()` only. A test with a different `NEXT_PUBLIC_SITE_URL` checks the host. `alt` variable renamed `altStyle`.

## Risposte T9b
REV-9: fixed. `deps()` computes `emailOn` first and reads `getActiveThemeId()` only when it is true; the email-on tests are unchanged.
REV-10: fixed. `cron.job.test.ts` has two new tests that set a non-default `theme_id` on a wedding and check the logo in the reminder (and Giardino for a default wedding) and in the Monday digest, through the real loader. A failed theme read is now logged value-free (`[daily-job] reading the wedding theme failed: <code>`) and still falls back to Giardino.
REV-12: fixed. Prettier run on all S2 files I own; only `invitations/actions.ts` changed.
