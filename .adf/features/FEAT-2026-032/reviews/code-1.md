# FEAT-2026-032: code review, round 1 (part 1: Data e location, Costi stimati, shared pieces)

Verdict: changes requested
Scope reviewed: `b7c4a6df..HEAD` on `src/components/{use-column-item,use-steady-wide,use-hydrated,lost-write,Segmented,SideIndex,OptionRow}`, `features/{decisions,location-costs,other-costs}`, `app/scelte`, `app/budget/costi`, `DateScenarioList`.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | blocking | `src/components/lost-write.ts:7`; callers `src/features/decisions/use-writes.ts:32,50` | `readAgain` refreshes at once when `navigator.onLine` is true. Weak signal, Wi-Fi without internet or server unreachable: the action rejects, the refresh request fails too, and Next then does a full browser navigation (`next/dist/client/components/render-tree.js` `fetchMissingDynamicData` returns exit status 2, hard retry). Offline at that moment means the browser error page. The note in the field, the open option or cost sheet with all its text, and the "Non so se…" message are gone. | AC7: the unsent note stays in the field. These writes had no `catch` before, so the text survived; now it can be lost. Tests with `setOffline` set `onLine` false and cannot see it. | In `readAgain`, refresh only after a request to the app succeeds (e.g. `HEAD` with `cache: "no-store"`), otherwise wait and retry. Or do not refresh by itself while typed text is on screen. Browser test: abort the requests (`page.route`) with `onLine` true. | Fixed (494000f4). Confirmed: `fetch-server-response.js` catch returns the URL as a string, `render-tree.js` makes it exit status 2, so a hard navigation (`experimental.useOffline` is off). `readAgain` now sends `HEAD /brand/mark.svg` (`no-store`, outside the proxy, 5 s timeout) and refreshes only on 2xx; retries after 2, 5, 10, 30, 60 s, then only on the next `online`. Same signature. Browser proof (mobile and desktop, note and cost sheet): `page.route` abort, `onLine` true, text kept, 0 document loads, re-read once unblocked. 5 tests in gifts, guests, timeline still expect a synchronous refresh: see author report. | |
| REV-2 | should | `src/features/decisions/HistoryList.tsx:25,37-44` | `pending` is local to the note form, the draft is in the frame. Slow network: "Aggiungi nota" on the location, tap "La data", tap "La location" before the answer. The field still has the text and the button is enabled; a second tap writes a second identical note. | A note saved twice in a history that cannot be edited. New: before, leaving emptied the field. | Keep "sending" per choice in the frame, beside the draft (or run `addNote` from the shell). Extend `frame.test.tsx:252`: back before the answer, button disabled. | Fixed (f8d9f33c): `sending(key)` beside the draft in the frame; test `frame.test.tsx` "back before the answer". | |
| REV-3 | minor | `src/features/location-costs/EstimateChangedHint.tsx:124-129,143` | `ask` gets `() => true`. If the notice is unmounted while "Sì, aggiorna" is in flight (browser Back), a `conflict` answer goes to `conflict.handle` of a dead component: no dialog, no message. | The only write here that can still be lost in silence. | Pass `useWatching()`; when not watching, do not open the dialog and let `ask` say it (and skip the second toast of `done`). | Fixed (f8d9f33c): `useWatching`; when gone, `ask` says it once, no dialog, no second message; test in `budget-link.test.tsx`. | |
| REV-4 | minor | `decisions/use-writes.ts` (imported by `location-costs` and `other-costs`); `location-costs/use-watching.ts` (imported by `other-costs`); `DecisionDetail.tsx:86-97` | The write helpers live inside two features and are imported across them; `DecisionDetail` rewrites `useWatching` by hand. | Shared code belongs in `src/components/`, one copy. | Move both beside `lost-write.ts` and use `useWatching` in `DecisionDetail`. | Fixed (f8d9f33c): pure move to `src/components/{use-writes,use-watching}.ts`; `DecisionDetail` uses `useWatching`. | |

## Checked and found fine
- Unit tests of the three features, `use-column-item`, `use-steady-wide`, `lost-write`: 446 passed. No browser or build run.
- Writes after switching choice: choose, reopen, remove, restore, reaction, reference, option and cost sheets all name the item; no button stays busy. The Next action queue still resolves a write when a navigation overtakes it.
- Drafts survive switching choice and crossing 1024 px; typing before hydration is still adopted.
- Freshness: `router.refresh()` on each address change under the shared layout; actions still redraw the current route.
- Hydration: width-dependent parts render only after hydration. `CostCompare` changes DOM position, so it remounts and starts closed on a computer; `#option-<id>` kept; no state worth keeping is lost.
- Reachability: "Altri costi" (phone list; taken location as before), back links, add, compare, reference actions, people count.
- One visible `h1` by construction; `useId` for ids; focus stays on the chosen card on a computer.
- List read: names and date only, RLS as in the detail; no id or email of the partners reaches the client; `HubCards` unchanged.
- Money and counts: same domain functions. `GrandTotal` regex matches both heading forms of `grandTotalText`.
- `useColumnItem` is the old `useColumnPerson` unchanged; `useSteadyWide` moved as is.

## The Suspense message on `/scelte`
No cause found in the code. On the server `LocationColumn` renders only a skeleton (never `use`), shell and list are pure, and a rejection of the location read is caught (`(decisioni)/page.tsx:17-19`). The message means a server error or an aborted stream; the only boundary there is `scelte/loading.tsx`. A failed layout read would end in `error.tsx`; a dev recompile while files were being edited is the likeliest cause (not verified). If it happens again, keep the server log.

## AC coverage
AC1 ✅ (by reading) · AC3 ✅ (by reading; CLS and console not measured) · AC6 ✅ (by reading; widths not measured) · AC7 ❌ (REV-1, REV-2) · AC9 Costi ✅ (by reading) · AC10-12 not reviewed here (browser).

## Questions for the developer
None.
