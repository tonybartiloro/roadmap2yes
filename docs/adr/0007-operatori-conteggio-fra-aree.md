# ADR-0007 — Operatori dei fornitori: un conteggio dell'area `budget` letto con `decisions/read`

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-12-12 | architect (proposta); sviluppatore (Gate B 2026-12-12, modello) | FEAT-2026-015 (`.adf/features/FEAT-2026-015/plan.md`) | — (estende ADR-0006) |

## Context
- Con R-14 ogni fornitore dei "Costi stimati" (R-11) indica gli operatori che porta (fotografo, DJ…), con il solo ruolo.
- La tabella `other_cost_operators` sta nell'**area `budget`**, come `other_costs`: RLS con `budget/read` e `budget/write`, guardia DEFINER, limite.
- La stima di ogni location usa il **numero di operatori contati**. Contano gli operatori non eliminati di costi vivi e contati: un costo eliminato o "Solo se lo vuoi" non conta. La stima vive nell'**area `decisions`** (prezzi in `decision_options`, numero per le stime in `location_estimates`).
- Oggi i partner hanno entrambe le aree; i ruoli futuri (famiglia, planner) potranno averne una sola. Un partner con `decisions/read` senza `budget/read` deve vedere lo stesso totale di chi le ha tutte e due (AC13 di FEAT-2026-015).
- Un precedente simile è `location_estimate_counts()` (FEAT-2026-006). Restituisce aggregati di `guests` a chi ha `guests/read` e nessuna riga di invitati.

## Decision
1. **`public.location_operator_count()`** è SECURITY DEFINER, `stable`, con `search_path = pg_catalog, pg_temp`, senza argomenti.
   - `execute` è concesso solo ad `authenticated` (revocato a `public` e `anon`).
   - Legge il matrimonio del chiamante (`private.current_wedding_id()`).
   - Restituisce **un solo intero**: gli operatori non eliminati di costi vivi con `included = true`.
   - Richiede `decisions/read`; altrimenti restituisce null.
2. **Esposizione accettata:** un numero, solo del proprio matrimonio. Mai nomi di fornitori, importi, ruoli o righe.
   - L'elenco per fornitore in Scelte si legge sotto la RLS di `budget`, quindi compare solo con `budget/read`.
3. **Regola per il futuro:** nessun altro numero derivato dall'area `budget` attraversa le aree senza un nuovo ADR.
4. **Il conteggio è calcolato, mai salvato.** Eliminare, ripristinare o rendere facoltativo un fornitore cambia il numero senza scrivere nulla sugli operatori e senza cascate.
5. **Limite di 99** operatori per matrimonio. Contano quelli non eliminati di costi non eliminati, anche "Solo se lo vuoi". Il controllo vale solo sull'inserimento, con un lock per matrimonio; ripristini e Annulla non sono mai bloccati.
   - È un **tetto di coerenza, non una quota di spazio** (SEC-4). Le righe eliminate restano (soft delete), quindi un membro del matrimonio che crea ed elimina in ciclo può farle crescere senza limite, e ogni inserimento scrive anche una riga di audit. Vale lo stesso per `other_costs` e per tutto il modello a soft delete; il rischio è solo di spazio sul piano gratuito.
6. **Il ruolo è testo libero e finisce in `audit_log`, che è append-only** (SEC-5). Se qualcuno scrive il nome di una persona, una richiesta di cancellazione non lo toglierebbe dal log: è lo stesso compromesso dei nomi dei costi (P7 di R-11). Mitigazioni: D10 ("solo il ruolo") e l'aiuto del campo "Il ruolo, non il nome della persona."; solo dati finti nel repository pubblico.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Join nel client tra operatori e `other_costs` | Nessuna funzione DEFINER | Serve `budget/read` per calcolare una stima dell'area `decisions`: chi ha solo `decisions/read` vedrebbe un totale diverso o "non disponibile" |
| Numero denormalizzato (per esempio in `location_estimates`), aggiornato da trigger su operatori e fornitori | Lettura banale sotto RLS `decisions` | Trigger fra aree su due tabelle, rischio di disallineamento, e scritture nell'area `decisions` fatte da azioni dell'area `budget` |
| Colonna `operators integer` su `other_costs` | Nessuna tabella nuova | Niente ruoli (D3); per leggerla serve comunque `budget/read` |
| Elenco completo (ruoli e fornitori) nella funzione | Riepilogo uguale per tutti | Porta dati dell'area `budget` in `decisions` oltre il necessario (AC5) |

## Consequences
- **Positive:**
  - lo stesso totale per chiunque possa leggere le stime;
  - nessuna scrittura né trigger fra aree;
  - il codice vecchio che elimina un fornitore lascia il conteggio corretto;
  - nessuna cascata da annullare.
- **Negative:**
  - una funzione DEFINER in più da tenere allineata alla regola di conteggio (c'è uno specchio puro `countedOperators` nel dominio, con test di parità);
  - l'esposizione di un intero dell'area `budget` a `decisions/read`;
  - righe eliminate e audit crescono senza quota.
- **Più difficile:**
  - cambiare la regola di conteggio richiede di cambiare insieme funzione, dominio e test di parità;
  - un nuovo aggregato fra aree richiede un ADR.

## Compliance
- pgTAP `qa_operators_security.test.sql` (scritto da QA):
  - matrice ruolo × operazione su tabella, funzione, RPC di creazione e prezzo;
  - `execute` revocato a `public`/`anon`; ritorno intero; `search_path` fisso;
  - solo `decisions/read` → numero, mentre la SELECT diretta dà 0 righe;
  - solo `budget/read` → null;
  - altro matrimonio;
  - esclusi facoltativi ed eliminati.
- pgTAP `operators.test.sql`: limite (99°, 100°, ripristino oltre 99), `supplier_deleted`, nessuna riscrittura degli operatori al ripristino del fornitore, audit.
- Acceptance: parità tra `countedOperators`, RPC e `OperatorsSummary`.
- Review: ogni funzione DEFINER che legge l'area `budget`, e ogni migrazione che tocca `other_cost_operators` o `other_costs`, va controllata contro questo ADR.
