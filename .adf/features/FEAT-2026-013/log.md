# FEAT-2026-013 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-10
- Request: "Procedi con R-11" → roadmap R-11 "Costi oltre la location: fotografo e altri fornitori, inclusi o facoltativi" (`.adf/roadmap.md → R-11`). Roadmap approvata il 2026-12-05: Gate A passa dalla roadmap.
- Goal: la coppia raccoglie in un posto i costi che non dipendono dalla location (fotografo, musica, fiori, abiti, …) e vede quanto spende in tutto.
- Size: M — una nuova sezione con la sua tabella (migrazione solo additiva, RLS come le altre) e il calcolo dei costi già fatto per la location; precedente: R-05 Lista nozze (M, nuova tabella). Diventa L se F1 porta collegamenti che cambiano contratti condivisi (Budget, esportazione) oltre l'aggiunta.
- Team: product-owner, architect, designer, developer, qa-engineer, reviewer, technical-writer, release-manager.
- Housekeeping: FEAT-2026-012 (R-10) chiusa (done, Gate C e produzione 2026-12-10, Outcome completato).

## Objections — designer (F1)
Verdetto: il brief regge (riuso alto, copy coerente con la location); 0 blocking, 6 should, 3 note. Bozza in `design.md`.
- **DES-1 (should)** Ingresso. Un solo link in cima a Budget si trova, ma oggi `BudgetOverview` ha il ramo "Budget da definire" senza totale: il link deve stare fuori da `hasTotal`, subito sotto l'intestazione, come riga-card intera (≥ 44 px) con totale o "Da inserire". Proposta: in più un link testuale "Altri costi della coppia" nel riepilogo della location scelta in Scelte (dove nasce la domanda "e il resto?"); non nella Home (R-11 la esclude), non nel menu. question-for-developer: ok il secondo ingresso da Scelte?
- **DES-2 (should)** Il totale complessivo con location incompleta (AC10) è ambiguo: "Incompleta" col numero parziale ingannerebbe. Proposta: nessun numero grande; "Incompleta: manca il prezzo a persona della location" + righe note "Altri costi € B". Stesso per "Numero non disponibile" con costi a persona: mostrare solo la parte che non dipende dalle persone, etichettata.
- **DES-3 (should)** Pagina densa a 320 px (numero persone, totale, dettaglio, lista candidate AC8, gruppi, avvisi). Proposta: ordine fisso totale → persone → candidate (AC8, due righe: nome+totale / dettaglio muted) → "Costi" con "Aggiungi un costo" accanto al titolo (no FAB: Budget ne ha già uno per le categorie, qui due FAB confonderebbero) → gruppi. Riga costo: tocco su riga = foglio; "Elimina" nel foglio; fuori dal foglio solo "Porta nel Budget"/"Vedi nel Budget".
- **DES-4 (should)** "Porta nel Budget" su ogni riga con 20+ costi è un muro di pulsanti. Proposta: pulsante outline solo per i costi contati, testo di stato per gli altri (già "È nel Budget: € X previsti"); nessun menu kebab (non c'è nel progetto).
- **DES-5 (should)** Focus e annunci: dopo salva/elimina il totale cambia ma il focus non si sposta; il totale sta in `role=status` polite con testo "Totale € X" (solo totale e stato, come LIVE_TOTAL); dopo eliminazione il focus va al titolo del gruppo successivo o a "Aggiungi un costo"; dopo "Porta" a "Vedi nel Budget" (come BudgetLinkControl).
- **DES-6 (should)** Categoria obbligatoria senza preselezione + tipo senza preselezione: due scelte vuote prima dell'importo; con select nativo e radio a 3 voci con una riga d'aiuto ciascuna ("A persona: adulti e bambini, non i neonati") il foglio resta corto. I campi dell'importo compaiono solo dopo il tipo, ma l'errore "Scegli come si paga" va al salvataggio. Categoria eliminata (BR5): gruppo "Senza categoria" e nel foglio "Scegli una nuova categoria".
- **DES-7 (note)** Deriva silenziosa: la riga-card in Budget può dire "2 stime cambiate" (dati già letti per il totale); non è una Novità, resta testo. question-for-developer: lo vuoi?
- **DES-8 (note)** Percorso `/budget/costi` accanto a `/budget/[id]`: la voce statica vince; "← Budget" in cima, Budget resta attivo nel menu, `<title>` "Costi stimati". Il test e2e deve coprire una categoria con id che non sia "costi".
- **DES-9 (note)** Nome "Costi stimati" accanto a "Previsto" del Budget può confondere: sottotitolo "Quanto spendi oltre la location e in tutto. Il Budget cambia solo se lo porti tu." Copy "Contalo nel totale / Solo se lo vuoi / extra a scelta" già coerente con la location: nessuna modifica.

## Objections — architect (F1)
Verdetto: fattibile nell'architettura attuale (tabella per riga + colonna sulle voci, stesso schema della location), nessun servizio o dipendenza nuova; 0 blocking, 7 should, 2 note. Taglia: M al limite superiore (vedi ARC-7).
- **ARC-1 (should)** `estimate()` non si riusa così com'è per i costi senza location: senza prezzi a persona dà `incomplete`/`missing: main` appena c'è qualcuno nel numero (`src/domain/location-costs/estimate.ts:187-192`), e con conteggi illeggibili azzera tutto in `unavailable` anche i costi "Una volta sola"/"A quantità" (`estimate.ts:174`), contro AC10. Proposta: esportare `itemLine` (`estimate.ts:126`) e aggiungere un modello puro `other-costs` (per costo: `complete`, oppure `unavailable`/`no_people` solo per "A persona"; somma contati/facoltativi) più `grandTotal(locationEstimate | null, otherCosts)` con stati espliciti; `budget-link.ts` (`canBring`, `estimateChanged`) generalizzato a {state, cents}. AC5 invariato.
- **ARC-2 (should)** Numero condiviso tra aree. `location_estimates` legge/scrive solo con `decisions` (`supabase/migrations/20261205100000_location_costs.sql:295-301`); senza `decisions/read` la RLS restituisce "nessuna riga", indistinguibile da "mai impostato", e `resolvePeople` ripiega sulla lista invitati (`src/domain/location-costs/people.ts:111-130`): numero diverso in silenzio. Oggi è latente (solo `partner`, tutte le aree: `20261201100000_core.sql:263-269`). Proposta: nessuna modifica RLS; in `/budget/costi` senza `decisions/read` persone = "Numero non disponibile" (mai il ripiego), "Cambia" solo con `decisions/write` (altrimenti come R-08 D14). question-for-developer: chi ha solo `budget/write` può cambiare il numero? proposta no.
- **ARC-3 (should)** Collegamento al Budget: va replicato tutto lo schema della location, non solo una colonna: `other_cost_id` con FK `(other_cost_id, wedding_id)`, indice unico parziale sulle voci vive (`location_costs.sql:364-365`), solo insert-grant, `budget_items_guard` ricreato con `guard_row('location_option_id','other_cost_id')` (`:369-370`), trigger di insert (costo vivo, contato, stesso matrimonio, `for share` sul costo come `:376-398`, qui INVOKER: stessa area), `check (num_nonnulls(location_option_id, other_cost_id) <= 1)`. Lato Budget AC12 tocca `src/features/budget/data.ts:120-125` e `CategoryDetail.tsx` (oggi solo location): contratto condiviso, in scope.
- **ARC-4 (should)** Limite 100: conteggio + insert concorrenti superano il limite; precedente: lock e poi conteggio (`20261201200000_decisions_timeline.sql:1112-1116`). Proposta: trigger su insert e su ripristino con `pg_advisory_xact_lock` per matrimonio; anche "Annulla" al 100° costo vivo è rifiutato. AC3 deve dire il motivo in quel caso.
- **ARC-5 (should)** BR5 regge senza toccare il Budget: l'eliminazione di una categoria guarda solo le voci (`20261201300000_budget_notifications.sql:199-216`). Serve però un guard sui costi come `budget_item_guard_category` (`:222-243`): insert/cambio categoria/ogni modifica con categoria eliminata rifiutati, eliminazione e ripristino ammessi (il costo resta in "Senza categoria"). La conferma di eliminazione nel Budget dovrebbe dire "N costi stimati andranno in Senza categoria" (designer). Alternativa più semplice: bloccare l'eliminazione della categoria con costi vivi (una riga nel guard esistente), ma il messaggio rimanda a un'altra pagina. question-for-developer: BR5 o blocco? proposta BR5.
- **ARC-6 (should)** Esportazione: il backup copia anche voci e categorie eliminate con `deleted_at` (`src/features/export/data.ts:503-517`); esportando solo i costi vivi (BR7) l'`otherCostId` di una voce rimasta punta a niente. Proposta: AC15/BR7 esportano tutti i costi con `deletedAt`, categoria come id (nome/chiave già nelle categorie esportate, anche eliminate); lettura con fallback propria per lo schema vecchio (`export/data.ts:336-337`). `schemaVersion` resta 1.
- **ARC-7 (should)** Taglia. Nuova tabella con RLS, grant per colonna e 4-5 trigger; colonna, indice e guard su `budget_items`; pagina, foglio, elimina/Annulla, totale per ogni candidata, collegamento ai due lati, export, docs, pgTAP/e2e/axe nei 12 temi: più di R-08 (M). Resta M solo con due step separabili: A costi + totali + export (AC1-AC10, AC13-AC15 senza collegamento), B collegamento al Budget (AC11-AC12, colonna su `budget_items`). Ognuno ha migrazione additiva e si può rilasciare da solo (il merge va in produzione). question-for-developer (D8): una PR o due? proposta due.
- **ARC-8 (note)** AC7-AC9: la location "senza extra a scelta" è già `Estimate.total` (`estimate.ts:180-186`) e "Con gli extra" è `withExtras` + facoltativi; l'ordine AC8 riusa `sortByEstimate` (`estimate.ts:240`) sul totale complessivo, con candidate `empty` in "Costi da inserire". La pagina legge tutte le candidate (`decisions/read`) come "Costi a confronto": lettura incrociata Budget → Scelte, nessuna scrittura.
- **ARC-9 (note)** AC2 "come nella location": la location modifica una lista jsonb dentro `OptionFormSheet` (`src/features/decisions/OptionFormSheet.tsx:627`), validata da `private.cost_item_ok`; qui ogni costo è una riga con CHECK per colonna (tipo, importi 0-1e11, importo bambini solo "A persona", quantità 0-9999 solo "A quantità", nome 1-80). Si riusano parser zod e testi (`cost-form.ts`, `text.ts`), non il componente.

## F1 round 1 — product-owner, 2026-12-10
- DES-1 should: accettata — riga-card fuori da `hasTotal` (AC1); link da Scelte proposto (D1).
- DES-2 should: accettata — nessuna cifra grande se incompleto o senza numero, parti note separate (AC10, D8).
- DES-3 should: accettata — ordine fisso della pagina, "Aggiungi" accanto al titolo, tocco sulla riga, Elimina nel foglio (AC2-AC4).
- DES-4 should: accettata — "Porta nel Budget" solo sui contati, testo di stato per gli altri (AC11).
- DES-5 should: accettata — area di stato del totale e focus dopo salva/elimina/porta (NFR).
- DES-6 should: accettata — campi del tipo dopo la scelta, righe d'aiuto, "Scegli una nuova categoria" (AC2, BR5).
- DES-7 note: accettata — "N stime cambiate" sulla riga-card (AC1, D9).
- DES-8 note: accettata — "← Budget", Budget attivo, e2e su `/budget/{id}` (AC1, NFR).
- DES-9 note: accettata — sottotitolo in `design.md`, copy invariata.
- ARC-1 should: accettata — modello puro per costo e totale con stati espliciti (NFR); AC5 invariato.
- ARC-2 should: accettata — persone solo con `decisions/read`, "Cambia" solo con `decisions/write`, nessun ripiego (AC6, AC10, D5).
- ARC-3 should: accettata — collegamento completo come la location, lato Budget in scope (Scope, AC12, AC14).
- ARC-4 should: accettata — limite 100 sicuro in concorrenza, "Annulla" rifiutato al limite (AC3, AC14).
- ARC-5 should: accettata — BR5 con avviso nella conferma di eliminazione della categoria (BR5, D7).
- ARC-6 should: accettata — esportati tutti i costi con `deletedAt`, categoria per id (AC15, BR7, D10).
- ARC-7 should: accettata in parte — due step A/B sì, due PR no: una PR come per R-10; alternativa riportata in D11. Taglia M al limite superiore.
- ARC-8 note: accettata — nessuna modifica (AC7-AC9 già coerenti).
- ARC-9 note: accettata — riuso di parser e testi, non del componente; AC2 invariato.
- Brief: 15 AC, D1-D11 proposte da confermare dallo sviluppatore.

## Gate A (via roadmap R-11) — 2026-12-10
- Lo sviluppatore conferma D1-D11 così come proposte ("Sì, confermo"); requisiti approvati tramite la roadmap. Size M (due step A/B in una PR).

## F2 — 2026-12-10
- Architect scrive plan.md; challenge di qa-engineer, designer (allinea design.md al brief: comandi visibili in sola lettura, il DB rifiuta, R-08 D14) e product-owner.
