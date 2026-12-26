# FEAT-2026-036 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-25
- Request: {sentence or ticket link}
- Size: {XS|S|M|L} — {reason}
- Team: {roles}

## F0 — 2026-12-25
Roadmap item R-21, approved by the developer ("Ok"). Instruction for the night: "vai avanti tutta la notte senza chiedermi più nulla anche per il resto della roadmap che manca, domattina quando mi sveglio troverò un riepilogo di tutto quello che hai fatto"; "Non chiedermi nemmeno per la pubblicazione fai anche quella in autonomia". So gates A, B and C are taken by the coordinator with the proposed answers; every choice the developer would have judged is listed for the morning.
ID 036: 035 is taken by the guest photos, on their own branch.
**Size:** M. Production data are real: no task of theirs may change without a visible reason and a way back.

## Gates A and B — 2026-12-25
Taken by the coordinator under the night's instruction. One change to the plan: no existing task row is updated by the migration (Decisions 2). For the morning: Q1-Q9, above all that the save the date is not closed by itself.

## F3-F5 — 2026-12-25
Built in two steps (T1-T7). Catering left the list: the cake is in the same category (12 tasks). Review 1: no blocking finding, 3 fixed. QA 1: 10/10 new browser tests, 78/78 on the touched pages, save the date 30/30; one small wrap fixed.
Gate C: covered by the developer's words of the night (F0), on green checks.

## F5 — 2026-12-26
PR 53 squash-merged (`b9626805`) under the night's instruction. Migration `20261228100000` applied; production deployment ready, no runtime errors; tasks, guests, tables and wedding identical before and after (fingerprints).
One fix on the way: the payment reminder test started on a random Thursday to Saturday and, five days later, met the weekly digest; it now always starts on a Saturday.
