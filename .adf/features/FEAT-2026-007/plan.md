# FEAT-2026-007 — Location: altri costi "A quantità": implementation plan

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (AC1-AC11, BR1-BR3, D1-D12) | design.md (finale F2; testi e stati solo lì) | S | in discussion (round F2 risposto) |

## Critical points
| Area | What changes | Cost / risk | Reversible? |
|---|---|---|---|
| Nuovi servizi e infrastruttura | Nessuno | — | — |
| Nuove dipendenze | Nessuna | — | — |
| Modello dati e migrazioni | Una migrazione additiva `20261206100000_location_costs_per_unit.sql`: `cost_item_ok` rifatto (stessa firma) con `per_unit` e `quantity`; colonna `decision_options.cost_items_writer smallint not null default 1` (P2), grant di update; guardia BR2 in `options_before_write`. Nessun dato toccato | Regole nuove ⊇ vecchie | Codice: Instant Rollback (P3). Schema: solo in avanti |
| Sicurezza e dati personali | Nessuna regola nuova (RLS `decisions`, grant di colonna). `cost_items_writer` non dà poteri oltre a `cost_items` | — | Sì |
| Impatto sul resto | Scelte, Budget solo tramite il totale (D9), esportazione con `quantity` (`schemaVersion` 1); rollback accettato con limiti (P3) | Numero per le stime invariato (BR3) | Sì |
| Operazioni irreversibili | Nessuna | — | — |

## Current state
- **Controllo DB.** `cost_item_ok`: esattamente 6 chiavi, `kind in (per_person, one_off)` (`20261205100000_location_costs.sql:41-67`); check e grant `:94-100`; storico solo col nome (`:224`).
- **BR2.** `costItemsFromJson` scarta chiavi e tipi sconosciuti (`items.ts:68,81,121-132`); `optionColumns` manda sempre tutta la lista (`decisions/data.ts:352-370`).
- **Scrittura.** PATCH diretta con `eq(version)`, nessuna RPC (`versioned-update.ts:74-103`, `decisions/data.ts:520-553`): la versione ferma la scheda vecchia, non "Salva comunque" né il codice vecchio dopo un rollback. `costsWritable` sonda solo lo schema pre-R-08 (`data.ts:381-392`).
- **Errori.** `23514` sul check → "Controlla i prezzi e i costi…"; altro → `GENERIC_ERROR` (`model.ts:72-91`).
- **Viste.** `estimate.ts:77-94,125-126`; `CostCompare.tsx:17`; `text.ts:53-56,87`; `model.ts:817`; export grezzo `build.ts:195`; parità `cost-items-pgtap-parity.test.ts:11-21`.
- **Skew.** Una Server Function con l'ID di una build precedente non viene riconosciuta (`next/dist/docs/01-app/02-guides/self-hosting.md:179-185`).

## Solution
Forme di R-08: `cost_items` validato nel DB, dominio puro in `bigint`, scrittura diretta con versione.

### Dati (T1)
- **Forma dell'elemento** (contratto unico DB e TS): `per_person`/`one_off` con le 6 chiavi di oggi (il DB accetta anche `quantity: null`; il codice nuovo scrive **sempre 6 chiavi**); `per_unit` con le 6 + `quantity` intero JSON 0..9999 (`^[0-9]{1,4}$`) e `childAmountCents: null`. Rifiutati: `per_unit` senza `quantity` o con null, `quantity` non nulla sugli altri tipi. Max 30 e id unici invariati.
- **Guardia BR2** in `options_before_write`, solo UPDATE (QA-1). Un elemento `per_unit` di `old.cost_items` è **tolto** se in `new.cost_items` non c'è un elemento con lo stesso `id` **e** `kind = per_unit` (un cambio `per_unit` → `one_off` conta come tolto; l'ordine non conta; `old` senza `per_unit` = nessun controllo). Tolto e `new.cost_items_writer < 2` → `cost_items_outdated` (P0001): l'istruzione si annulla, nessuna scrittura parziale, versione invariata. Poi sempre `new.cost_items_writer := 1` (mai salvato a 2). Nessun grant di insert sulla colonna; storico invariato.

### Dominio (T2) — `src/domain/location-costs/`
- `types.ts`: `CostKind` + `"per_unit"`; `CostItem` unione (tipi di oggi senza `quantity`; `per_unit` con `quantity: number`, `childAmountCents: null`); `MAX_QUANTITY = 9999`.
- `items.ts`: `parseItem` accetta le forme sopra e normalizza (vecchio tipo con `quantity: null` → 6 chiavi); `toStoredItems(items): Json[]` scrive le chiavi esatte; casi nuovi in `cost-items.cases.ts`.
- `estimate.ts`: riga `per_unit` con parte `{who: "units", count, unitCents}`, `BigInt(quantity) * BigInt(amountCents)`, indipendente da `people`; stati invariati (AC4).
- `text.ts`: riga del calcolo, Confronta 2 e **un solo** riassunto del conflitto (DES-3).

### Scrittura e "stretta di mano" (T3)
- `updateOption` riceve `unitCostsSeen: boolean` (zod, default `false`): vero se la lista di partenza del foglio, o la riga mostrata nel conflitto, ha un `per_unit`. Solo allora (UPDATE con `writesReady`) la patch aggiunge `cost_items_writer: 2`. Su R-08 non esistono `per_unit`, quindi la colonna assente non parte mai e un `per_unit` nuovo dà `23514` → messaggio di oggi, foglio conservato (AC11).
- `optionColumns` usa `toStoredItems`; `cost_items_outdated` → testo di design.md in `errors.general` (`role=alert`, foglio aperto, DES-2); `model.ts:817` usa il riassunto di `text.ts`.

### Viste e foglio (T5), esportazione (T4)
- Foglio come design §A; "Costi fissi" = `one_off` + `per_unit` contati; messaggio di 0 persone; `CompareOptions` con `text.ts`.
- `build.ts` aggiunge `quantity` a ogni elemento (intero o `null`), anche sullo schema R-08.

### Compatibilità (BR2, AC11)
- Codice nuovo su R-08: vedi T3. Codice vecchio su R-09: come prima, salvo le location con costi a quantità, che nasconde e non salva (dati intatti; Elimina, reazioni e scelta funzionano; P3).
- "Salva comunque" del codice nuovo: il dialogo mostra i costi a quantità, sovrascrittura voluta.

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Colonna jsonb separata | Il codice vecchio non la tocca | Contraddice AC9/AC10; max 30 su due colonne | Contratto diverso |
| Header `request.headers` al posto della colonna | Nessuna colonna | Contratto invisibile, difficile in pgTAP | Colonna esplicita e negli oracoli |
| RPC di scrittura; nessuna guardia | Controllo lato server; zero codice | Cambia la scrittura di R-08; perdita silenziosa | Sproporzionato; BR2 |

## Impacts
- **Migrazione:** `create or replace` mantiene owner e grant di `cost_item_ok`. Indietro solo con una migrazione nuova e senza righe `per_unit`.
- **Contratti:** `cost_items_outdated`; grant su `cost_items_writer` negli oracoli (`qa_catalog_matrix.test.sql:40`, `core_schema.test.sql:100,135`, `matrix.ts:141,156`); tipi rigenerati.
- **Prestazioni:** trascurabili (≤30 elementi nel trigger). **Configurazione:** nessuna.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Rollback con costi a quantità | L | M | Guardia; P3; checklist R-09 |
| `unitCostsSeen` mancante | L | L | Rifiuto esplicito, nessuna perdita; test |
| Zod e `cost_item_ok` divergono | M | M | Casi condivisi + parità |
| 30 × 9999 × 1e11 > 2^53 | L | M | Solo `bigint`; letterale nei test |

## Steps
| Step | Tasks | What the developer can see or check at the end |
|---|---|---|
| S1 | T1, T2 | `db:test` verde con guardia G1-G10; calcolo e validazione ai limiti |
| S2 | T3, T4 (T6 HTTP, T8) | Salvataggi, conflitto, rifiuto del codice vecchio; JSON con `quantity` |
| S3 | T5, T6, T7, T8 | In locale il flusso completo; e2e verdi; documenti e checklist |

## Tasks
| # | Task | Owner | Files (owned) | Depends on | AC |
|---|---|---|---|---|---|
| T1 | Migrazione, pgTAP (casi di T2, G1-G10, vecchio validatore), oracoli, tipi | developer | `supabase/migrations/20261206100000_location_costs_per_unit.sql`, `supabase/tests/location_costs.test.sql`, `supabase/tests/{qa_catalog_matrix,core_schema}.test.sql`, `tests/acceptance/support/matrix.ts`, `src/lib/supabase/database.types.ts` | T2 (solo i nomi dei casi) | AC10, AC11, BR2 |
| T2 | Dominio: tipi, parse/validazione/normalizzazione, `toStoredItems`, calcolo, testi, casi, test unit | developer | `src/domain/location-costs/{types,items,estimate,text,index,cost-items.cases,location-costs.test}.ts` | — | AC2-AC6, AC8, AC10, BR1, BR3 |
| T3 | Decisioni: stretta di mano, scrittura, errore nuovo, riassunto; test | developer | `src/features/decisions/{schemas,data,model,field-labels,types}.ts`, `src/features/decisions/model.test.ts`, `tests/integration/decisions.{data,actions}.test.ts` | T1, T2 | AC2, AC8, AC11, BR2 |
| T4 | Esportazione: chiave `quantity`; test | developer | `src/domain/export/{build,types,export.test}.ts`, `tests/integration/export.data.test.ts` | T2 (integrazione: T1) | AC9 |
| T5 | Foglio e viste (design §A-B), `unitCostsSeen` dal foglio; test di componente | developer | `src/features/location-costs/{CostsSection.tsx,cost-form.ts,CostBreakdown.tsx,CostCompare.tsx,EstimateSummary.tsx,costs-section.test.tsx,views.test.tsx}`, `src/features/decisions/{OptionFormSheet,CompareOptions}.tsx`, `src/features/decisions/components.test.tsx` | T3 | AC1-AC8, AC11 |
| T6 | **QA:** lettore R-08 congelato e HTTP con payload letterali R-08 (dopo T1); e2e: flusso nuovo + estensione dei test R-08 e dei seed (QA-6) | qa-engineer | `tests/unit/cost-items-r08-reader.test.ts` (nuovo), `tests/acceptance/location-costs.test.ts`, `e2e/location-costs.spec.ts`, `e2e/support/seed.ts`, `e2e/{a11y,themes}.spec.ts` | T1; e2e: T5 | AC1-AC11, NFR |
| T7 | Documenti funzionali (Guida) e tecnici | technical-writer | `docs/functional/{scelte,esportazione,budget}.md`, `docs/technical/modello-dati.md` | T5 | tutti |
| T8 | Checklist "Rilascio R-09" | release-manager | `docs/technical/ambienti-e-rilascio.md` | T1 | BR2, AC11 |

In parallelo (max 3): S1 T1 e T2 (T1 copia i casi di T2); S2 T3, T4, HTTP di T6, T8; S3 T5, poi e2e di T6 e T7.

## Test plan
| Level | What | Cases (incl. edge cases) | AC covered | Owner |
|---|---|---|---|---|
| Unit | Dominio (T2) | Casi condivisi: quantità 0/9999 sì; 10000, -1, 3.5, `"30"`, assente, null, `Per_Unit` no; `30.0` (`sqlOnly`), `1e2`, ` 30` sì; `0030`, `+5` (`castError`) (QA-2); `childAmountCents` su `per_unit` no; tipi di oggi con `quantity` null sì, 5 no. `toStoredItems` a 6 chiavi. 30 × € 40 = 120000n; spento → `withExtras`; numero cambiato → riga uguale; 30 × 9999 × 1e11 letterale; U+00A0. Tabella stati (QA-5): persone {0, >0} × prezzo adulti {sì, no} × {`per_unit` contato, spento, solo `one_off`}, anche a € 0 | AC2-AC6, AC8, AC10, BR1, BR3 | developer |
| Unit | Componenti (T5) | 3 radio senza preselezione; etichette e `inputmode` (DES-4); errori quantità di design.md, 0 e 9999 e prezzo 0 validi; cambio tipo (prezzo conservato); max 30; "Costi fissi" (QA-9); Confronta 2; `liveTotalText` e testo di 0 persone, vecchi test aggiornati (DES-1); `unitCostsSeen`; `invalid_costs` e `cost_items_outdated` lasciano il foglio aperto (DES-2) | AC1-AC6, AC11 | developer |
| pgTAP | Migrazione (T1) | Casi condivisi. Guardia (QA-1), su una location con un `per_unit` P: **G1** PATCH senza P e senza writer → `cost_items_outdated`, riga e versione invariate; **G2** idem con writer 2 → ok, salvato 1; **G3** P → `one_off` stesso id senza writer → rifiutato; **G4** ordine cambiato, altri costi modificati, P intatto → ok; **G5** writer 2 con lista invariata → salvato 1; **G6** patch solo titolo, eliminazione, ripristino, `reopen_decision` → ok; **G7** `old` `[]` o senza `per_unit` → nessun controllo; **G8** INSERT con `per_unit` → ok; **G9** membro in sola lettura con writer 2 → rifiutato da RLS come oggi; **G10** storico solo `cost_items`. Vecchio `cost_item_ok` in transazione annullata → `23514`; grant update sì, insert no | AC10, AC11, BR2 | developer |
| Integration | Decisioni, esportazione (T3, T4) | Salva `per_unit` (7 chiavi) e tipi di oggi (6); payload salvato dopo A → B → A (QA-4); elimina un `per_unit` con `unitCostsSeen` → ok, senza → messaggio; foglio senza `per_unit`, l'altra sessione ne aggiunge uno → conflitto (QA-8); conflitto leggibile; esportazione: `quantity` su ogni elemento, `schemaVersion` 1 | AC2, AC8, AC9, AC11 | developer |
| Unit + HTTP | Lettore R-08, `location-costs.test.ts` (T6, QA-7) | Il `parseItem` R-08 congelato nasconde il `per_unit`; payload R-08 senza writer: senza `per_unit` ok, con `per_unit` rifiutati, riga invariata; `per_head` resta rifiutato; asserzioni R-08 aggiornate, non indebolite | AC10, AC11, BR2 | qa-engineer |
| E2E | `location-costs`, `a11y`, `themes` (T6) | Nuovo, mobile 360: costo a quantità → totale → calcolo → "Costi a confronto" → Confronta 2 → scegli → Porta nel Budget → cambia quantità → "stima cambiata"; riapertura del foglio. Estesi (QA-6): conflitto, storico, esportazione, 2^53; card a quantità nei seed di axe e temi | AC1, AC3, AC5-AC9, NFR | qa-engineer |

AC11 "codice nuovo su R-08" è provato da pgTAP, integrazione e componenti, senza proxy e2e (QA-3).

Etichetta `e2e-full` sulla PR (axe e temi). Niente progetto `time`.

## Documentation plan
| Type | Destination | What changes |
|---|---|---|
| Functional (Guida) | `scelte.md` | "A quantità" (non dipende dal numero per le stime), "Costi fissi", Confronta 2 |
| Functional | `esportazione.md`; `budget.md` solo se elenca cosa entra nel totale | `per_unit`, `quantity` (intero o `null`), `schemaVersion` 1 |
| Technical | `docs/technical/modello-dati.md` | Forma degli elementi, `cost_items_writer`, regola della guardia, `cost_items_outdated` |
| Technical | `ambienti-e-rilascio.md` (T8) | "Rilascio R-09" breve: cosa arriva, finestre, rollback, controlli (Release plan) |
| ADR | — | Non serve: estende il contratto di R-08 |

## Release plan
- **Percorso:** PR (checks, `db`, preview, `e2e-mobile`, `e2e-full`) → squash su `main` = produzione (D2, D12). Preview senza migrazione = "codice nuovo su R-08".
- **Al merge:** Vercel e `migrate.yml` in parallelo, senza approvazione (`ambienti-e-rilascio.md:403-407`). Vercel prima: per pochi minuti un costo a quantità non si salva (messaggio di oggi). Migrazione prima: niente cambia.
- **Migrazioni:** una, in transazione; correzioni solo in avanti. **Flag:** nessuno.
- **Rollback:** solo codice, solo per un guasto vero. Il codice vecchio nasconde i costi a quantità (non premere "Aggiorna il previsto") e non salva quelle location (P3); i dati tornano al deploy successivo. Non automatizzabile: test HTTP con payload R-08 + checklist T8 (QA-10).
- **Dopo il deploy:** release-manager: `migrate` verde, Vercel READY, log puliti. Sviluppatore, con una location finta poi eliminata: costo a quantità, totale, "Costi fissi", Esporta con `quantity`.

## Decisions
| # | Decision | By | Date |
|---|---|---|---|
| P1 | Terzo tipo `per_unit` nella stessa `cost_items` (7 chiavi), tipi di oggi scritti a 6 chiavi; `cost_item_ok` sostituito con regole che contengono le vecchie | architect | 2026-11-29 |
| P2 | BR2: guardia nel trigger + "stretta di mano" `cost_items_writer` (rimessa a 1 dal trigger), mandata solo se il foglio ha mostrato costi `per_unit`. Il codice vecchio non può togliere costi a quantità: con lui quelle location non si salvano | architect | 2026-11-29 |
| P3 | Durante un rollback sono accettati totali più bassi e location con costi "A quantità" non modificabili | coordinatore (autorizzazione D2) | 2026-11-29 |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|
| 2026-11-29 | Round F2: regola della guardia e G1-G10; casi e test aggiunti; proxy e2e tolto; un solo riassunto del conflitto; P3 (risposte in `reviews/`) | QA-1..10, DES-1..4 | coordinatore (D2) |

## Outcome

- In produzione il 2026-11-29: PR #12, squash 480d66a. Migrazione `20261206100000_location_costs_per_unit.sql` applicata da `migrate.yml` (successo); deploy Vercel pronto; controlli anonimi 52-54 verdi (307 → `/accesso` con CSP, HSTS, `X-Frame-Options: DENY`, `X-Robots-Tag`, `Referrer-Policy`; `/accesso` 200; nessun log di errore o avviso). Controlli 55-59 da utente collegato lasciati allo sviluppatore.
- Seguiti: REV-3 (il test di parità confronta anche la validità attesa, non solo i nomi dei casi); DES-2 (intestazione "per 0 persone" in Costi a confronto con 0 persone, come in R-08); quantità presa dagli invitati solo al party (R-10); operatori a prezzo agevolato (R-14).
