# FEAT-2026-037 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-25
- Request: {sentence or ticket link}
- Size: {XS|S|M|L} — {reason}
- Team: {roles}

## F0 — 2026-12-25
Roadmap item R-22. Developer: "Può vedere la pagina con il programma ma non può proporre o vedere info sulla navetta perché non ci sarà": **only the programme**, no song, no shuttle.
Instruction for the night: "vai avanti tutta la notte senza chiedermi più nulla anche per il resto della roadmap che manca, domattina quando mi sveglio troverò un riepilogo di tutto quello che hai fatto"; "Non chiedermi nemmeno per la pubblicazione fai anche quella in autonomia". Gates A, B, C taken by the coordinator with the proposed answers; every choice the developer would have judged is listed for the morning.
ID 037: 035 and 036 are on their own branches.
**Size:** M. Guests' data and pages are real and already in use: with no programme written, nothing changes for anybody.

## Gates A and B — 2026-12-25
Taken by the coordinator under the night's instruction, brief and plan as proposed. Merge order of tonight: 036, 037, 035.
The local database is shared and is never reset: QA runs on it as it is.
For the morning: a new moment starts as "Solo matrimonio"; on a group link with both kinds of guests, who comes only to the party can read the others' part; no calendar, print or map.

## S1 and S2 closed — 2026-12-25
Built, reviewed (code-1: one blocking, one should, one nit, fixed), QA approved (qa-1). QA-2 left as it is: the task's advice speaks of telling suppliers and witnesses in person. QA-3 is an older flaky test. FEAT-2026-036 merged into this branch before the release: conflicts only in lists and documents.

## F5 — 2026-12-26
PR 54, all checks green on the merged head, squash 75f12e85. Migration 20261229100000, additions only. Published under the night's instruction. The programme is off until the couple writes it and switches it on.
