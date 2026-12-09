# FEAT-2026-010 — Sala: disposizione visuale dei tavoli: implementation plan

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (D1-D26; AC28, BR15, BR16 da allineare dal product-owner sui posti 1-2) | design.md (finale; testi, stati e misure solo lì) | L | in discussion (round F2 risposto) |

## Critical points
| Area | What changes | Cost / risk | Reversible? |
|---|---|---|---|
| Nuovi servizi e infrastruttura | Nessuno | — | — |
| Nuove dipendenze | Nessuna: niente libreria di trascinamento, niente estensioni Postgres | — | — |
| Modello dati e migrazioni | Due migrazioni additive, ciascuna in transazione. **M1** `20261208100000_sala_posti.sql`: forma a 3 valori; coordinate controllate sulla **griglia 48 × 30 fissata nel check**; `guests.seat` unico per tavolo; trigger che assegna i posti; posizione e posto non alzano `version`; posti a chi è già seduto (BR14). **M2** `20261208200000_sposi_testimoni.sql`: colonne di sposi e testimoni con guardie; **tavolo degli sposi per ogni matrimonio esistente, nessuno sposo** (AC28); sposi solo per i matrimoni nuovi; 7 RPC esistenti rifatte con la stessa firma; funzioni admin idempotenti | Righe trascurabili; una riga di audit per ogni persona già seduta | Codice: Instant Rollback. Schema: solo in avanti; un rollback manuale perderebbe posti, posizioni e testimoni |
| Sovrapposizione dei tavoli | **Controllo nell'app, sul server, senza guardia nel database**: ogni azione di posizione rilegge i tavoli vivi prima di scrivere e rifiuta un punto occupato. Restano due casi, la corsa tra due partner e un tavolo che cresce: li segnala l'avviso di AC11 (BR4). Un Annulla verso un punto ora occupato viene rifiutato con un messaggio | La sovrapposizione è possibile solo in una corsa di pochi ms | Sì |
| Posti 1-2 al tavolo degli sposi | Il tavolo degli sposi ha sempre almeno 2 posti. L'assegnazione automatica di chi non è sposo parte dal 3; a mano chiunque può scegliere l'1 o il 2. Il brief si allinea (PO-1) | — | Sì |
| Operazione una tantum (fuori dall'app) | Dopo `migrate`, **solo con l'OK esplicito dello sviluppatore in quel momento**, il coordinatore segna come sposi le due righe che la coppia ha già in lista. Usa lo script di T16 (generico, nessun nome né id) e le funzioni `private.admin_*` | Una riga sbagliata cambia gruppo, link e presenza di una persona | Sì, `admin_unmark_spouse` con il `previous` restituito |
| Sicurezza e dati personali | RLS di `guests` invariata (ADR-0001). Le regole degli sposi stanno nel database. Nell'audit vanno posizione, forma, posto, testimone e sposo (strutturali, AC27); nomi, note e preferenze no. Le funzioni admin non sono eseguibili da nessun ruolo dell'app | Allowlist e sentinella pgTAP | Sì |
| Impatto sul resto | **I neonati occupano un posto** (tavoli e "posti" di Presenze). R-04/R-07: sposi esclusi da link, coda e "Segna presenza" (le azioni di massa dicono quanti ne hanno saltati); un loro link personale viene revocato solo dall'operazione una tantum. R-08: la stima conta gli sposi e "lista vuota" vuol dire senza sposi (BR13), come la fascia di Opzioni. Esportazione: chiavi aggiunte; CSV senza sposi. Circa 25 file di test cambiano conteggi (T6, costante `SPOUSES`) | Churn dei test | Sì |
| Compatibilità | Codice nuovo su schema vecchio: lettura a 3 livelli (`r03`/`m1`/`m2`); le colonne nuove si scrivono solo quando sono state rilevate. Codice vecchio su schema nuovo: regole nel database, provate dal contratto `old-client` | — | Sì |
| Operazioni irreversibili | Nessuna cancellazione. I posti assegnati da M1 si possono cambiare a mano | — | — |

## Current state
- **Tavoli:**
  - `guest_tables` ha `shape` round/rect e `pos_*` numeric non usati;
  - `version` sale a **ogni** UPDATE (`guests.sql:54-71`, `core.sql:60-71`);
  - grant di colonna `:250-251`, audit senza `name` `:202-203`, allowlist `guests_model.test.sql:311-314`.
- **Persone al tavolo:**
  - `table_id` si scrive con `assignGuest` (diretto, `guests/data.ts:467-480`), con `guests_bulk` (un solo UPDATE, `guests.sql:385-393`) e con `guests_bulk_undo` (solo `table_id`, `:404-458`), poi con famiglia, ripristino e codice vecchio;
  - `guests_guard_refs` blocca il tavolo `FOR SHARE` (`:156-163`); la FK fa `set null (table_id)` (`:102-103`).
- **Conteggi:**
  - neonati esclusi dai posti (`domain/guests/seating.ts:46-65,104`); Presenze `seats = yes - yesInfants` (`rsvp/summary.ts:111`);
  - stima da `location_estimate_counts` (`location_costs.sql:319-344`), fascia solo con la lista vuota (`domain/location-costs/people.ts:91-108`);
  - Opzioni blocca la fascia se `guestCount > 0` (`settings/data.ts:104-113`, `SettingsForm.tsx:128,228`).
- **RSVP:**
  - scritture solo da RPC DEFINER (ADR-0004); `rsvp_create_links` accetta ogni persona viva senza gruppo (`rsvp.sql:354-359`); `rsvp_cover` `:213-238`; RPC di massa `rsvp_couple.sql:214-283`;
  - l'origine `couple` la conserva solo il flag `r2y.rsvp_restore`.
- **Matrimoni:** `create_wedding` inserisce `weddings` e poi A senza nome (`core.sql:569-573`); B è facoltativo; `first_name` del partner può essere null (`:140`).
- **Lettura:** `loadGuests` è l'unica fonte di Invitati, Presenze ed Esportazione (`guests/data.ts:169-244`, `export/data.ts:86`). Il ripiego esiste solo per `rsvp_mode` (`:187-196`); `42703` non conta come "non migrato" (`:92`).
- **UI:**
  - schede in `useState` (`GuestsScreen.tsx:191,503-508`, 905 righe); `TableSheet` modale (`:140`); layout `max-w-[1120px]` (`layout.tsx:35-38`);
  - proxy dello schema vecchio con i modi rsvp/location/gifts (`e2e/support`).

## Solution
Si usano le forme esistenti: scrittura diretta con grant di colonna e RLS, trigger per le regole tra righe, RPC solo per atomicità su più righe, dominio puro, server action con zod e `revalidatePath`, compatibilità nei due sensi. ADR-0005.

### M1 — Sala e posti (T2)
- **Tavoli:**
  - `shape in ('round','rect','rect_v')`;
  - `(pos_x is null) = (pos_y is null)`, interi, `pos_x` 0..47, `pos_y` 0..29 (BR1). Le righe di oggi hanno tutte null.
- **Versione per colonna:** `private.bump_version_except()` lascia `version` e `updated_*` invariati quando cambiano solo le colonne in `TG_ARGV`.
  - Rimpiazza `guests_bump_version` con `'seat'` e `guest_tables_bump_version` con `'pos_x','pos_y'`; M2 aggiunge `seat_witnesses`.
  - I nomi dei trigger non cambiano, quindi neanche l'ordine.
- **`guests.seat`:** `integer` 1..999, indice unico `(table_id, seat) where deleted_at is null and seat is not null`, `grant update (seat)`.
- **Trigger `guests_a_seat`** (BEFORE INSERT/UPDATE OF `table_id, seat, deleted_at`, DEFINER), scatta prima di `guests_guard_refs`:
  - `table_id` null → `seat` null; vale anche per la cascata della FK;
  - tavolo nuovo senza `seat` → lock `FOR NO KEY UPDATE` del tavolo e primo posto libero entro la capienza, altrimenti null;
  - `seat` indicato → lock e controllo della capienza (`seat_out_of_range`); un posto già preso dà `23505`, che l'app mostra come `seat_taken`;
  - ripristino → il suo posto, altrimenti il primo libero, altrimenti null (BR11); il soft delete tiene il posto, che l'indice esclude;
  - il lock più forte arriva per primo. Restano casi rari a ordine incrociato (UPDATE diretto: persona → tavolo; `trim_seats`/`guests_set_seat`: tavolo → persone). Quindi un `40P01` è possibile e le server action lo ritentano una volta (SEC-1, REV-2).
- **Migrazioni senza `begin`/`commit` espliciti:** l'atomicità viene dalla transazione implicita per file della CLI, che lo sviluppatore verifica con `db push`. `lock table` e riempimento vanno in un blocco `do` con `lock_timeout` locale. M2 segue la stessa regola.
- **AFTER UPDATE OF capacity:** `seat > capacity` diventa null ("Senza posto", AC25), senza alzare la versione.
- **RPC (INVOKER):**
  - `guests_set_seat(p_guest, p_table, p_seat, p_expected uuid|null) → {previous}`: lock dei tavoli in ordine di id; `seat_taken` se l'occupante non è `p_expected`; lo scambio si fa in 3 istruzioni;
  - `guests_restore_seats(p_previous)`: Annulla, vince l'ultimo; un posto preso nel frattempo diventa il primo libero.
- **Riempimento (BR14):** persone vive con tavolo, anche eliminato, con `row_number()` per tavolo in ordine `lower(last_name) nulls last, lower(first_name), id`; il posto c'è fino alla capienza. Si fa dopo la versione per colonna e prima dell'indice.

### M2 — Sposi e testimoni (T5)
- **Colonne:**
  - `guest_tables.spouses` (unico per matrimonio; check `not spouses or capacity is null`) e `seat_witnesses` (check `spouses or not seat_witnesses`; grant update);
  - `guests.spouse` (`A`/`B`, unico per matrimonio, **non concesso** agli utenti) e `witness` (grant insert e update);
  - check `spouse is null or (category = 'adult' and group_id is null and not witness)`.
- **Guardie (P0001):**
  - eliminare il tavolo degli sposi → `spouses_table_locked`; `spouses` immutabile;
  - su uno sposo, cambiare `deleted_at`, `table_id`, il nome o `spouse` → `spouse_locked`, salvo i flag di transazione `r2y.spouse_admin` e `r2y.spouse_sync`;
  - risposta di uno sposo eliminata o diversa da `yes` → `spouse_presence_locked`; le preferenze restano modificabili.
- **Posti:** `guests_a_seat` rifatta. Al tavolo degli sposi l'assegnazione automatica di chi non è sposo parte da 3; uno sposo prende 1 (A) o 2 (B) se è libero, altrimenti il primo libero (BR16).
- **Tavolo degli sposi:** `private.ensure_spouses_table(w)`, idempotente: "Tavolo degli sposi", `rect`, senza capienza né posizione, per **ogni matrimonio esistente**, nessuno sposo (AC28).
- **Matrimoni nuovi:** trigger AFTER INSERT su `weddings` chiama `ensure_spouses_table` + `private.create_spouses(w)`:
  - sposi adulti "Partner 1"/"Partner 2" (cognome vuoto), lato = slot, posti 1-2;
  - risposta `yes`/`couple` con il flag `r2y.rsvp_restore`.
- **Nomi:** trigger su `wedding_partners` (insert e update dei nomi) che copia le parti non null nello sposo dello slot, se esiste.
- **RPC rifatte, stessa firma, chiavi solo aggiunte:**
  - `guests_bulk` salta gli sposi e li conta in `skipped`; assign_table nell'ordine dell'array; `previous` porta `seat`;
  - `guests_bulk_undo` rimette `seat` se è libero;
  - `rsvp_create_links` salta gli sposi; `rsvp_mark_presence` li conta in `skipped`; `rsvp_restore_responses` li conta in `left`;
  - `rsvp_cover` li esclude;
  - `location_estimate_counts` aggiunge `spouses`.
- **`set_seat_witnesses(p_table, p_on, p_move uuid[]) → {previous, previousOn}`** (INVOKER). Annulla con `guests_bulk_undo` più il flag di prima. Chi diventa testimone con la scelta accesa si siede lì, nell'UPDATE versionato di `updateGuest`.
- **Admin (T16), nessun grant:**
  - `private.admin_mark_spouse(p_guest, p_slot, p_wedding) → previous | {unchanged:true}`: idempotente; `spouse_slot_taken` se lo slot ha già un'altra persona; rifiuta persone eliminate o di un altro matrimonio;
  - effetti: sposo, adulto, senza gruppo né testimone, lato vuoto → slot, tavolo degli sposi (posto 1/2 se libero), link personale attivo revocato, risposta `yes`/`couple` (le preferenze di un "Sì" restano);
  - `previous` contiene solo id e valori strutturali;
  - `private.admin_unmark_spouse(p_previous, p_wedding)`: idempotente, ripristina ciò che è ancora possibile senza sovrascrivere i cambi successivi.
- `revoke execute` sulle guardie e sulle funzioni admin per `public`, `anon`, `authenticated`, `service_role`.

### Sovrapposizioni (QA-2, BR4, D26)
- Ogni azione di posizione (sposta, posiziona, posiziona tutti, crea, Annulla, ripristino) rilegge sul server i tavoli vivi del matrimonio e applica `canDrop`. Un punto occupato è rifiutato con un codice dell'app (`spot_taken`).
- Annulla verso un punto occupato: "Non posso rimetterlo lì: c'è già un altro tavolo", e il tavolo resta dov'è.
- Ripristino con la posizione presa: `pos_*` null.
- Nessun controllo nel database: l'impronta dipende dai gradini e dalle persone sedute. Le corse residue le segnala `touchingPairs` (avviso di AC11).
- `drawnPosition` (fermata al bordo) è l'unica posizione usata da mappa, controlli, stampa e salvataggio.

### Compatibilità (QA-3, QA-4)
- **Codice nuovo, schema vecchio:**
  - `loadGuests` prova le colonne di M2, poi quelle di M1, poi quelle di R-03 (solo su `42703`) e restituisce `schemaLevel`. Un `probeError` resta un errore di caricamento;
  - il client manda una colonna nuova solo se il livello la prevede e solo se il valore cambia: nessuna scrittura di Invitati si rompe nella finestra;
  - la stima senza `spouses` vale 0; `countGuests` con `42703` riprova senza filtro;
  - la Sala sotto `m1` mostra "non ancora pronta".
- **Codice vecchio, schema nuovo:**
  - il posto lo assegna il trigger; RPC di massa e link saltano gli sposi;
  - un'azione singola su uno sposo riceve un codice stabile, che il codice vecchio mostra come messaggio generico.

### Dominio puro (T3) — `src/domain/guests/`
- `room.ts`:
  - `ROOM = {cols: 48, rows: 30}`; `footprint(shape, seatCount)` con i gradini di design e `w = ceil(1,5 × s)`;
  - `drawnPosition`, `overlaps` (almeno una casella in comune), `firstFree`, `placeAll`, `touchingPairs`, `canDrop`, `step`;
  - `canShowNames(tableSide)`: lato ≥ 96 px (DES-28).
- `seats.ts`: `seatCount` (capienza; senza capienza max(posto usato, persone sedute); al tavolo degli sposi almeno 2), `seatList`, `withoutSeat`, `capacityLoss`, `seatChoices`.
- `seating.ts` con i neonati che occupano posto; `filters.ts` con "Testimoni"; `spouses.ts` con `isEmptyList` (BR13).

### App
- **Invitati, dati (T7):**
  - lettura a 3 livelli e viste con forma, posizione, posto, testimone, sposo;
  - `moveTable`, `placeTables`, `addTable`/`updateTable` con la forma; ripristino del tavolo con `canDrop` sul server;
  - `setSeat`, `restoreSeats`, `setSeatWitnesses`; testimone in `updateGuest`;
  - mappa dei codici nuovi; conteggio degli sposi saltati; posizione ottimistica finché lo snapshot non conferma.
- **Altri moduli (T8):** JSON (AC14), CSV senza sposi, Presenze con `seats = yes` e sposi esclusi dai target, stima e Opzioni con BR13.
- **Sala (T9):**
  - `?vista=sala` implica Tavoli, con `history.pushState`: prima verificare `node_modules/next/dist/docs/`; un valore non valido mostra l'Elenco;
  - `RoomView`, `RoomMap` (senza padding, %, 8:5), `MapTable`, `SeatMarks`, `MoveBar`, `UnplacedList`, `TouchBanner` (un "Sposta il Tavolo N" per ciascuno), `RoomPrint` (tutti i tavoli, i non posizionati marcati), "Mostra nomi" in `localStorage`, una sola `aria-live`;
  - pointer events con cattura, soglia di 4 px, `transform` via ref; colori solo `border-input` e `bg-primary`.
- **Pannello e posti (T10):** `TableSheet` (Forma, tavolo degli sposi senza capienza né Elimina, avviso di AC25, toast "ora tocca" con "Sposta"), `SeatList` (trascinamento con maniglia), `ChangeSeatDialog` (per uno sposo solo il tavolo degli sposi), `TableCard`, `TablesTab`.
- **Sposi e testimoni (T11):** `GuestSheet` (Testimone, Cambia posto, limiti con il motivo), `GuestRow`, `FiltersSheet`, `WitnessesSwitch`, Presenze (righe degli sposi senza link, conteggio dei saltati).

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Guardia delle sovrapposizioni nel database (trigger con advisory lock per matrimonio) | Nessuna corsa | Gradini e persone sedute ripetuti in SQL; un tavolo che cresce viola comunque | BR4 accetta la corsa; un solo calcolo in TS |
| Posto calcolato nell'app | Niente trigger | 6+ percorsi più il codice vecchio, corse | Un trigger con lock |
| Sposi virtuali da `wedding_partners` | Nessuna riga di sistema | Ogni conteggio cambia | Righe vere (ARC-16) |
| Script una tantum in SQL puro | Niente nello schema | Non provato; guardie aggirate a mano | Funzioni `private.admin_*` provate da pgTAP |
| Tabella separata delle posizioni | `version` intatta | Schema e RLS doppi | Versione per colonna |
| Una migrazione sola | Tutto o niente | Un task enorme | M2 fallita lascia M1 utile; la lettura a 3 livelli la copre |
| e2e del commit precedente contro lo schema nuovo (QA-4) | Prova reale del codice vecchio | Seconda app da costruire in CI | Il contratto `old-client` fa le stesse chiamate via HTTP |

## Impacts
- **Migrazioni:** due, in transazione, solo in avanti; M2 dipende da M1.
- **Contratti:**
  - tipi rigenerati e verificati con un diff in CI;
  - oracoli `guests_model`, `qa_catalog_matrix`, `core_schema`, `qa_cross_wedding`, `matrix.ts`;
  - chiavi aggiunte: `skipped`, `spouses`, JSON;
  - codici nuovi: `seat_taken`, `seat_out_of_range`, `spouse_locked`, `spouses_table_locked`, `spouse_presence_locked`, `spouse_slot_taken`, `spot_taken` (solo app).
- **Prestazioni:**
  - letture invariate;
  - il trigger fa una query per riga: 1.000 righe in massa sotto un solo lock;
  - la mappa ha 80 bottoni e circa 800 segni; durante il trascinamento si muove un solo nodo.
- **Configurazione:** nessuna.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| `40P01` in casi rari a ordine incrociato (persona → tavolo contro tavolo → persone) | L | M | Ordine dei lock coerente dove si può (tavoli in ordine di id nelle RPC); un solo nuovo tentativo su `40P01` nelle server action; 50 giri anche RPC contro UPDATE diretto e masse sovrapposte |
| Codice vecchio che crea link agli sposi o fallisce in massa | M | H | Regole nelle RPC; `old-client.contract` |
| Scrittura di una colonna nuova sullo schema vecchio | M | H | `schemaLevel` e contatore `newColumnWrites` nel proxy |
| Lo script una tantum segna la riga sbagliata | L | M | Id confermati dallo sviluppatore, una transazione, verifica prima del commit, unmark |
| Test indeboliti durante il churn | M | M | Costante `SPOUSES`, `existingWedding()`, ogni asserzione cambiata elencata nel `log.md` (T6) |
| Bersagli sotto 24 px a 320 | M | M | `RoomMap` senza padding; `boundingBox` per gradino in e2e |
| PR troppo grande | M | M | 6 step, ciascuno con la sua review. **Qualsiasi taglio, anche la regola automatica di AC19, lo decide lo sviluppatore, mai in F3** |

## Steps
| Step | Tasks | What the developer can see or check at the end |
|---|---|---|
| S1 | T1, T2, T3 | Design finale verificato; M1 con pgTAP verdi; dominio provato ai limiti |
| S2 | T5, poi T4 e T6 | M2 con pgTAP verdi (esistenti senza sposi, matrimonio nuovo con sposi, RPC, admin); sicurezza, oracoli e tipi; suite esistente di nuovo verde con il churn elencato |
| S3 | T7, T8 | Integrazione: spostamento senza conflitto, punto occupato, posto conteso, testimoni, livelli dello schema; JSON, CSV, Presenze, stima, Opzioni |
| S4 | T9, T10, T11 | In locale: Sala a 320/768/1280, trascinamento, tastiera, Sposta, posti, Cambia posto, sposi, testimoni, stampa |
| S5 | T12, T13, T14 | e2e-full, accettazione e contratto verdi; Guida e documenti; checklist di rilascio |
| S6 | T16, poi T17; T15 | Script provato in locale (segna, verifica, annulla, ripeti); ADR accettato |

## Tasks
| # | Task | Owner | Files (owned) | Depends on | AC |
|---|---|---|---|---|---|
| T1 | Verifica del design finale (griglia, gradini interi, posti 1-2, "Partner 1/2", soglia dei nomi) e controllo visivo in F3 su 2 temi | designer | `.adf/features/FEAT-2026-010/design.md` | — | AC1-AC28 |
| T2 | M1 più `sala_posti.test.sql`: confini (-1/0/47/48, 29/30, decimali, NaN, una sola coordinata), forme, trigger (ripristino, FK hard delete, capienza), scambio, `seat_taken`, versione per colonna, riempimento con il conteggio delle righe di audit | developer | `supabase/migrations/20261208100000_sala_posti.sql`, `supabase/tests/sala_posti.test.sql` | — | AC10-AC12, AC21, AC25, AC26, BR1, BR7, BR9, BR11, BR14 |
| T3 | Dominio puro con test unit | developer | `src/domain/guests/{room,seats,spouses,seating,filters,index}.ts`, `{room,seats,seating}.test.ts` | — | AC2-AC6, AC9, AC11, AC20, AC24, AC25, BR2-BR6, BR10, BR13, BR16 |
| T4 | Matrice di sicurezza (sola lettura, altro matrimonio, `anon`, colonne non concesse, funzioni admin e guardie non eseguibili, `private` non esposto; `guests_set_seat`/`guests_restore_seats` in sola lettura, tra matrimoni diversi e con più matrimoni, SEC-5); oracoli; tipi rigenerati | qa-engineer | `supabase/tests/{qa_sala_sposi_security,guests_model,qa_catalog_matrix,core_schema,qa_cross_wedding}.test.sql`, `tests/acceptance/support/matrix.ts`, `src/lib/supabase/database.types.ts` | T5 | AC12, AC26, AC27, BR15 |
| T5 | M2 più `sposi.test.sql`: guardie (tutte le voci di AC26 con il codice); esistenti con il solo tavolo; `create_wedding` con sposi e ordine dei trigger; nomi (A, B creato dopo, parte null, "Partner 1/2"); BR16; `guests_bulk`/`guests_bulk_undo` rifatte bloccano prima i tavoli di destinazione in ordine di id (REV-3); RPC provate con uno sposo nella selezione (SEC-7); `set_seat_witnesses`; admin (QA-6, punti 1-8); sentinella dell'audit su tutte le scritture nuove | developer | `supabase/migrations/20261208200000_sposi_testimoni.sql`, `supabase/tests/sposi.test.sql` | T2 | AC14, AC16-AC19, AC26-AC28, BR12, BR15, BR16 |
| T6 | Churn dei test: suite completa subito dopo M2, ogni rottura classificata nel `log.md`; costante `SPOUSES = 2` e `existingWedding()` negli helper SQL e TS; aggiornamento dei pgTAP, integrazione e accettazione esistenti (rsvp, location, guests, core, grants, rls, concurrency, jobs) | qa-engineer | `supabase/tests/00_helpers.sql`, `supabase/tests/{rsvp_*,location_costs*,guests_rls,guests_import,core_*}.test.sql`, `tests/integration/*` (tranne i file di T7/T8), `tests/acceptance/{guests,rls-api,grants,concurrency,jobs,rsvp*}.test.ts`, `tests/acceptance/support/*` (tranne `matrix.ts`) | T5 | AC17, AC28 |
| T7 | Dati e azioni di Invitati più integrazione: "seleziona tutti" con gli sposi: 1000 id con i due sposi per `guests_bulk`, `rsvp_mark_presence`, `rsvp_create_links` (conteggi `skipped_spouses`/`left_spouses`, REV-17); `seat_spouse` (REV-13); BR9 in due sessioni; `spot_taken` e Annulla rifiutato; ripristino; livelli dello schema e nessuna colonna nuova scritta; testimoni (QA-13); conteggio dei saltati; un solo nuovo tentativo su `40P01` nelle server action | developer | `src/features/guests/{data,tables-data,tables-actions,seats-data,seats-actions,actions,schemas,field-labels,data.fallback.test}.ts`, `tests/integration/{guests.tables,guests.seats,guests.actions}.test.ts` | T3, T4, T6 | AC4-AC11, AC17-AC19, AC21-AC26, BR4, BR9, BR11 |
| T8 | Esportazione, CSV, Presenze, stima, Opzioni: test con gli invarianti vecchi e nuovi (QA-11); stima di un matrimonio esistente identica prima e dopo | developer | `src/domain/export/{types,build,export.test}.ts`, `src/features/export/data.ts`, `src/domain/guests/csv-export{,.test}.ts`, `src/features/rsvp/{summary,view}{,.test}.ts`, `src/domain/location-costs/people.ts`, `src/features/location-costs/reads.ts`, `src/features/settings/data.ts`, `tests/integration/{export.data,location-costs.data,settings.data}.test.ts` | T3, T4, T6 | AC14, AC17, AC24, AC28, BR10, BR13 |
| T9 | Sala: vista e URL, mappa, trascinamento (cancel, rilascio fuori, `touch-action`), tastiera, MoveBar, Da posizionare, banner, stampa, "Mostra nomi"; `GuestsScreen` (scambio, stato vuoto BR13); test di componente con il conteggio dei render | developer | `src/features/guests/{GuestsScreen,RoomView,RoomMap,MapTable,SeatMarks,MoveBar,UnplacedList,TouchBanner,RoomPrint,use-room-move}.tsx`, `room.test.tsx` | T7 | AC1-AC8, AC11, AC13, AC15, AC28, BR4, BR8 |
| T10 | Pannello, posti, Cambia posto, trascinamento nel pannello, Elenco | developer | `src/features/guests/{TableSheet,SeatList,ChangeSeatDialog,TableCard,TablesTab,TableAddPeople}.tsx`, `seats.test.tsx` | T7 | AC7, AC9, AC10, AC16, AC20-AC23, AC25 |
| T11 | Testimoni e sposi nella UI; Presenze per gli sposi (conteggio dei saltati) | developer | `src/features/guests/{GuestSheet,GuestRow,FiltersSheet,WitnessesSwitch}.tsx`, `src/features/rsvp/{PresenceCard,CreateAllDialog,QueueSheet,MarkPresenceDialog}.tsx`, `spouses.test.tsx` | T7, T8 | AC17-AC19, AC23 |
| T12 | QA: e2e (nuove e churn), "seleziona tutti" con gli sposi su un matrimonio nuovo, 1000 id (REV-17), proxy `sala`/`sposi`, `old-client.contract`, `room.concurrency` e `seats.concurrency` (50 giri), contrasto dei token, test BR15, seed finto (80 tavoli con `generate_series`, matrimonio esistente) | qa-engineer | `e2e/invitati.sala.{desktop,mobile}.spec.ts` (nuovi), `e2e/{invitati.*,rsvp.*,location-costs,export,degraded,a11y,themes,cross-browser}.spec.ts`, `e2e/support/*`, `tests/acceptance/{old-client.contract,room.concurrency,seats.concurrency}.test.ts`, `src/lib/contrast.test.ts`, `src/lib/no-real-names.test.ts`, `supabase/seeds/*` | T9-T11 | tutti, NFR |
| T13 | Guida e documenti tecnici (PO-3 compreso) | technical-writer | `docs/functional/{sala-e-posti (nuova),invitati,conferme-di-presenza,scelte,esportazione,opzioni,README}.md`, `docs/technical/{modello-dati,sicurezza,architettura,sviluppo-locale-e-test}.md` | T9-T11 | tutti |
| T14 | Checklist "Rilascio R-06" con l'operazione una tantum e il rollback | release-manager | `docs/technical/ambienti-e-rilascio.md` | T5 | NFR |
| T15 | ADR-0005 accettato dopo il Gate B; aggiunge che uno spostamento con un posto scelto passa da `guests_set_seat` (REV-8) e il caso del trim di capienza (40P01, retry) | architect | `docs/adr/0005-righe-di-sistema-posti-e-versione-per-colonna.md` | T5 | — |
| T16 | Script una tantum generico (lookup, segna, verifica, annulla), senza nomi né uuid; il lookup controlla che i due nomi in Opzioni non siano vuoti prima di segnare (nota code-2); prova in locale su `existingWedding()` | developer | `.adf/features/FEAT-2026-010/oneoff/sposi.sql` | T5 | BR15 |
| T17 | Review dello script (sicurezza, reversibilità, idempotenza) | reviewer | — (`log.md`) | T16 | — |

T8, T10, T11 e T13 tolgono anche, nei propri file, il testo "I neonati non occupano posto" e le chiamate rimaste a `infantsText`.

In parallelo (al massimo 3, file separati):
- S1: T1, T2, T3.
- S2: T5, poi T4 e T6.
- S3: T7 e T8.
- S4: T9, T10, T11. `TableSheet` di T10 monta `WitnessesSwitch` di T11 per ultimo.
- S5: T12, T13, T14.
- S6: T16, poi T17; T15 quando vuole.

## Test plan
- **Tracciabilità:** ogni test nomina l'AC o la BR (`it('AC21: …')`, pgTAP `BR16: …`). La matrice di `reviews/f2-qa.md` è quella di T12, con il controllo `grep` dei prefissi prima di chiudere S5.
- **Senza tempo:** nessuna attesa reale (timer finto: 7,9 s presente, 8,1 s scaduto); `getNow()`; `expect.poll`.
- **Isolamento:** un matrimonio di test per ogni spec che scrive; nessun nome reale.

| Level | What | Cases (incl. edge cases) | AC covered | Owner |
|---|---|---|---|---|
| Unit | Dominio | Gradini 4/5/8/9/12/13/20/21 posti, rotondi e `rect`/`rect_v` con `ceil`; impronta oltre il bordo a colonna 47 (`drawnPosition` usata ovunque); adiacenti contro sovrapposti; 40 rotondi da 10 e sala piena al 41°; `touchingPairs`; frecce ai bordi; `seatCount` con buchi e tavolo degli sposi senza sposi (2 liberi); `capacityLoss`; neonati; BR6; BR13 con 0/1/2 sposi, eliminati, un neonato; soglia dei nomi | AC2-AC6, AC9, AC11, AC20, AC24, AC25, BR2-BR6, BR10, BR13, BR16 | developer |
| Unit | Contrasto, BR15 | Coppie di token della Sala ≥ 3:1 nei 12 temi, con preso, occupato, focus e senza posto; nessun nome dei partner di `project.md` in migrazioni, seed, `oneoff/`, test e `src`; nessun uuid in `oneoff/` | AC15, BR15 | qa-engineer |
| Componenti | Sala, pannello, sposi | Tab unico, frecce in ordine di sala (i non posizionati sono esclusi), Spazio/Esc/occupato; una sola `aria-live` (contata); soglia di 4 px; `pointercancel`; `pointermove` senza render; MoveBar e focus; "Mostra nomi" (persistenza, assenza sul telefono, niente warning di hydration); sola lettura con le frasi; tavolo degli sposi; avviso di capienza; scambio e annuncio; saltati | AC1-AC9, AC12, AC16-AC23, AC25 | developer |
| pgTAP | M1, M2, sicurezza | Vedi T2, T4, T5; flag locali alla transazione (dopo il commit uno sposo è di nuovo protetto); round trip admin uguale per riga, `version` compresa | AC10-AC12, AC14, AC16-AC19, AC21, AC25-AC28, BR1, BR7, BR9, BR11, BR12, BR14-BR16 | developer, qa-engineer |
| Integration | Dati e moduli | Vedi T7, T8; sincronia della griglia (`ROOM.cols - 1` va bene, `ROOM.cols` è rifiutato); "Novità" senza voci nuove; diff dei tipi | AC4-AC11, AC14, AC17-AC19, AC21-AC28, BR4, BR9-BR13 | developer |
| Acceptance (HTTP) | Concorrenza, codice vecchio | `seats.concurrency`, 50 giri con solo invarianti (posto unico, nessun posto oltre la capienza, nessun `40P01` né `23505` che arrivi all'utente dopo il nuovo tentativo): stesso posto, 20 inserimenti, scambi opposti tra due tavoli, massa contro singolo, RPC contro UPDATE diretto, masse sovrapposte, capienza contro sedute, testimoni contro assign, ripristini. `room.concurrency`: casi (a)-(e) di QA-2. `old-client.contract`: le chiamate esatte di R-09, compresi i rifiuti con codice stabile | AC11, AC21, AC26, BR4, NFR | qa-engineer |
| E2E | `invitati.sala.desktop` | Crea → occupato e libero → tastiera → Annulla → elimina e ripristina → posti e scambio → capienza → "Mostra nomi" → stampa (`emulateMedia` + `page.pdf` A4 orizzontale, prima la sala, poi l'elenco, nessun comando), sotto i 90 s | AC1-AC13, AC20-AC25 | qa-engineer |
| E2E | `invitati.sala.mobile` 320/360 | Nessuno scorrimento orizzontale; contenitore ≥ 288 px; `boundingBox` ≥ 24 px per gradino; Sposta con il focus non coperto da barra e toast; Cambia posto | AC2, AC8, AC15, AC23 | qa-engineer |
| E2E | Brevi | Sola lettura; sposi e testimoni (matrimonio nuovo: conteggi, stima, Presenze senza link e saltati; matrimonio esistente: nulla cambia, nessuna richiesta, AC28); proxy `sala` e `sposi` (Invitati, Elenco, Presenze, Esporta, Scelte vanno; Sala "non ancora pronta"; `newColumnWrites = 0`); 80 tavoli: `MutationObserver` registra solo il `transform` del nodo preso; WebKit con lo smoke del trascinamento; axe nei 12 temi su Sala, pannello e Cambia posto (`?vista=sala`, tema da cookie, un contesto per tema) | AC12, AC15, AC17, AC28, BR8, NFR | qa-engineer |

La PR porta `e2e-full`. Niente screenshot di riferimento.

## Documentation plan
| Type | Destination | What changes |
|---|---|---|
| Functional (Guida) | `sala-e-posti.md` (nuova), riga in `README.md`, Aiuto della Sala | Sala, spostare, Da posizionare, tavoli che si toccano, posti e Cambia posto, tavolo degli sposi (posti 1-2), testimoni, stampa, sola lettura |
| Functional | `invitati.md` (`:59`, `:121`, stato vuoto con i soli sposi, sposi, testimoni), `conferme-di-presenza.md`, `scelte.md` (lista vuota, sposi nella stima; il prezzo dei neonati non cambia), `opzioni.md`, `esportazione.md` | PO-3, AC14, AC17, AC24 |
| Technical | `modello-dati.md`, `sicurezza.md`, `architettura.md`, `sviluppo-locale-e-test.md` | Colonne, trigger, guardie, codici, funzioni admin, livelli dello schema, proxy, helper `SPOUSES`/`existingWedding()` |
| Release | `ambienti-e-rilascio.md` | "Rilascio R-06" (T14) |
| ADR | `docs/adr/0005-…` | Righe di sistema, posti dal database, versione per colonna, sovrapposizioni nell'app |

## Release plan
- **Percorso:** una PR (CI, `db`, preview, `e2e-mobile`, `e2e-full`) → Gate C → merge squash su `main` = produzione. La preview non ha le migrazioni: lì gira il livello `r03`.
- **Al merge:**
  - Vercel e `migrate.yml` partono insieme e la compatibilità copre la finestra;
  - M1 e M2 vanno in ordine, ognuna in transazione;
  - se M2 fallisce, M1 resta e l'app gira al livello `m1`; la correzione è una migrazione nuova.
- **Operazione una tantum (T16), solo produzione, dopo `migrate` verde:**
  1. L'OK esplicito dello sviluppatore **in quel momento**. Senza OK non si fa nulla: l'app funziona anche senza sposi (AC28).
  2. **Lookup** in sola lettura: matrimonio, slot con i nomi di Opzioni, persone vive con id, gruppo, tavolo, link e risposta. Lo sviluppatore conferma i due id e i rispettivi slot.
  3. **Segna** in una transazione: `admin_mark_spouse(:id_a, 'A', :wedding)`, `admin_mark_spouse(:id_b, 'B', :wedding)`.
  4. **Verifica** prima del commit: 2 sposi ai posti 1-2 del tavolo degli sposi, risposte `yes`, nessun link attivo per loro, totale delle persone vive invariato. Altrimenti `rollback`.
  5. `previous` resta in un file locale **fuori dal repo**.
  6. **Annulla:** `admin_unmark_spouse(:previous, :wedding)`.
  - Staging non serve: la prova generale è T16 in locale.
- **Feature flag:** nessuno.
- **Rollback:** Instant Rollback per il codice; lo schema va solo in avanti; il codice vecchio sullo schema nuovo è provato dal contratto.
- **Controlli dopo il deploy:**
  - release-manager: `migrate` verde, Vercel READY, nessun errore nei log su Invitati, Presenze, Esporta, Scelte;
  - sviluppatore, dopo l'operazione una tantum: Sala con "Metti il Tavolo degli sposi per cominciare"; voi due con il segno "Sposi" ai posti 1-2; totali e stima invariati; Presenze senza link per voi due; posti numerati ovunque; i "posti" di Presenze contano i neonati.

## Decisions
| # | Decision | By | Date |
|---|---|---|---|
| P1 | Posizione, posto e `seat_witnesses` non alzano `version`; vince l'ultimo (BR9) | architect | 2026-12-08 |
| P2 | **Griglia 48 × 30 nel check**; "toccarsi" vuol dire avere caselle in comune; ci stanno 40 rotondi da 10. **Al Gate B** | architect, designer | 2026-12-08 |
| P3 | Posti dal trigger `guests_a_seat` con lock del tavolo; scambi e Annulla da RPC INVOKER | architect | 2026-12-08 |
| P4 | Regole degli sposi nel database; RPC rifatte con la stessa firma | architect | 2026-12-08 |
| P5 | Sposi come righe vere con la risposta `yes` salvata | architect | 2026-12-08 |
| P6 | Esistenti: solo il tavolo degli sposi. Posti 1-2 riservati all'assegnazione automatica degli sposi; almeno 2 posti disegnati | sviluppatore; architect (DES-26) | 2026-12-08 |
| P7 | Due migrazioni; lettura a 3 livelli; colonne nuove scritte solo quando sono state rilevate | architect (QA-3) | 2026-12-08 |
| P8 | Nessuna libreria nuova; stampa solo CSS | architect | 2026-12-08 |
| P9 | Una tantum con `private.admin_*` idempotenti, senza grant e provate da pgTAP, più uno script generico nel feature folder | architect; PO-6 | 2026-12-08 |
| P10 | Sovrapposizioni controllate nell'app sul server, nessuna guardia nel database; Annulla verso un punto occupato rifiutato; ripristino con la posizione presa → "Da posizionare" | architect (QA-2) | 2026-12-08 |
| P11 | Nessun e2e del commit precedente; al suo posto il contratto `old-client` | architect (QA-4) | 2026-12-08 |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|
| 2026-12-08 | Prima stesura; niente collegamento automatico degli sposi, operazione una tantum | Sviluppatore: "non fare nulla in automatico … era una cosa oneshoot" | — |
| 2026-12-09 | Decisioni prese in F3 (S1-S4):<br>- la Sala richiede il livello `m2`, non `m1`, perché le serve il tavolo degli sposi (`RoomView.tsx:255`, `GuestsScreen.tsx:762`); la Guida lo documenta;<br>- `seat_spouse` per uno scambio tra tavoli diversi che coinvolge uno sposo;<br>- `skipped_spouses`/`left_spouses` sono le chiavi delle RPC di massa;<br>- `zeroRows` rilegge la riga per distinguere `forbidden` da `not_found`;<br>- `placeTables` riporta `partial`;<br>- l'avviso di D26 dopo una Modifica usa una finestra di 1,5 s;<br>- Aiuto su `?vista=sala` apre `sala-e-posti`;<br>- funzioni admin con `p_wedding` obbligatorio;<br>- flag degli sposi validi solo fuori da `anon`/`authenticated`;<br>- ADR-0005 accettato | code-1..4, security-1..2, design-1 | Gate B 2026-12-08 |
| 2026-12-08 | Review di S1: `40P01` possibile in casi rari a ordine incrociato, quindi un solo nuovo tentativo nelle server action (T7); in T5 i tavoli si bloccano prima, in ordine di id, e le RPC si provano con uno sposo nella selezione; in T4 i casi di SEC-5; 50 giri anche RPC contro UPDATE diretto e masse sovrapposte (T12); migrazioni senza `begin`/`commit` espliciti, `lock table` e riempimento in un blocco `do` con `lock_timeout`; T8, T10, T11 e T13 tolgono "I neonati non occupano posto" e le chiamate a `infantsText` | SEC-1, SEC-5, SEC-7, REV-2, REV-3, nit di REV | — |
| 2026-12-08 | Round F2: AC28/BR15/BR16 tracciate; P10 sovrapposizioni; lettura a 3 livelli e regola delle colonne nuove; proxy `sala`/`sposi` e contratto `old-client`; admin idempotenti con i casi di QA-6; churn assegnato a T6 con `SPOUSES`; contrasto dei token; test deterministico al posto di quello a tempo; axe nei 12 temi anche su pannello e Cambia posto; DES-25-33 e PO-2-6 nei task; T4-T17 rinumerati | QA-1-19, DES-25-33, PO-1-6 | — (Gate B) |

## Outcome
- **Consegnata in produzione il 2026-12-09:** PR #15, squash `b7a255f`. `migrate.yml` è verde: ha applicato `20261208100000_sala_posti.sql` e `20261208200000_sposi_testimoni.sql` in produzione. Vercel è READY (`dpl_ESFrN68wXkWuemZgVwP1mVPqjm7m`).
- **Controlli post-deploy:**
  - **72-73:** le pagine anonime `/`, `/invitati`, `/invitati?vista=sala` e `/guida/sala-e-posti` rimandano a `/accesso`; le intestazioni di sicurezza sono invariate.
  - **74:** nei log di produzione non ci sono errori né avvisi nei 30 minuti dopo il deploy.
  - **75:** 1 matrimonio, 1 tavolo degli sposi, nessuna persona seduta senza posto.
  - **76-81:** sono controlli dall'app con l'accesso della coppia, lasciati allo sviluppatore.
- **Una tantum T16:** eseguita in produzione con l'ok esplicito dello sviluppatore. Tutti i 7 controlli sono passati: 2 sposi A/B ai posti 1-2, risposte `yes`, nessun link, totale delle persone invariato. I due sposi sono usciti dal loro gruppo, come prevede `admin_mark_spouse`. I valori `previous` per l'annullamento sono salvati fuori dal repo.
- **CI:** verde al primo giro, con `e2e-full` e `e2e-mobile`.
- **Prove:** pgTAP 3319, integrazione 1260, e2e 554 più il blocco seriale di scala, Sala e2e 21/21. Review code-1..5, security-1..2, qa-1..2, design-1..2.
- **Follow-up:**
  - circa 45 file di test vecchi con i nomi veri della coppia (CHANGE successiva);
  - l'audit di `wedding_partners` con nomi ed email (SEC-11);
  - l'e2e "500 invitati" che risente del carico;
  - `brief.md` oltre la lunghezza obiettivo.
