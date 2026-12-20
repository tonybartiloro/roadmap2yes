# FEAT-2026-017 — Costi "a persona" anche per chi viene solo al party: piano di implementazione

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (AC1-AC12, BR1-BR6, D0-D6, approvato 2026-12-20) | design.md (riscritto in F2) | M | in discussione (dopo round F2) |

## Critical points
| Area | Cosa cambia | Costo / rischio | Reversibile? |
|---|---|---|---|
| Servizi, dipendenze | nessuno, nessuna | gratis | — |
| Dati e migrazioni | `20261220100000_location_costs_also_party.sql`, **solo additiva**, nessuna riga letta o riscritta. **Chiave nuova nell'elemento di `cost_items`**, non una colonna (P1): `alsoParty: true`, solo su `per_person`, presente solo se acceso (assente = spento, come `quantity` di R-09) | basso: tutti i costi esistenti restano spenti, nessun totale cambia (AC10) | sì, il codice; lo schema resta (un drop richiede un piano a parte) |
| Funzioni ridefinite (DEFINER, `search_path = pg_catalog, pg_temp`, owner e grant invariati) | `private.cost_item_ok`: chiavi = 6 + `quantity`? + `alsoParty`?; `alsoParty` ammessa solo su `per_person` e solo col valore JSON `true` (rifiutati `false`, `null`, altro). Le regole nuove contengono le vecchie. `private.options_before_write`: corpo identico a `20261212100000_operators.sql:197` + **una clausola di guardia** (P2) | diff solo sulle righe nuove; pgTAP | sì |
| Funzione nuova | `public.location_cost_items_level()` → `3`, INVOKER, stabile, plpgsql (mai inlined né ripiegata in costante), `search_path` fisso, `execute` solo ad `authenticated`/`service_role`: è la sonda (P4) | nessun dato letto | sì |
| Ritorno alla versione precedente (D6, ARC-1) | la vecchia versione scarta gli elementi a 7 chiavi (`items.ts:74-77`), quindi **nasconde i costi accesi** (e i suoi totali li escludono) e, al salvataggio di quella location, riceve `cost_items_outdated` (la guardia), con il suo messaggio. Nulla si perde, mai in silenzio. Il testo neutro arriva con R-17 (P5): tornando indietro proprio da R-17 si vede ancora il testo di oggi, che parla di «A quantità» | accettato dallo sviluppatore (D6); testo vecchio una volta sola, effetto noto | — |
| Sicurezza e dati personali | nessun grant nuovo su tabelle, RLS invariata (`decisions/write` per scrivere); lo storico registra solo il nome del campo `cost_items`, senza importi (invariato) | — | — |
| Impatto sul resto | "Costi stimati" del Budget invariati (passano sempre "spento", D1); Invitati, RSVP, CSV invariati; export: la chiave passa da sola (AC9) | — | — |
| Operazioni irreversibili | nessuna | — | — |

## Stato attuale
- **Calcolo:** `itemLine(item, people, partyPresent)` (`src/domain/location-costs/estimate.ts:137`) conta solo `main` (D4 di R-10); `fullCount` (:159) per "N persone a tutto". Chiamata da `estimate()` (:213) e dai Costi stimati (`src/domain/other-costs/total.ts:37,42`). Tutte le stime (foglio, Scelte, Confronta 2, Porta nel Budget `location-costs/data.ts:220`, Costi stimati, stima cambiata) passano da `computeEstimate` (`location-costs/reads.ts:218`).
- **Forma dell'elemento:** `parseItem` (`items.ts:71`) vuole 6 chiavi (+`quantity`); `toStoredItems` (:153) scrive le chiavi esatte; DB `private.cost_item_ok` (`20261206100000_location_costs_per_unit.sql:22`); tabella condivisa `cost-items.cases.ts` + parità `tests/unit/cost-items-pgtap-parity.test.ts`.
- **Guardia e handshake:** `options_before_write` (`20261212100000_operators.sql:246-261`) rifiuta con `cost_items_outdated` chi toglie un `per_unit` senza `cost_items_writer >= 2`; il codice manda 2 solo se il foglio ha visto un `per_unit` (`decisions/data.ts:586`, `unitCostsSeen` in `schemas.ts:102`, `OptionFormSheet.tsx:399,772`). Testo: `decisions/model.ts:74-75` (parla di «A quantità»).
- **Testi:** `lineText` e `itemText` (`text.ts:141,195`) servono riga, Confronta 2 (`model.ts:839`) e conflitto (`field-labels.ts:97`). Foglio: `CostsSection.tsx` (aiuto party :198-209, "Importo bambini" :437-445, aiuto del tipo :478-483, interruttore "Solo se lo vuoi" :488).
- **Sonde:** `loadEstimateContext` (`reads.ts:162`) fa le sonde in un `Promise.all`.
- **Export:** `cost_items` grezzo (`export/data.ts:491,512`).
- **Dorato:** copre solo party = 0 (`estimate.golden.test.ts:13`).

## Soluzione
1. **Dati (T2).** Vedi Critical points. Clausola nuova della guardia (P2), solo in UPDATE, accanto a quella dei `per_unit`: se `coalesce(new.cost_items_writer, 1) < 3` e `old.cost_items` ha un elemento con `alsoParty` per cui `new.cost_items` non ha lo stesso `id` con `alsoParty = true` → `cost_items_outdated`. Così la vecchia versione (manda 1 o 2) non può togliere né spegnere un costo che non vede; il codice nuovo manda 3.
2. **Dominio (T3).**
   - `PersonCostItem.alsoParty?: true` (solo `per_person`); `parseItem` accetta la chiave come il DB; `toStoredItems` la scrive solo se accesa.
   - `itemLine(item, main: People, party: People)`; acceso e `per_person`: dopo le parti di oggi, `party_adults` (× importo) e `party_children` (× importo bambini o importo), solo se > 0; i neonati non hanno mai una parte. Nuovo campo `partyCount` = adulti + bambini + neonati party (P3, come `fullCount`), solo se acceso e > 0; `fullCount` invariato (BR2).
   - `lineText`: intestazione "N persone a tutto + M solo al party: " e parti "25 adulti party × € 5" (AC3); spento = testo di oggi. `itemText`: una sola parentesi "(bambini € 3, anche solo al party)" (AC5); è anche ciò che legge il dialogo di conflitto (`itemsSummary`, primi 3 costi poi "…", come oggi): nessuna riga "sì/no" nuova (DES-20).
   - `estimate()`: stati, `missing`, `fixedCents`, ordine invariati (AC4, D3). `total.ts` passa `party`; i Costi stimati non hanno mai la chiave.
3. **Foglio e salvataggio (T4).**
   - Sonda `partyCostsReady` (rpc `location_cost_items_level` nel `Promise.all` di `loadEstimateContext`) in `EstimateContext`. Stessa politica della sonda operatori (`reads.ts:196-199`): solo "funzione assente" (PGRST202/42883) = no e interruttore nascosto (AC11); ogni altro errore è un errore di caricamento, mai un "no" silenzioso.
   - `CostRowForm.alsoParty: boolean`; `rowForKind` lo spegne cambiando tipo (AC1); `parseCosts`/`lenientCosts` lo portano nell'item.
   - `CostsSection` secondo `design.md`: `Switch` su una riga a sé sopra "Contalo nel totale", `min-h-11`, `aria-label` "Conta anche chi viene solo al party: {nome}", aiuto in `aria-describedby`; in sola lettura segue gli altri campi (DES-24, DES-25).
   - Testi con `partyCostsReady`: aiuto del tipo nuovo e frase del gruppo party sempre visibile; con solo `partyReady` aiuto di oggi; senza `partyReady` invariato (DES-23, DES-22). Suggerimento "scrivi 0" calcolato dal vivo sulle righe del foglio (DES-22).
   - `updateOption`: `cost_items_writer: 3` se il foglio ha visto un `per_unit` o un costo acceso (`partyCostsSeen`, client, unito come `unitCostsSeen` su conflitto), altrimenti come oggi.
   - Testo neutro di `cost_items_outdated` in `model.ts:74-75` (testo di `design.md`, P5).
4. **Gratis (ARC-7):** Scelte, Costi a confronto, Porta nel Budget, "La stima è cambiata" (ricalcolo dal vivo, `EstimateChangedHint.tsx`), "Totale con ciascuna location" e storico usano il dominio: nessun codice nuovo, solo test (AC4, AC6, AC8).
5. **Export (T5):** nessun codice, la chiave passa grezza; test e commento del tipo (AC9).

## Alternative considerate
| Opzione | Pro | Contro | Perché no |
|---|---|---|---|
| Colonna `cost_items_party` (id → sì) | la vecchia versione vede ancora il costo | due fonti di verità, trigger fra colonne, campo nuovo in conflitto e storico | ARC-1, costo |
| `alsoParty: false` scritto sempre | forma fissa | tutti i costi a 7 chiavi: la vecchia versione li perderebbe tutti al ritorno | ARC-1 |
| Nessuna sonda, errore al salvataggio sullo schema vecchio | niente funzione | interruttore visibile che non salva | AC11 |
| Guardia che azzera la chiave | nessun blocco | perdita silenziosa | BR2, D6 |
| Testo neutro in una PR a parte, prima di R-17 | anche il ritorno da R-17 mostra il testo neutro | un merge e un rilascio in più per un caso raro, fatto dallo sviluppatore | PO-20 |

## Rischi
| Rischio | Prob. | Impatto | Mitigazione |
|---|---|---|---|
| Un totale cambia con costi spenti | bassa | alto | T1 congela i casi con party > 0 prima di toccare `itemLine` |
| Si perde una regola della guardia o del CHECK | bassa | alto | copia da `operators.sql:197`; pgTAP; casi condivisi TS/SQL con parità |
| La vecchia versione cancella un costo acceso | bassa | alto | clausola P2; test del client vecchio |
| Testo della riga troppo lungo a 320 px | media | basso | `break-words`; e2e a 320 px |

## Steps
| Step | Tasks | Cosa può vedere o verificare lo sviluppatore |
|---|---|---|
| S1 | T1-T3 | dorato invariato con persone solo al party; pgTAP verde (chiave, guardia, permessi); righe e totali nei test unitari |
| S2 | T4-T7 | interruttore nel foglio → riga e totale, Scelte, Confronta 2, Porta nel Budget e stima cambiata, export, schema vecchio, e2e a 320 px, axe, Guida |

## Tasks
| # | Task | Owner | File (posseduti) | Dipende da | AC |
|---|---|---|---|---|---|
| T1 | Dorato con persone solo al party, valori scritti a mano dal codice di main, **in un commit a sé prima di T3** (QA-1): righe e testi; `estimate()` intero (totale, "Con gli extra", ordine di "Costi a confronto"); totale dei Costi stimati con party > 0. Casi: a persona con e senza importo bambini, extra, 0 a tutto, solo neonati al party | developer | `src/domain/location-costs/estimate.golden.ts`, `estimate.golden.test.ts` | — | AC10, BR2 |
| T2 | Migrazione (CHECK, guardia P2, sonda), tipi, casi condivisi, pgTAP | developer | `supabase/migrations/20261220100000_location_costs_also_party.sql` (nuovo); `supabase/tests/location_costs.test.sql`, `qa_location_costs_security.test.sql`, `qa_catalog_matrix.test.sql`; `src/domain/location-costs/cost-items.cases.ts`; `tests/unit/cost-items-pgtap-parity.test.ts`; `src/lib/supabase/database.types.ts` | — | AC10, AC11 |
| T3 | Dominio: tipo, lettura/scrittura, `itemLine`, testi | developer | `src/domain/location-costs/` `types.ts`, `items.ts`, `estimate.ts`, `text.ts`, `index.ts`, `location-costs.test.ts`; `src/domain/other-costs/total.ts`, `other-costs.test.ts` | T1, T2 | AC2-AC5, AC7, BR1, BR4 |
| T4 | Sonda, foglio, salvataggio con handshake 3, testo neutro, test di Scelte e Budget | developer | `src/features/location-costs/` `reads.ts`, `types.ts`, `cost-form.ts`, `cost-form.test.ts`, `CostsSection.tsx`, `costs-section.test.tsx`, `views.test.tsx`, `budget-link.test.tsx`; `src/features/decisions/` `data.ts`, `schemas.ts`, `OptionFormSheet.tsx`, `model.ts`, `model.test.ts`; `src/features/other-costs/components.test.tsx`; `tests/integration/location-costs.data.test.ts`, `decisions.data.test.ts` | T3, design.md | AC1, AC4-AC8, AC11, AC12 |
| T5 | Export: commento del tipo e test (nient'altro, R-18 deciderà sull'export, PO-22) | developer | `src/domain/export/types.ts`, `export.test.ts`; `tests/integration/export.data.test.ts` | T2 | AC9 |
| T6 | QA: matrice fra versioni, e2e, axe | qa-engineer | `tests/acceptance/old-client.contract.test.ts`, `location-costs.test.ts`; `tests/unit/cost-items-r08-reader.test.ts`; `e2e/location-costs.spec.ts`, `a11y.spec.ts`; `e2e/degraded.spec.ts` solo se ha già il meccanismo dello schema vecchio | T4, T5 | AC1-AC12 |
| T7 | Documentazione e Guida (anche la frase del messaggio neutro) | technical-writer | `docs/functional/scelte.md`, `budget.md`, `esportazione.md`; `docs/technical/modello-dati.md`, `architettura.md` (sonda) | T4 | AC1, AC9, AC11, testi |

**In parallelo:** T1 ∥ T2, poi T3; in S2 T4 ∥ T5, poi T6 e T7.

## Test plan
| Livello | Cosa | Casi (anche limite) | AC | Owner |
|---|---|---|---|---|
| Unit (dorato) | T1, commit a sé prima di T3 | spento con party > 0: righe, testi, `estimate()` intero, totale dei Costi stimati identici a main, valori scritti a mano; dopo T3 in sola lettura | AC10, BR2 | developer |
| Unit | dominio | acceso: adulti e bambini party, importo bambini vuoto = importo, neonati mai in una parte ma contati nell'intestazione (P3), solo neonati al party, 0 a tutto (testo di AC3), party = 0 → riga di oggi (AC7), extra "Solo se lo vuoi", somma righe = totale, massimi 9999 × 1e11 in `bigint`; `itemText` con e senza bambini e con "(solo se lo vuoi)", anche in `itemsSummary`; `parseItem`/`toStoredItems`; Costi stimati invariati | AC2-AC5, AC7, BR1, BR4 | developer |
| Unit | sonda (QA-3) | `loadEstimateContext`: funzione assente (PGRST202, 42883) → `false`; altro errore → errore di caricamento; ok → `true` | AC11 | developer |
| Unit | form e componenti | interruttore spento di default e sui costi esistenti, si toglie cambiando tipo, tastiera, `aria-label` per riga, sola lettura senza `decisions/write`; visibile con party = 0 e con "Numero non disponibile", totali di oggi (PO-21); aiuto del tipo nei 3 casi di sonda (DES-23); frase del gruppo sempre con la sonda, "scrivi 0" dal vivo (DES-22); messaggio neutro; `partyCostsSeen`; Scelte e Costi a confronto con costo acceso; "Totale con ciascuna location" nei Costi stimati con costo acceso (PO-21); stima cambiata: acceso, spento, numero party cambiato con costi accesi e con tutto spento (nessun avviso) (QA-5) | AC1, AC4, AC6, AC7, AC11 | developer |
| pgTAP | `location_costs`, `qa_location_costs_security`, `qa_catalog_matrix` | casi condivisi (chiave su `per_person` sì, anche senza `quantity`; su `one_off`/`per_unit`, `false`, `null`, `"true"`, con un'8ª chiave ignota no; 8 chiavi con `quantity: null` sì); guardia: writer 1 e 2 che tolgono o spengono un costo acceso → `cost_items_outdated`, nulla scritto, versione ferma; spento mentre un altro si elimina; solo riordino → sì; nuovo acceso con writer 1 → sì; writer 3 sì; guardia `per_unit` invariata; senza `decisions/write`, altro matrimonio, `anon` → rifiuto; sonda: restituisce 3, `anon` no, `search_path` fisso, INVOKER. Nessuna colonna né grant nuovo: `core_schema` invariato | AC10, AC11 | developer |
| Integration | dati | salvataggio con chiave e writer 3; conflitto con la parentesi; Porta nel Budget con la parte party; storico senza importi; export: chiave solo sui costi accesi, `schemaVersion` 1, CSV invariati (PO-21) | AC2, AC6, AC8, AC9 | developer |
| Acceptance | fra versioni, DB vero (QA-2) | lettore di main nasconde il costo acceso e tiene gli altri; writer 1 e 2 che tolgono o spengono un costo acceso → `cost_items_outdated`, riga e versione ferme; writer 1 su una location senza costi accesi → ok; writer 3 → ok; foglio che ha visto un `per_unit` e nessun acceso manda 2 e non è bloccato | AC10, AC11 | qa-engineer |
| E2E | `location-costs.spec` (E2E_PORT=3312) | un percorso a 320 px: accendi su un costo → riga e totale → Confronta 2 → Porta nel Budget → spegni → "La stima della location è cambiata"; niente scorrimento orizzontale, bersagli ≥ 44 px | AC1-AC3, AC5, AC6, AC12 | qa-engineer |
| E2E | `degraded` (proxy esistente), `a11y` | sonda assente: interruttore assente, totali come oggi; axe nel tema predefinito sul foglio con un costo acceso. Nessuna matrice dei 12 temi (QA-6): nessun colore nuovo; lo spec dei temi gira in F4 solo se `design.md` ne aggiunge uno | AC11, AC12 | qa-engineer |

## Documentation plan
| Tipo | Destinazione | Cosa cambia |
|---|---|---|
| Funzionale (Guida) | `scelte.md` (interruttore, riga, si toglie cambiando tipo, prezzo party che si somma), `budget.md` (stima della location, Costi stimati esclusi), `esportazione.md` (`alsoParty`) | AC1-AC9 |
| Tecnico | `modello-dati.md` (forma dell'elemento, guardia a livello 3), `architettura.md` (sonda), commento della migrazione | P1-P4 |
| ADR | non serve | stessa via di `quantity` (R-09), nessun precedente nuovo |

## Release plan
- **Percorso:** S1 e S2 in **una sola PR**; PR → merge → produzione (il merge pubblica: **sì**); niente staging, la Preview ha lo schema vecchio.
- **Migrazioni:** `migrate.yml` al push su `main`, in parallelo al deploy; entrambi gli ordini sono sicuri (codice nuovo su schema vecchio: sonda assente, interruttore nascosto; codice vecchio su schema nuovo: nessun costo acceso esiste ancora, la guardia non scatta).
- **Feature flag:** nessuno (sonda `partyCostsReady`).
- **Rollback:** `vercel promote` del deploy precedente (dallo sviluppatore); lo schema resta; effetti in D6. **Effetto noto:** tornando indietro proprio da R-17, la versione precedente mostra il suo testo, che parla di costi «A quantità» (dice comunque che i costi sono al sicuro); il testo neutro vale dai ritorni indietro successivi.
- **Dopo il deploy:** `migrate` verde; totali delle location, Budget e Costi stimati uguali a prima (tutto spento); log Vercel puliti; prova dello sviluppatore con un costo acceso.

## Decisions
| # | Decisione | Da | Data |
|---|---|---|---|
| P1 | Chiave `alsoParty: true` nell'elemento, solo `per_person`, assente = spento | architect | 2026-12-20 |
| P2 | Guardia a livello 3 sui costi accesi, stesso codice `cost_items_outdated`; il codice nuovo manda 3 quando ha visto un `per_unit` o un costo acceso | architect | 2026-12-20 |
| P3 | Un solo `itemLine(item, main, party)` con parti `party_adults`/`party_children` nella stessa riga. Intestazione: conta le **persone** in entrambe le parti, neonati compresi (`fullCount` come oggi, `partyCount` = adulti + bambini + neonati party); le parti di prezzo non contano mai i neonati | coordinatore (DES-21) | 2026-12-20 |
| P4 | Sonda `location_cost_items_level()` nel `Promise.all` del contesto, solo per l'interruttore; altri errori = errore di caricamento | architect | 2026-12-20 |
| P5 | Testo neutro di `cost_items_outdated` dentro R-17 (T4, T7), nessuna PR a parte; tornando indietro da R-17 stesso si vede il testo vecchio (effetto noto) | da confermare al Gate B (PO-20) | — |

## Change log
| Data | Cambio | Perché | Approvato da |
|---|---|---|---|
| 2026-12-20 | Round F2: T0 tolta (testo neutro in T4/T7, effetto noto nel Release plan); P3 con i neonati nell'intestazione; nessuna riga "sì/no" nel conflitto; sonda con politica d'errore; test aggiunti (QA-1..5, PO-21, DES-22..25); niente matrice dei 12 temi | `reviews/plan-qa.md`, `plan-po.md`, `plan-designer.md` | architect |

## Outcome
- **In produzione il 2026-12-20**: PR #26, squash 07002f6. La prima CI è fallita sul job db: alla matrice TS mancava la sonda, e la sonda `language sql immutable` rispondeva ad anon perché veniva piegata a costante su uno statement preparato. Corretta con una sonda plpgsql stable e una guardia pgTAP deterministica (390fca4, 41c1be3); la seconda CI è verde. Migrate prod ok: sonda plpgsql/stable/invoker, anon senza execute. Deploy Vercel dpl_B6mNWDtuUhC6hiG6GtiTsJjDpJje READY.
- **Modifiche rispetto alla richiesta iniziale**: al Gate A lo sviluppatore ha chiesto un interruttore sul costo, non un importo separato; i Costi stimati restano fuori. Niente PR separata per il testo neutro (P5).
- **Seguiti**: QA-7, Confronta 2 scorre di 20 px a 320 px (preesistente su main); i Costi stimati con l'interruttore, se servirà.
