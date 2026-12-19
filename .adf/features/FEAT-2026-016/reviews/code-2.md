# FEAT-2026-016 — code review, round 2

Verdict: approved (0 blocking; 2 should and 4 notes to answer; the should items are cheap and best fixed before S3 starts). Round 2 below: all closed, none open.
Scope reviewed: step S2 (T2 public edge + `chooseGift`, T3 couple domain/data, T4 public `GiftSection`, T5 switch), `git diff 6a29f72..HEAD` without `.adf/`. Run locally: `npm run typecheck` clean, `npm run lint` 0 errors (4 old warnings, none in this diff), `vitest run src/features/rsvp src/features/gifts src/domain/gifts` 26 files, 447 tests PASS. Integration tests (need the local stack) not run by me.

Accepted deviations (not findings): T4 touched `RsvpClosed.tsx` (`topLink`/`after`); T5 does not pass `rows` to `ItemsPanel` (T6), so `sortByDisplayState`, `liveReservations`, `reservationsFor` are unused until then.

Checked and fine: `pickGifts`/`pickItem` rebuild every level, only http(s) URLs survive, Quota price forced to null, unknown outcome or malformed block = `retry`. `rsvpGiftChoose` validates token, item uuid and `op` before any DB call, every DB error is a generic `retry`, nothing is logged or echoed; `ip_key` null cast is the same boundary cast as REV-6(a). `chooseGift`: `redirect()` outside any try, token shape-checked (43 base64url chars) so the URL is safe, `esito` comes from a closed list and the anchor only carries a validated uuid, neutral never redirects. Page: `searchParams` awaited as a Promise (Next 16), array value ignored, unknown `esito` ignored. `GiftSection`: status/alert regions always mounted, sticky only when filled, `aria-disabled` (never `disabled`), label-in-name respected (`"Lo regalo io: {nome}"`), `<noscript>` warning only with an editable form, `open` only for `preso-da-altri`, `data-hydrated` through `useSyncExternalStore`, `js` hidden input `0` until hydrated so a pre-hydration tap takes the 303 path, derive-state-during-render for the action result is the correct React 19 pattern. Couple side: `displayState` order and "a Quota is never reserved" match AC8; `explainFailure` rewrites `item_reserved` (name re-read after the error, "un invitato" without `guests/read`) and `kind_locked` (choices vs received) without leaking DB text; the new actions go through `run` (zod, session, revalidate only on success).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-8 | should (T5) | `src/app/(app)/regali/page.tsx:56-60` (`loadReservations` in `Promise.all`), `src/features/gifts/reservations.ts:52,57` | `loadReservations` throws `GiftsLoadError("unknown")` for any error that is not "not migrated". The throw is outside the `try` that handles `loadGifts`, so it goes to the root error boundary, taking the whole R-05 page down. The page contract says non-infra load errors render `GiftsLoadFailure`, and the other secondary read (`loadGiverSuggestions`) degrades to `[]`. | A new, optional read (the switch and, in S3, the labels) must not break the list the couple already uses; it is read on every visit of every wedding, also those who never turn the feature on. | Catch it in the page: rethrow infra errors (same rule as `loadGifts`); otherwise fall back to the not-ready snapshot. Add one test with a non-infra `unknown`. | fixed 8edf4a1 | ✅ |
| REV-9 | should (T4) | `src/features/rsvp/public/gift-section.test.tsx:183-203` | The test "keeps the order" was false green: the action is on item 2, but the returned `gifts` marked item 1 as `mine`; a re-sort gives the same order. | BR5/D11 (order fixed at the first render): the component wiring is where it would regress. | Act on item 2, return it as `mine`, assert it stays second; add the `taken` conflict case. | fixed 97950c4 | ✅ |
| REV-10 | note (T4) | `GiftSection.tsx:248-250` | The client guard `onClick` (limit, pending) had no test. | `aria-disabled` does not block a click by itself. | Cases for the limit click and the second tap while pending. | fixed 97950c4 | ✅ |
| REV-11 | note (T4) | `GiftSection.tsx:7,28` vs `public/gifts.ts:289` | Own `IDLE` duplicating `GIFT_IDLE`; state type imported from the `"use server"` file. | Two sources for one constant; client file tied to the actions file. | Use `GIFT_IDLE` and `GiftFormState` from `./gifts`. | fixed 97950c4 | ✅ |
| REV-12 | note (T4) | `RsvpForm.tsx:97-109`, `page.tsx:80-83` | The section was remounted when the form turned closed, losing this visit's choices and the closed intro. | The list ignores the deadline (D4/P8); a reserved gift must not look free again. | Keep one mounted tree or pass the live state. | fixed 97950c4 | ✅ |
| REV-13 | note (T3) | `src/features/gifts/data.ts:48-53` | `42883` was added to the shared `NOT_MIGRATED_CODES` (also drives `mapGiftsError`, `loadGifts`). | A real `42883` in an existing read would be reported as "not migrated". | Keep `42883` only in the reservations probe. | fixed decee84 | ✅ |

## Other points checked, no finding
- **R-05 `/regali` for old schema:** `ready:false` keeps the page as before; the switch is hidden. Good.
- **No-JS vs JS consistency:** same codes, texts and count line; the JS path keeps the order, the 303 path recomputes it from fresh data and lands on `#voce-{id}`, with `details open` for `preso-da-altri`.
- **Switch (T5):** no try/finally around the awaited action; same as the other panels (no `catch` in `ItemsPanel`), not raised.
- **Left for S4 (T8b):** the 303 and the server-action POST must carry `no-store`/`same-origin` (the proxy skips non-GET at `proxy.ts:204-206`; verify the 303 headers); `esito` handling at page level has no unit test, e2e should cover it.

## AC coverage (S2 scope)
AC1 ✅ · AC2 ✅ · AC3 ✅ · AC4 ✅ · AC5 ✅ · AC6 ✅ (public side and couple-side errors) · AC7 ✅ · AC8 (T3 part ✅; UI is T6) · AC9 (restore errors ✅ in data; UI T6) · AC12 ✅ · AC14 partial (status/alert, focus, 44 px, labels ✅; axe, 320 px, 12 themes are S4) · BR5 ✅ (after REV-9).

## Questions for the developer
1. REV-8: degraded page or `GiftsLoadFailure`? (answered: degraded, no switch and no choices)
2. REV-12: fix or accept? (answered: fixed)

## Risposte
- REV-8 → fixed in 8edf4a1.
- REV-13 → fixed in decee84 (`42883` only in `isMissing` of `reservations.ts`, shared `NOT_MIGRATED_CODES` as before, test added).
- REV-9..12 → fixed in 97950c4.

## Round 2
Read: 8edf4a1, decee84, 97950c4, cfce4f1 (SEC-12), the `## Risposte`. Verdict: approved, all findings closed, none open. Locally: `npm run typecheck` clean, `npm run lint` 0 errors (same 4 old warnings), `vitest run src/features/rsvp src/features/gifts src/domain/gifts src/app` 33 files, 488 tests PASS, `npm run build` OK.
- REV-8 closed: `loadReservationsOrDegrade` rethrows infra errors and returns the not-ready snapshot for any other `GiftsLoadError`; a non-`GiftsLoadError` still propagates (right, those are bugs). New `regali/page.test.tsx` covers both branches (degrade keeps the list, infra rethrown).
- REV-13 closed: the shared set is back to three codes; `42883` lives in `isMissing` used only by the two probe reads; the added case `mapGiftsError({code:"42883"})` -> `unknown` guards the shared mapping (integration test, not run by me).
- REV-9 closed: the order test now acts on item 2 and returns it as `mine`; it would fail on a re-sort (item 2 would go first). The `taken` conflict case checks the row stays second and outside `details`.
- REV-10 closed: one test clicks at the limit (action not called), one fires a second tap on another row while the first is pending (called once) and checks `aria-disabled` clears.
- REV-11 closed: `GIFT_IDLE` and `GiftFormState` come from `./gifts`; the local `IDLE` and the actions-file import are gone.
- REV-12 closed: `RsvpForm` now renders one wrapper with `closedView ?? openView`, then the `after` slot (inside `GiftClosedContext`) and the footer in the same position in both views, so the section is not remounted; `RsvpClosed bare` returns only the body for that case, the non-bare path (closed page on load) is unchanged. The new test goes open -> reserve -> submit -> closed and checks the choice is kept, the banner shows and the closed intro appears. `noscript` warning also hidden once closed.
- SEC-12 (cfce4f1): `httpUrlOrNull` returns `u.href` (normalized) instead of the raw string; the key-by-key rebuild is intact; no new issue.
