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

## Step B (T14)

| AC | Cases |
|---|---|
| AC11 | E "confirmation shows category, description, amount, what is already there; one Previsto item"; E "optional: only the reason"; E "two partners confirm together: one item"; AC "bring counted cost", "second live item 23505", "restore with another live 23505", "optional/deleted/foreign cost_not_countable", held and parallel races (two Porta; Porta ∥ optional; Porta ∥ delete) |
| AC12 | E "number changed: both sides, card, Aggiorna asks, conflict, then follows"; E "Concordato: no notice"; E "optional / deleted: notes, no Aggiorna, no link; item deleted: bring again"; E "Porta on a cost that stopped counting"; E "Vedi il costo → #cost-{id} focus, cold too"; old client: update/delete/restore of a linked item keep the link |
| AC14 (B) | AC "location + cost check 23514", "other_cost_id immutable", family/planner/anon refused, cost in a deleted category brought into a live one |
| AC15 (B) | D "migration A only: Porta disabled with the reason, no write names other_cost_id"; D "export has the cost and otherCostId null"; X "Porta dialog, linked row, stima cambiata, confirmation, Budget side" |
