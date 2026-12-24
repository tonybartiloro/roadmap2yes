# FEAT-2026-031: code review, round 1 (part 2: Tavoli, Elenco and Sala)

Verdict: changes requested (1 blocking, 4 should, 4 nit)
Scope: 9a9ff28, 0db9ebd9, 8da71328, 18e72d67, 401e29e9, 53b96aca, table parts of 0913522f and f21a4eec, against 578ad79. Unit tests of `tables`, `room`, `seats`, `domain/guests`: 236 green. No browser: layout findings come from the code and its arithmetic. Persone not reviewed (part 3).

`G/` = `src/features/guests/`.

| ID | Severity | Evidence | Finding / failure scenario | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|
| REV2-1 | blocking | `G/MapTable.tsx:174-200`, `:289-303`; `G/RoomMap.tsx:118` | A name outside its table is checked only against table boxes, never against other names. Two 8-seat round tables side by side (what "Posiziona tutti" produces), cell 15 px, "Tavolo degli amici" and "Tavolo dei colleghi": both 112 px labels go below, 75 px apart, about 55 px written one over the other. In a packed room no candidate is free and the `below` fallback covers the next table's chairs and count, or leaves the room. From 1024 to 1679 px "I tavoli" is hidden, so the map is the only place with the names (AC6). | Place all labels in one pass in `RoomMap`, adding each placed box to the obstacles. When none of the four places is free, draw the short sign and show "I tavoli". Unit test with two adjacent long names. | | |
| REV2-2 | should | `G/SeatList.tsx:175-183`; `G/TableSeats.tsx:69-76` | Focus lost in the right column. "Rimuovi dal tavolo": a 300 ms timer; if the server answers later, the focus is still on the "⋯" then, nothing happens, and it falls on `body` when the row goes. "Cambia posto" to another table: `[data-seat-more]` no longer exists, focus on `body`. | Keep a pending target and focus it from an effect when `members` changes (freed seat row, else the panel title). Test with a late update. | | |
| REV2-3 | should | `G/TablesPane.tsx:19-42`, `:121` | The portal is not needed, and on a computer `?vista=sala` is painted by the server with the switch inside the pane, then it moves to the tabs row after hydration: the page below jumps up about 70 px (AC3, CLS ≤ 0.02; to measure). No hydration mismatch, double render or missing-target fault found. | In `GuestsScreen`, render `VistaSwitch` between `TabsList` and `TabsContent` when `shownTab === "tables"`, class `lg:order-2 print:hidden`. CSS alone puts it under the tabs on a phone and beside them on a computer; delete `useSlotByTabs`. | | |
| REV2-4 | should | `G/MapTable.tsx:265-266` | At 320 px (cell 6) `inner(4) + 4` is 12.399999999999999 and a two-character sign needs 12.4: every table of 1-4 seats with a two-letter or two-digit sign ("10", "am") is blank on the map, so its row in "I tavoli" cannot be matched to a table (AC6). The code is older than this step, but the fix is one line and the smaller table top has room for it. | Allow the rounding (`+ 4.5`), and test `showMark` at cell 6 with "Tavolo 10". | | |
| REV2-5 | should | `G/room.test.tsx`, `G/seats.test.tsx` (unchanged) | No test for the new map logic (`outsidePlace`, `insideFit`, `namesInside`, `seatPoints` with `pair`), for the read-only column or for the focus after a command. The tests moved to `tables.test.tsx` keep their meaning. | Add them with REV2-1, 2 and 4. | | |
| REV2-6 | nit | `G/TableOverStrip.tsx:51`; `G/RoomView.tsx:505-515` | Sala at 1024-1279: the chosen table is under the map, so "Apri il Tavolo 3" or a click on the map can look like nothing happened. | `scrollIntoView({ block: "nearest" })` on the panel. | | |
| REV2-7 | nit | `G/TablesPane.tsx:45-51` | After a delete in Sala, a successor that is "Da posizionare" is not matched (`data-unplaced-id`): focus on `body`. Same when the last table goes. | Add the selector; fall back to "Crea tavolo". | | |
| REV2-8 | nit | `G/WitnessesSwitch.tsx:152`; `e2e/invitati.sala.desktop.spec.ts:141` | The column is inside `room-view`, so with the couple's table chosen (the initial choice) there are two `aria-live` regions and the spec expects one. No fault for the user. | QA: exclude the side column from that check. | | |
| REV2-9 | nit | `G/MapTable.tsx:437`, `G/RoomPrint.tsx:74`; `G/TableAddPeople.tsx:282` | `pair` applies to any table with no capacity and two seats, not only the couple's as its comment says. Older copy fault: "1 di loro sono già al tavolo". | Add `item.spouses &&` (or fix the comment); "1 di loro è già…". | | |

## Checked, no finding
- Positions and capacity: `use-room-move` and `domain/guests/{room,seats,seating}` are unchanged since 578ad79; the smaller table top is drawing only, the button and the drag box are the same. Opening the page writes nothing (the initial choice is local state).
- Seat numbers: the same on map, column, list and print. The couple side by side is not a domain change (only `seatPoints`, called by `SeatMarks` for map and print); `nameSeats` ignores it, but names never fit a two-seat table at any real width.
- Every command of 578ad79 is reachable on phone and computer. Read-only shows none. Versions and conflicts go through the same sheet and actions.
- Print hides card, strip, list and column. 40 tables: label placement is O(tables²), negligible.

## AC coverage
AC6: seats, move, witnesses, print ✅; names on the map ❌ (REV2-1, REV2-4). AC2 ✅ except focus (REV2-2, 7). AC3 to measure (REV2-3). AC10, AC11 need the browser (T5).
