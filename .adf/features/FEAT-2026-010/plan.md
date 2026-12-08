# FEAT-2026-010 — Sala: disposizione visuale dei tavoli: implementation plan

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (D1-D26; AC28/BR15 tolte dallo sviluppatore il 2026-12-08) | design.md (bozza F2; testi, stati e misure solo lì) | L | draft |

## Critical points
| Area | What changes | Cost / risk | Reversible? |
|---|---|---|---|
| Nuovi servizi e infrastruttura | Nessuno | — | — |
| Nuove dipendenze | Nessuna: niente libreria di trascinamento (pointer events), niente estensioni Postgres (accenti non servono più) | — | — |
| Modello dati e migrazioni | Due migrazioni additive. **M1** `20261208100000_sala_posti.sql`: `shape` a 3 valori, check sulle coordinate (griglia **48 × 30 fissata nel check**), `guests.seat` con indice unico, trigger dei posti, versione per colonna, posti assegnati a chi è già seduto (BR14). **M2** `20261208200000_sposi_testimoni.sql`: colonne sposi/testimoni, guardie, **tavolo degli sposi per ogni matrimonio esistente**, sposi creati solo per i matrimoni nuovi, 7 RPC esistenti rifatte con la stessa firma | Poche righe per matrimonio; l'audit registra un UPDATE per ogni persona seduta (una volta) | Codice: Instant Rollback. Schema: solo in avanti. Un rollback manuale perderebbe posti, posizioni e testimoni |
| Operazione una tantum (fuori dall'app) | Dopo `migrate`, **con l'OK esplicito dello sviluppatore in quel momento**, il coordinatore segna in produzione le due righe già esistenti della coppia come sposi, con lo script di T16 (parametri = id letti al momento, nessun nome nel repo) | Una riga sbagliata ha effetti visibili (gruppo, link, presenza) | Sì: `admin_unmark_spouse` con il JSON restituito |
| Sicurezza e dati personali | RLS di `guests` invariata (ADR-0001). Le regole degli sposi stanno nel database, quindi valgono anche per il codice vecchio. Nell'audit vanno posto, testimone, sposo e posizione (strutturali, AC27); nomi, note e preferenze no. Le funzioni admin non sono eseguibili da `anon`, `authenticated` o `service_role` | Allowlist pgTAP; matrice QA | Sì |
| Impatto sul resto | R-03: i **neonati occupano un posto** (conteggi dei tavoli e "posti" di Presenze). R-04/R-07: gli sposi sono esclusi da link, coda e "Segna presenza"; un eventuale link personale viene revocato. R-08: la stima conta gli sposi; "lista vuota" vuol dire senza sposi (BR13). Opzioni: fascia di invitati con la stessa regola. Esportazione: chiavi aggiunte (`schemaVersion` 1); CSV senza sposi | Molti test cambiano: il seed crea gli sposi per ogni matrimonio nuovo | Sì |
| Operazioni irreversibili | Il riempimento dei posti (M1) è irreversibile solo in senso stretto: si possono riassegnare a mano. Nessun dato cancellato | — | — |

## Current state
- **Tavoli.** `guest_tables`: `shape` round/rect, `pos_x`/`pos_y` numeric non usati, `version` alzata da **ogni** UPDATE (`guests.sql:54-71`, `core.sql:60-71`). Grant di colonna `:250-251`; audit senza `name` `:202-203`; allowlist `guests_model.test.sql:311-314`.
- **Persone al tavolo.** `table_id` si scrive con `assignGuest` (diretto, l'ultimo vince, `guests/data.ts:467-480`), `guests_bulk` (un solo UPDATE, `guests.sql:385-393`), `guests_bulk_undo` (solo `table_id`, `:404-458`), `create_guest_family`, il ripristino e il codice vecchio. `guests_guard_refs` blocca il tavolo con `FOR SHARE` (`:156-163`). FK `on delete set null (table_id)` (`:102-103`).
- **Conteggi.** `occupancy` esclude i neonati (`domain/guests/seating.ts:46-65,104`); Presenze `seats = yes - yesInfants` (`rsvp/summary.ts:111`). Stima: `location_estimate_counts` (`location_costs.sql:319-344`), fascia usata solo con la lista vuota (`domain/location-costs/people.ts:91-108`). Opzioni: fascia bloccata se `guestCount > 0` (`settings/data.ts:104-113`, `SettingsForm.tsx:128,228`).
- **RSVP.** Scritture solo da RPC DEFINER (ADR-0004). `rsvp_create_links` accetta ogni persona viva senza gruppo (`rsvp.sql:354-359`). `rsvp_cover` decide chi è coperto (`:213-238`). `rsvp_mark_presence` e `rsvp_restore_responses` sono di massa (`rsvp_couple.sql:214-283`). Il trigger di stampa mette `source = 'guest'` se `auth.uid()` è null, salvo con il flag `r2y.rsvp_restore` (ADR-0004 §3).
- **Matrimoni.** `create_wedding` inserisce `weddings` e il partner A senza nome (`core.sql:569-573`); B è facoltativo (`upsert_partner_b`); `wedding_partners.first_name` può essere null (`:140`).
- **Lettura.** `loadGuests` è l'unica fonte di Invitati, Presenze ed Esportazione (`guests/data.ts:169-244`, `export/data.ts:86`). Il ripiego per una colonna mancante esiste per `rsvp_mode` (`:187-196`); `42703` non è "not migrated" (`:92`).
- **UI.** Schede people/tables in `useState` (`GuestsScreen.tsx:191,503-508`). Il file è lungo 905 righe. `TableSheet` è modale (`TableSheet.tsx:140`); layout `lg:pl-56`, `max-w-[1120px]` (`layout.tsx:35-38`).

## Solution
Si usano le forme esistenti: scrittura diretta con grant di colonna e RLS, trigger per le regole tra righe, RPC solo dove serve atomicità su più righe, dominio puro in `src/domain/guests`, server action con zod e `revalidatePath`, compatibilità nei due sensi. ADR-0005 per righe di sistema, posti dal database e versione per colonna.

### M1 — Sala e posti (T2)
- **Tavoli:** `shape in ('round','rect','rect_v')` (drop e add del check); `(pos_x is null) = (pos_y is null)`, `pos_x = floor(pos_x) and pos_x between 0 and 47`, idem `pos_y` 0..29. Le righe di oggi hanno tutte null, quindi i check si convalidano subito.
- **Versione per colonna:** `private.bump_version_except()` lascia `version` e `updated_*` invariati quando cambiano solo le colonne in `TG_ARGV`. Sostituisce `guests_bump_version` (`'seat'`) e `guest_tables_bump_version` (`'pos_x','pos_y'`; M2 aggiunge `'seat_witnesses'`). Il nome resta lo stesso, quindi l'ordine dei trigger non cambia.
- **`guests.seat`** `integer` null, `between 1 and 999`; indice unico `(table_id, seat) where deleted_at is null and seat is not null`; `grant update (seat)`.
- **Trigger `guests_a_seat`** (BEFORE INSERT/UPDATE OF `table_id, seat, deleted_at`; DEFINER; scatta per primo, prima di `guests_guard_refs`):
  - `table_id` null → `seat` null. Copre anche la FK alla cancellazione definitiva: l'UPDATE a cascata passa dal trigger.
  - Tavolo nuovo, con `seat` non indicato → blocca il tavolo `FOR NO KEY UPDATE` e assegna il primo posto libero, cioè il numero più basso entro la capienza; se non c'è, null.
  - `seat` indicato → blocca, verifica `seat <= capacity` (`seat_out_of_range`); un posto già preso dà `23505`, che l'app mappa a `seat_taken`.
  - Ripristino → il suo posto se è libero, altrimenti il primo libero, altrimenti null (BR11).
  - Il soft delete tiene il posto, ma l'indice lo esclude.
  - Il blocco più forte arriva per primo: nessuna promozione `SHARE → UPDATE`, nessun `40P01`.
- **Trigger AFTER UPDATE OF capacity** su `guest_tables`: chi ha `seat > capacity` passa a `seat = null` ("Senza posto", AC25). È un cambio di solo `seat`, quindi non alza la versione.
- **RPC (INVOKER):**
  - `guests_set_seat(p_guest, p_table, p_seat, p_expected uuid|null) → {previous:[{id,table_id,seat}]}`: blocca i tavoli in ordine di id; se l'occupante attuale non è `p_expected` risponde `seat_taken`; lo scambio si fa in 3 istruzioni (null, B, A);
  - `guests_restore_seats(p_previous) → {restored}`: Annulla, vince l'ultimo; un posto occupato nel frattempo diventa il primo libero.
- **Riempimento iniziale (BR14):** persone vive con un tavolo, anche eliminato (AC10), con `row_number()` per tavolo in ordine `lower(last_name) nulls last, lower(first_name), id`; `seat = rn` se `rn <= capacity` o se la capienza è null. Si fa dopo la versione per colonna (nessun conflitto aperto) e prima dell'indice unico.

### M2 — Sposi e testimoni (T4)
- **Colonne:**
  - `guest_tables.spouses bool default false` (indice unico `(wedding_id) where spouses`, check `not spouses or capacity is null`), `seat_witnesses bool default false` (check `spouses or not seat_witnesses`; `grant update`);
  - `guests.spouse text check in ('A','B')` (indice unico `(wedding_id, spouse)`; **non** concesso agli utenti), `witness bool default false` (grant insert e update);
  - check `spouse is null or (category = 'adult' and group_id is null and not witness)`.
- **Guardie (P0001):**
  - `guest_tables_spouses_guard`: soft delete del tavolo degli sposi → `spouses_table_locked`; `spouses` immutabile (`guard_row('spouses')`);
  - `guests_spouse_guard`: su uno sposo cambiano `deleted_at`, `table_id`, nome o cognome, `spouse` → `spouse_locked`, salvo i flag di transazione `r2y.spouse_admin` (funzioni admin) e `r2y.spouse_sync` (nomi da Opzioni);
  - `rsvp_responses_spouse_guard`: risposta di uno sposo eliminata o diversa da `yes` → `spouse_presence_locked`. Le preferenze restano modificabili.
- **Posti:** `guests_a_seat` rifatta. Al tavolo degli sposi l'assegnazione automatica di chi non è sposo parte da 3; uno sposo prende il posto 1 (A) o 2 (B) se è libero.
- **Tavolo degli sposi:** `private.ensure_spouses_table(wedding)`, idempotente, crea "Tavolo degli sposi" (`rect`, senza capienza né posizione). La migrazione la esegue per **ogni matrimonio esistente**. **Nessuno sposo viene creato per i matrimoni esistenti** (indicazione dello sviluppatore).
- **Matrimoni nuovi:** trigger AFTER INSERT su `weddings` → `ensure_spouses_table` + `private.create_spouses(wedding)`. Crea i due sposi adulti con il nome provvisorio di `design.md`, lato = slot, al tavolo degli sposi ai posti 1-2, e la risposta `yes`/`couple` (flag `r2y.rsvp_restore` per l'origine, come ADR-0004).
- **Nomi:** trigger AFTER INSERT/UPDATE OF `first_name, last_name` su `wedding_partners`. Copia nello sposo dello stesso slot, se esiste, solo le parti non null (flag `r2y.spouse_sync`).
- **RPC rifatte, stessa firma** (vale anche per il codice vecchio):
  - `guests_bulk`: salta gli sposi in delete, assign_group e assign_table (nuova chiave `skipped`); assign_table aggiorna nell'ordine dell'array (gruppo in ordine di lista, AC21); `previous` porta anche `seat`;
  - `guests_bulk_undo`: rimette anche `seat`, se è libero;
  - `rsvp_create_links`: salta gli sposi;
  - `rsvp_mark_presence`: sposi in `skipped`;
  - `rsvp_restore_responses`: sposi in `left`;
  - `rsvp_cover`: esclude gli sposi;
  - `location_estimate_counts`: nuova chiave `spouses` (adulti sposi vivi).
- **RPC nuova** `set_seat_witnesses(p_table, p_on, p_move uuid[]) → {previous, previousOn}` (INVOKER). Accesa: siede `p_move` (la scelta "Sposta / Lascia" fatta nel client). Spenta: i testimoni seduti lì passano a `table_id = null`. Annulla con `guests_bulk_undo` più il flag di prima. Chi diventa testimone con la scelta accesa si siede lì: lo decide l'azione `updateGuest`, nello stesso UPDATE versionato.
- **Funzioni admin** (solo per T16, nessun `grant execute`; chiamabili solo dal proprietario del database): `private.admin_mark_spouse(p_guest, p_slot) → jsonb previous` e `private.admin_unmark_spouse(p_previous)`. Vedi Release plan.
- Funzioni guardia: `revoke execute` come `guests.sql:464-470`. Tipi rigenerati.

### Compatibilità nei due sensi
- **Codice nuovo, schema vecchio** (preview senza migrazione, minuti al merge):
  - `loadGuests` legge colonne piene; con `42703` ripiega su `*_LEGACY` (R-03: `seat`/`witness`/`spouse` null o false, `shape` com'è);
  - la stima senza chiave `spouses` vale 0; `countGuests` con `42703` riprova senza filtro;
  - scritture nuove (forma `rect_v`, posizione, posto) → messaggio "non ancora pronto"; Invitati, Presenze ed Esporta funzionano.
- **Codice vecchio, schema nuovo** (finestra di deploy e rollback):
  - le colonne nuove sono ignorate e il posto lo assegna il trigger;
  - link, presenze di massa ed eliminazioni di massa saltano gli sposi lato database;
  - un'azione singola su uno sposo (elimina, "No", altro tavolo) riceve il rifiuto e mostra il messaggio generico.

### Dominio puro (T3) — `src/domain/guests/`
- `room.ts`:
  - `ROOM = {cols: 48, rows: 30}` (stessi numeri del check, P2);
  - `footprint(shape, seatCount) → {w, h}` con i gradini di `design.md` (rettangolare 1,5 × lato; `rect_v` scambia w e h);
  - `drawnPosition` (fermato al bordo), `overlaps(a, b)` (= almeno una casella in comune);
  - `firstFree(tables, fp)` (BR5), `placeAll`, `touchingPairs` (AC11, D26), `canDrop`, `step(pos, dir, n)`.
- `seats.ts`:
  - `seatCount(table, seated)`: la capienza, altrimenti max(numero di posto usato, persone sedute); al tavolo degli sposi almeno 2;
  - `seatList`, `withoutSeat`, `capacityLoss(table, newCap, seated)` (AC25), `seatChoices` (libero, oppure "vi scambiate").
- `seating.ts`: i neonati contano (AC24); `infantsText` sparisce.
- `filters.ts`: filtro "Testimoni". `spouses.ts`: `isEmptyList(guests)` (BR13), `spouseOf`.

### App
- **Dati (T6), `src/features/guests/`:**
  - colonne e ripieghi; viste con `shape`, `posX/Y`, `spouses`, `seatWitnesses`, `seat`, `witness`, `spouse`;
  - `moveTable` (update diretto di `pos_*`, `deleted_at is null`; con 0 righe rilegge: `42501` oppure "non c'è più"); `placeTables` (N update a concorrenza limitata, conteggio degli esiti);
  - `addTable` con forma e posizione; `updateTable` con la forma (nel dialogo di conflitto);
  - ripristino di un tavolo: posizione azzerata se ora tocca un altro tavolo (AC10, letto sul server);
  - `setSeat`, `restoreSeats`, `setSeatWitnesses`; testimone in `updateGuest`;
  - codici → messaggi (`seat_taken`, `23505` sull'indice dei posti, `spouse_locked`, `spouses_table_locked`, `spouse_presence_locked`, `seat_out_of_range`).
  - Gli spostamenti chiamano `revalidatePath`: il client tiene la posizione ottimistica finché lo snapshot non la conferma.
- **Altri moduli (T7):**
  - esportazione JSON (AC14); CSV degli invitati senza sposi;
  - Presenze: `seats = yes`; sposi esclusi da link, coda e selezione (`rsvp/view.ts`);
  - stima e Opzioni con BR13.
- **Sala (T8):**
  - `?vista=sala` implica la scheda Tavoli, con `history.pushState` (verificare in `node_modules/next/dist/docs/`, AGENTS.md); `GuestsScreen` fa solo da scambio;
  - `RoomView` contiene `RoomMap` (posizioni in %, `aspect-ratio` 8:5), `MapTable` (bottone con tabindex mobile), `SeatMarks` (`aria-hidden`), `MoveBar`, `UnplacedList`, `RoomPrint` e una regione `aria-live`;
  - trascinamento con pointer events e `setPointerCapture`, soglia di 4 px, `transform` via ref e `requestAnimationFrame`; `@page A4 landscape` iniettato solo dalla Sala.
- **Pannello e posti (T9):** `TableSheet` (Forma; tavolo degli sposi senza capienza né Elimina; avviso di AC25; "Sposta"), `SeatList` (trascinamento nel pannello con maniglia), `ChangeSeatDialog`, `TableCard`/`TablesTab` (tavolo degli sposi in cima, forma).
- **Sposi e testimoni (T10):** `GuestSheet` (Testimone; limiti degli sposi con il motivo), `GuestRow` (segni), `FiltersSheet`, `WitnessesSwitch`; Presenze (righe degli sposi senza azioni di link).

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Posto calcolato nell'app a ogni percorso | Niente trigger | 6+ percorsi più il codice vecchio; corse tra partner | ARC-18: un solo punto, con lock |
| Sposi virtuali, ricavati da `wedding_partners` | Nessuna riga di sistema | Ogni conteggio, SQL compreso, dovrebbe sommarli; le preferenze alimentari non avrebbero una riga | ARC-16: righe vere contate da sole |
| Riconoscere gli sposi per nome (AC28) | Automatico | Rischio di doppioni o di collegamenti sbagliati; logica permanente per un caso solo | Sviluppatore 2026-12-08: operazione una tantum (T16) |
| Script SQL una tantum senza funzioni nel database | Nulla nello schema | Non provato da pgTAP; le guardie andrebbero aggirate a mano | P9: due funzioni private provate in CI |
| Tabella separata delle posizioni | `version` intatta | Schema e RLS doppi, `pos_*` esiste già | Versione per colonna (ADR-0005) |
| Indice unico `deferrable` per gli scambi | Scambio in 1 istruzione | Esclude gli eliminati solo con un indice parziale, che non può essere `deferrable` | 3 istruzioni nella RPC |
| Una migrazione sola | Tutto o niente | Un task enorme e niente parallelo | Due file; se M2 fallisce, M1 basta da sola e il ripiego copre |

## Impacts
- **Migrazioni:** due, ciascuna in transazione, solo in avanti. M2 dipende da M1.
- **Contratti:**
  - tipi rigenerati; oracoli `guests_model` (allowlist), `qa_catalog_matrix` (grant), `core_schema`, `qa_cross_wedding`, `tests/acceptance/support/matrix.ts`;
  - codici nuovi elencati sopra; chiavi JSON aggiunte; nuova chiave `skipped` in `guests_bulk` e `spouses` nei conteggi della stima (il codice vecchio le ignora).
- **Prestazioni:**
  - letture invariate (stesso `loadGuests`);
  - il trigger dei posti fa una query sul tavolo per riga: in una massa da 1.000 sono 1.000 query brevi sotto un solo lock per tavolo;
  - la mappa disegna 80 bottoni e ~800 segni; durante il trascinamento si muove un solo nodo.
- **Configurazione:** nessuna variabile né flag.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Deadlock tra posto e guardia dei riferimenti | M | H | `guests_a_seat` scatta per prima e prende il lock più forte; acceptance concorrente con 10 giri, mai `40P01` |
| Codice vecchio che crea link agli sposi o fallisce in massa | M | H | Regole nelle RPC (M2); e2e `degraded` e prove sulle RPC con le chiamate di R-04/R-07 |
| Lo script una tantum segna la riga sbagliata | L | M | Ricerca solo per id confermati dallo sviluppatore, in una transazione, verifica prima del commit, `admin_unmark_spouse` |
| Molti test rotti dal seed con gli sposi | H | M | Budget in T11; un matrimonio di test "esistente" senza sposi (creato con il flag admin) |
| Griglia da cambiare dopo il rilascio | L | M | 48 × 30 fissata al Gate B; poi serve una migrazione nuova |
| `plan` e PR troppo grandi per una review | M | M | 6 step con review ciascuno; primo taglio: la regola automatica di AC19 |
| Trascinamento poco fluido con 80 tavoli | L | M | `transform` fuori da React; prova con 80 tavoli in e2e (CPU rallentata 4x) |

## Steps
| Step | Tasks | What the developer can see or check at the end |
|---|---|---|
| S1 | T1, T2, T3 | Design finale; M1 con pgTAP verdi (check, trigger dei posti, scambi, versione per colonna, riempimento); dominio della sala e dei posti provato ai limiti |
| S2 | T4, T5 | M2 con pgTAP verdi (guardie, tavolo degli sposi, matrimonio nuovo con sposi, RPC rifatte, funzioni admin); matrice di sicurezza e oracoli; tipi |
| S3 | T6, T7 | Dati e azioni con integrazione (spostamento senza conflitto, posto conteso, testimoni, ripieghi); JSON, CSV, Presenze, stima, Opzioni |
| S4 | T8, T9, T10 | In locale: Sala a 320/768/1280, trascinamento, tastiera, Sposta, posti, Cambia posto, tavolo degli sposi, testimoni, stampa |
| S5 | T11, T12, T13 | e2e-full verdi, accettazione concorrente, axe nei 12 temi; Guida e documenti; checklist di rilascio |
| S6 | T14, T15, T16 | ADR accettato; script una tantum provato in locale (segna, verifica, annulla) |

## Tasks
| # | Task | Owner | Files (owned) | Depends on | AC |
|---|---|---|---|---|---|
| T1 | Design finale: griglia 48 × 30, gradini, nome provvisorio degli sposi, testi dei codici nuovi, stati senza sposi (posti 1-2 liberi al tavolo degli sposi) | designer | `.adf/features/FEAT-2026-010/design.md` | — | AC1-AC27 |
| T2 | M1 più pgTAP `sala_posti.test.sql` (check, trigger dei posti con ripristino e FK, capienza, scambio, `seat_taken`, versione per colonna, riempimento BR14) | developer | `supabase/migrations/20261208100000_sala_posti.sql`, `supabase/tests/sala_posti.test.sql` | — | AC10-AC12, AC21, AC25, AC26, BR1, BR9, BR11, BR14 |
| T3 | Dominio puro con test unit | developer | `src/domain/guests/{room,seats,spouses,seating,filters,index}.ts`, `src/domain/guests/{room,seats}.test.ts`, `seating.test.ts` | — | AC2-AC6, AC9, AC11, AC20, AC24, AC25, BR3-BR5, BR13 |
| T4 | M2 più pgTAP `sposi.test.sql` (guardie, tavolo degli sposi per gli esistenti e nessuno sposo, matrimonio nuovo, sincronizzazione dei nomi, posti 1-2 riservati, RPC rifatte con sposi saltati, `set_seat_witnesses`, admin mark/unmark e round trip) | developer | `supabase/migrations/20261208200000_sposi_testimoni.sql`, `supabase/tests/sposi.test.sql` | T2 | AC14, AC16-AC19, AC26, AC27 |
| T5 | Matrice di sicurezza (sola lettura, altro matrimonio, `anon`, colonne non concesse, funzioni admin non eseguibili); oracoli; tipi rigenerati | qa-engineer | `supabase/tests/{qa_sala_sposi_security,guests_model,qa_catalog_matrix,core_schema,qa_cross_wedding}.test.sql`, `tests/acceptance/support/matrix.ts`, `src/lib/supabase/database.types.ts` | T4 | AC12, AC26, AC27 |
| T6 | Dati e azioni di Invitati più integrazione | developer | `src/features/guests/{data,tables-data,tables-actions,seats-data,seats-actions,actions,schemas,field-labels,data.fallback.test}.ts`, `tests/integration/{guests.tables,guests.seats,guests.actions}.test.ts` | T3, T5 | AC4-AC11, AC17-AC19, AC21-AC26, BR9 |
| T7 | Esportazione, CSV, Presenze, stima, Opzioni più test | developer | `src/domain/export/{types,build,export.test}.ts`, `src/features/export/data.ts`, `src/domain/guests/csv-export{,.test}.ts`, `src/features/rsvp/{summary,view}{,.test}.ts`, `src/domain/location-costs/people.ts`, `src/features/location-costs/reads.ts`, `src/features/settings/data.ts`, `tests/integration/{export.data,location-costs.data,settings.data}.test.ts` | T3, T5 | AC14, AC17, AC24, BR13 |
| T8 | Sala: vista, mappa, trascinamento, tastiera, MoveBar, Da posizionare, avviso dei tavoli che si toccano, stampa; `GuestsScreen` (scambio, URL, stato vuoto BR13, monta il banner di T10 se serve) | developer | `src/features/guests/{GuestsScreen,RoomView,RoomMap,MapTable,SeatMarks,MoveBar,UnplacedList,RoomPrint,use-room-move}.tsx`, `src/features/guests/room.test.tsx` | T6 | AC1-AC8, AC11, AC13, AC15 |
| T9 | Pannello del tavolo, posti, Cambia posto, trascinamento nel pannello, Elenco | developer | `src/features/guests/{TableSheet,SeatList,ChangeSeatDialog,TableCard,TablesTab,TableAddPeople}.tsx`, `src/features/guests/seats.test.tsx` | T6 | AC7, AC9, AC10, AC16, AC20-AC23, AC25 |
| T10 | Testimoni e sposi nella UI; Presenze per gli sposi | developer | `src/features/guests/{GuestSheet,GuestRow,FiltersSheet,WitnessesSwitch}.tsx`, `src/features/rsvp/{PresenceCard,CreateAllDialog,QueueSheet,MarkPresenceDialog}.tsx`, `src/features/guests/spouses.test.tsx` | T6, T7 | AC17-AC19 |
| T11 | e2e, accettazione HTTP, seed finto (matrimonio senza sposi), proxy dello schema vecchio | qa-engineer | `e2e/invitati.sala.{desktop,mobile}.spec.ts` (nuovi), `e2e/{invitati.tavoli.mobile,invitati.desktop,invitati.mobile,rsvp.tools,rsvp.couple,location-costs,export,degraded,a11y,themes}.spec.ts`, `e2e/support/*`, `tests/acceptance/seats.concurrency.test.ts` (nuovo), `supabase/seeds/*` | T8, T9, T10 | tutti, NFR |
| T12 | Guida e documenti tecnici | technical-writer | `docs/functional/{sala-e-posti (nuova),invitati,conferme-di-presenza,scelte,esportazione,opzioni,README}.md`, `docs/technical/{modello-dati,sicurezza,architettura,sviluppo-locale-e-test}.md` | T8-T10 | tutti |
| T13 | Checklist "Rilascio R-06", compresi l'operazione una tantum e il rollback | release-manager | `docs/technical/ambienti-e-rilascio.md` | T4 | NFR |
| T14 | ADR-0005 da `proposed` ad `accepted` dopo il Gate B; correzioni dalla review | architect | `docs/adr/0005-righe-di-sistema-posti-e-versione-per-colonna.md` | T4 | — |
| T15 | Review dello script una tantum (sicurezza e reversibilità) | reviewer | — (commenti nel `log.md`) | T16 | — |
| T16 | Script una tantum, fuori dalle migrazioni e senza nomi né id reali: lookup, segna, verifica, annulla; prova in locale sul seed | developer | `.adf/features/FEAT-2026-010/oneoff/sposi.sql` | T4 | — |

In parallelo (al massimo 3, file separati):
- S1: T2, T3, T1.
- S2: prima T4, poi T5.
- S3: T6 e T7.
- S4: T8, T9 e T10. `TableSheet` monta `WitnessesSwitch` di T10, quindi T9 lo integra per ultimo.
- S5: T11, T12, T13.
- S6: T16, poi T15; T14 quando vuole.

## Test plan
Ogni test nomina l'AC o la BR che prova (`it('AC21: …')`, descrizione pgTAP `AC26: …`). Il qa-engineer verifica la copertura con un `grep` dei prefissi prima di chiudere S5.

| Level | What | Cases (incl. edge cases) | AC covered | Owner |
|---|---|---|---|---|
| Unit | `room`, `seats`, `seating`, `spouses` | Gradini ai confini (4/5/8/9/12/13/20/21 posti); `rect_v`; fermato al bordo; caselle in comune contro tavoli adiacenti; primo spazio libero con 40 rotondi da 10 (sala piena al 41°); `touchingPairs`; frecce ai bordi e Maiusc; `seatCount` senza capienza con buchi e al tavolo degli sposi senza sposi (2 liberi); `capacityLoss`; neonati; BR13 con 0, 1 e 2 sposi | AC2-AC6, AC9, AC11, AC20, AC24, AC25, BR3-BR5, BR13 | developer |
| Unit (componenti) | Mappa, pannello, Cambia posto, testimoni, sposi | Tastiera (Tab unico, frecce, Spazio, Esc, punto occupato); regione `aria-live` unica; MoveBar e focus; clic contro trascinamento (soglia); sola lettura senza comandi e con le frasi del perché; tavolo degli sposi senza Elimina né capienza; avviso di capienza; scambio nel pannello e annuncio | AC1-AC9, AC12, AC16-AC23, AC25 | developer |
| pgTAP | M1, M2 (T2, T4) | Check coordinate (una sola, decimale, -1, 48, 30); forme; posto unico, oltre la capienza, senza tavolo; FK hard delete con persone sedute; ripristino con posto preso; capienza abbassata; versione non alzata da `pos_*`/`seat`/`seat_witnesses` e alzata dagli altri; riempimento (ordine, oltre la capienza, eliminati); tavolo degli sposi per gli esistenti, nessuno sposo; matrimonio nuovo con 2 sposi, posti 1-2, risposta `couple`; nomi da Opzioni (parte null tenuta); guardie degli sposi e della presenza; RPC rifatte con selezioni che contengono sposi; admin mark/unmark (gruppo, link revocato e ripristinato, risposta assente/`no`/`yes` con preferenze tenute, posto preso) | AC10-AC12, AC16-AC19, AC21, AC25-AC27, BR9, BR11, BR14 | developer |
| pgTAP (sicurezza) | T5 | Sola lettura, altro matrimonio, `anon`; colonne `spouse`/`spouses` non scrivibili; funzioni admin non eseguibili da nessun ruolo dell'app; audit con sentinella (nessun nome, nota o preferenza) | AC12, AC26, AC27 | qa-engineer |
| Integration | Dati, azioni, moduli | Spostamento contro modifica in due sessioni: nessun conflitto (BR9); modifica contro modifica: conflitto; "non c'è più"; posto conteso → `seat_taken`; Annulla dello scambio dopo un terzo cambio; testimoni accesi e spenti con Annulla; ripieghi `42703` (Invitati, Esporta, stima, Opzioni); JSON con chiavi esatte; CSV senza sposi; Presenze `seats` con neonati | AC4-AC11, AC14, AC17-AC19, AC21-AC26, BR13 | developer |
| Acceptance (HTTP) | Concorrenza | 10 giri: due partner sullo stesso posto (esattamente un successo e un `seat_taken`); 20 inserimenti paralleli allo stesso tavolo (posti unici, mai `23505` né `40P01` all'utente); massa contro posto singolo | AC21, AC26 | qa-engineer |
| E2E | `invitati.sala.*` e suite toccate | Desktop: crea dalla Sala → trascina su occupato e su libero → tastiera → Annulla → elimina e ripristina → stampa (`media print`). Mobile 320 e 360: Sala intera senza scorrimento orizzontale, bersagli ≥ 24 px, Sposta, Cambia posto. Posti: siedi, scambia, abbassa la capienza. Testimoni al tavolo degli sposi. Matrimonio senza sposi (posti 1-2 liberi, conteggi invariati) e matrimonio nuovo con sposi (conteggi, stima, Presenze senza link). Sola lettura. Schema vecchio (`degraded`). axe nei 12 temi solo sulla Sala con dati, pannello e Cambia posto in 2 temi. 80 tavoli con CPU 4x: nessun task lungo oltre 50 ms durante il trascinamento | tutti | qa-engineer |

Niente screenshot di riferimento né attese di 8 s: il timer è finto nei componenti. La PR porta `e2e-full`.

## Documentation plan
| Type | Destination | What changes |
|---|---|---|
| Functional (Guida) | `docs/functional/sala-e-posti.md` (nuova) e riga in `README.md`; Aiuto della Sala → `/guida/sala-e-posti` | Sala, spostare (trascinamento, tastiera, Sposta), Da posizionare, tavoli che si toccano, posti e Cambia posto, tavolo degli sposi, testimoni, stampa, sola lettura |
| Functional | `invitati.md` | Tavoli (forma, neonati che occupano posto, posti), sposi (limiti, segno), testimoni e filtro |
| Functional | `conferme-di-presenza.md`, `scelte.md`, `opzioni.md`, `esportazione.md` | Sposi senza link e "Sì" fisso, "posti" con neonati; sposi nella stima e lista vuota (BR13); fascia di invitati; chiavi nuove, CSV senza sposi |
| Technical | `modello-dati.md`, `sicurezza.md`, `architettura.md`, `sviluppo-locale-e-test.md` | Colonne, check, trigger dei posti, guardie e codici; righe di sistema e funzioni admin; moduli della Sala; seed con sposi e matrimonio "esistente" |
| Release | `ambienti-e-rilascio.md` | Checklist "Rilascio R-06" (T13) |
| ADR | `docs/adr/0005-righe-di-sistema-posti-e-versione-per-colonna.md` | Serve: L e tre precedenti (righe di sistema non eliminabili, posti assegnati dal database, versione per colonna) |

## Release plan
- **Percorso:** una PR (CI, `db`, preview, `e2e-mobile`, etichetta `e2e-full` verde) → Gate C → merge squash su `main` = produzione (`merge_deploys_production: true`). La preview non ha le migrazioni: prova il ripiego dello schema vecchio.
- **Al merge:** Vercel e `migrate.yml` partono insieme e chiunque dei due può finire per primo; la compatibilità copre la finestra. M1 e M2 si applicano in ordine, ognuna in transazione. Se M2 fallisce, M1 resta e l'app funziona senza sposi né testimoni; si corregge con una migrazione nuova.
- **Operazione una tantum (T16), solo produzione, dopo `migrate` verde:**
  1. Il coordinatore chiede allo sviluppatore l'OK esplicito **in quel momento**. Senza OK non si fa nulla: l'app funziona anche senza sposi.
  2. **Lookup** (solo lettura): id del matrimonio, slot A/B con i nomi di Opzioni, persone vive con id, nome, gruppo, tavolo, link e risposta. Lo sviluppatore conferma i due id e lo slot di ciascuno.
  3. **Segna**, in una transazione: `select private.admin_mark_spouse(:guest_a, 'A'), private.admin_mark_spouse(:guest_b, 'B');`. La funzione:
     - imposta `spouse`, adulto, senza gruppo, `witness` false, lato vuoto → lo slot;
     - siede la persona al tavolo degli sposi, posto 1/2 se è libero;
     - revoca il link personale attivo;
     - mette la risposta a `yes`/`couple` (le preferenze di un "Sì" restano);
     - restituisce `previous`: solo id e valori strutturali, nessun nome né preferenza.
  4. **Verifica** prima del `commit`: 2 sposi, tutti e due al tavolo degli sposi ai posti 1-2, risposte `yes`, nessun link attivo per loro, totale delle persone vive invariato. Altrimenti `rollback`.
  5. `previous` resta nella sessione del coordinatore e in un file locale **fuori dal repo**.
  6. **Annulla:** `select private.admin_unmark_spouse(:previous);` ripristina gruppo, categoria, lato, tavolo, posto, risposta e link, se è ancora possibile.
  - Staging: non serve, ha solo dati finti. La prova generale è in locale sul seed (T16).
- **Feature flag:** nessuno.
- **Rollback:** Instant Rollback di Vercel per il codice. Il codice vecchio sullo schema nuovo è sicuro (regole nel database). Lo schema va solo in avanti.
- **Controlli dopo il deploy:**
  - release-manager: `migrate` verde, Vercel READY, nessun errore nei log su Invitati, Presenze, Esporta, Scelte;
  - sviluppatore, dopo l'operazione una tantum: Tavoli → Sala con "Metti il Tavolo degli sposi per cominciare"; voi due con il segno "Sposi" ai posti 1-2; totali di Invitati e stima della location invariati (le righe c'erano già); Presenze senza link per voi due; ogni tavolo con i posti numerati; i "posti" di Presenze ora contano i neonati.

## Decisions
| # | Decision | By | Date |
|---|---|---|---|
| P1 | Posizione e posto non alzano `version` (`bump_version_except`); l'ultimo vince (BR9) | architect | 2026-12-08 |
| P2 | **Griglia 48 × 30 nel check del database**; "toccarsi" = avere almeno una casella in comune, quindi due tavoli adiacenti vanno bene. Ci stanno 40 rotondi da 10 (8 × 5 di lato 6). **Al Gate B** | architect, designer | 2026-12-08 |
| P3 | Posti assegnati dal trigger `guests_a_seat` con lock del tavolo; scambi e Annulla da RPC INVOKER | architect | 2026-12-08 |
| P4 | Regole degli sposi nel database (guardie e RPC rifatte con la stessa firma), così valgono per il codice vecchio | architect | 2026-12-08 |
| P5 | Sposi come righe vere, con la risposta `yes` salvata (ARC-16) | architect | 2026-12-08 |
| P6 | Matrimoni esistenti: solo il tavolo degli sposi, nessuno sposo; i posti 1-2 restano liberi per gli sposi | sviluppatore (via coordinatore) | 2026-12-08 |
| P7 | Due migrazioni; ripieghi `*_LEGACY` per lo schema vecchio | architect | 2026-12-08 |
| P8 | Nessuna libreria nuova (pointer events); stampa solo CSS | architect | 2026-12-08 |
| P9 | Operazione una tantum con funzioni `private.admin_*` (nessun grant, provate da pgTAP) più uno script senza nomi né id, eseguito dal coordinatore con l'OK dello sviluppatore. **Al Gate B** (alternativa: script SQL puro) | architect | 2026-12-08 |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|
| 2026-12-08 | Prima stesura; AC28/BR15 sostituite dall'operazione una tantum | Sviluppatore: "non fare nulla in automatico … era una cosa oneshoot" | — (Gate B) |

## Outcome
