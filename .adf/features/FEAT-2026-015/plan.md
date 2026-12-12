# FEAT-2026-015 — Location: operatori nel totale a prezzo agevolato: piano di implementazione

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (AC1-AC12, BR1-BR5, D1-D6 proposte) | design.md (F2) | S | draft |

## Critical points
| Area | Cosa cambia | Costo / rischio | Reversibile? |
|---|---|---|---|
| Servizi e infrastruttura nuovi | nessuno | nessun costo | — |
| Dipendenze nuove | nessuna | — | — |
| Dati e migrazioni | `20261212100000_operators.sql`, **solo additiva**: `decision_options.operator_price_cents bigint` (0..1e11) e `location_estimates.operators integer` (0..99), nullable (null = vuoto / 0), grant insert/update. Nessuna riga riscritta (BR3) | basso | sì, il codice; un drop richiede un piano a parte (`migrate.yml`) |
| Trigger ridefiniti (stessa firma, owner, grant) | `options_before_write` (da 20261210200000:34): colonna in `costs_location_only` e nella tupla dell'opzione eliminata; la guardia BR2 e `cost_items_writer` restano identici. `options_after_write` (:127): campo di storico `operator_price`, senza importi | regressione di una guardia → diff solo sulle righe nuove | sì |
| Sicurezza e dati personali | RLS invariata (`decisions`). Versione, conflitto e `audit_row` coprono le colonne nuove. Nessun dato personale | basso | sì |
| Codice vecchio su schema nuovo | scrive solo colonne con nome, quindi nulla si perde. Lo storico ignora `operator_price` (`decisions/model.ts:383`). Totali senza operatori | accettato (minuti) | — |
| Codice nuovo su schema vecchio | sonda `operatorsReady` (42703/PGRST204 → false), valutata solo se `partyReady`: campi e riga nascosti, totali come oggi, `select` separate con fallback | basso (modello di FEAT-2026-012) | — |
| Impatto sul resto | Invitati, Presenze, Sala, RSVP e CSV non vengono toccati (AC9) | — | — |
| Operazioni irreversibili | nessuna | — | — |

## Stato attuale
- **Calcolo:** `estimate()` (`estimate.ts:163`; `missing` :187, precedenze :174 e :191, `fixedCents` :207); adattatore del dorato in `estimate.golden.test.ts:41`.
- **Numero:** `setEstimate` (`location-costs/data.ts:90-120`): vince l'ultima scrittura e manda solo le colonne cambiate.
- **Letture:** sonda e contesto in `reads.ts:93` e :139. `computeEstimate` (:186) ha 5 consumatori: Scelte, `loadLinkedLocations` (:244), `bringToBudget` (`data.ts:174`), `other-costs/reads.ts:305`, `OtherCostsPage.tsx:90`.
- **Opzione ed export:** `partyReady` in `decisions/data.ts:355` e :494; Confronta 2 in `model.ts:889`; fallback in `export/data.ts:380`.

## Soluzione
1. **Dati:** vedi Critical points.
2. **Dominio.**
   - Nuovo tipo `Operators { count; priceCents | null }`, con `NO_OPERATORS`.
   - `estimate(..., headcount, operators = NO_OPERATORS)`:
     - con N > 0 e P non null aggiunge la riga `kind: "operators"` (parte `who: "operators"`, N × P, anche a € 0);
     - nuovo campo `missingOperators: boolean` (N > 0 e P null) che porta a `incomplete`; `missing` resta invariato;
     - `empty` richiede anche P null;
     - restano invariati le precedenze di `unavailable` e `no_people` (AC5 con `hasTotal`) e `fixedCents`.
   - Testi:
     - `incompleteText(missing, missingOperators)` copre le 3 combinazioni di `design.md`;
     - `forPeopleText(p, operators)` aggiunge "· 4 operatori";
     - nuove righe "Operatori · 4 × € 35 = € 140" e "Prezzo operatori € 35";
     - `doubleCountText(partyPeople, operators)`: 4 varianti (solo operatori, solo party, entrambi, singolare); `null` se tutti e due sono a 0.
   - Il dorato resta in sola lettura: l'adattatore toglie `missingOperators` e verifica che sia `false`.
3. **Letture e scritture.**
   - `EstimateContext` aggiunge `operatorsReady` e `operators`, con una query propria nel `Promise.all`, perché unirla a quella party romperebbe quella sonda.
   - `computeEstimate(..., partyPrices, operatorPriceCents = null)` prende N dal contesto. Il prezzo viaggia accanto a `partyPrices` nei 5 consumatori.
   - `setEstimate` manda `operators` solo se cambiato e solo con la sonda; un 23514 sulla colonna dà il messaggio "da 0 a 99".
   - Conflitto e storico: etichetta "Prezzo operatori" (`operatorPriceCents`, `operator_price`).
4. **UI** (testi da `design.md`):
   - nel foglio:
     - "Prezzo operatori" dopo il prezzo party;
     - un solo avviso `role="status"` con `doubleCountText` (AC10);
     - `CostsSection` riceve le prop nuove `operatorsReady` e `operators`, calcolate da `OptionFormSheet` dal suo `costContext` come `partyPeople` (`OptionFormSheet.tsx:215-216`);
   - "Operatori" in `GuestCountDialog`: errore "Scrivi un numero da 0 a 99." in `role="alert"` con `aria-describedby`; un solo "Salva", che non parte con un errore aperto;
   - con 0 persone il totale compare sotto "Nessuna persona…" (`hasTotal`);
   - riga e testi in dettaglio, confronto, Budget, Scelte, Confronta 2 e Costi stimati; `EstimateChangedHint` confronta il totale.
5. **Export:** `operatorPriceCents` e `locationEstimate.operators` (intero o null), letti con `select` separate; `schemaVersion` resta 1.

## Alternative considerate
| Opzione | Pro | Contro | Perché no |
|---|---|---|---|
| Solo R-09 ("A quantità") più la Guida | zero codice | N va riscritto in ogni location; nessun prezzo di categoria nel confronto | D1 |
| N su ogni location | — | i numeri divergono | D3 |
| Tipo dentro `cost_items` | nessuna colonna | serve l'handshake `cost_items_writer` | ADR-0006 |
| `missing` come lista | più pulito | cambia il dorato | il booleano è additivo |

## Impatti
`Estimate` ha un campo e un kind nuovi; l'export ha due campi in più. Nessuna RPC, configurazione o ADR. Una query in più, in parallelo.

## Rischi
| Rischio | Prob. | Impatto | Mitigazione |
|---|---|---|---|
| Si perde una guardia ridefinendo i trigger | bassa | alto | copia da 20261210200000; suite pgTAP `location_costs` e `qa_location_costs_security` verdi |
| Un totale cambia con N = 0 | bassa | alto | dorato invariato; test con N = 0 e P pieno |
| Un consumatore non riceve il prezzo | media | medio | parametro nei 5 punti; parità in acceptance |

## Steps
| Step | Tasks | Cosa può vedere o verificare lo sviluppatore |
|---|---|---|
| S1 | T1-T7 | in locale: numero e prezzo operatori, riga e totale, confronto, Porta nel Budget, stima cambiata, Costi stimati, export; suite verdi; Guida aggiornata |

## Tasks
| # | Task | Owner | File (posseduti) | Dipende da | AC |
|---|---|---|---|---|---|
| T1 | Migrazione, 2 trigger, tipi, pgTAP | developer | `supabase/migrations/20261212100000_operators.sql`; `supabase/tests/location_costs`, `qa_location_costs_security`, `core_schema`, `qa_catalog_matrix` (`.test.sql`); `src/lib/supabase/database.types.ts` | — | AC11, AC12 |
| T2 | Dominio e testi (anche `doubleCountText`); unit | developer | `src/domain/location-costs/types.ts`, `estimate.ts`, `text.ts`, `index.ts`, `location-costs.test.ts`, `estimate.golden.test.ts` (solo l'adattatore) | — | AC2-AC5, BR3, BR4 |
| T3 | Sonda, contesto, `computeEstimate`, 5 consumatori, `setEstimate`, opzione, etichette, Confronta 2 | developer | `src/features/location-costs/` `reads.ts`, `data.ts`, `types.ts`, `schemas.ts`, `schemas.test.ts` (nuovo), `actions.ts`, `cost-form.ts`; `src/features/decisions/` `data.ts`, `model.ts`, `types.ts`, `schemas.ts`, `field-labels.ts`, `model.test.ts`; `src/features/other-costs/reads.ts`; `tests/integration/location-costs.data.test.ts` | T1, T2 | AC1, AC2, AC6-AC8, AC11, AC12 |
| T4 | Export JSON | developer | `src/domain/export/` `types.ts`, `build.ts`, `export.test.ts`; `src/features/export/data.ts`; `tests/integration/export.data.test.ts` | T1 | AC12 |
| T5 | UI: prop di `CostsSection` da `OptionFormSheet`, campo ed errore del dialogo, avviso unico | developer | `src/features/location-costs/` `CostsSection`, `GuestCountDialog`, `CostBreakdown`, `CostCompare`, `EstimateSummary`, `BudgetLinkDialog`, `BudgetLinkControl`, `EstimateChangedHint` e i loro test; `src/features/decisions/` `OptionFormSheet`, `OptionCard`, `CompareOptions`, `DecisionDetail`, `components.test.tsx`; `src/features/other-costs/OtherCostsPage.tsx`, `components.test.tsx` | T3, design.md | AC1-AC8, AC10, AC11 |
| T6 | QA | qa-engineer | `tests/acceptance/old-client.contract.test.ts`, `location-costs.test.ts`; `e2e/location-costs.spec.ts`, `degraded.spec.ts`, `a11y.spec.ts` | T4, T5 | AC1-AC12 |
| T7 | Documentazione e Guida | technical-writer | `docs/functional/scelte.md`, `budget.md`, `esportazione.md`; `docs/technical/modello-dati.md`, `architettura.md` | T5 | AC10, testi |

**In parallelo:** T1 ∥ T2; T4 ∥ T3 (dopo T1); T5 dopo T3; T6 e T7 alla fine.

## Test plan
| Livello | Cosa | Casi (anche limite) | AC | Owner |
|---|---|---|---|---|
| Unit | dominio | N = 0 (P vuoto o pieno) identico a oggi; P = 0 → riga a € 0; P vuoto da solo e nelle 3 combinazioni; 0 persone con P (`hasTotal`) e senza (`no_people`); `unavailable`; BR5 → `empty`; righe = totale; `fixedCents`; dorato; tutto al massimo esatto, parti `isSafeInteger` (QA-9); `doubleCountText` ×4 | AC2-AC5, AC10, BR3-BR5 | developer |
| Unit | schema e parser (`schemas.test.ts`, `cost-form`) | "Operatori": -1, 100, 1.5, testo, vuoto = 0. Prezzo: 0 ≠ vuoto, 1e11+1 | AC1, AC2 | developer |
| Unit | componenti | prezzo (aiuto, errore); "Operatori" (tastiera numerica, nome accessibile, alert, un solo Salva); "· 4 operatori"; avviso unico; confronto e Confronta 2 ("—"); conflitto sul prezzo; Budget; Costi stimati; `EstimateChangedHint` (N = 0 e null no, cambio di P o N sì); tutto nascosto senza sonda | AC1, AC2, AC5-AC8, AC10, AC11 | developer |
| pgTAP | migrazione e guardie | -1, 100, 1e11+1; opzione non location; opzione eliminata; versione vecchia rifiutata; BR2 invariata (togliere un `per_unit` senza writer 2 → `cost_items_outdated`; cambiare solo il prezzo passa); senza `decisions/write`, `anon`, altro matrimonio; storico senza importi; audit; conteggi identici con N > 0; grant | AC9, AC11, AC12 | developer |
| Integration | dati | solo colonne operatori assenti, e nessuna delle due; `operators` non mandato se invariato; 23514 → "da 0 a 99"; `bringToBudget` con N > 0; export con colonne mancanti | AC2, AC7, AC12 | developer |
| Unit | export | `operators` null ≠ 0; `operatorPriceCents` 0 ≠ null | AC12 | developer |
| Acceptance | client vecchio, parità | le liste vecchie non toccano né `decision_options.operator_price_cents` né `location_estimates.operators`; stesso totale in Scelte, Budget e Costi stimati; con N > 0, CSV invitati e conteggi pubblici byte-identici | AC7-AC9, AC12 | qa-engineer |
| E2E | `location-costs.spec.ts` | un percorso a 320 px: numero → prezzo → riga e totale → confronto; niente scorrimento orizzontale, bersagli ≥ 44 px | AC1-AC4, AC6 | qa-engineer |
| E2E | `degraded`, axe | una verifica senza sonda (campi nascosti, totale invariato); axe su foglio e dialogo, 12 temi una volta in F4 | AC12, NFR | qa-engineer |

## Documentation plan
| Tipo | Destinazione | Cosa cambia |
|---|---|---|
| Funzionale (anche Guida in-app) | `docs/functional/scelte.md`, `budget.md`, `esportazione.md` | prezzo e numero di operatori, stati, da un costo "A quantità" al prezzo operatori (AC10), campi JSON |
| Tecnico | `docs/technical/modello-dati.md`, `architettura.md`, commento della migrazione | colonne, trigger, sonda, riga `operators` |
| ADR | — | non serve (ADR-0006) |

## Release plan
- **Percorso:** PR → merge → produzione (il merge pubblica: **sì**); niente staging, la Preview ha lo schema vecchio.
- **Migrazioni:** `migrate.yml` al push su `main`, in parallelo al deploy; entrambi gli ordini sono sicuri.
- **Feature flag:** nessuno (sonda `operatorsReady`).
- **Rollback:** `vercel promote` del deploy precedente (dallo sviluppatore); lo schema resta.
- **Dopo il deploy:** `migrate` verde; totali di location, Budget e Costi stimati uguali a prima (BR3); log Vercel puliti.

## Decisions
| # | Decisione | Da | Data |
|---|---|---|---|
| P1 | Due colonne nullable senza handshake; ridefiniti solo i due trigger dell'opzione | architect | 2026-12-12 |
| P2 | `missingOperators` accanto a `missing`; riga `kind: "operators"` | architect | 2026-12-12 |
| P3 | Il numero segue l'ultima scrittura ed è mandato solo se cambiato (D6 del brief) | architect | 2026-12-12 |

## Change log
| Data | Cambio | Perché | Approvato da |
|---|---|---|---|
| 2026-12-12 | Sfida F2. Accettati tutti: QA-1 e DES-P2 (risolti nel brief, AC11 e D6); QA-2..10 (test sopra, e2e ridotto); DES-P1 (prop da `costContext`), DES-P3 (`doubleCountText`), DES-P4 (alert, un solo Salva), DES-P5 (già dato da `hasTotal`, verifica in F3). Nessuno respinto | `reviews/qa-plan.md`, `design-plan.md` | architect |

## Outcome
