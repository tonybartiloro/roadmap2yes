# FEAT-2026-013 — Costi oltre la location: piano di implementazione

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (approvato 2026-12-10, AC1-AC15, D1-D11) | design.md (finale F2) | M (limite superiore, due step) | approved (Gate B 2026-12-10) |

## Critical points
| Area | Cosa cambia | Costo / rischio | Reversibile? |
|---|---|---|---|
| Servizi e infrastruttura nuovi | nessuno | nessun costo, piani gratuiti invariati; al massimo 100 righe piccole per matrimonio; circa 6 letture in più su `/budget` per la card | — |
| Dipendenze nuove | nessuna | — | — |
| Dati e migrazioni | 2 migrazioni **solo additive**, una per step, nella stessa PR. `20261210300000_other_costs.sql` (A): tabella `public.other_costs` con trigger, RLS e grant. `20261210400000_other_costs_budget_link.sql` (B): `budget_items.other_cost_id` con FK, indice unico parziale, check "un solo collegamento", guardia di insert e `budget_items_guard` ricreato. Nessuna riga riscritta; il check nuovo passa su tutte le righe esistenti (colonna nulla) | basso | sì, il codice. Togliere tabella o colonna richiede un piano a parte (`migrate.yml` fa solo `db push`) e perde i costi scritti |
| RLS e permessi | costi e collegamento nell'area `budget` (`read`/`write`); `location_estimates` resta in `decisions`, senza modifiche. Numero e location solo se `has_permission(decisions, read)`, mai un ripiego (D5). Le guardie controllano `budget/write` per prime (42501). Comandi visibili, il database rifiuta (R-08 D14) | basso; oggi c'è solo il ruolo `partner`, con tutte le aree | sì |
| Sicurezza e dati personali | nessun dato degli invitati, solo i conteggi aggregati della location. Il nome del costo entra in `audit_log` come la descrizione delle voci del Budget (proposta P7) | basso | sì |
| Comportamento del Budget | (1) riga-card "Costi stimati" in cima alla panoramica (AC1). (2) Oggi una categoria vuota si elimina senza conferma (`CategoryDetail.tsx:103-123`): con costi stimati nasce una conferma "N costi stimati andranno in Senza categoria"; "Sposta in…" lo dice (BR5). (3) Una voce collegata a un costo mostra "La stima è cambiata" e porta al costo (B) | un errore delle letture nuove non rompe il Budget: loader isolato, card senza cifra | sì |
| Contratto di esportazione | si aggiunge `otherCosts[]` con tutti i costi, eliminati compresi (`deleted`, `deletedAt`), e `budget.items[].otherCostId`; schema vecchio: `otherCosts: []`, `otherCostId: null` (P6). `schemaVersion` 1 | basso: solo chiavi aggiunte | sì |
| Rilascio | merge su `main` = produzione (Vercel); `migrate.yml` applica le due migrazioni in ordine al push, in parallelo al deploy | finestra di minuti, coperta dalle due righe sotto | — |
| Codice vecchio su schema nuovo | Budget invariato; non scrive mai le colonne nuove. Nella finestra una categoria si elimina senza avviso (i costi vanno comunque in "Senza categoria"). Nessun handshake: tabella nuova, nessun jsonb condiviso | accettato | — |
| Codice nuovo su schema vecchio | sonde indipendenti: `costsReady` (senza tabella: niente card né link da Scelte, `/budget/costi` = "non ancora disponibili", export con `[]`) e `costLinkReady` (senza colonna: "Porta nel Budget" disattivato col motivo). Regge con la sola migrazione A | basso, modello di FEAT-2026-006/012 | — |
| Rollback | `vercel promote` del deploy precedente; lo schema resta (codice vecchio sicuro) | — | — |
| Operazioni irreversibili | nessuna | — | — |

## Stato attuale
- **Location:** `estimate()` (`src/domain/location-costs/estimate.ts:163-201`) senza prezzi dà `incomplete` se c'è qualcuno (:187-192) e senza conteggi azzera anche i costi fissi (:174); la riga di un costo è `itemLine` (:126-150, non esportata); confronto con `sortByEstimate` (:240).
- **Numero per le stime:** `location_estimates` con RLS `decisions` (`20261205100000_location_costs.sql:295-301`), conteggi con `guests/read` (:330). `resolvePeople` (`people.ts:89-130`) ripiega sulla lista senza riga, e una riga nascosta dalla RLS sembra assente. `loadEstimateContext` (`location-costs/reads.ts:139`), `computeFor` e `PeopleChange` (`EstimateSummary.tsx:44`, :60); "Cambia" senza permesso dà già "Non puoi cambiare il numero." (`location-costs/data.ts:85`).
- **Collegamento della location:** FK, indice unico parziale, solo insert, `guard_row('location_option_id')`, guardia DEFINER `for share` (`20261205100000:357-401`); `bringToBudget` ricalcola sul server (`location-costs/data.ts:174-246`, 23505 :147); `updatePlannedFromEstimate` solo con `location_option_id` (:252-275); regole `budget-link.ts:21-65` legate a `Estimate`.
- **Budget:** RLS `budget` (`20261201300000_budget_notifications.sql:279-285`); categoria eliminabile solo senza voci vive (:199-219), voce mai in categoria eliminata (:222-243); `loadBudget` con opt-in per le location collegate (`budget/data.ts:104-137`); `hintFor` (`CategoryDetail.tsx:157`); `BudgetOverview.tsx:48-62`.
- **Precedenti:** tabella con guardie DEFINER e 42501 per primo (`20261207100000_gifts.sql:29-212`); cataloghi (`core_schema.test.sql:108,151`, `qa_catalog_matrix.test.sql:83`, `support/matrix.ts:379`); lock prima del conteggio (`decisions_timeline.sql:1112-1116`); permesso letto dal client (`gifts/data.ts:219`); export per sezione con fallback ed eliminati (`export/data.ts:249-307`, :330-414, :639); proxy dello schema vecchio (`e2e/support/stub-supabase.ts:184`); `versionedUpdate` (`versioned-update.ts:74`), `useConflict` (`budget/use-conflict.tsx:18`).

## Soluzione
**Step A — costi, totali, esportazione (AC1-AC10, AC13-AC15 senza collegamento)**
1. **Dati (`other_costs`).**
   - Colonne: `id`, `wedding_id`, `category_id not null`, `name` 1-80 (btrim), `kind` in (`per_person`, `one_off`, `per_unit`), `amount_cents bigint not null` 0..1e11, `child_amount_cents` 0..1e11, `quantity integer` 0..9999, `included boolean not null default true`, `deleted_at`, `version`, `created_*`, `updated_*`, `unique (id, wedding_id)`.
   - FK `(category_id, wedding_id)` → `budget_categories`; check `kind = 'per_person' or child_amount_cents is null` e `(kind = 'per_unit') = (quantity is not null)` (BR1); indice `(wedding_id, created_at, id) where deleted_at is null`.
   - Trigger: `set_audit_cols`, `bump_version`, `guard_row()`, `audit_row()` (P7), più `other_costs_guard` (BEFORE INSERT OR UPDATE, DEFINER, `search_path` fisso):
     - (a) `budget/write`, altrimenti 42501;
     - (b) limite: se la riga diventa viva (insert o ripristino), `pg_advisory_xact_lock(hashtextextended('other_costs:' || wedding_id, 0))`, poi conta i vivi; con 100 o più dà `too_many_costs`;
     - (c) categoria letta `for share` (serializza con `budget_category_guard_delete`): se è eliminata, rifiuta (`category_deleted`) l'insert e ogni modifica dei campi, `included` compreso; ammette solo il cambio di `deleted_at` (P8).
   - RLS `has_permission(wedding_id, 'budget', read|write)`; grant `select`, insert dei campi + `wedding_id`, update dei campi + `deleted_at`; niente `anon`.
2. **Dominio** (`src/domain/other-costs/`, puro; `itemLine` esportata da `estimate.ts` senza cambi di comportamento):
   - `costLine(cost, headcount | null): { state: "complete" | "unavailable" | "no_people"; line: Line | null }`: "Una volta sola" e "A quantità" sono sempre `complete`.
   - `otherCostsTotal(costs, liveCategoryIds, headcount | null)` → `{ counted, optional, fixedCounted, perPersonUnavailable, groups }`, in bigint. `groups` segue l'ordine del Budget; i costi con categoria non viva vanno in "Senza categoria", ultimo, contati nel totale e nel loro subtotale (BR5).
   - `grandTotal(location: { kind: "chosen", name, estimate } | { kind: "none" } | { kind: "denied" }, others)` → `{ state: "complete" | "incomplete" | "no_number" | "no_location_access" | "no_location", total: bigint | null, locationCents, othersCents, withExtras, knownParts }`; nessuna cifra totale se incompleto o senza numero (D8).
   - `perCandidate(candidates, others)`: ordine di `sortByEstimate` sul totale complessivo; `empty` va in "Costi da inserire" (AC8).
   - Testi: riga del calcolo e testo del conflitto ("Una volta sola € 2.500 · contato"), riusando `text.ts`.
3. **Letture e scritture** (`src/features/other-costs/`).
   - `reads.ts`:
     - sonda `costsReady`: solo "tabella mancante" vale schema vecchio, ogni altro errore è un errore di caricamento;
     - costi vivi e categorie vive;
     - `canReadDecisions` via `rpc('has_permission')`: se falso, contesto `null` e location `denied`, mai `resolvePeople` (D5);
     - candidate e scelta della decisione `location`, con `partyReady` come `loadLinkedLocations`;
     - `loadCostsSummary` isolato per la card.
   - `schemas.ts`: zod con limiti e messaggi della location (`cost-form.ts`).
   - `data.ts`: create, update (versionato), delete, restore. Messaggi: `too_many_costs` → "Hai raggiunto i 100 costi."; `category_deleted` → "Scegli una nuova categoria"; 42501 → "Non puoi modificare i costi.".
   - `actions.ts`: `revalidatePath` di `/budget`, `/budget/costi`, `/budget/[id]`.
4. **UI.**
   - Rotta `src/app/(app)/budget/costi/{page,loading,error}.tsx`: la statica vince su `[id]`, da verificare nella guida di Next (AGENTS.md). Con `costsReady` falso: "I costi stimati non sono ancora disponibili. Riprova tra poco." e "← Budget", mai 500.
   - `OtherCostsPage` (ordine fisso AC4, totale in `role=status`), `GrandTotal`, `CandidateTotals`, `OtherCostRow` (`id="cost-{id}"`; con l'hash all'apertura il focus va al nome), `OtherCostSheet` (come `ItemSheet`, radio e interruttore come `CostsSection`, `useConflict`).
   - Costo in categoria eliminata: il foglio chiede la categoria prima di ogni salvataggio; eliminare resta possibile (P8).
   - `PeopleChange`/`GuestCountDialog` riusati. Eliminazione con conferma, toast e "Annulla".
5. **Budget e Scelte.**
   - `CostsLink` in `BudgetOverview`, fuori da `hasTotal`, alimentata da `loadCostsSummary` in `budget/page.tsx`.
   - `CategoryDetail.deleteCategory`: con costi, prima la conferma di BR5. `MoveSheet`: "Le voci vanno nella categoria scelta. N costi stimati andranno in Senza categoria.". Il conteggio viene da `loadBudget({ withCostCounts })`.
   - Scelte: link "Altri costi della coppia" accanto a `budgetFor` (`DecisionDetail.tsx:262`), solo con `costsReady`.
6. **Esportazione:** `gatherOtherCosts` con lettura e fallback propri (come `gatherGifts`): `{ id, name, categoryId, kind, amountCents, childAmountCents, quantity, included, deleted, deletedAt }`.

**Step B — collegamento al Budget (AC11-AC12, parti di AC1, AC14, AC15)**

7. **Dati:**
   - `budget_items.other_cost_id`, con FK `(other_cost_id, wedding_id)` → `other_costs`;
   - indice unico `(other_cost_id) where other_cost_id is not null and deleted_at is null`;
   - check `num_nonnulls(location_option_id, other_cost_id) <= 1`; solo grant di insert;
   - `budget_items_guard` ricreato con `guard_row('location_option_id', 'other_cost_id')`;
   - guardia di insert `budget_item_guard_cost` (DEFINER con `search_path` fisso, permesso controllato per primo): costo dello stesso matrimonio, vivo e `included`, letto `for share`; altrimenti `cost_not_countable`. Un costo in categoria eliminata si può portare: la voce usa la categoria viva scelta nella conferma.
   - Il ripristino di una voce non passa dalla guardia; un'altra voce viva sullo stesso costo dà 23505.
8. **Dominio:**
   - `budget-link.ts` aggiunge `estimateChangedCents` e `canBringCents`; `estimateChanged` e `canBring` diventano involucri identici, e `BRING_BLOCK_TEXT` della location non cambia.
   - `other-costs/budget-link.ts`: `costLinkState` → `none | linked | stale | not_counted | deleted`, più i testi propri `COST_BRING_BLOCK_TEXT` (`no_schema`: "Per ora non si può portare nel Budget."; non contato: "Prima contalo nel totale"; oltre 1e11).
9. **Letture e scritture:**
   - sonda `costLinkReady` (42703, con la stessa regola sugli altri errori);
   - `bringCostToBudget`: ricalcola sul server e non si fida del previsto inviato; la categoria è quella scelta, che deve essere viva. Errori: 23505 → "È già nel Budget"; `cost_not_countable` → "Prima contalo nel totale"; 42501 → "Non puoi modificare il Budget: chiedi a {partner}.";
   - `updatePlannedFromCost`: solo voci vive "Previsto" con `other_cost_id`, via `updateItemPlanned`;
   - voci della categoria **scelta nel dialogo** (anti-doppioni). Cambiare categoria cambia solo la voce, non il costo.
10. **UI:**
    - `BudgetLinkDialog` e `BudgetLinkControl` generalizzati per props facoltative; le location li usano come oggi. Con la categoria del costo eliminata, il dialogo non ha preselezione;
    - `CostChangedHint` sui due lati;
    - conferma di eliminazione di un costo collegato: "La voce nel Budget resta: la togli da lì.";
    - Budget: `loadBudget({ withLinked })`; `hintFor` con `otherCostId` → `/budget/costi#cost-{id}`, senza link se il costo è eliminato;
    - la card mostra "N stime cambiate": solo voci collegate a costi, in "Previsto", con stima diversa.
11. **Esportazione:** `otherCostId` in una `select` a parte con fallback, separata da quella di `location_option_id`.

## Alternative considerate
| Opzione | Contro | Perché no |
|---|---|---|
| Lista jsonb per matrimonio (come `cost_items`) | un conflitto blocca tutta la lista (AC13); niente FK; serve un handshake | una riga per costo |
| Fornitori come decisioni in Scelte | contro D1/D2 | strada per una voce futura |
| Collegamento sul costo (`budget_item_id`) | scritto da due lati; diverso dalla location | un solo modello |
| Copiare dialogo e controllo della location | due copie da allineare | generalizzazione con i test della location come rete |
| Bloccare l'eliminazione della categoria / due PR | — | D7 / D11 |

## Impatti
- **Contratti:**
  - codici P0001 nuovi `too_many_costs`, `category_deleted`, `cost_not_countable`;
  - `budget-link.ts`, `BudgetLinkDialog` e `BudgetLinkControl` hanno solo aggiunte, e i chiamanti della location restano invariati;
  - JSON di D10.
- **Prestazioni:** `/budget` fa in più, in parallelo, letture di costi, candidate, numero e permesso (Home no); `/budget/[id]` solo con voci collegate; calcolo nel client su al massimo 100 righe × candidate.
- **Sicurezza:** RLS unico livello (ADR-0001); guardie DEFINER con `search_path` fisso e permesso per primo. **Configurazione e dipendenze:** nessuna.

## Rischi
| Rischio | Prob. | Impatto | Mitigazione |
|---|---|---|---|
| La generalizzazione cambia la location | media | alto | `budget-link.test.tsx`, `views.test.tsx` e testi della location invariati; involucri identici |
| Le letture nuove rompono `/budget` | bassa | alto | loader isolato; integration con errore |
| `/budget/costi` preso come `[id]` | bassa | medio | guida di Next; e2e sulle rotte (QA-6) |
| Schema a metà (A sì, B no) | bassa | medio | sonde indipendenti; e2e e integration per stato |
| Gare: limite, "Porta" con costo cambiato, categoria eliminata con insert | bassa | medio | advisory lock e `for share`; acceptance sulle invarianti (QA-3) |
| Ripiego silenzioso senza `decisions/read` | bassa (latente) | medio | `canReadDecisions`; unit e pgTAP che toglie il permesso in transazione (QA-4) |
| La guardia della categoria blocca eliminazione o ripristino | media | medio | solo `deleted_at` ammesso; pgTAP |
| Overflow nei totali | bassa | alto | bigint ovunque; confini esatti (QA-8) |

## Steps
| Step | Tasks | Cosa può vedere o verificare lo sviluppatore |
|---|---|---|
| A | T1-T7 | Budget → "Costi stimati": aggiungi, modifica, elimina e Annulla; totale con la location scelta o per candidata, facoltativi, "Numero non disponibile", "Senza categoria"; conflitto; conferma BR5; link da Scelte; JSON `otherCosts`; schema vecchio |
| B | T8-T15 | "Porta nel Budget" con le voci presenti, "Vedi nel Budget"; numero cambiato → "La stima è cambiata" sui due lati → "Aggiorna il previsto"; costo eliminato o non contato; "N stime cambiate"; JSON `otherCostId`; Guida |

## Tasks
| # | Task | Owner | File (posseduti) | Dipende da | AC |
|---|---|---|---|---|---|
| T1 | Migrazione A (tabella, check, indice, `other_costs_guard`, RLS, grant, audit); tipi; pgTAP | developer | `supabase/migrations/20261210300000_other_costs.sql`, `supabase/tests/other_costs.test.sql` (nuovo), `core_schema.test.sql`, `qa_catalog_matrix.test.sql`, `qa_cross_wedding.test.sql`, `src/lib/supabase/database.types.ts` | — | AC3, AC14, BR1, BR5 |
| T2 | Dominio: `itemLine` esportata, `other-costs` (`costLine`, `otherCostsTotal` con "Senza categoria", `grandTotal`, `perCandidate`, testi); unit | developer | `src/domain/location-costs/estimate.ts`, `index.ts`, `src/domain/other-costs/*` (nuovo) | — | AC4, AC5, AC7-AC10, BR2, BR5, BR6 |
| T3 | Letture e scritture: sonda, `canReadDecisions`, candidate, `loadCostsSummary`, zod, CRUD versionato, messaggi; integration | developer | `src/features/other-costs/{reads,data,actions,schemas,types}.ts` (nuovi), `tests/integration/other-costs.data.test.ts`, `other-costs.actions.test.ts` (nuovi) | T1, T2 | AC2, AC3, AC6, AC10, AC13, AC14 |
| T4 | UI della pagina: rotta e stato "non ancora disponibili", totale, candidate, gruppi, righe con ancora e focus, foglio (categoria eliminata), elimina e Annulla, conflitto; unit | developer | `src/app/(app)/budget/costi/{page,loading,error}.tsx`, `src/features/other-costs/{OtherCostsPage,GrandTotal,CandidateTotals,OtherCostRow,OtherCostSheet}.tsx`, `components.test.tsx` (nuovi) | T3 | AC2-AC10, AC13, BR5 |
| T5 | Budget e Scelte: `CostsLink`, conferma BR5 e riga di `MoveSheet`, conteggio opt-in, link da Scelte; unit | developer | `src/features/budget/{CostsLink.tsx (nuovo),BudgetOverview.tsx,CategoryDetail.tsx,MoveSheet.tsx,data.ts,types.ts,components.test.tsx}`, `src/app/(app)/budget/page.tsx`, `src/features/decisions/DecisionDetail.tsx` | T3 | AC1, BR5 |
| T6 | Esportazione `otherCosts` | developer | `src/domain/export/{types,build,export.test}.ts`, `src/features/export/data.ts`, `tests/integration/export.data.test.ts` | T1 | AC15 |
| T7 | QA step A: supporto (proxy con i modi `otherCosts` e `costLink`, `newColumnWrites` per `other_cost_id`; seed di costi fino a 100), API, gare, client vecchio, e2e, `degraded`, axe (vedi Test plan) | qa-engineer | `e2e/support/{stub-supabase,seed}.ts`, `tests/acceptance/support/{sql,matrix}.ts`, `tests/acceptance/{other-costs.test.ts (nuovo),rls-api.test.ts,old-client.contract.test.ts}`, `e2e/{other-costs.spec.ts (nuovo),degraded.spec.ts,a11y.spec.ts}` | T4, T5, T6 | AC1-AC10, AC13-AC15 |
| T8 | Migrazione B (colonna, FK, indice, check, grant, `budget_items_guard`, `budget_item_guard_cost`); tipi; pgTAP | developer | `supabase/migrations/20261210400000_other_costs_budget_link.sql`, `supabase/tests/other_costs_budget_link.test.sql` (nuovo), `core_schema.test.sql`, `qa_catalog_matrix.test.sql`, `database.types.ts` | T1, T7 | AC11, AC12, AC14 |
| T9 | Dominio: varianti in centesimi, `costLinkState`, `COST_BRING_BLOCK_TEXT`; unit | developer | `src/domain/location-costs/{budget-link,location-costs.test}.ts`, `src/domain/other-costs/{budget-link,other-costs.test}.ts` | T2 | AC11, AC12 |
| T10 | Letture e scritture del collegamento: sonda, `bringCostToBudget`, `updatePlannedFromCost`, voci della categoria scelta; integration | developer | `src/features/other-costs/{reads,data,actions,schemas}.ts`, `tests/integration/other-costs.actions.test.ts` | T3, T8, T9 | AC11, AC12, AC14 |
| T11 | UI del collegamento: generalizzazione del dialogo e del controllo, `CostChangedHint`, riga, conferma di eliminazione col collegamento | developer | `src/features/location-costs/{BudgetLinkDialog,BudgetLinkControl,EstimateChangedHint}.tsx`, `budget-link.test.tsx`, `src/features/other-costs/{CostChangedHint.tsx (nuovo),OtherCostRow.tsx,OtherCostSheet.tsx,components.test.tsx}` | T10 | AC11, AC12 |
| T12 | Budget lato voce: `withLinked`, `hintFor` con link (senza ancora se eliminato), "N stime cambiate" | developer | `src/features/budget/{data,types,model}.ts`, `CategoryDetail.tsx`, `CostsLink.tsx`, `components.test.tsx`, `tests/integration/budget.data.test.ts` | T11 | AC1, AC12 |
| T13 | Esportazione `otherCostId` | developer | file di T6 | T6, T8 | AC15 |
| T14 | QA step B: API, gare, client vecchio, e2e, `degraded` solo A, axe (usa il supporto di T7 senza modificarlo) | qa-engineer | `tests/acceptance/{other-costs,old-client.contract}.test.ts`, `e2e/{other-costs,degraded,a11y}.spec.ts` | T11-T13 | AC1, AC11, AC12, AC14, AC15 |
| T15 | Documentazione funzionale e Guida, modello dati | technical-writer | `docs/functional/{budget,scelte,esportazione}.md`, `docs/technical/modello-dati.md` | T12 | tutti (testi) |

**In parallelo (fino a 3 sviluppatori).**
- Step A: T1 ∥ T2 → T3; T6 subito dopo T1; dopo T3, T4 ∥ T5 ∥ T6.
- Step B: T8 ∥ T9 → T10 → T11 → T12; T13 in parallelo dopo T8.
- In sequenza perché condividono file: T1 → T8, T6 → T13, T5 → T12, T4 → T11, T7 → T14.

## Test plan
| Livello | Cosa | Casi (anche limite) | AC | Owner |
|---|---|---|---|---|
| Unit | `costLine`, `otherCostsTotal` | tre tipi; bambini vuoto = adulti, 0 ≠ vuoto; neonati e solo al party esclusi; `fullCount`; facoltativi fuori dal contato; numero `null` → "A persona" `unavailable`, fissi `complete`; 0 persone; "Senza categoria" ultimo e contato; 100 costi a 1e11 e quantità 9999 × 1e11 (oltre 2^53) esatti | AC4, AC5, AC10, BR1, BR2, BR5 | developer |
| Unit | `grandTotal`, `perCandidate` | location completa, incompleta, `empty`, `denied`, nessuna; `withExtras` presente o assente; nessuna cifra se incompleto o senza numero; ordine di AC8; scartate ed eliminate escluse; massimi insieme | AC7-AC10, BR6 | developer |
| Unit | `budget-link` | involucri identici ai casi esistenti; `costLinkState`; "Concordato"/"Annullata" senza avviso; previsto 1e11 ammesso, oltre → disattivato col motivo | AC11, AC12, BR2 | developer |
| Unit | componenti | foglio (nessuna preselezione, campi dopo il tipo, errori, categoria eliminata); "Solo se lo vuoi"; "Aggiungi" disattivato al 100°; card ("Da inserire", "N stime cambiate" solo costi); conferma BR5 e riga "Sposta"; dialogo con le voci della categoria scelta; dialogo della location invariato | AC1-AC4, AC11, BR5 | developer |
| pgTAP | `other_costs.test.sql` | RLS, `anon`, altro matrimonio (42501 per primo), family/planner; `budget/write` e `decisions/read` tolti al `partner` in transazione (`private.role_permissions`): scrittura 42501, `has_permission` falso; check e confini (1e11 sì, 1e11+1 no; quantità 0 e 9999); categoria altrui (FK) o eliminata (insert, modifica, `included` rifiutati; elimina e ripristina ammessi); 101° insert e ripristino al limite; audit col nome; grant | AC3, AC14, BR5 | developer |
| pgTAP | `other_costs_budget_link.test.sql` | seconda voce viva e ripristino con un'altra viva → 23505; costo facoltativo, eliminato o altrui → `cost_not_countable`/FK; costo in categoria eliminata → voce in categoria viva ammessa; location e costo insieme → check; `other_cost_id` immutabile; voce eliminata libera il costo | AC11, AC12, AC14 | developer |
| Integration | dati e azioni | sonde: senza tabella, solo A, errore diverso → errore di caricamento; `canReadDecisions` falso → contesto `null` (anche con permesso tolto, se il client reale lo consente); update dopo delete dell'altro → conflitto; restore con 100 vivi → "Hai raggiunto i 100 costi."; 42501 → testi; `bringCostToBudget` ignora il previsto inviato se il calcolo lo blocca; `updatePlannedFromCost` su voce non "Previsto" o versione vecchia → conflitto del Budget; export solo A con `locationOptionId` intatto; errore del loader della card → Budget aperto | AC2, AC3, AC6, AC10-AC13, AC15 | developer |
| Acceptance | API, gare, client vecchio | RLS e grant via REST (matrice); due insert insieme → entrambi vivi; gare (un ciclo, solo invarianti, transazione A aperta via `sql.ts` se possibile): insert ∥ insert a 99, ripristino ∥ insert a 99 → vivi ≤ 100; "Porta" ∥ costo reso facoltativo o eliminato → mai voce su costo non contato; elimina categoria ∥ insert costo → mai costo creato in categoria già eliminata; due "Porta" → una voce. Client vecchio: (A) categoria con costi eliminata → riesce, costi in "Senza categoria"; (B) insert, update e delete di voci con `guard_row` ricreato | AC13, AC14, AC15, BR5 | qa-engineer |
| E2E | `other-costs.spec.ts` (320 px + desktop sulla card) | A: aggiungi → totale → candidate → facoltativo → elimina/Annulla; conflitto salvato e **eliminato** dall'altro (PO-5); categoria eliminata → costo visibile e contato in "Senza categoria"; "Cambiato da {nome}"; menu a 7 voci con Budget attivo; link da Scelte; creare un costo aggiorna `/budget`; `/budget/costi/x` e id non uuid → 404; `/budget/{id}` di una categoria intatto. B: Porta → Vedi → numero cambiato → Aggiorna → conflitto → costo non contato o eliminato (nessun link) → voce eliminata → riportato; `#cost-{id}` a freddo col focus | AC1-AC13 | qa-engineer |
| E2E | `degraded.spec.ts` | schema vecchio: niente card né link da Scelte, `/budget/costi` "non ancora disponibili", Budget ed export ok; solo A: niente "Porta", export con entrambi i collegamenti | NFR, AC15 | qa-engineer |
| E2E | axe | A: pagina vuota e piena, foglio con errori, conferme di eliminazione e BR5, conflitto, card; B: dialogo "Porta", "stima cambiata". 12 temi una volta sola in F4. Il 100° costo da seed | NFR | qa-engineer |

Note: unit e pgTAP li scrive lo sviluppatore. QA aggiunge in F3 la tabella AC → nome del caso e li esegue. Ogni step gira le sue suite; il piano completo gira una volta sul risultato integrato. Porte e2e come in FEAT-2026-012; solo nomi finti.

## Documentation plan
| Tipo | Destinazione | Cosa cambia |
|---|---|---|
| Funzionale (= Guida in-app, `src/features/guide/source.ts`) | `docs/functional/budget.md` | "Costi stimati": tipi, contato o facoltativo, totale con la location o per candidata, numero, limite 100, "Porta nel Budget" e "stima cambiata", "Senza categoria" |
| Funzionale | `scelte.md`, `esportazione.md` | link "Altri costi della coppia"; `otherCosts`, `otherCostId` |
| Tecnico | `docs/technical/modello-dati.md`, testa delle migrazioni | tabella, guardie, limite, collegamento, compatibilità |
| ADR | — | non serve: solo precedenti già decisi |

## Release plan
- **Percorso:** PR → merge su `main` → produzione (Vercel): il merge pubblica, **sì**. La Preview della PR usa lo staging senza migrazioni, quindi prova solo lo schema vecchio.
- **Migrazioni:** `migrate.yml` applica `20261210300000` e poi `20261210400000` al push su `main`, in parallelo al deploy.
- **Feature flag:** nessuno; le sonde fanno da interruttore.
- **Rollback:** come in Critical points.
- **Controlli dopo il deploy:**
  - job `migrate` verde;
  - `/budget` con la card e totali del Budget identici;
  - stima e "Porta" della location identiche;
  - export con `otherCosts: []`;
  - nessun errore nuovo nei log Vercel.

## Decisions
| # | Decisione | Da | Data |
|---|---|---|---|
| P1 | Una riga per costo nell'area `budget`; guardia DEFINER unica (permesso, limite con advisory lock, categoria) | architect | 2026-12-10 |
| P2 | Collegamento come la location: `other_cost_id` solo insert, indice unico parziale, guardia `for share`, un collegamento per voce | architect | 2026-12-10 |
| P3 | `itemLine` esportata, modello `other-costs` con stati propri; varianti in centesimi, testi della location invariati | architect | 2026-12-10 |
| P4 | Persone e location solo con `has_permission(decisions, read)`; RLS di `location_estimates` invariata | architect | 2026-12-10 |
| P5 | Due migrazioni, una per step, sonde indipendenti, `select` di export separate | architect | 2026-12-10 |
| P6 | Schema vecchio: `otherCosts: []` come `giftItems` (il PO allinea AC15 dopo Gate B) | sviluppatore (Gate B) | 2026-12-10 |
| P7 | Nome del costo nell'audit, come le descrizioni delle voci del Budget (QA-10) | sviluppatore (Gate B) | 2026-12-10 |
| P8 | Costo in categoria eliminata: eliminare e ripristinare sì; ogni altro salvataggio, "Contalo nel totale" compreso, chiede prima la nuova categoria; "Porta nel Budget" sì, con la categoria scelta nella conferma (QA-9) | sviluppatore (Gate B) | 2026-12-10 |

## Change log
| Data | Cambio | Perché | Approvato da |
|---|---|---|---|
| 2026-12-10 | F2 round 1: supporto e2e/acceptance in T7; gare e compatibilità; pgTAP sui permessi; "Senza categoria"; testi 42501 e motivi propri del costo; pagina "non ancora disponibili"; conferme con collegamento e "Sposta"; categoria scelta nel dialogo; ancora e focus; P6-P8 | QA-1..10, DES-10..16, PO-1..5 | architect |

## Outcome
Prima del merge (2026-12-10). Consegnato in due step: A costi stimati (pagina `/budget/costi`, tre modi di calcolo, contati o facoltativi, totale con la location scelta o per candidata, scheda nel Budget, link da Scelte, esportazione); B collegamento al Budget ("Porta nel Budget" con importo confermato e ricalcolato dal server, "La stima è cambiata"/"Aggiorna il previsto", costo eliminato o non contato segnalato). Due migrazioni additive (`20261210300000_other_costs`, `20261210400000_other_costs_budget_link`), nessun feature flag. Revisioni chiuse: code-1 e code-2 approvate, design-1 approvato (V1-V7 chiusi), qa pass. Test: pgTAP 3592, integrazione/accettazione 1379, e2e 648 su tutti i browser e 12 temi, unit circa 2680. PR aperta su `main`; il merge pubblica la produzione (Gate C). Dopo il merge: job `migrate`, controlli post-deploy, data di produzione da registrare.

In produzione il 2026-12-10: Gate C approvato, PR #19 squash `aae46cd`, job `migrate` verde (due migrazioni applicate, `other_costs` con RLS e 0 righe, `budget_items.other_cost_id` presente), deploy Vercel `dpl_FFAo5VR5ccCzuoWBYSn8T7AUx5BL` READY, numeri del database identici a prima del merge, nessun errore nei log. Rollback: il deploy precedente `dpl_FBmjxxHZAoLtPpkS1XgMhjLoijzM`. Restano allo sviluppatore le prove da loggato. Seguito: il link `#costi-stimati` della Guida non verificato nella pagina visualizzata.
