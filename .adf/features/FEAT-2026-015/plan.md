# FEAT-2026-015 — Location: operatori nel totale a prezzo agevolato: piano di implementazione

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (AC1-AC15, BR1-BR4, D1-D15) | design.md v2 (D14 da aggiornare) | M | approvato 2026-12-12 (Gate B) |

**Regola del limite (D11-D12), una sola frase per brief, piano, guardia e UI:** al massimo 99 operatori per matrimonio. Nel limite contano gli operatori non eliminati dei costi non eliminati, anche "Solo se lo vuoi". Il database rifiuta solo l'inserimento di un nuovo operatore quando ce ne sono già 99 o più, e in quel caso "Aggiungi" è disattivato con il motivo. Il limite non blocca mai modifica, eliminazione, ripristino ("Annulla") di un operatore né ripristino di un costo, anche oltre 99.

## Critical points
| Area | Cosa cambia | Costo / rischio | Reversibile? |
|---|---|---|---|
| Servizi, dipendenze | nessuno, nessuna | nessun costo; righe piccole | — |
| Dati e migrazioni | `20261212100000_operators.sql`, **solo additiva**: tabella `other_cost_operators` (`other_cost_id` **not null** e immutabile, `role` 1-60, `deleted_at`, `version`, colonne di audit) con FK composta verso `other_costs(id, wedding_id)` (chiave unica già presente, `20261210300000_other_costs.sql:38`); `decision_options.operator_price_cents` (0..1e11, nullable); la funzione di conteggio e la RPC INVOKER di creazione (P5). `other_costs` e la sua guardia non cambiano | basso | sì, il codice; un drop richiede un piano a parte |
| Guardia nuova (BEFORE, DEFINER) | (a) senza `budget/write` → 42501; (b) su un fornitore eliminato si ammette solo l'eliminazione: inserimento, cambio del ruolo e ripristino danno `supplier_deleted`; (c) solo su INSERT: limite della regola sopra, con lock per matrimonio (`too_many_operators`). Il ripristino del fornitore non riscrive gli operatori | basso (modello di `other_costs_guard`) | sì |
| Conteggio fra aree | `location_operator_count()`, senza argomenti, DEFINER, `search_path` fisso, solo `authenticated`. Restituisce **un intero**: gli operatori non eliminati dei costi vivi e contati, con `decisions/read`, altrimenti null. Mai salvato (D7, D8) | un aggregato dell'area `budget` visibile con `decisions/read` (AC13); matrice di QA | sì |
| Trigger ridefiniti | `options_before_write` (20261210200000:34): prezzo in `costs_location_only` e nella tupla dell'opzione eliminata, BR2 identica. `options_after_write` (:127): campo `operator_price`, senza importi | diff solo sulle righe nuove | sì |
| Sicurezza e dati personali | RLS sull'area `budget`; nessun `delete`; niente per `anon`. Il ruolo, senza nomi di persona (D10), entra in `audit_log` come i nomi dei costi; mai nello storico delle decisioni | un nome scritto comunque finirebbe nell'audit (accettato) | — |
| Compatibilità | il codice vecchio ignora tabella e prezzo: nulla si perde, e il conteggio resta giusto. Codice nuovo su schema vecchio: la sonda `operatorsReady` scatta solo per "assente", e allora è tutto nascosto e i totali sono come oggi; ogni altro errore dà "Riprova" | accettato (minuti) | — |
| Impatto sul resto | Invitati, Presenze, Sala, RSVP e CSV non vengono toccati (AC11) | — | — |
| Operazioni irreversibili | nessuna | — | — |

## Stato attuale
- **Calcolo:** `estimate()` (`estimate.ts:163`, precedenze :174 e :191, `fixedCents` :207); dorato in `estimate.golden.test.ts:41`.
- **Contesto:** `location-costs/reads.ts:139`; 5 consumatori di `computeEstimate` (:186; :244; `data.ts:174`; `other-costs/reads.ts:305`; `OtherCostsPage.tsx:90`).
- **R-11:** `20261210300000_other_costs.sql:19-125`; `other-costs/reads.ts:245`, `data.ts:98-160`. **Opzione ed export:** `decisions/data.ts:355`, `model.ts:889`, `export/data.ts:380`.

## Soluzione
1. **Dati:** vedi Critical points; il commento della migrazione riporta la regola del limite e la compatibilità.
2. **Dominio delle stime:**
   - `estimate(..., headcount, operators = NO_OPERATORS)`, con riga `kind: "operators"` (N × P, anche a € 0);
   - `missingOperators` porta a `incomplete`; `missing`, precedenze e `fixedCents` invariati; `empty` richiede anche P null;
   - testi `incompleteText(missing, missingOperators)`, `forPeopleText(p, operators)` e `doubleCountText` (4 varianti);
   - il dorato resta in sola lettura.
3. **Dominio dei fornitori** (nuovo `operators.ts`):
   - `operatorStatus(cost)` → `counted | not_counted | hidden`; `operatorsByCost`;
   - `countedOperators` (specchio della funzione) e `limitCount` (specchio della guardia);
   - testi della riga (singolare, primi 3 ruoli, "· non contati") e del riepilogo;
   - `limitText(n)` = "Hai già {n} operatori: il massimo è 99." (DES-P10).
4. **Lato fornitore (S1).**
   - `operators-data.ts`: aggiungi, modifica (solo il ruolo, D13) ed elimina versionati; Annulla = ripristino; conflitto come i costi.
   - `loadCostsPage` legge tutti gli operatori del matrimonio, con una sonda, per il limite.
   - `OperatorsSection` ha la nota di DES-P6, `aria-disabled` con `limitText` (DES-P8) e in sola lettura con solo `budget/read`. Si comporta così:
     - su un costo salvato, ogni azione si salva subito;
     - su un costo nuovo compare subito (D14, Gate B): i ruoli restano nel modulo (`sheet-form.ts`). Il primo "Salva" senza ruoli usa il percorso di oggi; con ruoli chiama la RPC `create_other_cost_with_operators(p_cost jsonb, p_roles text[])`, SECURITY INVOKER (RLS, guardie e limite valgono riga per riga), che inserisce costo e operatori in **una transazione**. Se qualcosa fallisce non si crea nulla: il foglio resta aperto con tutto quello che è stato scritto, mostra l'errore mappato e si riprova con "Salva". "Aggiungi" conta anche i ruoli in attesa (`limitCount` + in attesa ≥ 99).
5. **Lato location (S2).**
   - `EstimateContext` aggiunge `operatorsReady` e `operators` (RPC nel `Promise.all`).
   - `computeEstimate(..., operatorPriceCents = null)` nei 5 consumatori.
   - `CostsSection` riceve le prop da `OptionFormSheet` (:215-216).
   - `EstimateSummary` mostra "· 5 operatori" solo con N > 0. `OperatorsSummary` compare solo con `budget/read` (DES-P9).
   - Dettaglio, confronto, Confronta 2, Budget, Costi stimati; "Prezzo operatori" nel conflitto e nello storico.
6. **Export:** `operators[]` (`id`, `otherCostId`, `role`, `deletedAt`) e `operatorPriceCents`, con `select` separate e fallback; `schemaVersion` resta 1.

## Alternative considerate
| Opzione | Pro | Contro | Perché no |
|---|---|---|---|
| Numero su `other_costs` | nessuna tabella | niente ruoli; serve `budget/read` | D3, AC13 |
| Cascata con trigger su `other_costs` | conteggio banale | trigger fra aree | D7 |
| Elenco nella RPC | riepilogo per tutti | dati `budget` in `decisions` | AC5 |
| Limite sui soli contati | uguale al totale | cambia con "Solo se lo vuoi" | QA-11 |
| Costo nuovo: due chiamate (costo, poi operatori) | nessuna RPC | costo creato senza operatori se la seconda fallisce | P5 atomica |

## Rischi
| Rischio | Prob. | Impatto | Mitigazione |
|---|---|---|---|
| Il conteggio SQL e quello del dominio divergono | media | medio | parità tabellare |
| Si perde una guardia dell'opzione | bassa | alto | copia da 20261210200000; pgTAP |
| Un totale cambia senza operatori | bassa | alto | dorato; N = 0 |
| Un consumatore non riceve il prezzo | media | medio | 5 punti; parità |

## Steps
| Step | Tasks | Cosa può vedere o verificare lo sviluppatore |
|---|---|---|
| S1 | T1-T5 | pgTAP verde; nei Costi stimati: operatori con Annulla, "Porta N", "non contati", limite, fornitore eliminato o ripristinato |
| S2 | T6-T10 | prezzo, riga e totale, confronto, Budget, stima cambiata, riepilogo in Scelte, export, matrice di sicurezza, e2e, Guida |

## Tasks
| # | Task | Owner | File (posseduti) | Dipende da | AC |
|---|---|---|---|---|---|
| T1 | Migrazione (tabella, guardia, RLS, grant, funzione di conteggio, RPC `create_other_cost_with_operators`, prezzo, 2 trigger), tipi, pgTAP | developer | `supabase/migrations/20261212100000_operators.sql`; `supabase/tests/operators.test.sql` (nuovo), `location_costs`, `qa_location_costs_security`, `core_schema`, `qa_catalog_matrix` (`.test.sql`); `src/lib/supabase/database.types.ts` | — | AC4, AC13-AC15 |
| T2 | Dominio stime e testi | developer | `src/domain/location-costs/` `types.ts`, `estimate.ts`, `text.ts`, `index.ts`, `location-costs.test.ts`, `estimate.golden.test.ts` (solo l'adattatore) | — | AC6, AC7, AC12, BR3, BR4 |
| T3 | Dominio operatori: stato, conteggio, limite, testi | developer | `src/domain/other-costs/` `types.ts`, `operators.ts` (nuovo), `text.ts`, `index.ts`, `other-costs.test.ts` | — | AC2-AC5 |
| T4 | Dati operatori: lettura con sonda, azioni versionate, creazione con operatori (diramazione in `createCostAction`), schema, errori | developer | `src/features/other-costs/` `operators-data.ts` (nuovo), `reads.ts`, `actions.ts`, `schemas.ts`, `types.ts`, `schemas.test.ts` (nuovo); `tests/integration/other-costs-operators.data.test.ts` (nuovo) | T1, T3 | AC2, AC4, AC13, AC14 |
| T5 | UI fornitore: sezione (anche su un costo nuovo, con i ruoli in attesa), limite, riga, conflitto | developer | `src/features/other-costs/` `OperatorsSection.tsx` (nuovo), `OtherCostSheet.tsx`, `sheet-form.ts`, `OtherCostRow.tsx`, `OtherCostsPage.tsx`, `components.test.tsx` | T4, design.md | AC2-AC4, AC14 |
| T6 | Contesto, prezzo nei 5 consumatori, opzione, Confronta 2, riepilogo | developer | `src/features/location-costs/` `reads.ts`, `data.ts`, `types.ts`, `schemas.ts`, `actions.ts`, `cost-form.ts`; `src/features/decisions/` `data.ts`, `model.ts`, `types.ts`, `schemas.ts`, `field-labels.ts`, `model.test.ts`; `src/features/other-costs/reads.ts` (dopo T4); `tests/integration/location-costs.data.test.ts` | T2, T4 | AC1, AC5, AC8-AC10, AC14, AC15 |
| T7 | Export JSON | developer | `src/domain/export/` `types.ts`, `build.ts`, `export.test.ts`; `src/features/export/data.ts`; `tests/integration/export.data.test.ts` | T1 | AC15 |
| T8 | UI location e Scelte | developer | `src/features/location-costs/` `CostsSection`, `CostBreakdown`, `CostCompare`, `EstimateSummary`, `OperatorsSummary` (nuovo), `BudgetLinkDialog`, `BudgetLinkControl`, `EstimateChangedHint` e i loro test (`costs-section`, `views`, `budget-link`); `src/features/decisions/` `OptionFormSheet`, `OptionCard`, `CompareOptions`, `DecisionDetail`, `components.test.tsx`; `src/features/other-costs/OtherCostsPage.tsx` (dopo T5) | T6, design.md | AC1, AC5-AC10, AC12, AC14 |
| T9 | QA: matrice di sicurezza indipendente, parità, client vecchio, e2e, axe | qa-engineer | `supabase/tests/qa_operators_security.test.sql` (nuovo); `tests/acceptance/old-client.contract.test.ts`, `location-costs.test.ts`, `other-costs-operators.test.ts` (nuovo); `e2e/location-costs.spec.ts`, `other-costs.spec.ts`, `degraded.spec.ts`, `a11y.spec.ts` | T5, T7, T8 | AC1-AC15 |
| T10 | Documentazione e Guida | technical-writer | `docs/functional/scelte.md`, `budget.md`, `esportazione.md`; `docs/technical/modello-dati.md`, `architettura.md`, `sicurezza.md` | T8 | AC12, testi |

**In parallelo:** in S1, T1 ∥ T2 ∥ T3, poi T4 e T5. In S2, T6 ∥ T7, poi T8; T9 e T10 alla fine. La matrice di T9 si può scrivere già dopo T1.

## Test plan
| Livello | Cosa | Casi (anche limite) | AC | Owner |
|---|---|---|---|---|
| Unit | dominio stime | N = 0 come oggi; P = 0; P vuoto ×3; 0 persone ±P; `unavailable`; `empty`; righe = totale; dorato; massimi (QA-9); `doubleCountText` ×4 | AC6, AC7, AC12, BR3, BR4 | developer |
| Unit | dominio fornitori | stato per vivo/eliminato × contato/facoltativo × operatore vivo/eliminato; `limitCount` con i facoltativi dentro e gli eliminati fuori; testi (singolare, "e altri N", "· non contati"); `limitText` | AC2-AC5 | developer |
| Unit | schema (QA-4) | ruolo vuoto, solo spazi, 61 caratteri; prezzo 0 ≠ vuoto, 1e11+1 | AC1, AC2 | developer |
| Unit | componenti (QA-16, QA-17, PO-1, PO-3) | sezione su ogni tipo e in "Senza categoria"; su un costo nuovo: ruoli in attesa, nessun salvataggio prima di "Salva", errore della RPC che conserva tutto l'input e "Salva" di nuovo, limite con i ruoli in attesa; nota; suggerimenti; solo il ruolo; Annulla; focus; `aria-disabled` con il motivo; sola lettura; riga del costo; Scelte senza riga con 0 contati; link; prezzo, avviso, Confronta 2. `EstimateChangedHint` tabellare: le 6 cause, e senza operatori no | AC1-AC5, AC8, AC9, AC12, AC14 | developer |
| pgTAP | `operators.test.sql` (QA-11, QA-12, QA-19, PO-2) | ruolo fuori limite; fornitore assente o estraneo; `other_cost_id` immutabile; limite: 99° sì, 100° no, facoltativi dentro, un'eliminazione libera un posto; ripristino del fornitore fino a 101, poi un inserimento è rifiutato, mentre modifica, eliminazione e ripristino passano; fornitore eliminato: inserimento, ruolo e ripristino → `supplier_deleted`, eliminazione sì; elimina e ripristina il fornitore: operatori invariati (`version`, `updated_at`, `deleted_at`), nessun audit; categoria eliminata: sì; versione vecchia; audit I/U/D; nessun evento di decisione. RPC di creazione: costo e 3 ruoli insieme; ruolo non valido, limite superato a metà, senza `budget/write` o costo non valido → nessuna riga creata (né costo né operatori) | AC2, AC4, AC13, AC14 | developer |
| pgTAP | prezzo (QA-2) | limiti; non location; eliminata; versione vecchia; BR2; storico senza importi; grant; conteggi invitati identici | AC1, AC11, AC14 | developer |
| pgTAP | `qa_operators_security.test.sql` (QA-13, di QA) | matrice ruolo × operazione su tabella, funzione, RPC di creazione e prezzo; `execute` revocato a `public`/`anon` (catalogo); ritorno intero; `search_path` fisso; solo `decisions/read` → numero, ma la SELECT diretta dà 0 righe; solo `budget/read` → null; famiglia e planner → null; altro matrimonio; esclusi facoltativi, fornitori eliminati e operatori eliminati | AC13 | qa-engineer |
| Integration | dati (QA-11, QA-15, QA-16, PO-4) | due client a 98 (`Promise.all`): uno solo riesce; due aggiunte sotto il limite restano entrambe; Annulla dopo una modifica dell'altro → conflitto; schema vecchio nascosto; errore generico della RPC → errore di caricamento; senza `decisions/read` nulla; senza `budget/read` numero sì, elenco no; `bringToBudget`; export con parti mancanti | AC2, AC5, AC9, AC13-AC15 | developer |
| Unit | export (QA-10) | operatore eliminato con `deletedAt`; `operatorPriceCents` 0 ≠ null | AC15 | developer |
| Acceptance | parità e client vecchio (QA-5, QA-6, QA-14, QA-15) | stesse fixture in tabella: `countedOperators` = RPC = `OperatorsSummary`; stesso totale in Scelte, Budget e Costi stimati; il codice vecchio (fornitore modificato, eliminato o ripristinato; opzione) non tocca operatori e prezzo; CSV invitati e conteggi pubblici byte-identici | AC4, AC9-AC11, AC15 | qa-engineer |
| E2E (QA-7, QA-18, PO-1) | `other-costs.spec`, `location-costs.spec` | un solo percorso a 320 px: fornitore → 2 operatori → prezzo nella location → riga e totale → Porta nel Budget → fornitore facoltativo → "non contati" e stima cambiata nella voce del Budget; niente scorrimento orizzontale, bersagli ≥ 44 px | AC2-AC7, AC9 | qa-engineer |
| E2E | `degraded`, axe | una verifica sullo schema vecchio; axe su sezione Operatori, foglio della location e riepilogo, 12 temi una volta in F4 | AC15, NFR | qa-engineer |

## Documentation plan
| Tipo | Destinazione | Cosa cambia |
|---|---|---|
| Funzionale (Guida) | `budget.md`, `scelte.md` (anche da R-09 al prezzo operatori), `esportazione.md` | AC2-AC12, AC15 |
| Tecnico | `modello-dati.md`, `architettura.md`, `sicurezza.md`, commento della migrazione | tabella, guardia, limite, funzione, sonda |
| ADR | `docs/adr/0007-operatori-conteggio-fra-aree.md` (F3) | aggregato `budget` letto con `decisions/read` via DEFINER |

## Release plan
- **Percorso:** S1 e S2 in **una sola PR e un solo rilascio**; PR → merge → produzione (il merge pubblica: **sì**); niente staging, la Preview ha lo schema vecchio.
- **Migrazioni:** `migrate.yml` al push su `main`, in parallelo al deploy; entrambi gli ordini sono sicuri.
- **Feature flag:** nessuno (sonda `operatorsReady`).
- **Rollback:** `vercel promote` del deploy precedente (dallo sviluppatore); lo schema resta.
- **Dopo il deploy:** `migrate` verde; totali di location, Budget e Costi stimati uguali a prima (BR3); log Vercel puliti.

## Decisions
| # | Decisione | Da | Data |
|---|---|---|---|
| P1 | Tabella `other_cost_operators` nell'area `budget`; `other_cost_id` obbligatorio e immutabile (D13) | architect | 2026-12-12 |
| P2 | Numero contato calcolato da `location_operator_count()` (DEFINER, `decisions/read`), mai salvato né a cascata | architect | 2026-12-12 |
| P3 | `missingOperators` accanto a `missing`; riga `kind: "operators"` | architect | 2026-12-12 |
| P4 | Limite: la regola in testa, controllata solo su INSERT (D11-D12) | architect | 2026-12-12 |
| P5 | Costo nuovo con operatori: una RPC INVOKER atomica; senza ruoli resta il percorso di oggi | architect | 2026-12-12 |

## Change log
| Data | Cambio | Perché | Approvato da |
|---|---|---|---|
| 2026-12-12 | Sfida F2: accettati QA-1..10 e DES-P1..P5 | `reviews/qa-plan.md`, `design-plan.md` | architect |
| 2026-12-12 | Cambio di ambito: lista con ruoli legata ai fornitori di R-11; S → M | sviluppatore, brief D3-D11 | sviluppatore |
| 2026-12-12 | Round 2, tutti accettati: QA-11 (regola unica, solo INSERT, due client); QA-12..19 e PO-1..5 nei test; QA-13 di QA in T9; DES-P6..P11 in T5 e T8 (`limitText(n)`) | reviews round 2 | architect |
| 2026-12-12 | Gate B. D14 cambia: la sezione c'è subito anche su un costo nuovo; costo e operatori si salvano insieme con una RPC atomica (P5); `sheet-form.ts` passa a T5; la RPC entra in T1 e nella matrice di T9. Confermato: due step, una PR | sviluppatore (Gate B 2026-12-12) | sviluppatore |

## Outcome
Consegnato in due step: S1 dati e scheda dei fornitori (tabella degli operatori con RLS, ordine come digitato, azioni e sola lettura), S2 operatori nel totale della location con il prezzo agevolato, confronto, Budget, Scelte ed esportazione. ADR-0007 accepted. Revisioni: code-1 e code-2 approvate, security-1 approvata, design-1 approvato; e2e 684 passati. AC7 riformulata, confermata dallo sviluppatore prima del rilascio.
In produzione il 2026-12-12: PR #21 squash 1ee5576, migrazione applicata, deploy dpl_FR5auwq5QaVmqUeoh9CHZmpumayh READY (rollback dpl_3tY7eUTHvgsTCuFaKt5NhA1Qyj8e). Gate C esplicito. Smoke in sola lettura ok, nessun errore runtime; CI main verde. I 3 test e2e instabili sono stati corretti nella PR #22. Resta allo sviluppatore la prova in produzione con il proprio account.
