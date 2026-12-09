# QA review 2 - FEAT-2026-010 (integrated result, HEAD after 80c638f)

## Run (by the coordinator; not re-run by QA)
- `adf verify` pass. pgTAP 35 files / 3319 PASS (fresh reset; 26 min on a 72k-guest DB, not a CI concern).
- integration + acceptance 59 files, 1260 passed, 2 skipped. e2e (all projects) 554 passed, 2 skipped, 2 did not run, 1 failed.
- Sala e2e + axe in 12 themes after the fixes: 15/15.

## AC coverage (method: grep of test names and tags; unit = src, db = supabase/tests, int = tests/integration, acc = tests/acceptance)
- AC1 e2e sala.desktop "AC1 ..."; room.test.tsx "the page and its URL (AC1)", "starts with the party table to place (AC1)".
- AC2 room.test.tsx "names the table whole ... (AC2)", "contains the visible text (2.5.3)"; e2e sala.mobile "AC2, AC15 at N px".
- AC3 e2e sala.desktop "AC3 Mostra nomi"; room.test.tsx "show names (AC3)"; room.test.ts "names on the map".
- AC4 e2e "AC4 first open ... Posiziona tutti"; int guests.tables "AC4, AC9 room full"; room.test.ts firstFree/placeAll.
- AC5 e2e "AC5, AC6, P10 drag"; room.test.tsx "drag (AC5)".  AC6 e2e "AC6 keyboard"; room.test.tsx "keyboard move (AC6)".
- AC7 e2e "AC20-AC25 panel"; seats.test.tsx "seat list (AC20)" (no Elimina + reason, read only); e2e "read only".
- AC8 e2e desktop "AC8 Sposta bar" and mobile "AC8"; room.test.tsx "the Sposta bar (AC8)".
- AC9 int guests.tables "AC9, BR5 made from the Sala"; seats.test.tsx "shape and capacity (AC9, AC25)".
- AC10 e2e "AC10, BR11", "AC10, P10"; int guests.tables "AC10, BR11, QA-2 (e)"; seats.test.tsx "Elenco (AC10)".
- AC11 e2e "AC11, D26 tables that touch"; acc room.concurrency (QA-2 a-e, 50 rounds); room.test.ts touchingPairs; int guests.tables ("non c'e piu").
- AC12 db sala_posti, qa_sala_sposi_security (coordinates, shapes, RLS); e2e "read only".
- AC13 e2e "AC13 print" (A4 landscape PDF); room.test.tsx "print (AC13)".
- AC14 unit export.test "AC14, AC17"; int export.data "AC14: the new keys ... schemaVersion 1".
- AC15 e2e sala.axe (12 themes x light/dark), sala.mobile 320/other widths; src/lib/contrast.test.ts.
- AC16 e2e "AC16-AC19"; db sposi "Existing/New wedding", guards; seats.test.tsx "wedding-party table".
- AC17 e2e rsvp.tools "new wedding ... 2 spouses as Si"; sala.mobile "AC17 bulk move"; int guests.actions (bulk, rsvp_mark_presence, rsvp_create_links skip spouses); int guests.seats "AC17, AC26"; acc old-client.contract; db sposi.
- AC18/AC19 e2e "AC16-AC19"; spouses.test.tsx "witness (AC18)", "WitnessesSwitch (AC19)"; db sposi "set_seat_witnesses".
- AC20 seats.test.ts seatCount/seatList; seats.test.tsx "seat list (AC20)".  AC21 db sala_posti "every write path (AC21)"; acc seats.concurrency; seats.test.ts autoSeat.
- AC22 seats.test.tsx "drag between seats in the panel (AC22)"; int guests.seats "AC22".  AC23 e2e sala.mobile x2 "AC23", seats.test.tsx "Cambia posto (AC23)".
- AC24 seating.test.ts "AC24/BR10"; summary.test.ts "BR10, AC24"; e2e "AC20-AC25 ... infant takes a seat".
- AC25 db sala_posti "Capacity (AC25)"; seats.test.tsx "warns above Salva"; seats.test.ts capacityLoss.
- AC26 db sala_posti "RPC swap, seat_taken, undo (AC26)", sposi guards, qa_sala_sposi_security; acc seats.concurrency; seats.test.tsx "appena stato occupato".
- AC27 db sposi "Audit (AC27)", qa_sala_sposi_security section 8.
- AC28 db sposi "Existing wedding"; int guests.tables "AC28", settings.data, location-costs.data; unit people.spouses "AC28"; e2e degraded "AC28".
- BR1 db sala_posti grid; BR2 room.test.ts "40 round tables fit"; BR3 room.test.ts footprint; BR4 room.test.ts canDrop, e2e drag/Sposta, int; BR5 room.test.ts firstFree, int "AC9, BR5";
  BR6 room.test.ts "BR6"; BR7 db sala_posti seat column; BR8 e2e "QA-9, BR8 80 tables", room.test.tsx "QA-9, BR8"; BR9 db "version per column", acc room.concurrency;
  BR10 seating.test.ts, summary.test.ts; BR11 db "AC10, BR11", e2e "AC10, BR11", int; BR12 db sposi "Names follow Opzioni"; BR13 seating.test.ts "BR13", location-costs.data "BR13";
  BR14 db sala_posti "BR14"; BR15 db sposi "Admin functions", qa_sala_sposi_security s.7; BR16 db sposi "Seats at the party table", seats.test.ts autoSeat, int guests.seats "REV-13, BR16".

Gaps: none. Every AC1-AC28 and BR1-BR16 has at least one real test. Thin spots (covered at one level only, judged proportionate):
AC22 drag between seats is unit/integration only (no e2e); AC11 two-partner flow is acceptance (API), not two browsers.

## QA-F1..F5 closed
- F1 closed: `rsvp.couple.test.ts` expectations carry `leftSpouses: 0`.
- F2, F3 closed (3bcb719): unit tests in `ExportPanel.test.tsx` and `view.test.ts`.
- F4 closed (e8034d4): `restore()` now shows `data.notice` (RESTORED_UNPLACED); e2e "AC10, P10" green.
- F5 closed (e8034d4): MapTable text keeps spaces; `room.test.tsx` "name contains the visible text" and the axe e2e 12 themes pass.

## e2e "2 did not run" and "2 skipped"
- Did not run: the serial block "scale: 500, then 1200 guests" (`invitati.desktop.spec.ts:154`): the 1200-guest test is not run after the 500 test fails (inferred; QA did not list with `--list`). R-03 scale tests, not R-06.
- Skipped: `rsvp.public.spec.ts:433` (server log absent when Playwright did not start the server; E2E_PORT mode) and the conditional width/mobile skips in `a11y.spec.ts:548/736`. None is an R-06 test.

## Flake
- `invitati.desktop.spec.ts` "500 guests: list ready under 1 s" (R-03, median of 3): failed once under full-suite load, passed alone at 65-114 ms. Known load-sensitive timing check; not a product defect, not an R-06 test.

## Verdict
No open QA findings. No tests added in this round.
