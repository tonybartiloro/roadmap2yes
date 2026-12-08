# FEAT-2026-009 — Lista nozze: implementation plan

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (approvato 2026-12-05, D1-D12) | design.md (finale F2; testi, stati e messaggi solo lì) | M | in discussion (round F2 risposto) |

## Critical points
| Area | What changes | Cost / risk | Reversible? |
|---|---|---|---|
| Nuovi servizi e infrastruttura | Nessuno | — | — |
| Nuove dipendenze | Nessuna (npm, servizi, variabili) | — | — |
| Modello dati e migrazioni | Una migrazione additiva `20261207100000_gifts.sql`: tabelle `gift_items` e `gifts_received`, area `gifts` (read, write) per `partner`, trigger standard (versione, audit, guardia, soft delete) e due guardie nuove (P3). Nessuna tabella esistente toccata | ~1.200 righe al massimo più l'audit: trascurabile nel piano gratuito (500 MB) | Codice: Instant Rollback. Schema: solo in avanti |
| Sicurezza e dati personali | RLS per area `gifts` (unico livello, ADR-0001); nessun grant o policy per `anon`, nessuna RPC pubblica. Audit **senza** nome, link, note, "promesso da", "Da chi", "Cosa" (deny-list come ADR-0002, test di allowlist). Gli eliminati restano nel database e nel JSON (D11) | Nomi e importi di terzi: matrice QA (T4), avviso nell'esportazione | Sì |
| Impatto sul resto | Barra a **7 voci** (larghezza secondo il testo, minimo 44 px, 11 px sotto 360 px: DES-9, D8); controllo dei permessi della barra generalizzato; quinto file in Esporta; chiavi aggiunte al JSON (`schemaVersion` 1). Budget, Invitati e R-04 invariati | Barra: misurata dal designer (313-315 px su 320 nel caso peggiore), e2e a 320/360/375 px | Sì |
| Operazioni irreversibili | Nessuna. Nessun dato riscritto; le eliminazioni sono morbide | — | — |

## Current state
- **Permessi.** `role_permissions` con azioni `read`/`write`/`delete` (`core.sql:246-269`, `guests.sql:23-29`); `has_permission` unico predicato RLS (`core.sql:357-373`).
- **Forma delle tabelle.** Guests: FK composte `(id, wedding_id)`, soft delete con trigger `guests_stamp_soft_delete` (generico), guardia sui riferimenti con `FOR SHARE` (`guests.sql:35-195`), audit con colonne escluse (`:197-203`), grant di colonna (`:243-256`). Budget: soft delete del padre, i figli restano, Annulla = ripristino (`budget/data.ts:450-`).
- **Concorrenza.** `versionedUpdate` solo su UPDATE (`versioned-update.ts:74-103`); helper `versioned()` e `mapDbError` (`guests/data.ts:129-149,398`); `ConflictDialog` (`src/components/ConflictDialog.tsx`).
- **Letture.** `max_rows = 1000` (`config.toml:14`); `allPages` + dedup (`src/lib/supabase/all-pages.ts:29`, `guests/data.ts:183-206`).
- **Barra.** 6 voci, `flex-1 px-0.5 text-xs` (`AppNav.tsx:29-36,68-73`); un solo booleano `showGuests` (`:49-56`) da `shouldShowGuestsNav`, fail-open, 1,5 s (`guests-nav.ts:5-28`, `layout.tsx:19`).
- **Esportazione.** Lettura nel client con ripiego "non migrato" (`export/data.ts:125,221-286`); `toCsv` protegge dalle formule (`csv.ts:14-28`); 4 file (`ExportPanel.tsx:14-37`); eliminati nel JSON con `deleted` (`types.ts:59-73`, `build.ts:225`).
- **Date.** `getNow()` con cookie di test (`src/lib/clock.ts:12-38`), `todayInRome` (`plain-date.ts:99`).
- **Guida.** Pagine lette da `docs/functional`, indice dalla tabella di `README.md` (`guide/source.ts:6-62`).
- **Rilascio.** `migrate.yml` al push su `main`, in parallelo a Vercel, senza approvazione; staging solo con `workflow_dispatch` da `main` (`ambienti-e-rilascio.md:176-191`).

## Solution
Forme esistenti: tabelle per matrimonio con scrittura diretta (grant di colonna + RLS), trigger per le regole tra tabelle, dominio puro, server action con zod e `revalidatePath`, compatibilità nei due sensi. Nessuna RPC.

### Dati (T2)
- **Area:** `insert into private.role_permissions` → `('partner','gifts','read'|'write')`. Niente `delete` (D11).
- **`gift_items`:** `id`, `wedding_id`, `kind` (`item`|`fund`), `name` 1..80 (trim), `url` null (≤ 2000, `~* '^https?://\S+$'`: lo schema non distingue maiuscole come da RFC 3986, quindi `HTTP://` vale; zod usa la stessa espressione, P9), `amount_cents bigint` null 0..1e11 (prezzo per `item`, obiettivo per `fund`), `notes` ≤ 500, `promised boolean default false`, `promised_by` null 1..120; check `kind = 'item' or not promised`, `promised or promised_by is null`; `deleted_at/by`, `version`, `created_*`/`updated_*`, `unique (id, wedding_id)`; indice per matrimonio sulle vive.
- **`gifts_received`:** `id`, `wedding_id`, `item_id` null con FK composta `(item_id, wedding_id)` → `gift_items` (un matrimonio diverso è impossibile), `giver` 1..120, `what` null 1..80, check `(item_id is null) = (what is not null)`, `amount_cents bigint` null 1..1e11, `received_on date not null`, `thanked_on date` null con check `thanked_on >= received_on`, `notes` ≤ 500, colonne standard come sopra; indici `(wedding_id)` e `(item_id)`.
- **Trigger su entrambe:** `set_audit_cols`, `bump_version`, `guard_row`, `guests_stamp_soft_delete` (riuso, il corpo è generico); `audit_row('name','url','notes','promised_by')` e `audit_row('giver','what','notes')`.
- **Guardie (P3), DEFINER, `search_path` fissato, codici `P0001`:**
  - `gifts_received_guard` (BEFORE INSERT/UPDATE): se il collegamento esiste, blocca la voce con `FOR UPDATE`, poi: voce eliminata con collegamento nuovo o cambiato → `item_deleted`; `fund` senza importo su riga viva → `amount_required`; `item` con un altro ricevuto vivo (inserimento, cambio di voce, ripristino) → `item_already_received`. Un ricevuto di una voce eliminata resta modificabile e ripristinabile (BR4).
  - `gift_items_guard_kind` (BEFORE UPDATE OF kind): ricevuti vivi collegati → `kind_locked`. Il lock della riga serializza con la guardia sopra.
  - "Vivo" = `deleted_at is null`; il ripristino è il passaggio di `deleted_at` a null e passa dalle stesse regole. Esempio: un ricevuto eliminato senza importo, su una voce poi diventata Quota, non si ripristina (`amount_required`).
  - **Esiti in concorrenza (QA-2):** ogni richiesta PostgREST è una transazione e blocca al massimo la propria riga più **una** voce, quella di destinazione; la guardia del tipo legge i ricevuti senza bloccarli. Quindi nessun ciclo di lock e nessun `40P01`. Chi arriva secondo rilegge dopo il lock e riceve il codice stabile. Stati finali ammessi: mai due ricevuti vivi su un Regalo, mai una Quota con un ricevuto vivo senza importo, mai un ricevuto creato dopo l'eliminazione della sua voce.
  - `revoke execute` sulle funzioni guardia per `public`, `anon` e `authenticated`, come Invitati (`guests.sql:464-470`).
- **RLS:** select con `gifts/read`, insert/update con `gifts/write`; **nessun** grant né policy di delete; nulla a `anon`. Grant di colonna: insert `(wedding_id, kind, name, url, amount_cents, notes, promised, promised_by)` e `(wedding_id, item_id, giver, what, amount_cents, received_on, thanked_on, notes)`; update le stesse senza `wedding_id`, più `deleted_at`.
- **Tipi** rigenerati; liste di tabelle e grant in `core_schema.test.sql` aggiornate.

### Dominio puro (T3) — `src/domain/gifts/`
- `types.ts`: `GiftItem`, `GiftReceived` (campi in camelCase, `deletedAt`, `version`), `ItemState = 'to_give'|'promised'|'received'`.
- `state.ts`: `itemState(item, received[])`, cioè ricevuto vivo collegato > promesso > da regalare (AC4, ARC-10).
- `fund.ts`: `fundProgress(item, received[])` → `{raisedCents, goalCents|null, percent|null, reached}`; percentuale arrotondata per difetto (99,6 % non diventa 100 %); obiettivo 0 come P8.
- `summary.ts`: `giftsSummary(items, received)` → `{itemCount, listTotalCents, withoutPrice, receivedCount, offListCount, moneyCents, toThank}`; eliminati esclusi (AC9). Il massimo è 1.000 × 1e11 = 1e14 < 2^53, quindi bastano interi `number`, provati ai limiti.
- `received.ts`: `receivedView(received, items)` (`offList` = `item_id` null o voce eliminata, `whatLabel` = nome della voce o `what`), ordine dal più recente (`received_on`, poi `created_at`), `toThankOnly`, `eligibleItems(items, received, editingId?)` (vive, senza i Regali già ricevuti, BR3; il ricevuto in modifica non esclude la propria voce, PO-2).
- `validation.ts`: limiti (`MAX_ITEMS` 200, `MAX_RECEIVED` 1.000, lunghezze), `HTTP_URL_RE` e `isHttpUrl` (P9), importi letti con gli helper del Budget (`src/lib/money.ts`), `notInFuture(date, today)`, `thankedValid(thanked, received, today)`; li usano zod e i test.

### Dati e azioni (T5) — `src/features/gifts/`
- `loadGifts(db)` → `{items, received}`, tutti (eliminati compresi), `allPages` per id + dedup. "Tabella assente" (`NOT_MIGRATED_CODES`) → `GiftsLoadError('not_migrated')`.
- `canWriteGifts(db)` con `has_permission(…,'gifts','write')`, come Invitati.
- Scritture: `addItem`, `updateItem`, `setPromised({id, version, promised, promisedBy})`, `removeItem` e `restoreItem`, `addReceived`, `updateReceived`, `setThanked({id, version, thankedOn|null})`, `removeReceived` e `restoreReceived`. Gli aggiornamenti passano da `versioned()` (conflitto e "non c'è più", AC11). Passando a Quota, `updateItem` toglie il promesso (BR5). Prima di un inserimento, un conteggio `head` delle righe vive fa da limite (BR8).
- `mapGiftsError`, con i testi di `design.md` (DES-11): `kind_locked`, `item_deleted`, `item_already_received` ("È già segnato come ricevuto"; su un Annulla, il toast "Non posso ripristinarlo…" e la riga resta eliminata), `amount_required`, `23514` su `thanked_on` → errore sul campo data (AC8), `42501`, `not_migrated`, `limit_reached`. Mai un errore generico per un codice noto.
- `loadGiverSuggestions(db)`: nomi degli invitati vivi e dei gruppi, a pagine, solo con `guests/read`; qualsiasi errore → `[]` (D4).
- `actions.ts` con zod (`schemas.ts`), "oggi" da `getNow()` → `todayInRome`, `revalidatePath('/regali')`. `field-labels.ts`: valori leggibili per `ConflictDialog` ("Promesso da Anna", "€ 95,50").

### Interfaccia (T8, T9, T10) — route `src/app/(app)/regali/`
- `page.tsx`, `loading.tsx`, `error.tsx`: senza `gifts/read` il pannello "su invito" come Invitati; `not_migrated` → messaggio (NFR).
- `GiftsScreen` (T8): intestazione con Aiuto (`/guida/lista-nozze`), `GiftsSummary`, schede "Lista"/"Ricevuti" (da 1024 px due colonne), stati vuoti (AC2), dialoghi condivisi. Contratti dei pannelli:
  - `ItemsPanel({items, received, canWrite, atLimit, onMarkReceived(itemId), onShowReceived(receivedId)})`;
  - `ReceivedPanel({views, canWrite, atLimit, filter, onFilterChange, onEdit(id)})` e `ReceivedSheet({open, presetItemId|null, editing|null, eligible, suggestions, today})`.
- Link esterni: `<a target="_blank" rel="noopener noreferrer">` e mai `next/link`, quindi nessun prefetch (AC14). "Da chi": `<input list>` nativo, nessuna dipendenza.
- Annulla ≥ 8 s con il toast esistente (`ui/sonner.tsx`); focus come design.

### Barra (T7)
`NAV_ITEMS` con "Regali" (`Gift`, `/regali`). `AppNav({hiddenHrefs})` sostituisce `showGuests`. `navVisibility(db)` → `{guests, gifts}` con le due `has_permission` in `Promise.all`, stesso fail-open e stesso tempo massimo, ciascuna per sé (una lenta non nasconde l'altra). Regola di DES-9: `li` con `flex-auto min-w-11`, etichetta `whitespace-nowrap`, 11 px sotto 360 px e 12 px da 360.

### Esportazione (T6)
`giftItems` e `giftsReceived` come AC13, eliminati compresi con `deleted`/`deletedAt`. Lettura isolata, **a pagine con `allPages`** (PO-1: l'esportazione è l'unico backup), con ripiego → `[]` su tabella assente o permesso negato. CSV `src/domain/gifts/csv-export.ts`: ricevuti vivi, "Cosa" = nome della voce anche se eliminata; colonne Data, Da chi, Cosa, Importo, Ringraziato il, Note; importi con `formatCentsPlain` come il CSV del Budget, date ISO come il CSV dei Compiti (`build.ts:78,106`); `toCsv` (BOM, formule). Il nome del file non contiene dati personali. Il quinto pulsante va in `ExportPanel`, il nome del file in `exportFileNames`.

### Compatibilità nei due sensi
- **Codice nuovo, schema vecchio** (minuti al merge, o preview senza migrazione): `has_permission('gifts')` è falso, quindi la barra non mostra "Regali"; da URL diretto compare il messaggio `not_migrated`; l'esportazione dà array vuoti. Nessun errore.
- **Codice vecchio, schema nuovo** (anche dopo un rollback): tabelle e righe dei permessi ignorate; nulla cambia.

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Unicità con indice parziale e `item_kind` copiato sul ricevuto (FK composta con `kind`) | Vincolo dichiarativo, `23505` | Colonna ridondante da tenere allineata; il cambio di tipo si propaga anche agli eliminati e può violare i check | Due guardie con lock coprono tutto con meno stato (P3) |
| BR4 riscrivendo i ricevuti (`item_id` null, `what` = nome) | I ricevuti non dipendono dalla voce | RPC multi-riga più RPC di annullamento, conflitti con le modifiche in corso | ARC-1: il legame resta, "fuori lista" si calcola |
| Una tabella sola (voci e ricevuti) | Una policy | Il Regalo con un ricevuto e le Quote con molti non stanno in una riga | Modello falso |
| Regali come scheda dentro Invitati | Barra invariata | Sezione nascosta, permessi mescolati | D8: ultima alternativa |

## Impacts
- **Migrazione:** una, in transazione, additiva. Un `drop` manuale perderebbe i dati inseriti: si va solo in avanti.
- **Contratti:** tipi rigenerati; tabelle e grant negli oracoli (`qa_catalog_matrix.test.sql`, `qa_cross_wedding.test.sql`, `tests/acceptance/support/matrix.ts`); codici nuovi elencati sopra; chiavi JSON aggiunte (`schemaVersion` 1); file "Regali (CSV)".
- **Prestazioni:** la pagina fa 2 letture a pagine (≤ 2 pagine da 1.000 nel caso massimo) più i suggerimenti; il layout fa una `has_permission` in più, in parallelo.
- **Configurazione:** nessuna variabile, nessun flag.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Due ricevuti vivi sullo stesso Regalo per una corsa | L | M | `FOR UPDATE` sulla voce; 10 giri concorrenti via HTTP (T11) |
| Dati di terzi nell'audit | L | H | Allowlist pgTAP (fallisce con una colonna nuova non classificata) |
| Etichette tagliate a 320 px | M | M | Regola di DES-9 misurata; verifica sulla UI vera in F3; e2e a 320/360/375 px su larghezze di testo e bersagli |
| Zod e check del database divergono | M | L | Limiti in `validation.ts` usati da zod; pgTAP sugli stessi valori di confine |
| Riepilogo incompleto oltre 1.000 righe | L | M | `allPages`; integrazione con 1.000 vivi più eliminati |
| Data "oggi" diversa tra server e test | L | L | Sempre `getNow()` + `todayInRome`; progetto e2e `time` per il default e il futuro |

## Steps
| Step | Tasks | What the developer can see or check at the end |
|---|---|---|
| S1 | T1, T2, T3, T4 | `db:reset` + `db:test` verdi con la migrazione (guardie, RLS, audit); regole di dominio provate dai test unit ai limiti; design finale |
| S2 | T5, T6, T7 | Dati e azioni coperti dai test di integrazione (conflitti, guardie, pagine); JSON e CSV di prova; barra con "Regali" in locale (la pagina ancora vuota) |
| S3 | T9, T10, T8 | In locale: voce → promesso → ricevuto → ringraziato → riepilogo; Quote; fuori lista; eliminazione con Annulla; sola lettura |
| S4 | T11, T12, T13 | e2e (mobile, desktop, time, degraded, axe, temi) verdi con `e2e-full`; Guida e documenti; checklist "Rilascio R-05" |

## Tasks
| # | Task | Owner | Files (owned) | Depends on | AC |
|---|---|---|---|---|---|
| T1 | Design finale (fatto in F2): misura della barra, stati, messaggi dei codici, P8. In F3 verifica la barra sulla UI vera | designer | `.adf/features/FEAT-2026-009/design.md` | — | AC1, AC2, AC4-AC11 |
| T2 | Migrazione (area, tabelle, check, trigger, guardie, RLS, grant); pgTAP di contratto: check, guardie compresi ripristino e cambio di voce, audit con allowlist e nessun valore personale; tipi rigenerati; liste di `core_schema` | developer | `supabase/migrations/20261207100000_gifts.sql`, `supabase/tests/gifts_model.test.sql`, `supabase/tests/core_schema.test.sql`, `src/lib/supabase/database.types.ts` | — | AC3, AC6, AC8, AC12, AC14 |
| T3 | Dominio puro con test unit (limiti 1e11 × 200/1.000, percentuale, eliminati, ordine, idoneità, date) | developer | `src/domain/gifts/{types,state,fund,summary,received,validation,index}.ts`, `src/domain/gifts/gifts.test.ts` | — | AC3-AC9, BR1-BR5, BR8 |
| T4 | Matrice di sicurezza QA: anon, altro matrimonio, family, planner, sola lettura `gifts` (righe di test), partner contro tabelle, colonne e delete; nessun accesso da `anon` o dalle RPC pubbliche di R-04; oracoli di grant | qa-engineer | `supabase/tests/qa_gifts_security.test.sql`, `supabase/tests/qa_catalog_matrix.test.sql`, `supabase/tests/qa_cross_wedding.test.sql`, `tests/acceptance/support/matrix.ts` | T2 | AC12, AC14 |
| T5 | `features/gifts` dati, azioni, schemi, etichette, errori, suggerimenti; integrazione: conflitto con due sessioni, "non c'è più", guardie mappate, BR5, limite, pagine oltre 1.000, data futura rifiutata con orologio iniettato | developer | `src/features/gifts/{data,actions,schemas,field-labels,types}.ts`, `tests/integration/gifts.data.test.ts`, `tests/integration/gifts.actions.test.ts` | T2, T3 | AC3-AC11, BR5, BR8 |
| T6 | Esportazione JSON e CSV, quinto pulsante, ripiego; unit e integrazione (chiavi esatte, eliminati nel JSON e non nel CSV, formule) | developer | `src/domain/gifts/{csv-export,csv-export.test}.ts`, `src/domain/export/{build,types,export.test}.ts`, `src/features/export/{data,ExportPanel,ExportPanel.test}.ts(x)`, `tests/integration/export.data.test.ts` | T2, T3 | AC13 |
| T7 | Barra: settima voce, `hiddenHrefs`, `navVisibility`, regola di DES-9; test dei componenti e di `navVisibility` con un permesso lento | developer | `src/components/{AppNav,interactive.test}.tsx`, `src/components/guests-nav.ts` → `nav-visibility.ts` (+ test), `src/app/(app)/layout.tsx` | T1 (misura) | AC1 |
| T8 | Route e `GiftsScreen`: permessi, `not_migrated`, riepilogo con filtro e focus, schede/colonne, stati vuoti, dialoghi condivisi, montaggio dei pannelli | developer | `src/app/(app)/regali/{page,loading,error}.tsx`, `src/features/gifts/{GiftsScreen,GiftsSummary}.tsx`, `src/features/gifts/screen.test.tsx` | T5; T9, T10 per il montaggio | AC1, AC2, AC9, AC12 (UI) |
| T9 | Lista: `ItemsPanel`, `ItemRow` (stato, link esterno), `FundProgress`, `ItemSheet` (tipo, campi; Tipo disattivato con il motivo se ci sono ricevuti vivi, DES-11), `PromiseDialog` ("Da chi" facoltativo, DES-10), eliminazione con conferma e Annulla, limite 200 | developer | `src/features/gifts/{ItemsPanel,ItemRow,FundProgress,ItemSheet,PromiseDialog,DeleteItemDialog}.tsx`, `src/features/gifts/items.test.tsx` | T5 | AC3-AC5, AC10, AC11, AC14 |
| T10 | Ricevuti: `ReceivedPanel` (ordine, "Mostra altri", filtro), `ReceivedRow` (ringraziato con un tocco, Annulla, focus), `ReceivedSheet` (campi condizionali, suggerimenti), `ThankDateDialog`, limite 1.000 | developer | `src/features/gifts/{ReceivedPanel,ReceivedRow,ReceivedSheet,ThankDateDialog}.tsx`, `src/features/gifts/received.test.tsx` | T5 | AC6-AC8, AC10, AC11 |
| T11 | Prove QA (vedi Test plan): e2e, `startOldSchemaProxy` in modalità gifts, HTTP di concorrenza e RLS, seed finto e2e | qa-engineer | `e2e/regali.mobile.spec.ts`, `e2e/regali.desktop.spec.ts`, `e2e/regali.time.spec.ts` (nuovi), `e2e/invitati.nav.spec.ts`, `e2e/export.spec.ts`, `e2e/degraded.spec.ts`, `e2e/a11y.spec.ts`, `e2e/themes.spec.ts`, `e2e/support/{stub-supabase,seed}.ts`, `tests/acceptance/gifts.test.ts` (nuovo) | T6, T7, T8 | AC1-AC14, NFR |
| T12 | Documenti funzionali (Guida) e tecnici; in `panoramica.md` la sezione Regali va tra le sezioni e "lista nozze" esce da "Cosa ancora non c'è" (`:22`, PO-3); P8 nella Guida | technical-writer | `docs/functional/{lista-nozze,README,panoramica,esportazione}.md`, `docs/technical/{modello-dati,sicurezza,architettura,sviluppo-locale-e-test}.md` | T8 | tutti |
| T13 | Checklist "Rilascio R-05" e rollback, con Q1 (nessun dato finto; chi prova comunque usa una voce senza dati di terzi, che resta marcata eliminata) | release-manager | `docs/technical/ambienti-e-rilascio.md` | T2 | NFR compatibilità |

In parallelo (al massimo 3): in S1 T2 e T3 (T1 dal designer), poi T4; in S2 T5, T6 e T7; in S3 T9 e T10, poi T8 monta i pannelli (T8 può partire con la route dopo T5); in S4 T11, T12 e T13. Nessun file in comune tra task paralleli; `export.data.test.ts` è solo di T6.

## Test plan
Specifica dei casi: `reviews/f2-qa.md` (QA-2…QA-16), da implementare così. **Tracciabilità (QA-1):** ogni test nomina l'AC o la BR che prova (`it('AC8: …')`; in pgTAP la descrizione inizia con `AC12:` o `BR3:`). Prima della chiusura di S4 il qa-engineer verifica con un `grep` dei prefissi la matrice di `f2-qa.md → Copertura AC/BR`, che diventa la matrice di T11: ogni AC e BR (BR9 per revisione del seed) deve avere almeno un test.

| Level | What | Cases (incl. edge cases) | AC covered | Owner |
|---|---|---|---|---|
| Unit | Dominio `gifts` | Stati (promesso conservato); Quota sotto, a e oltre l'obiettivo, senza obiettivo, obiettivo 0 (P8), raccolto 0, 99,6 % → 99 %; riepilogo a 200 × 1e11 e 1.000 × 1e11; eliminati esclusi; fuori lista per voce eliminata; `eligibleItems` con `editingId`; importi (QA-5); URL ai confini (QA-7); date con `now` iniettato a 23:30 e 00:30 UTC in ora legale e solare, 29 febbraio, ringraziato = data del regalo (QA-4) | AC3-AC9, BR1-BR5 | developer |
| Unit | CSV, JSON, barra | Chiavi esatte con `Object.keys`, eliminati marcati, CSV senza eliminati e con il nome della voce eliminata, formule in "Da chi"/"Cosa"/"Note" (QA-9); `hiddenHrefs`; `navVisibility` con un permesso lento | AC1, AC13 | developer |
| Unit (componenti) | Pannelli, moduli, schermata | Stati vuoti; errori per campo e focus; campi condizionali; Tipo disattivato con ricevuti; `PromiseDialog`; un tocco + Annulla (timer finto: presente a 7,9 s) + focus nel filtro; Annulla fallito; conferma con conteggio; limite con 200 vivi + 5 eliminati (QA-8); sola lettura; `progressbar`; link `rel`/`target` | AC2-AC11, AC14 | developer |
| pgTAP | Contratto (T2), sicurezza (T4) | Tutti i casi di QA-2 per le quattro guardie, compresi ripristino e cambio di voce; QA-11 (ruoli, grant di colonna, nessun delete, guardie non eseguibili, audit con sentinella su tutto `audit_log`) | AC3, AC6, AC8, AC12, AC14, BR3-BR5 | developer, qa-engineer |
| Integration | `gifts`, esportazione | Conflitto con due sessioni; eliminato nel frattempo; soft delete e Annulla a livello dati (QA-3); codici → messaggi; `23514` → campo data; limiti e gara al 199º (massimo 201, BR8); paging con 1.000 vivi + 50 eliminati inseriti in SQL, uguale tra riepilogo, JSON e CSV (QA-5, PO-1); BR6 (invitato rinominato o eliminato; suggerimenti senza permesso o in errore → `[]`); BR7 (righe `budget_*` invariate) | AC3-AC11, AC13, BR6-BR8, NFR | developer |
| Acceptance (HTTP) | `tests/acceptance/gifts.test.ts` | 10 giri per i 3 scenari di QA-2 con gli esiti ammessi (esattamente un successo, l'altro con il codice stabile, mai `23xxx` né `40P01`); voci incrociate tra due partner; RLS via API, `anon` rifiutato | AC11, AC12, AC14 | qa-engineer |
| E2E | `regali.*`, `invitati.nav`, `export`, `degraded`, `a11y`, `themes` | Un flusso completo su mobile 360 e uno desktop (due colonne, conflitto, Quota); barra a 320/360/375 px con 7 e 6 voci (QA-6); nessuna richiesta verso l'host del link (QA-7); data predefinita e futura (`time`); schema vecchio (QA-12); focus in tre punti; axe nei 12 temi solo sulla pagina con dati, dialoghi in 2 temi, stati vuoti in 1 (QA-13) | AC1-AC14, NFR | qa-engineer |

Tagli e accorgimenti di QA-14…QA-16 accolti (nessuno screenshot di riferimento, nessuna attesa di 8 s negli e2e, matrimonio di test dedicato). Il codice vecchio sullo schema nuovo lo coprono le suite esistenti. La PR porta l'etichetta `e2e-full`.

## Documentation plan
| Type | Destination | What changes |
|---|---|---|
| Functional (Guida) | `docs/functional/lista-nozze.md` (nuova) e riga in `README.md` | Voci e Quote, stati, ricevuti e fuori lista, ringraziamenti, riepilogo, eliminazione con Annulla (gli eliminati restano), permessi, cosa non fa |
| Functional | `panoramica.md`, `esportazione.md` | Settima sezione; chiavi `giftItems`/`giftsReceived`, "Regali (CSV)", "Dati di terzi" con nomi e importi dei regali |
| Technical | `modello-dati.md`, `sicurezza.md`, `architettura.md`, `sviluppo-locale-e-test.md` | Tabelle, check, guardie e codici; area `gifts`, audit escluso, nessun delete né `anon`; modulo `gifts` e barra; proxy `degraded` in modalità gifts |
| Release | `ambienti-e-rilascio.md` | "Rilascio R-05" (T13) |
| ADR | — | Non serve: aree, soft delete, guardie con lock e audit escluso seguono ADR-0001/0002 e le forme di Invitati |

## Release plan
- **Percorso:** PR (CI, `db`, preview, `e2e-mobile`, `e2e-full`) → Gate C → merge squash su `main` = produzione. La preview non ha la migrazione: lì "Regali" non compare (compatibilità).
- **Al merge:** Vercel e `migrate.yml` partono insieme; chi finisce prima apre una finestra di pochi minuti coperta dalla compatibilità. Nessuna azione manuale. Staging: `workflow_dispatch` da `main` dopo il merge, per allinearlo.
- **Migrazione:** una, in transazione: se fallisce non applica nulla e la sezione resta nascosta. Si corregge con una migrazione nuova.
- **Feature flag:** nessuno (i permessi della barra fanno da interruttore naturale).
- **Rollback:** Instant Rollback di Vercel per il codice; "Regali" sparisce, i dati restano e tornano al deploy successivo. Schema solo in avanti.
- **Controlli dopo il deploy:** release-manager: `migrate` verde, Vercel READY, intestazioni invariate, nessun errore nei log su layout, Regali, Esportazione. Sviluppatore: "Regali" in barra a 320 px, pagina con lo stato vuoto, prima voce vera (Q1), Esporta con i 5 file.
- **Q1 (proposta per lo sviluppatore al Gate B, d'accordo product-owner e designer):** con D11 una voce di prova eliminata resta nel database e nel JSON. Proposta: nessun dato finto in produzione; le prove di scrittura si fanno con la prima voce vera della lista, e il flusso completo lo provano gli e2e in CI. Chi vuole provare comunque usa una voce senza dati di terzi, che resta marcata `deleted`.

## Decisions
| # | Decision | By | Date |
|---|---|---|---|
| P1 | Due tabelle, scrittura diretta con RLS `gifts` read/write, nessuna RPC | architect | 2026-12-05 |
| P2 | Soft delete con legame mantenuto; "fuori lista" e stato calcolati (ARC-1, ARC-10) | architect | 2026-12-05 |
| P3 | Regole tra tabelle in due guardie DEFINER con `FOR UPDATE` sulla voce, codici stabili (ARC-3) | architect | 2026-12-05 |
| P4 | "Non nel futuro" solo nell'app con `getNow()`; il database controlla `thanked_on >= received_on` (ARC-4) | architect | 2026-12-05 |
| P5 | Importi `bigint`, somme in `number` (≤ 1e14) | architect | 2026-12-05 |
| P6 | Barra: `hiddenHrefs` e `navVisibility` in parallelo, fail-open | architect | 2026-12-05 |
| P7 | Nessun ADR; riuso di `guests_stamp_soft_delete` | architect | 2026-12-05 |
| P8 | Quota con obiettivo 0: come senza obiettivo ("€ X raccolti", senza barra né percentuale); conta € 0 nel valore della lista e non va tra le "senza prezzo". D'accordo designer e product-owner: **proposta per lo sviluppatore al Gate B** | architect | 2026-12-05 |
| P9 | Link: stessa espressione `^https?://\S+$` senza distinzione di maiuscole nel database e in zod (`HTTP://` vale, come da RFC 3986) | architect (QA-7) | 2026-12-05 |
| P10 | Test con il prefisso AC/BR nel nome; la matrice di `f2-qa.md` è quella di T11 | architect (QA-1) | 2026-12-05 |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|
| 2026-12-05 | Round F2, tutto accolto. Guardie: "vivo", ripristino, esiti in concorrenza senza `40P01`, `revoke execute`. Link con la stessa espressione (P9). `eligibleItems` con `editingId`. Esportazione a pagine. Barra con la regola di DES-9. `PromiseDialog` e Tipo disattivato in T9. Messaggi da `design.md` e Annulla fallito. Panoramica `:22`. Test plan con tracciabilità e i casi di QA-2…QA-16 | QA-1…16, DES-9…11, PO-1…3 | — (Gate B) |

## Outcome
- **Consegnata in produzione il 2026-12-08:** PR #14, squash `735d742`. `migrate.yml` è verde (db push production) e Vercel è READY (`dpl_Cu6ThiYg8PWpDwJzVSgzPB5h6Qju`). Controlli anonimi: `/`, `/regali` e `/guida/lista-nozze` rimandano a `/accesso`; le intestazioni di sicurezza sono invariate; nei log di produzione non ci sono errori nei 30 minuti dopo il deploy.
- **Rispetto al piano:**
  - QA-17 (sicurezza): le guardie DEFINER ora controllano il permesso `gifts` prima di leggere lo stato e rispondono 42501. La migrazione è stata corretta sul posto, perché non era ancora su main.
  - Focus dopo "Annulla": se lo riprende un toast di Sonner viene ridato una volta, solo se nel frattempo non c'è stato input dell'utente (`focus-after-toast.ts`).
  - Filtro "Da ringraziare" attivo = pulsante primario, per il contrasto anche in hover.
  - Un solo formato di data ("5 mar 2027") anche nel dialogo di conflitto.
- **Prove:** pgTAP 2.880, unit 2.141, e2e-full in CI verde (dopo 3 giri), accettazione HTTP 17/17 con 10 giri di concorrenza. Review code-1..4, design-1, qa-1.
- **Corretti lungo la strada (fuori dalla feature):** tre test che dipendevano dal giorno di esecuzione (promemoria export della Home; articolo "l'8"/"l'11" della scadenza RSVP, nell'HTML e nel messaggio di conflitto).
- **Follow-up:**
  - `versioned()` duplicato e l'accoppiamento con l'helper di Invitati.
  - Il fallback "Il partner" per il nome.
  - Lo shim di jest-dom.
  - REV-3 di S1.
  - Il testo "Famiglie e gruppi" in `modello-dati.md` (R-13).
  - DES-2 di R-09.
  - Toast che copre l'ultima riga a 360 px (DESV-6, accettato).
  - Deadlock occasionale di `db:test` in `qa_location_costs_security`, da tenere d'occhio.
  - Test non e2e per il limite di 1.000, "Mostra altri" e partner in sola lettura (sono coperti da componenti e pgTAP).
  - La pagina pubblica per gli invitati è R-15.
