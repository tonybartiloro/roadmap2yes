# FEAT-2026-013 — QA: AC → test cases, step A (F3, T7)

AC = `tests/acceptance/other-costs.test.ts` (and rls-api, old-client), E = `e2e/other-costs.spec.ts`, D = `e2e/degraded.spec.ts`, X = `e2e/a11y.spec.ts`. U / PG / I (domain, pgTAP, integration) are the developer's.

| AC | Cases (QA-owned) |
|---|---|
| AC1 | E "the card under the Budget header…" (also "Budget da definire", creating a cost updates /budget); E "menu stays at 7 items, Budget active"; E "Scelte: link Altri costi della coppia"; E "320 px"; D "no card, no link from Scelte"; X "Budget card" |
| AC2 | E "empty page… three costs are added" (no preselection, fields after the kind, name 81 refused, errors); AC "values out of range", "two partners add together" |
| AC3 | E "delete asks first… Annulla"; E "the 100th cost… Annulla refused"; AC "100th accepted, 101st too_many_costs", "restore at 100 refused", family/planner/anon/other wedding |
| AC4, AC5 | E "three costs… calculation lines, groups, subtotal, stored cents"; E "optional says solo se lo vuoi" |
| AC6 | E "Cambiato da {nome} and Cambia" (shared with the location estimate, both partners) |
| AC7-AC9 | E "no location chosen… candidates cheapest first; chosen: location + others, extras" |
| AC10 | E "empty page explains itself", E "incomplete location: reason, known parts, never € 0" |
| AC13 | E conflict "saved by the other" and "DELETED by the other"; AC + E "two inserts together both stay" |
| AC14 (A) | AC RLS/grants matrix (`other_costs` in rls-api and grants), foreign category FK, check ranges, audit, held-transaction and parallel races at 99 (insert ∥ insert, restore ∥ insert), category deleted ∥ insert |
| AC15 (A) | AC old client: category with live costs deleted → costs stay; D "export otherCosts []"; D "old schema" and "other failure = loading error"; D "only A" |
| BR5 | E "deleted category → Senza categoria, counted, last"; E "category delete confirm says where costs go"; AC "no write into a deleted category" |
| NFR | X "empty and full page, sheet with errors, confirms, conflict, 100th cost" (320 px); E "no horizontal scroll at 320 px" |

Left to step B (T14): AC11, AC12, B part of AC14/AC15, `costLink` race cases (Porta ∥ cost made optional/deleted, two Porta).
