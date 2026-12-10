# FEAT-2026-013 — QA: AC → test cases, step A (draft, F3 part 1)

Case names are provisional; part 2 fixes them when the specs are written. U = unit and PG = pgTAP (developer), I = integration (developer), AC = acceptance (QA), E = e2e (QA).

| AC | Cases | Level |
|---|---|---|
| AC1 | card "Costi stimati" in Budget (also "Budget da definire"), opens `/budget/costi`; link "Altri costi della coppia" in Scelte; menu stays at 7 items, Budget active; creating a cost updates `/budget` | E, U |
| AC2 | add and edit sheet: no preselection, fields follow the type, per-field errors, name max 80; limits 1e11 / quantity 9999 via REST | E, U, PG, AC |
| AC3 | delete with confirm + "Annulla"; 99 seeded → 100th ok, "Aggiungi" disabled at 100 with "Hai raggiunto i 100 costi."; restore at 100 refused; family/planner/anon/foreign wedding denied (matrix `other_costs`) | E, PG, AC |
| AC4 | order total → people → location → costs, grouped by category, calculation line, "Solo se lo vuoi" text | E, U |
| AC5 | exact cents at any size (100 × 1e11, 9999 × 1e11) | U |
| AC6 | people number and "Cambiato da {nome}", "Cambia" opens the same dialog; shared with locations; needs `decisions/write` | E, I |
| AC7-AC9 | total with the chosen location; per candidate (cheapest first, "Incompleta", "Costi da inserire"); "Con gli extra a scelta" | U, E |
| AC10 | empty page with examples; "Numero non disponibile", incomplete location, no `decisions/read`: no big figure, never € 0 | U, E, I |
| AC13 | saved or **deleted** by the other partner → conflict dialog, no silent overwrite; two inserts at once → both alive | E, I, AC |
| AC14 (A) | RLS and grants via REST matrix; 101st live cost also in a race (insert ∥ insert at 99, restore ∥ insert at 99); category deleted ∥ cost insert; foreign or deleted category refused | AC, PG |
| AC15 (A) | JSON export has `otherCosts` (deleted included, `deletedAt`); old schema → `otherCosts: []`; old client deletes a category with costs → ok, costs in "Senza categoria" | I, E, AC |
| BR5 | confirm on deleting a category with costs; "Sposta in…" row | U, E, AC |
| NFR | `degraded`: no card or Scelte link, "non ancora disponibili", Budget and export ok (mode `otherCosts`); axe on empty and full page, sheet with errors, confirms, conflict, card; 100th cost from seed | E |

AC11, AC12 and the B part of AC14/AC15 belong to step B (T14) and use the same support (`costLink` mode, `newColumnWrites` for `other_cost_id`).

Support delivered: `e2e/support/stub-supabase.ts` (`otherCosts`, `costLink`), `e2e/support/seed.ts` (`addOtherCost`, `deleteOtherCost`, `seedOtherCosts`), `tests/acceptance/support/matrix.ts` (`other_costs`), `tests/acceptance/support/sql.ts` (`heldTransaction`).
