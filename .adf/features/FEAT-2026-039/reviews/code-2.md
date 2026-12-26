# FEAT-2026-039: review of the e2e fix for the hidden streamed copy

Verdict: approved
Scope reviewed: `git diff origin/main -- e2e` (uncommitted): `e2e/foto.aspetto.spec.ts`, `e2e/foto.spec.ts`.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | nit | `e2e/foto.spec.ts:300,382-383`; `e2e/foto.aspetto.spec.ts:547,680,706` | Other pages: strict locators by test id, CSS or text right after a `goto` of a page that can stream. Same kind of weakness in theory; never seen failing there. Not on `/invitati/foto`. | A rare nightly red. | Optional: scope to `getByRole("main")` if one of them ever fails, or now for `:300`. | | |

## What was checked
- Not weakened: the content must still be visible, now inside the app's `<main>` (`src/app/(app)/layout.tsx:49`). With only the hidden copy, or the skeleton, the locator keeps waiting; two copies inside `<main>` would still fail.
- Explanation: consistent with `invitati/foto/loading.tsx` (boundary; the skeleton has no test id) and `page.tsx:44` (the only `photos-screen`), and with the notes in `a11y.spec.ts:393` and `guida.spec.ts:313`.
- The rest of `/invitati/foto` in both files: role locators skip hidden nodes; `boxes()` keeps visible ones; `.first()` takes the copy in `<main>`; later steps follow `owned`/`tapOwned`. No other strict-mode weakness found.
- The `main ` prefix at `foto.aspetto.spec.ts:207,215` was not needed (`.first()`, visible filter); harmless.
- Not run: e2e, build, the author's reproduction.

## Questions for the developer
None.
