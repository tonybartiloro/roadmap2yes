# FEAT-2026-006 — Location: costi a persona, extra e totale stimato: implementation plan

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (approvato 2026-11-29, D1-D16) | design.md (finale F2; testi e stati solo lì) | M | in discussion (round F2 risposto) |

## Critical points
| Area | What changes | Cost / risk | Reversible? |
|---|---|---|---|
| Nuovi servizi e infrastruttura | Nessuno | — | — |
| Nuove dipendenze | Nessuna (npm, servizi, configurazione) | — | — |
| Modello dati e migrazioni | Una migrazione additiva `20261205100000_location_costs.sql`:<br>• `decision_options`: 3 prezzi e `cost_items jsonb`<br>• tabella `location_estimates`<br>• `budget_items.location_option_id` con indice unico parziale<br>• RPC `location_estimate_counts()`<br>• trigger rifatti con `create or replace` e conversione difensiva `private.convert_cost_cents()` (BR7). `cost_cents` resta intatto | Nessuna colonna tolta. Il codice in produzione funziona sullo schema nuovo, e il codice nuovo sullo schema vecchio in sola lettura | Codice: Instant Rollback. Schema: solo in avanti (correzione con una nuova migrazione) |
| Sicurezza e dati personali | RLS `decisions` per costi e stime, `budget` per la voce collegata (errore uniforme, nessuna fuga). RPC DEFINER con `guests/read` che dà **solo conteggi**: nessuna riga di invitati né dieta fuori da Invitati. `cost_items` validato nel database | Matrice QA (T4) | Sì |
| Impatto sul resto | Scelte: foglio, card, confronto, storico. Budget: voce collegata, avviso, "Aggiorna il previsto". Esportazione: chiavi aggiunte, `schemaVersion` 1. Guardia nuova: una location eliminata non si modifica | Budget già in uso: avvisi solo sulle voci collegate; nessuna scrittura automatica (BR6) | Sì |
| Operazioni irreversibili | Nessuna. Il passo dati copia e non cancella | — | — |

## Current state
- **Opzione.** Un solo `cost_cents` (`decisions_timeline.sql:68`); scrittura diretta con grant di colonna e RLS `decisions` (`:746-752,797-800`); trigger di versione, guardia e audit (`:408-413,439`). `options_before_write` non blocca le modifiche alle eliminate (`:508-550`). `options_after_write` usa un elenco fisso di campi (`:589-599`), payload ≤ 4000 byte (`:129`).
- **App.** Una `versionedUpdate` per riga (`decisions/data.ts:447-471`); opzioni lette con `select("*")` (`:119`); nel conflitto gli array diventano testo unito (`field-labels.ts:57`).
- **Numeri.** Fascia `weddings.guest_band` (`core.sql:111`). Scelte non legge invitati (`decisions/data.ts:118-140`); `countGuests` e `presenceCounts` lavorano su righe caricate (`counts.ts:15-19`, `summary.ts:90-113`), e lo snapshot RSVP porta le diete (`rsvp.sql:90-91`); `max_rows = 1000` (`config.toml:14`).
- **Importi.** `formatEuro` lancia un'eccezione oltre 2^53 (`money.ts:100-118`); target ES2022 (`tsconfig.json:3`).
- **Budget.** Voci versionate, con soft delete e audit (`budget_notifications.sql:54-73,177-182,250`); grant a `:313-316`; Annulla = ripristino (`budget/data.ts:434-448`); seed pigro (`:61`); chiave `location` (`categories.ts:6`).
- **Esportazione.** Colonne esplicite (`export/data.ts:241-247`); versione 1 con le chiavi RSVP aggiunte (`build.ts:10,210-212`); REV-63.
- **Rilascio (verificato il 2026-11-29).** `migrate.yml` parte al merge insieme a Vercel (`:17-24`); `production` non ha reviewer (`gh api`: solo `branch_policy`; `ambienti-e-rilascio.md:180`; `FEAT-2026-005/log.md:65`). Testi superati in `migrate.yml:13` e `ambienti-e-rilascio.md:139,256,297,363`: li corregge T13.

## Solution
Forme esistenti: dominio puro, scrittura diretta con grant di colonna e RLS, RPC DEFINER solo per i conteggi, server action con zod e `revalidatePath` (`next/dist/docs/…/revalidatePath.md`), compatibilità P12.

### Dati (T2)
- **`decision_options`** (ARC-3):
  - `price_adult_cents`, `price_child_cents`, `price_infant_cents`: `bigint`, null, 0..1e11.
  - `cost_items jsonb not null default '[]'` con il check `private.cost_items_ok(jsonb)`, `immutable`, sul modello di `rsvp_diet_ok`. Regole: array di al massimo 30 elementi, con `id` unici. Ogni elemento ha **esattamente** le chiavi `{id: uuid testo, name: 1..80 dopo trim, kind: per_person|one_off, amountCents: intero 0..1e11, childAmountCents: intero 0..1e11 o null (solo per_person), included: boolean}`.
  - Grant di insert e update sulle 4 colonne. `cost_cents` mantiene i suoi grant, perché il codice vecchio lo manda ancora.
- **`options_before_write`** (`create or replace`):
  - prezzi o `cost_items` non vuoti su una decisione diversa da `location` → `costs_location_only`;
  - UPDATE su una riga eliminata che resta eliminata e cambia un campo di business (title, comune, link, notes, pros, cons, cost_cents, i 3 prezzi, cost_items) → `option_deleted`. `status` non si controlla: `reopen_decision` lo aggiorna anche sulle eliminate (`:964-967`). Fa eccezione il flag `r2y.cost_convert` (vedi il passo dati).
- **`options_after_write`** (`create or replace`): aggiunge `per_person_prices`, se cambia uno dei tre prezzi, e `cost_items`. Sono solo nomi, quindi niente valori nel payload. Con il flag `r2y.cost_convert` attivo non registra nulla.
- **Passo dati BR7** (ARC-4, QA-6 opzione B, P8): `private.convert_cost_cents()`, che restituisce le righe convertite. Nessun EXECUTE per l'API; la chiama la migrazione e la richiama pgTAP sulle righe vecchie che inserisce, con gli stessi trigger: la prova vale e non dipende dall'ordine dei passi.
  - Alza il flag di transazione `r2y.cost_convert` (`set_config(…, true)`, come `r2y.internal`): lo storico tace e la guardia delle eliminate lascia passare.
  - Opzioni `location` (eliminate comprese) con `cost_cents is not null` e `cost_items = '[]'` → un costo `{id: gen_random_uuid(), name: 'Costo indicativo', kind: 'one_off', amountCents: cost_cents, childAmountCents: null, included: true}`.
  - Idempotente; `cost_cents` intatto. La versione sale apposta, così un foglio aperto riceve il conflitto. Atteso in produzione: 0 righe (D10).
- **`location_estimates`** (ARC-5, modello `rsvp_settings`): `wedding_id` PK; `source` in `guest_list|rsvp_yes|manual`; `manual_adults/children/infants int` null 0..9999; versione, audit, guardia. RLS: select con `decisions/read`, insert e update con `decisions/write`; grant di colonna; nessun delete.
- **`location_estimate_counts()`** → `jsonb`, `SECURITY DEFINER`, `stable`, `search_path` fissato, EXECUTE solo per `authenticated` (allowlist):
  - sul matrimonio del chiamante, senza `guests/read` → `null` (AC7 "Numero non disponibile");
  - altrimenti `{"guestList":{"adult","child","infant"},"yes":{"adult","child","infant"}}`. `guestList` conta gli invitati con `deleted_at is null`; `yes` conta le `rsvp_responses.status = 'yes'` in join con invitati vivi. Due aggregati, nessuna riga trasferita.
- **`budget_items.location_option_id uuid`** (D12):
  - FK composta verso `decision_options (id, wedding_id)`; **indice unico parziale** `budget_items_one_per_location` sulle voci vive (AC10, AC12);
  - grant di insert, nessun update; `budget_items_guard` ricreato con `guard_row('location_option_id')`;
  - `budget_item_guard_location` (DEFINER, solo INSERT con collegamento): servono `decisions/read` e un'opzione `location` dello stesso matrimonio, viva e `chosen`. Ogni altro caso, compresi inesistente e altro matrimonio, dà **lo stesso** `location_not_chosen` (QA-4). Il ripristino è libero, salvo `23505`.

### Dominio puro (T3) — `src/domain/location-costs/`
- `types.ts`: `PerPersonPrices {adultCents, childCents, infantCents: number|null}`, `CostItem` (forma del jsonb), `People {adults, children, infants}`, `EstimateSource`.
- `estimate.ts`: `estimate(prices, items, people: People|null): Estimate`, con `{state: 'empty'|'incomplete'|'complete'|'no_people'|'unavailable', total: bigint, withExtras: bigint|null, lines: Line[], excluded: Line[]}`. Tutta l'aritmetica è in `bigint` (ARC-6); la somma delle `lines` è uguale a `total` (AC4-AC7, BR2, BR3).
- `people.ts`:
  - `resolvePeople(setting|null, counts|null, band)` → `{people, source, isDefault, writerId}` (D1, D2, BR5);
  - `bandPrefill(band)`: 50, 80, 120, `over_120` → 120 con `needsReview`, `unknown` → null.
- `items.ts`: validazione allineata a `cost_items_ok`. Una sola tabella di casi (`cost-items.cases.ts`) serve il test unit; pgTAP ne tiene una copia commentata (QA-10). Regole uguali nei due motori:
  - nome lungo al massimo 80 code point (`[...s].length` in JS, `char_length` in PG), salvato già senza spazi ai bordi, mai vuoto o solo spazi;
  - importi solo come numeri JSON interi (`^[0-9]+$` sul testo): `100.0`, `1e2` e `"100"` sono rifiutati;
  - `fromJson(unknown)`: un elemento sconosciuto non fa crollare la pagina.
- `budget-link.ts` (PO-1, DES-17):
  - `linkState(item|null, option)` → `none|linked|stale|not_chosen|deleted`;
  - `canBring(estimate, writesReady)`: vale con gli stati `complete`, `incomplete` e `no_people`, con `total ≤ 1e11` e con `writesReady`. Restituisce il motivo, in particolare quello di design per il totale oltre € 1 miliardo;
  - `estimateChanged(item, estimate)`: vale solo con voce `planned`, stato `complete` o `incomplete`, `total ≤ 1e11` e totale diverso dal previsto. Mai con `empty`, `unavailable` o `no_people` (AC11, AC12).
- `text.ts`: righe del calcolo e riassunti per il conflitto (AC5, AC13).
- `src/lib/money.ts`: `formatEuroBig(bigint)`, stesso formato di `formatEuro`.

### Dati e azioni (T5, T7) — `src/features/location-costs/`
- `loadEstimateContext(db, weddingId)` → `{setting, counts, band, writesReady}`. La lettura di `location_estimates` fa da sonda: solo il codice "tabella assente" (PGRST205/42P01) dà `writesReady = false`; ogni altro errore resta un errore di caricamento (QA-1). RPC assente o `null` → `counts = null`.
- `setEstimate(db, {weddingId, source, manual?})`: upsert PostgREST con le sole colonne cambiate, per cui i numeri "Scrivo io i numeri" restano (BR5). Vince l'ultimo (D3); il risultato riporta `updated_by` per "Cambiato da {nome}".
- `bringToBudget(db, {optionId, categoryId, description, plannedCents})`:
  - la conferma sceglie tra le categorie vive già caricate (BR8). `seedDefaultCategories` gira solo se non esiste **nessuna** categoria, come alla prima apertura del Budget, e mai per ricreare una predefinita eliminata (PO-2). Poi insert con `status = 'planned'`;
  - `23505` → `already_linked`; scrive l'importo confermato (BR6, P10).
- `updatePlannedFromEstimate(db, userId, {itemId, version, plannedCents})`: `versionedUpdate` del solo `planned_cents`; il conflitto va al dialogo del Budget (AC11).
- `loadBudgetLinks(db, weddingId)`: voci vive con collegamento (`id, version, status, planned_cents, category_id, location_option_id`). Si usa in Scelte per AC10-AC12; se RLS le nasconde, il collegamento non c'è.
- `loadLinkedLocations(db, optionIds)`: opzioni collegate con prezzi, costi, stato e `deleted_at`, più il contesto delle stime, per l'avviso nel Budget.
- Azioni in `actions.ts`, con zod in `schemas.ts`. Dopo ogni successo: revalidate di `/scelte/[key]`, `/budget`, `/budget/[id]` e `/` per il Budget.
- **Decisioni (T7).** `OptionInput` riceve `prices` e `costItems`; `optionColumns` le scrive solo con `writesReady`. `loadDecisionDetail` della location aggiunge `loadEstimateContext`, `loadBudgetLinks` e le categorie vive. Sullo schema vecchio `cost_cents` diventa un costo virtuale "Costo indicativo" in sola lettura; sullo schema nuovo `cost_cents` si ignora. In `field-labels.ts`:
  - per il conflitto: `pricePerPerson` "Prezzi a persona" e `costItems` "Altri costi", con riassunti da `text.ts`;
  - per gli eventi: `per_person_prices` e `cost_items`; `cost_cents` resta per gli eventi passati.

### Interfaccia (T8, T9, T10)
- **Viste (T8):** `EstimateSummary` (totale, "per N persone", "Cambia", con gli extra, stati), `CostBreakdown`, `GuestCountDialog`, `CostCompare`. Si montano in `OptionCard`, `DecisionDetail` ("Costi a confronto" sopra le card) e `CompareOptions` (righe di AC9). Il totale si calcola dove si mostra e non passa come prop `bigint` dal server.
- **Foglio (T9):** `CostsSection`, dopo Link in `OptionFormSheet`. Il campo "Costo indicativo" sparisce. Il totale dal vivo è un `role=status` polite aggiornato dopo il blur o 800 ms senza scrivere, mai a ogni tasto, e non sposta il focus (QA-12). Focus gestito dopo l'eliminazione (design). "Cambia" apre il dialog sopra il foglio senza perdere i valori.
- **Budget (T10, design §D):**
  - `BudgetLinkControl` solo sulla card della scelta (DES-21): Porta, Vedi nel Budget, o disattivato con `aria-disabled` e il motivo di `canBring`. `BudgetLinkDialog` come design §D2 (PO-4).
  - `EstimateChangedHint`: **un componente, due posti** (card della scelta; `CategoryDetail` e `ItemSheet`), tutti i valori di `linkState` (DES-20). Prima di scrivere chiede la conferma con i due importi, poi in caso di conflitto apre il dialogo del Budget (DES-19).
  - "Un attimo…" mentre la richiesta è in corso (DES-22); messaggi di design per `location_not_chosen`, `already_linked`, `42501` e `23505` dell'Annulla (DES-18, DES-21).
  - `loadBudget` aggiunge `loadLinkedLocations` solo con voci collegate.

### Compatibilità nei due sensi (NFR, ARC-1)
- **Codice nuovo sullo schema vecchio** (pochi minuti, vedi Release plan):
  - Scelte: `writesReady = false`, "Costi" in sola lettura, `cost_cents` come costo virtuale, "Numero non disponibile";
  - Budget: le voci non hanno `location_option_id`, quindi niente avvisi;
  - esportazione: letture nuove isolate con ripiego (REV-63).
- **Forma dell'esportazione (QA-9, decisa qui, P9):**
  - `locationEstimate: null` quando la riga non esiste, perché la predefinita si calcola e non si salva (BR5);
  - sullo schema vecchio le chiavi ci sono con `pricePerPerson: null`, `costItems: []`, `locationEstimate: null`, `locationOptionId: null`, mai un errore;
  - le location eliminate portano i loro costi come ogni altro campo di un'opzione eliminata. L'esportazione è una copia completa: BR4 ("fuori da tutto") riguarda totali e viste.
- **Codice vecchio sullo schema nuovo:** grant e valori di `cost_cents` intatti; le patch vecchie non toccano le colonne nuove; `budget_items` letto con `select *` e inserito senza collegamento; esportazione a colonne vecchie.

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Costi in una tabella figlia `decision_option_costs` | Righe tipizzate | Un "Salva" atomico richiede una RPC; il conflitto non vede i figli senza alzare la versione del padre; policy, audit, storico e soft delete nuovi | Porta a L senza beneficio (ARC-3) |
| Numero delle stime su `weddings` | Nessuna tabella | Area `wedding` invece di `decisions` (`core.sql:476-478`); alza `weddings.version` e crea conflitti con Impostazioni | ARC-5 |
| Conteggi caricando le righe come Invitati, o sei `head: true` | Nessuna RPC | Migliaia di righe e diete in Scelte; con `head` niente "non disponibile" (AC7) | ARC-2 |
| Previsto ricalcolato dal server in `bringToBudget` | Indipendente dal client | Può differire da ciò che l'utente ha confermato | BR6: si scrive l'importo visto |

## Impacts
- **Migrazione:** una, in transazione, additiva, senza vincoli nuovi su dati esistenti. Si va solo in avanti; un `drop` manuale delle aggiunte perderebbe i costi inseriti.
- **Contratti:** tipi rigenerati; RPC nell'allowlist (`qa_catalog_matrix.test.sql`) e grant nell'oracolo (`matrix.ts`); codici `costs_location_only`, `option_deleted`, `location_not_chosen`, `23505` su `budget_items_one_per_location`; chiavi aggiunte all'esportazione (AC16).
- **Prestazioni:** la pagina della location fa 3 letture in più, il Budget fino a 2 (solo con voci collegate). `cost_items` occupa al massimo circa 8 KB per riga, duplicata nell'audit: trascurabile nel piano gratuito.
- **Configurazione:** nessuna variabile, nessun flag.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Codice nuovo prima della migrazione | M | L | Sola lettura e ripieghi; `degraded` con proxy location (QA-1) |
| Scheda vecchia che scrive `cost_cents` dopo la migrazione | L | L | Accettato dal coordinatore (P10) |
| Zod e `cost_items_ok` divergono | M | M | Tabella di casi unica (QA-10); `fromJson` tollerante |
| Precisione oltre 2^53 | L | M | `bigint` e oracolo indipendente (QA-2) |
| Doppia voce per la stessa location | L | M | Indice unico parziale; 10 giri concorrenti (QA-5) |
| Il Budget cambia da solo | L | H | Nessun trigger scrive il Budget; due azioni con conferma (BR6) |
| `OptionFormSheet` (613 righe) ingestibile | M | L | `CostsSection` separato |

## Steps
| Step | Tasks | What the developer can see or check at the end |
|---|---|---|
| S1 | T2, T3, T4 (T1 fatto) | `db:reset` + `db:test` verdi con la migrazione; calcolo provato dai test unit ai limiti |
| S2 | T5, T6, T7 | Dati e azioni coperti da test di integrazione; JSON di esportazione con le chiavi nuove; storico con "Prezzi a persona" e "Altri costi" |
| S3 | T8, T9 | In locale: inserire i costi di una location, totale e calcolo su card e foglio, "Per quante persone?", "Costi a confronto", "Confronta 2" |
| S4 | T10 | Porta nel Budget → voce "Previsto"; cambiare un prezzo → avviso → Aggiorna il previsto; stati dopo riapertura ed eliminazione |
| S5 | T11, T12, T13 | e2e (mobile, desktop, degraded, axe) verdi con `e2e-full`; documenti e Guida aggiornati; checklist di rilascio |

## Tasks
| # | Task | Owner | Files (owned) | Depends on | AC |
|---|---|---|---|---|---|
| T1 | Design finale (fatto 2026-11-29) | designer | `.adf/features/FEAT-2026-006/design.md` | — | AC3, AC5-AC7, AC9-AC12 |
| T2 | Migrazione: colonne, `convert_cost_cents()` con flag (chiamata a fine file), funzioni e trigger, tabella, RPC, collegamento e indice, grant. pgTAP di contratto: casi di `cost_items` (copia di `cost-items.cases.ts`), BR7 con righe vecchie inserite dal test (QA-6), eventi (QA-8), guardie compreso ripristino con modifica (QA-12), collegamento e unicità, conteggi (QA-3), patch vecchie con `cost_cents`. Tipi rigenerati | developer | `supabase/migrations/20261205100000_location_costs.sql`, `supabase/tests/location_costs.test.sql`, `src/lib/supabase/database.types.ts` | — | AC2, AC3, AC7, AC10, AC12, AC14, AC15, BR7 |
| T3 | Dominio puro e `formatEuroBig`, con test unit; oracolo indipendente per `bigint` (QA-2) | developer | `src/domain/location-costs/{types,estimate,people,items,budget-link,text,index}.ts`, `src/domain/location-costs/{location-costs.test,cost-items.cases}.ts`, `src/lib/money.ts`, `src/lib/money.test.ts` | — | AC1-AC7, AC9, AC11-AC13, BR2, BR3, BR5 |
| T4 | Matrice di sicurezza QA: 7 ruoli (anon, altro matrimonio, family, planner, sola lettura `decisions` e `budget` con righe di test in `role_permissions`, partner) contro tabelle, colonne e RPC; oracoli di allowlist e grant | qa-engineer | `supabase/tests/qa_location_costs_security.test.sql`, `supabase/tests/qa_catalog_matrix.test.sql`, `tests/acceptance/support/matrix.ts` | T2 | AC15 |
| T5 | `location-costs` dati e azioni (contesto, upsert stima, porta, aggiorna, collegamenti), test di integrazione compresa la parità di `location_estimate_counts` con `countGuests`/`presenceCounts` sugli stessi dati | developer | `src/features/location-costs/{data,actions,schemas,types}.ts`, `tests/integration/location-costs.data.test.ts` | T2, T3 | AC3, AC8, AC10-AC12 |
| T6 | Esportazione: `pricePerPerson`, `costItems`, `locationEstimate`, `budget.items[].locationOptionId`; letture nuove isolate con ripiego; `schemaVersion` 1 | developer | `src/features/export/data.ts`, `src/domain/export/{build,types}.ts`, `src/domain/export/export.test.ts`, `tests/integration/export.data.test.ts` | T2, T3 | AC16 |
| T7 | Decisioni: input, colonne, vista della location, `writesReady`, costo virtuale sullo schema vecchio, etichette del conflitto e dello storico, mappatura degli errori nuovi | developer | `src/features/decisions/{data,model,types,schemas,actions,field-labels}.ts`, `src/features/decisions/model.test.ts`, `tests/integration/decisions.data.test.ts`, `tests/integration/decisions.actions.test.ts` | T5 | AC1, AC2, AC13, AC14, BR7, NFR compatibilità |
| T8 | Viste: `EstimateSummary`, `CostBreakdown`, `GuestCountDialog`, `CostCompare`; montaggio in card, dettaglio e Confronta 2. Consegna prima `EstimateSummary` (serve a T9) | developer | `src/features/location-costs/{EstimateSummary,CostBreakdown,GuestCountDialog,CostCompare}.tsx`, `src/features/location-costs/views.test.tsx`, `src/features/decisions/{OptionCard,DecisionDetail,CompareOptions}.tsx` | T7 | AC3, AC5-AC9 |
| T9 | Foglio: `CostsSection` (prezzi, costi fino a 30, errori per riga, focus, totale dal vivo), "Costo indicativo" tolto | developer | `src/features/location-costs/CostsSection.tsx`, `src/features/location-costs/costs-section.test.tsx`, `src/features/decisions/OptionFormSheet.tsx`, `src/features/decisions/components.test.tsx` | T7, T8 (`EstimateSummary`) | AC1, AC2, AC4, AC13 |
| T10 | Collegamento Budget (design §D): controllo, conferma, avviso a due posti con conferma, stati, attesa, messaggi | developer | `src/features/location-costs/{BudgetLinkControl,BudgetLinkDialog,EstimateChangedHint}.tsx`, `src/features/location-costs/budget-link.test.tsx`, `src/features/decisions/{OptionCard,DecisionDetail}.tsx` (dopo T8), `src/features/budget/{data,model,types}.ts`, `src/features/budget/{CategoryDetail,ItemSheet}.tsx`, `src/features/budget/components.test.tsx`, `tests/integration/budget.data.test.ts` | T5, T8 | AC10-AC12 |
| T11 | Prove QA (vedi Test plan): e2e, `startOldSchemaProxy` in modalità location (QA-1), HTTP di concorrenza e codice vecchio (QA-5, QA-7), e2e di Scelte senza "Costo indicativo" | qa-engineer | `e2e/location-costs.spec.ts` (nuovo), `e2e/scelte.spec.ts`, `e2e/budget.spec.ts`, `e2e/degraded.spec.ts`, `e2e/cross-browser.spec.ts`, `e2e/support/{stub-supabase,seed}.ts`, `e2e/a11y.spec.ts`, `e2e/themes.spec.ts`, `tests/acceptance/location-costs.test.ts` (nuovo) | T9, T10 | AC1-AC16, NFR |
| T12 | Documenti funzionali (anche Guida) e tecnici | technical-writer | `docs/functional/{scelte,budget,esportazione}.md`, `docs/technical/{modello-dati,sicurezza,architettura,sviluppo-locale-e-test}.md` | T10 | tutti |
| T13 | Checklist di rilascio R-08 e correzione dei passaggi "con approvazione" superati; commento di `migrate.yml:13` (solo testo) | release-manager | `docs/technical/ambienti-e-rilascio.md`, `.github/workflows/migrate.yml` | T2 | NFR compatibilità |

In parallelo (al massimo 3 sviluppatori): in S1 T2 e T3, poi T4 dopo T2; in S2 T5 e T6, poi T7; in S3 T8 e poi T9 appena `EstimateSummary` è pronto; in S5 T11, T12 e T13. `OptionCard.tsx` e `DecisionDetail.tsx` passano da T8 a T10 in sequenza.

## Test plan
| Level | What | Cases (incl. edge cases) | AC covered | Owner |
|---|---|---|---|---|
Gli elenchi completi dei casi stanno in `reviews/f2-qa.md` (QA-n), che fa da specifica dei test; qui ci sono livello e AC.

| Level | What | Cases (incl. edge cases) | AC covered | Owner |
|---|---|---|---|---|
| Unit | `estimate`, `money` | Stati `empty`, `incomplete`, `no_people`, `unavailable`; bambini vuoto = adulti, neonati vuoto = 0, costo a persona con e senza importo bambini, neonati esclusi; `withExtras`; 0 diverso da vuoto; somma delle righe = totale. **QA-2**: valori attesi come letterali bigint e confronto con un riferimento ingenuo scritto nel test (500 casi con seme fisso); 2^53 e 2^53+1; 9999 + 9999 e lista oltre 9999; 30 costi da 1e11; ordinamento di due totali che differiscono di 1 centesimo sopra 2^53; `formatEuroBig` | AC4-AC7, AC9, BR1-BR3 | developer |
| Unit | `people`, `items`, `budget-link`, `text` | Predefinita in tutti i casi della fascia e D2; BR5; casi di `cost-items.cases.ts` (QA-10); `canBring` ed `estimateChanged` per stato, `writesReady` e tetto 1e11 / 1e11+1 (PO-1, DES-17, QA-2e); 5 stati del collegamento; testi del calcolo e del conflitto | AC2, AC3, AC5, AC10-AC13 | developer |
| Unit (componenti) | Viste, foglio, Budget | Stati di design; ordine del confronto; focus dopo Elimina e su "Cambia"; limite 30; errori per riga; `role=status` fermo (DES-24, QA-12); "Cambia" che conserva il foglio (PO-3); conferme di Porta e Aggiorna (PO-4); niente scrittura senza conferma; disattivato oltre 1e11; totale oltre 2^53 esatto nel DOM (QA-2f) | AC1-AC3, AC5-AC7, AC9-AC12 | developer |
| pgTAP | Contratto (T2) e sicurezza (T4) | QA-3, QA-4, QA-6, QA-8, QA-10, QA-12. In più: nessun trigger di Scelte scrive `budget_items`; con "Location" eliminata la voce va nella prima categoria viva e nessuna categoria viene ricreata (PO-2); errore uguale per l'opzione inesistente, quella di un altro matrimonio e quella senza `decisions/read` | AC2, AC3, AC7, AC10, AC12, AC14, AC15, BR7 | developer, qa-engineer |
| Integration | `location-costs`, decisioni, Budget, esportazione | Parità con insieme di dati definito e più di 1000 righe (QA-3); BR5; "Cambiato da"; AC8 con due sessioni; "Numero non disponibile" con un ruolo reale senza `guests/read`; conflitto con i campi nuovi; i 5 stati di AC12; porta e aggiorna con conflitto; contratto di esportazione: chiavi esatte, superset delle vecchie, ripiego per ogni lettura nuova (QA-9) | AC3, AC7, AC8, AC10-AC14, AC16 | developer |
| Acceptance (HTTP) | `tests/acceptance/location-costs.test.ts` | QA-5: 10 giri di Porta contro Porta, Porta dopo l'eliminazione, Annulla contro Porta; i totali delle categorie restano invariati. QA-7: payload letterali del codice vecchio. RLS via API | AC10, AC12, AC15, NFR | qa-engineer |
| E2E | `location-costs.spec.ts`, `degraded`, `a11y`, `themes`, `cross-browser` | QA-11 (flusso completo su mobile 360, desktop per confronto e conflitto, 320 px solo layout, axe e temi sulle superfici nuove); QA-1 (`degraded` in modalità location); `webkit-smoke` con un totale oltre 2^53 | AC1-AC13, AC16, NFR | qa-engineer |

La PR porta l'etichetta `e2e-full`. Il progetto `time` non serve: non c'è logica di date.

## Documentation plan
| Type | Destination | What changes |
|---|---|---|
| Functional (e Guida) | `docs/functional/scelte.md`, `budget.md` | Costi, numero per le stime, totale, confronto, "Costo indicativo" convertito, eliminate non modificabili; voce collegata, Porta, avviso, Aggiorna, stati, nessun cambio automatico |
| Functional | `docs/functional/esportazione.md` | Chiavi nuove e forma di P9; **regola di versione** (aggiunte = stessa, tolte o cambiate = +1); `costCents` "non più aggiornato" |
| Technical | `docs/technical/modello-dati.md`, `sicurezza.md` | Colonne, check, tabella, RPC, collegamento, indice, flag `r2y.cost_convert`, codici di errore; conteggi solo aggregati, trigger DEFINER con errore uniforme |
| Technical | `architettura.md`, `sviluppo-locale-e-test.md`, `ambienti-e-rilascio.md` | Modulo `location-costs`; proxy `degraded` in modalità location; checklist R-08 e migrazione al merge senza approvazione |
| ADR | — | Non serve: il collegamento segue forme esistenti (FK composta come `date_scenarios.location_option_id`, RLS per area); regole in `modello-dati.md` ed `esportazione.md` |

## Release plan
- **Percorso:** PR (checks, `db`, preview, `e2e-mobile`, `e2e-full`) → merge squash su `main` = produzione. D16: il coordinatore procede senza fermarsi (una migrazione distruttiva fermerebbe). La preview non ha la migrazione: lì vale la sola lettura (P12).
- **Ordine reale al merge:** Vercel e `migrate.yml` partono insieme, senza approvazioni. Chi finisce prima apre una finestra di pochi minuti in uno dei due sensi, coperta dalla compatibilità. Nessuna azione manuale.
- **Migrazioni:** una, in transazione: se fallisce non applica nulla e il codice nuovo resta in sola lettura. Si corregge con una nuova migrazione, mai con un reset.
- **Feature flag:** nessuno.
- **Rollback:** solo del codice (Instant Rollback di Vercel). Il codice vecchio mostra i `cost_cents` di prima; i dati nuovi restano, invisibili, e tornano al deploy successivo; le voci collegate restano voci normali. Lo schema non torna mai indietro.
- **Controlli dopo il deploy:** release-manager, senza credenziali: `migrate` verde sulla migrazione, Vercel READY, intestazioni e log come prima. Sviluppatore: "Costi da inserire" (nessun "Costo indicativo" atteso), un costo di prova inserito e tolto, "Per quante persone?", Budget invariato.

## Decisions
| # | Decision | By | Date |
|---|---|---|---|
| P1 | Costi su `decision_options` (3 colonne e `cost_items jsonb` con check), non in una tabella figlia | architect (ARC-3) | 2026-11-29 |
| P2 | `location_estimates` con una riga per matrimonio, upsert diretto, vince l'ultimo | architect (ARC-5) | 2026-11-29 |
| P3 | Conteggi con la RPC `location_estimate_counts()` (solo aggregati, `null` senza `guests/read`) | architect (ARC-2) | 2026-11-29 |
| P4 | Calcolo in `bigint`, mai salvato né passato come prop | architect (ARC-6) | 2026-11-29 |
| P5 | Collegamento `budget_items.location_option_id`, immutabile, unico sulle voci vive, inserimento solo su location scelta; previsto = importo confermato | architect (D12) | 2026-11-29 |
| P6 | Passo dati prima del nuovo `options_after_write`; versione aumentata apposta | architect (ARC-4) | 2026-11-29 |
| P7 | Rilascio: migrazione al merge senza approvazione (verificato), compatibilità nei due sensi, rollback solo del codice | architect | 2026-11-29 |
| P8 | Conversione in `private.convert_cost_cents()` con flag `r2y.cost_convert` (QA-6 opzione B) | architect | 2026-11-29 |
| P9 | Esportazione: `locationEstimate` null senza riga; chiavi vuote sullo schema vecchio; costi delle eliminate inclusi (QA-9) | architect | 2026-11-29 |
| P10 | Accettati il rischio della scheda vecchia su `cost_cents`, "Porta" con l'importo confermato, commento di `migrate.yml` | coordinatore (D16) | 2026-11-29 |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|
| 2026-11-29 | Round F2: conversione richiamabile (P8); errore uniforme nel trigger del collegamento e `decisions/read`; `canBring`/`estimateChanged` per stato; seed solo senza categorie; avviso a due posti con conferma; sonda solo su "tabella assente"; forma dell'esportazione (P9); test plan su QA-1..12; T1 fatto | QA-1..12, PO-1..5, DES-17..22, DES-24 | coordinatore (D16) |
| 2026-11-29 | F3 S1: `private.cost_items_ok(jsonb)` eseguibile da `authenticated` (unica funzione privata negli oracoli), perché il CHECK su una tabella scritta direttamente dall'API richiede EXECUTE; validatore puro DEFINER senza accesso ai dati. `1e2` in `cost_items` accettato dal DB (jsonb lo normalizza a 100); il client non può produrlo (JSON di JS scrive 100), quindi nessuna divergenza reale (REV-4). `linkState(item, option, est?)` con stima facoltativa per lo stato "stima cambiata". `core_schema.test.sql` aggiornato da T2, `qa_cross_wedding.test.sql` da T4 | T2, T3 | coordinatore (D16) |

## Outcome
Consegnato in una PR (D15) con la migrazione additiva `20261205100000_location_costs.sql`. Costi per location (prezzi a persona adulti/bambini/neonati, fino a 30 altri costi a persona con importo bambini o una volta sola, "Contalo nel totale"), totale stimato esatto in `bigint` con dettaglio, numero per le stime condiviso con tre fonti, "Costi a confronto" e "Confronta 2", collegamento al Budget ("Porta nel Budget", "Vedi nel Budget", avviso "la stima è cambiata" con "Aggiorna il previsto"), esportazione JSON con le chiavi nuove (`schemaVersion` 1). Revisioni code-1..5, qa-1 (2 giri), design-1 chiuse. Produzione: vedi `log.md → F5`.

**Seguiti:** badge "stima cambiata" nella panoramica del Budget (DES-23); "Differenza sul totale" in "Confronta 2" (DES-16); minimo di spesa o di persone (D8); nascondere i comandi a chi ha sola lettura (D14); `isTableMissing` ancora in due copie (REV-13); test pgTAP al limite esatto 1e11 dei prezzi (REV-6); focus dopo "Sì, aggiorna" resta sul toast (REV-34).
