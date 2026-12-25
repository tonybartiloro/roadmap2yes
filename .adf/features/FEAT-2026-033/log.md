# FEAT-2026-033 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0-F2 — 2026-12-25
- Request: R-25, "Manda una prova" for the save the date, plus "Sistema anche i piccoli difetti che hai trovato". Developer chose "Continua qui" (same session).
- Size: S. Client code and one pure function; no data, service or dependency.
- Team: coordinator builds, `adf:reviewer` reviews the diff.
- Gates A and B: skip. The developer approved the list of features and defects in chat, with what each one does; the plan has no critical points to judge. Gate C stays.
- Found while reading: from Sala the tab Inviti does nothing (AC9), to be proved by a test before the fix.

## F3-F4 — 2026-12-25
- Built: the test sheet, the small defects, the Guida, the tests from the ACs.
- From looking at the pages: "Posiziona tutti" left holes and uneven rows; now even rows, each in the middle (coordinator).
- Review round 1: 0 blocking, 2 should, 1 minor; all fixed (`reviews/code-1.md`). The main one: two partners in a crowded room could get different places.
- "Altro": the Guida card is drawn twice, one per width; browser tests now look at the visible one.
