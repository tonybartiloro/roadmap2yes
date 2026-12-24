# FEAT-2026-030 — code review, round 1 (server side, security and privacy)

Verdict: **approved**. No blocking finding. REV-1 to be fixed, or deferred with a reason, before release.
Scope reviewed: commits 3ee106c, 5e3ef31, 6e725ff, 50c16f4 (T1, T3, T4). Not reviewed: T2, T5, T6 and uncommitted files.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should-fix | `src/features/invites/test/prepare.ts:82`, `:142-149` | An invalid phrase on screen (91 characters, or `{nome}`) becomes `phrase: null`, and `chat` stays `ok`. Copy, WhatsApp and Telegram leave, the link page and the video show the default phrase, nothing says so. A phrase with a missing value (`{ora}` with no time) also falls back; `email.blocked` hides it if subject or text is invalid too. | AC16: the channel that uses an invalid text is off. The couple believes they tested their phrase. | `chatOf`: `if (!texts.phrase.ok) return textBlocked("phrase", texts.phrase.message)`. For video, the sheet needs a reliable signal: resolve the phrase first in `emailOf`, and T6 turns video off on `blocked.field === "phrase"`. Add both cases to `prepare.test.ts`. | Fixed: an invalid phrase blocks chat too (field "phrase", its own message); `emailOf` resolves the phrase before the other texts. A missing value leaves chat ok, as the real send (message yes, video no). Tests added. | ✅ 899302b; video off in `TestInviteSheet.tsx:111` |
| REV-2 | note | `src/features/invites/test/prepare.ts:58` | Guest ids of another wedding are refused by RLS only; `prepare.test.ts` uses a fake database and the integration test has one wedding. | This is the check that keeps another couple's names out of a test. | In `tests/integration/invite-test.route.test.ts`, a second wedding's guest id → `{ ok: false, why: "changed" }`. | Fixed: integration test with a second wedding (ids alone and mixed with own), run on the local database. | ✅ 899302b (test read, not run here) |
| REV-3 | note | `src/app/(public)/rsvp/prova/[ticket]/test-page.module.css:34` | `calc(100dvh - var(--band))` has no `vh` line before it. Where `dvh` is unknown the layer keeps `height: 100vh` under `top: var(--band)`, and its foot button goes off screen. | `invite.module.css` gives this fallback. | Add `height: calc(100vh - var(--band));` before it. | Fixed: `vh` line before all three `dvh` heights of the file. | ✅ 899302b |
| REV-4 | note (for T6) | `src/features/auth/guards.ts:122`; `couple/EmailPreviewBox.tsx:84` | Without a session `POST /api/inviti/prova` gets a bare 401 from the guard, not the JSON `refused/session`. `email.html` holds text typed by the couple. | The sheet must not read the 401 as "Non so se è partita". | Map status 401 to `session`; show the email only in the sandboxed `iframe` used by `EmailPreviewBox`. | | ✅ `test/client.ts:54` maps 401; the sheet shows the subject only, no email HTML |

## Checked, no finding
- **Tickets:** AES-256-GCM, random nonce, HKDF with its own label; kind and user in the associated data; expiry inside; length and shape checked before decrypting (page at most 1639 characters). Test clock needs `E2E_CLOCK=1` and no `VERCEL`, in page, proxy and actions.
- **Names:** user's client only, ids filtered by event, spouse, deleted; no name taken from the browser.
- **Email:** one address (no comma, bracket or line break), one field each, same origin, session, `guests/write`, limited body, GIF checked. Counter last; silent counter sends nothing; one attempt. Subject and sender name go through `headerText`; HTML is escaped.
- **Public page:** no database, storage, fetch or real action; no names in title or preview; logs hold codes only. `private, no-store`, `same-origin`, noindex, CSP apply; altered ticket is the neutral 404.
- **No change to the real flows:** `GuestPageView` and `emailOfCard` are moves with the same behaviour.
- **Band, by reading CSS:** two lines fit in 3.5rem at 320 px; without JavaScript the layer is static and the page keeps its top padding.
- Tests: 180 of 180 (ticket, preparation, route, page, proxy, request, import scope). Integration and e2e not run.

## AC coverage (server side)
AC11 ✅ · AC12 ✅ email, sheet channels in T6 · AC13 ✅ (`invite-test.route.test.ts`, `answer-action.test.ts`) · AC14 ✅ (`page.test.tsx`, `proxy.test.ts`) · AC15 ✅ (`send.test.ts`) · AC16 ✅ (REV-1 closed, round 2)

## Questions for the developer
None.
