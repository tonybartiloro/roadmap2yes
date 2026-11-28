# FEAT-2026-005 — security review, round 3 (step S5)

Verdict: approved (0 blocking, 0 should-fix; 1 nit, closed). Nothing open.
Scope reviewed: T12 `0081f54` + fixes `68835ea` (public page, closed view, late submit, REV-61 probe), T11 `9433882` (`actions.ts`, `data.ts`, export JSON `rsvpSettings`, tests read for canary and mocks). Standard: `security.md`, AC10, AC11, AC15, ADR-0004, ADR-0003. I did not run the tests; the SQL behind the probe is the migration already reviewed in `security-2.md`.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| SEC-20 | nit | `src/app/(public)/rsvp/[token]/page.tsx:60-73`, `RsvpClosed.tsx`, `public-actions.ts` | The closed view was a `"use client"` component fed the full `people` array (`diet_note`, `answered_at`), so the notes sat in the page source of a view that never shows them. Same token holder and same data as the open form: no new exposure. | Data minimisation for health-adjacent text (ADR-0002). | `RsvpClosed` takes only what it shows. | Fixed in `68835ea` (`minimalPeople`) | ✅ verified: applied to the server-rendered closed page and to the `closed` action state (`closedState`); unit test asserts the note and the timestamp are not in the serialised result |

## REV-61 probe (empty-answers call to `rsvp_submit` when the form is invalid or empty)
No finding. The call is `rsvpSubmit({answers: []})` with the guest's own token.
- **Cannot write.** In `rsvp_submit` an empty array fails `jsonb_array_length(p_answers) not between 1 and 100` and raises `invalid_answers` before the limiter, the cover query and any insert; the closed branch writes nothing either. The raise rolls the call back, so not even a counter moves.
- **Cannot consume or bypass the limiter.** The per-link limiter is hit only after validation, so the probe never counts and never reaches the 20/15 min block; it does not skip it either, because a real payload still goes through `rsvp_hit_link`. Closed is decided first on purpose (P4).
- **No new oracle.** With an unknown, expired or revoked token the probe gets the neutral answer and records one failure on the IP key (the same as the page and a normal submit, 10 per 15 min); the guest sees "link non funzionante", which the page shows anyway. A working open link gives `invalid_answers`, shown as the usual form error; a closed one gives the closed page that the page already serves to the same token. Answers differ only for someone who already holds a working token. A malformed token shape never reaches the DB.
- **Cost.** One resolve per invalid form, unlimited for a valid token like `rsvp_page` itself: no worse than the page.

## T11 couple server actions
No finding.
- **Authorization.** Every action: `createClient()` (cookie session, publishable key), `auth.getClaims()` (verified JWT) and the data function with that client; `actions.ts`, `data.ts` import no admin or service client (grep: no `admin`, no `service`; the only `secret` is the RSVP link secret of R-04, read at call time and never returned). The decision is the DB's: the 5 RPCs check `guests/write` of the caller's wedding. The wedding and `now` never come from the request (`getNow()`); the deadline `now` is the server clock.
- **Input validation.** Every action `safeParse`s a `.strict()` Zod object before the session: uuids, `status` yes/no/null, diet limited to the 4 values and 4 items, `until` `YYYY-MM-DD` and then `isPlainDate` plus the 1096-day bound in Rome time (the same as the DB, `deadline_invalid`), restore 1..1000 items with `previous` fully typed, mark 1..5000 ids split in batches of 1000 with the id list de-duplicated, tokens as opaque strings never parsed to `Date`. The note limit is 400 in Zod and 200 in the DB: the DB wins and the answer is the fixed `invalid_response` text (no data loss, no leak).
- **No health data in errors or logs.** No `console` or logger in `actions.ts` or `data.ts`; `failure()` maps only the stable P0001 code to a fixed Italian text, everything else goes through `mapDbError` with a fixed generic text; the Postgres message, detail and the answers never reach the client or a log. The integration test spies on all console levels and asserts the canary note is absent.
- **No health data in cache or URLs.** `revalidatePath("/invitati")` only (a path, no tag, no `unstable_cache`), once per action; restore chunks call none (the client refreshes once); nothing goes in a URL or query. The results with answers (`previous`, `changed`, `current`) go only to a caller the RPC accepted as `guests/write`.
- **Restore chunks and rollback.** `restoreResponses` sends at most 1000 items; `markPresence` rolls earlier batches back through the same RPC and reports `partial` if it cannot restore them all; the RPC only restores what still matches its token (BR7), so a rollback cannot overwrite a concurrent edit.
- **Export.** `rsvpSettings: {responsesUntil}` read with the user client (RLS), not personal data; no row or a missing table gives `null`.

## Checked on T12 (public page), no finding
- No personal data in URL or logs: only `params.token`, no `searchParams` or redirect, no `console` in the page, the action, the closed view or the header; a `closed` result carries only `people` (minimal) and the day, and the guest's typed values are not echoed.
- Closed view = closed key set of `rsvp_page`/the closed submit, rebuilt by `pickPage`/`pickPeople`/`pickDeadline` (`on` must be `YYYY-MM-DD`, `closed` a boolean, else retry); fixed texts plus React text nodes, no HTML injection.
- Neutral and old-schema paths unchanged: no `deadline` key = null, `ok:false` without `closed` = neutral, an expired or revoked link never reaches the closed view.
- Headers and caching unchanged: no change to `next.config`, `proxy.ts` or route config; `robots: noindex` kept; page stays dynamic. The closed page works without JavaScript (server rendered, banner first).

## Carried over
- `docs/technical/sicurezza.md` still has nothing on the D7 exception and `rsvp_settings` (T18).
- The couple UI (T13-T15) must keep the Annulla state in memory only, never in storage, URL or logs (ADR-0004 §6).
