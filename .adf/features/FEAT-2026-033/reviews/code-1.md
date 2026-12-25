# FEAT-2026-033 — code review, round 1

<!-- kind: code | qa | design. Written by the reviewing agent. The author answers in the Response column. -->

Verdict: changes requested (0 blocking, 2 should, 1 minor)
Scope reviewed: 9309e468, plus 5dca67dc for `room.ts`, `room.test.ts` and `sala-e-posti.md`.

| ID | Severity | Evidence | Failure scenario | Proposed fix | Response (author) | Closed |
|---|---|---|---|---|---|---|
| REV-1 | should | `src/domain/guests/room.ts:209` (claim at `:180` and `docs/technical/architettura.md:196`) | The fallback `placeAll(pending, there)` is not stable on a half-written room. Room with tables placed by hand and little space: partner A falls back and writes k tables; partner B reads then, `spreadAll` succeeds on what is left and gives other places. Each table is written by whoever comes first (`pos_x is null`), so tables can end up on top of each other (BR4; the previous `placeAll` alone could not diverge). Reproduced on random crowded rooms: 57 differences in about 5500, all through this line, all with overlapping boxes between the two plans. Rare: needs a simultaneous tap in a crowded room, and the result is visible and movable. Smallest case found: placed (x,y,w,h) 7,20,6,9 · 29,6,6,4 · 23,21,12,8 · 38,5,8,12 · 8,1,8,12; to place 9x6, 6x4, 12x8, 4x4, 6x9, 9x6, 8x12, 5x8; B reads after 3 writes. | Make the choice between spread and fallback give the same answer before and after partial writes, or record it as an accepted risk and correct the comment and the architecture line. Add this case to "two partners at once", which today covers only the paths that do not fall back. | Fixed: no fallback any more. Each table takes the widest space that still leaves a place to all the next ones, so a half-written room gives the same answer. Test with the case found and 150 random crowded rooms. | yes (coordinator, with the tests) |
| REV-2 | should | `src/features/invites/save-the-date/SaveTheDateSheet.tsx:448` | With the test sheet open, the re-read (every 30 s, or back from the share) brings a change that makes `sendable` false (date removed by the partner; town removed while the message uses `{comune}`). The sheet vanishes with no words and `onOpenChange` is never called, so `testing` stays true: the preview behind stays still with its buttons off, and when a later read makes the card sendable again the test sheet opens by itself and takes the focus. The focus return targets a button that is now disabled (AC5). | When not sendable, set `testing` to false (adjust state while rendering, as in `useTextDraft`) and put the focus on something that says why (the note at the top, or the sheet title). Add a component test: open the test, rerender with `date: null`, then with the date back; the test sheet must stay closed. | Fixed: the test is closed, a line under the button says why and takes the focus, and it does not open again alone. Component test added. | yes (coordinator, with the tests) |
| REV-3 | minor | `docs/functional/sala-e-posti.md:31` | "intorno ai tavoli già messi" is not what happens: with any table already placed outside the computed group, the others take free spots from the top left, with space between (the unit test expects the first one at 0,0). This is the usual case after "Posiziona" on the party table. "In file ordinate" is also untrue when the rows do not fit and `packed` is used. | For example: "in file ordinate al centro se la sala è vuota; se ci sono già tavoli, negli spazi liberi a partire dall'alto a sinistra, senza spostarli". | Fixed: the page says what happens in an empty room, in one with tables, and in a very full one. | yes (coordinator, with the tests) |

## Checked, nothing found

Test sheet: no server call, `NO_MARK`, no write to drafts or sends; one video runner for both sheets. Extraction of `test-sheet-parts.tsx`: markup and behaviour of the invitation sheet unchanged. `changeTab` URL handling and `?scheda=save-the-date`. Capacity of `spreadAll`: never fewer tables than `placeAll`, no overlap for a single caller. Suggestions, `TaskRow`, Opzioni. `tsc --noEmit` passes; 147 unit tests of five touched files pass. Browser and database tests not run.

## AC coverage

AC1-AC5 ✅ (`SaveTheDateSheet.test.tsx`, `e2e/save-the-date.spec.ts`) · AC6 no automated test (class only, by eye) · AC7 ✅ (`PercorsoScreen.test.tsx`) · AC8 ✅ (`room.test.ts`; see REV-1) · AC9 ✅ (`invites-tab.test.tsx`, e2e Sala) · AC10 ✅ (`altro/page.test.tsx`) · AC11 ✅ except REV-3

## Questions for the developer

None.
