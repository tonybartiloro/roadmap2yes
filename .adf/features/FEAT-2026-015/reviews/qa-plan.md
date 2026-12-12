# FEAT-2026-015 — QA: sfida del piano di test (F2)

Verdetto: il piano è proporzionato per una S e quasi tutti gli AC hanno un test al livello giusto. Una obiezione da risolvere prima di T3, il resto da integrare.

| # | Severità | Obiezione | Richiesta |
|---|---|---|---|
| QA-1 | alta | AC11 vuole il numero di operatori nel dialogo di conflitto, ma P3 dice che il numero è "ultima scrittura vince, senza versione" (come `setEstimate`): il conflitto sul numero non può esistere, quindi AC11 non è verificabile per il numero. | Decidere: AC11 si limita al prezzo operatori (conflitto da `guard_row`), il numero resta last-write-wins; correggere brief/AC11 e testare solo il prezzo. |
| QA-2 | media | pgTAP non elenca il conflitto sul prezzo: scrittura con versione vecchia su `operator_price_cents` rifiutata; né che `cost_items_writer` resta richiesto (BR2 invariata) con la colonna nuova su opzione non location. | Aggiungere i due casi a `location_costs` / `qa_location_costs_security`. |
| QA-3 | media | AC7/BR3: "nessuna falsa stima cambiata" con N = 0 o dopo la migrazione (prezzo/numero null) non ha un test esplicito; `EstimateChangedHint` è citato solo come "scatta da solo". Manca anche `bringToBudget` con riga operatori (importo e testo) a livello integration. | Test componente di `EstimateChangedHint` (N = 0, null, cambio P, cambio N) e integration di `bringToBudget` con N > 0. |
| QA-4 | media | Validazione degli input non assegnata a un livello: `schemas.ts`/`cost-form.ts` per "Operatori" (-1, 100, 1.5, testo, vuoto = 0) e prezzo (0 ≠ vuoto, 1e11+1), e il mapping 23514 → "da 0 a 99". Oggi sono solo nel generico "componenti". | Unit di schema/parser + un integration sul 23514 di `setEstimate`. |
| QA-5 | media | AC9 (Invitati, Presenze, Sala, pagina pubblica, CSV identici) è coperto solo da pgTAP sui conteggi e da un riepilogo Invitati in e2e. | Un acceptance a basso costo: con N > 0 il CSV invitati e i conteggi pubblici sono byte-identici; niente altro e2e. |
| QA-6 | media | Vecchio client (AC12): l'acceptance deve coprire anche `location_estimates.operators` (vecchio `setEstimate` non lo tocca) oltre a `decision_options.operator_price_cents`; il piano parla solo di "liste di campi". | Esplicitare entrambe le colonne in `old-client.contract.test.ts`. |
| QA-7 | bassa | E2E: la catena unica (numero → prezzo → totale → confronto → Budget → cambio N → stima cambiata) duplica unit/integration e sarà fragile. Va bene come un solo happy path a 320 px. | Mantenere un solo flusso; assert su overflow orizzontale e bersagli ≥ 44 px nello stesso test; stima cambiata e Budget già in integration (QA-3). |
| QA-8 | bassa | `degraded.spec` (schema senza operatori) duplica l'integration; il piano dice che la Preview prova solo lo schema vecchio. | Una sola verifica e2e (campi nascosti, totale invariato); la combinazione senza party resta in integration. |
| QA-9 | bassa | Limite numerico: 99 × 1e11 è esatto (< 2^53) ma la somma con prezzo, party e costi fissi vicino ai massimi non è citata. | Aggiungere al unit un caso con tutti i prezzi al massimo e controllare `Number.isSafeInteger`. |
| QA-10 | bassa | Export: manca il caso `operators` null (nessuna riga) distinto da 0 e `operatorPriceCents` 0 distinto da null. | Aggiungere a `export.test.ts`. |

Nulla di non testabile oltre QA-1. Nessun test in eccesso a parte QA-7/QA-8. Fuori piano e giusto così: matrici dei 12 temi (F4), nessun test di carico, nessuna data in gioco.
