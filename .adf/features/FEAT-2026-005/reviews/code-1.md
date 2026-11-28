# FEAT-2026-005 — code review, round 1

Verdict: approved (0 blocking; all 10 findings closed)
Scope reviewed: step S1, tasks T1 (`ca9ec0f`) and T2 (`4531355`), with callers, tests, e2e and integration tests that touch the CSV. Security round in `security-1.md`.
Closure checked on `8fc0a96` (T2), `eb5d5c7` (T5, `import.test.tsx`), `70e1cbb` and `1a49b64` (T1 fixes).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should | `tests/integration/rsvp.actions.test.ts:324` | The R-04 guard "the Opzioni CSV has no answers" fails with T2 (Anna `yes` + note now in the CSV). | A stale guard fails CI on the PR. | Assert the new contract (10 columns, `sì;"Vegano; niente noci"`). | Fixed in `8fc0a96` | ✅ verified (header, Anna's row, no raw `yes`) |
| REV-2 | should | `src/features/guests/import.test.tsx:396,402` | Description expected the old text; file not in T5's ownership. | T5 blocked by a file it does not own. | Update in T5. | Fixed by T5 in `eb5d5c7` | ✅ verified (the test screen has no `rsvp`, so it expects the "Presenze non disponibili" text; header stays 8 columns) |
| REV-3 | should | `src/features/guests/ImportPreview.tsx:84-89` | Preview note had no component test. | A removed line would pass S1. | Test 10 columns (header and none) and 8 columns. | Fixed in `8fc0a96` (`import-preview.test.tsx`) | ✅ |
| REV-4 | should | `src/domain/guests/csv-export.ts:1` | Domain imported a feature folder. | Layering. | Move `DIET_OPTIONS` to the domain. | Fixed in `8fc0a96` (`domain/guests/diet.ts`, re-exported by `constants.ts`) | ✅ |
| REV-5 | should | `src/features/rsvp/summary.test.ts:193-236` | 5000-person test never ran `filterGuests`; `expired` state of the index untested. | S1 promises "filtri con 5000". | Add both. | Fixed in `70e1cbb` | ✅ verified in the diff |
| REV-6 | nit | `src/features/export/ExportPanel.tsx:36` | Static Opzioni hint is correct (plan, PO-2); design §1.5 was stale. | Plan and design disagreed. | Align design §1.5. | Coordinator aligned design §1.5 | ✅ (design.md:51) |
| REV-7 | nit | `src/features/rsvp/view.ts:100,117,183` | WeakMap caches assume immutable arrays. | Invisible assumption. | One comment line each. | Fixed in `70e1cbb` | ✅ |
| REV-8 | nit | `src/features/export/ExportPanel.test.tsx:15-16,97-113` | `exportMenuAction` tests live in the Export panel test. | Findability. | Move to `import.test.tsx`. | Rejected: one-minute follow-up if wanted. | ✅ accepted (nit) |
| REV-9 | nit | `src/domain/guests/filters.ts:61-66` | RSVP filters counted without RSVP data. | A filter that does nothing. | Count only with RSVP data. | Fixed in `70e1cbb` + `1a49b64` (`hasRsvp` argument; `GuestsScreen:215` and `FiltersSheet:197` pass it; badge test added) | ✅ |
| REV-10 | nit | `src/domain/guests/csv-export.ts:33-37` | `GuestRsvp.status` was `string`. | Types over comments. | Narrow it. | Fixed in `8fc0a96` | ✅ |

## AC coverage (S1: logic and CSV; screens in code-2.md)
AC1, AC3, AC8 logic ✅ · AC12 ✅ columns, labels, neutralisation, round trip, preview note, Opzioni integration test · BR4, BR5, BR11 ✅.
