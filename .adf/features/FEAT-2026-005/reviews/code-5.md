# FEAT-2026-005 — code review, round 5 (step S5, PR2 server and public page)

Verdict: approved (0 blocking; all 6 findings closed). Security round of S5 is separate.
Scope reviewed: `0081f54` (T12 public page) and its fixes `68835ea`; `9433882` (T11: `data.ts`, `actions.ts`, `view.ts`, export JSON `rsvpSettings`, unit and integration tests) and its fixes `81cc82b`, against AC4-AC7, AC9-AC11, AC14, AC15, BR6-BR11, design §7, plan T11 row and P4, P6-P13, and the Next.js 16 docs in `node_modules/next/dist/docs`. I did not run the tests.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-60 | should | `RsvpHeader.tsx`, `RsvpClosed.tsx` | "Puoi rispondere adesso e cambiare quando vuoi" on the closed page when date or place are TBC. | Contradiction on the closed page (AC10). | A `closed` prop, with a test. | Fixed in `68835ea` (`closed` prop, test with TBC date and place) | ✅ verified |
| REV-61 | nit | `public-actions.ts` | Zero or malformed choices never reached the database, so a late guest saw the validation error, not the closed page (P4). | AC11. | Let the database decide. | Fixed in `68835ea`: an empty probe (`answers: []`) goes to the RPC, which answers `closed`/`neutral` before validation and limiter, and otherwise `invalid_answers` (no limiter row); tests cover the three outcomes | ✅ verified |
| REV-62 | nit | `RsvpClosed.tsx` | `focus:outline-none` on the focused banner. | Visible focus. | Ring. | Fixed in `68835ea` (`focus-visible:ring-2`) | ✅ |
| REV-63 | should | `src/features/export/data.ts` (`gatherRsvp`) | A missing `rsvp_settings` table emptied the answers and links of the export (new code on the old schema, P12 window). | A silent, wrong export. | Read the settings on their own. | Fixed in `81cc82b`: `readSettings` has its own `try`; a missing table or no row is "no deadline", other failures are a fixed `ExportLoadError`; test "a missing settings table alone keeps the answers and links" | ✅ verified |
| REV-64 | nit | `src/features/rsvp/data.ts:45-49` | Stale "migration pending" comment. | Misleads the reader. | Reword. | Fixed in `81cc82b` | ✅ |
| REV-65 | nit | `view.ts` `restoreChunks` | Only the 1000-item chunk was measured. | QA-29: every body measured. | Halve while over the limit. | Fixed in `81cc82b`: recursive halving, each half measured, stops at one item; test with huge notes (8 chunks of 125, all under the limit, order kept, a single huge item alone) | ✅ verified |

## Checked, no finding (T11)
- **Opaque tokens (P1, QA-30).** `updated_at` travels as a string from `loadRsvp` and from every RPC result to the client and back, `Date.parse` only as a shape check in zod, never converted to a `Date`; the integration test round-trips it against the real database; `compareInstants` compares microseconds for the date notice.
- **Batches (P7).** 1000 ids per RPC, deduplicated; a failing later batch is rolled back through `rsvp_restore_responses`; fewer restored than done, or a failed restore, is `partial` with "Ricarica la pagina e controlla"; tests: 1000/1000/500, rollback, partial, 5000 in 5 chunks, 1000 emoji notes measured.
- **Restore.** At most 1000 items per action, no `revalidatePath` (the client refreshes once), `previous` without `updated_at`, `left` as a count.
- **Deadline.** `deadline_invalid` mirrored in TS with the same 1096-day bound from the same `p_now` day; `now` is `getNow()`; business codes map to fixed texts; key `deadline_version`.
- **`writesReady` (P6/P12).** True only with the `responses_until` key; old schema: new fields empty, writes hidden; tested.
- **`whatsappText`.** "Rispondi entro il {data}." only while the effective deadline (earlier of deadline and links expiry) is not past; `deadlineWarnings` gives at most one.
- **`nullable()`.** One cast, one place.
- **Date notice and preview.** Live people strictly before `chosen_at`, dismissal honoured for that `chosen_at`; `markPresencePreview` follows BR8/D10.
- **Next.js 16.** `"use server"` files export only async functions; `revalidatePath` is the documented on-demand call, used once per action and only on success; the 1 MB Server Action body is why restore is chunked; no cache or tag around the answers.
- **No health data in logs or responses.** No `console` in the couple-side code; `failure()` returns fixed texts, never the database message; the integration test checks the actions log no note.
- **T12.** Closed view, refused late submit, "Rispondi entro", `pickDeadline` and the header/footer refactor reviewed in the first round of this file; `minimalPeople` (SEC-20) keeps the free note and the timestamp out of the closed view.
