# FEAT-2026-010 — Design check (F3, final, integrated build)

Local `next start` on 3302 from the existing build (it carries QA-F4/F5: the map names have the visible spaces). Seeds `demo.a` (2 tables), `demo.c2` (3 tables, 1 witness), `demo.c3` (40 placed + 41 unplaced, 402 guests). Dark `giardino` and light `toscana`. Screenshots/PDF of print: `/private/tmp/claude-501/s/181727429856/scratchpad/design-2/` (not in the repo). Fake data only.

## Verdict
No blocking. 2 should, 3 nits. DESV-1..12 stay as in design-1 round 2 (DESV-2 now closed, see below).

## Findings
| ID | Sev | Evidence | Finding | Proposal |
|---|---|---|---|---|
| DESV-13 | should | 320 and 360 px, 40 tables of 10 seats (36 px each): the map shows "1…" / "10…" in every table; `MapTable.tsx:48` (`count: ... innerW >= 20`) | The count is drawn when the ring is >= 20 px wide whatever its length; "10/10" needs ~30 px, so it is clipped to a meaningless stub (`truncate`, 20 px box). "7/8" fits, two-digit counts do not. | Decide fit from the text length (about 5.5 px per character at 11 px), or hide the count when it would be clipped; the accessible name already holds it. |
| DESV-14 | should | 1600 px, "Mostra nomi" on, c3 (tables 98 px, 10 seats): chips 47 × 16 px at each seat overlap each other and the centre label (chip 1 x25-72,y4-20 vs chip 2 x47-94,y11-27) | At the 96 px threshold a 10-seat table cannot hold 10 names: the result is a cloud of "Ospite1 …". The option is optional but looks broken exactly where it first appears. | Threshold by seats (e.g. side >= 96 px for <= 6 seats, ~150 px for 10), or draw only the chips that do not overlap. |
| DESV-15 | nit | Print of demo.a: legend always says "⇄ Tocca un altro tavolo" though nothing touches | The screen legend shows it only when it happens (design); print always. | Same condition as the screen. |
| DESV-16 | nit | Cambia posto for a spouse: "Posto 1 · il suo posto · posto degli sposi" / "Posto 3 · libero" | "posto degli sposi" is repeated on the reserved seats and absent on seat 3; reads noisy. | Keep it only where it explains why a seat is not free for others, or drop it. |
| DESV-17 | nit | Spouses panel with a witness seated elsewhere: "1 testimone, siede altrove" | design.md says "N testimoni siedono già ad altri tavoli". | Align the sentence, or update design.md. |

## Response (developer)
- DESV-13: fixed. `bodyFit` takes the length of the count drawn (6.2 px a character); no fit = nothing drawn (the name already carries it). The long form "7 / 8 posti" falls back to the short one when it does not fit its ring. Name still starts with the visible text (unit + axe e2e green).
- DESV-14: fixed. `nameSeats(sidePx, seats)` in `domain/guests/room.ts` keeps a chip (47x16) only if it clears the centre text and the chips kept before it; the other seats stay marks (the second option of the proposal). 10 seats at 98 px: seat 1 and a few more, never overlapping. Domain and unit tests added.
- DESV-15: fixed. The print legend shows "Tocca un altro tavolo" only when some placed table touches.
- DESV-16: fixed. "posto degli sposi" is not repeated on the person's own seat; it stays on the reserved free seat, where it says why it is not for others.
- DESV-17: fixed. "N testimoni siedono già ad altri tavoli" (1: "1 testimone siede già a un altro tavolo"); mixed: "3 testimoni, 1 siede già a un altro tavolo".

## Visual acceptance list
- Closed in the browser: QA-F4 toast, exact text "Il tavolo è tornato in Da posizionare: il suo posto è occupato." (delete, take the spot by dragging the spouses table, restore from Eliminati di recente; the table goes to Da posizionare). QA-F5: names "Tavolo 2 0/10 posti" contain the visible "Tavolo 2 0/10" (DESV-2 closed); all 40 compact names contain "10/10". Loading skeleton seen on reload. First opening ("Metti il Tavolo degli sposi per cominciare" + Posiziona), "Posiziona tutti" ("3 tavoli posizionati"), spouses table without Elimina/Capienza, witnesses switch (dialog "Sposta / Lascia dove sono", then witness at seat 3, toast "1 testimone siede al tavolo degli sposi." + Annulla), Cambia posto for a spouse (swap/free/own seat), Cambia posto in the person sheet, drag onto a free spot with Annulla, "Mostra nomi" absent at 1280 (tables 90 px), present at 1600, light and dark theme, 320/360/1280 without horizontal scroll, smallest table 36 px (24 px at 320 with the 3-table map, 30 px). Print (Playwright, print media, A4-landscape width, not a paper preview): black contours, seat numbers, list per table, "non posizionato".
- Not checked: read-only member and "Sala non ancora pronta" (reaching them needs a role-permissions write and a membership change on the shared DB; the auto-mode classifier denied it, so I trusted the e2e). "N sposi saltati" bulk feedback (no spouses plus selection run; seen only in round 2). Paper print pagination (no PDF rasteriser: `pdftoppm` missing). The 12-theme contrast is axe/e2e territory.
