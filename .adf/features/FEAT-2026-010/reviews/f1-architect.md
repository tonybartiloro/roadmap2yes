# FEAT-2026-010 — F1 challenge: architect

Verdetto: fattibile senza dipendenze nuove né servizi; 3 blocking (concorrenza della posizione, compatibilità dello schema, spazio a 1024 px), 5 should, 4 note, 2 domande allo sviluppatore. Taglia: M al limite di L; si regge se si accetta ARC-3.

## Blocking

**ARC-1 (blocking) — AC9: ogni UPDATE alza `version`, anche lo spostamento.**
Evidenza: `private.bump_version()` alza sempre version e `updated_*` (`supabase/migrations/20261201100000_core.sql:60-71`), collegata a `guest_tables` (`20261202100000_guests.sql:179-180`). La modifica (`tables-data.ts:75-90`), l'eliminazione e il ripristino (`data.ts:504-505`, `520-521`) sono versionati. Uno spostamento quindi fa comparire il conflitto all'altro partner e **anche a chi ha appena spostato**: "Sposta" dal pannello, poi Modifica o Elimina con la versione vecchia.
Proposta: una funzione di trigger dedicata `private.guest_tables_bump_version()` che lascia `version` e `updated_*` invariati quando cambiano solo `pos_x`/`pos_y` (confronto `to_jsonb(new) - '{pos_x,pos_y}'` con old), più drop e create del solo trigger `guest_tables_bump_version`. Lo spostamento è un update diretto di `pos_x, pos_y` (grant già presenti, `guests.sql:251`) con filtro `deleted_at is null`, senza versione: vince l'ultimo per colonna, come `assignGuest` (`data.ts:467-480`). Con 0 righe si rilegge la riga: viva e visibile vuol dire RLS (`42501`), altrimenti "Questo tavolo non c'è più". La modifica non manda mai le coordinate, quindi nessun aggiornamento perso. Nessuna RPC. L'audit continua a registrare ogni spostamento (colonne strutturali). Alternative scartate: tabella separata delle posizioni (schema e RLS doppi, `pos_*` esiste già); una RPC che salta il bump con una variabile di sessione (fragile); una `pos_version` (stato in più senza nessun guadagno).

**ARC-2 (blocking) — Codice nuovo su schema vecchio: la colonna `orientation` blocca Invitati ed Esporta.**
Evidenza: `TABLE_COLUMNS` (`data.ts:173`) è letto da `loadGuests`, che serve anche l'esportazione (`export/data.ts:86-92`). `42703` (colonna assente) non è in `NOT_MIGRATED_CODES` (`data.ts:92`), quindi finché `migrate.yml` non ha finito la pagina Invitati va in errore e l'esportazione fallisce (R-05 "Compatibilità nei due sensi").
Proposta: fallback `TABLE_COLUMNS_LEGACY` con `orientation = 'horizontal'`, uguale a quello di R-04 (`data.ts:187-196`). Una scrittura di forma, orientamento o posizione sullo schema vecchio dà il messaggio generico, una finestra di minuti accettabile. Codice vecchio su schema nuovo: non legge né scrive `orientation` e `pos_*`, quindi non cambia nulla. Alternativa più economica: niente colonna nuova, il check di `shape` si allarga a `round | rect | rect_v`, senza grant, oracoli né fallback. Il modello però è meno chiaro e `orientation` va ricavata nell'esportazione. Raccomando la colonna con il fallback, che segue il precedente di R-04.

**ARC-3 (blocking) — AC6, AC14 e design 8-9: a 1024 px sala, "Da posizionare" e pannello affiancati non ci stanno.**
Evidenza: il layout toglie la barra `lg:pl-56` e il padding `md:px-8` dentro `max-w-[1120px]` (`src/app/(app)/layout.tsx:35-38`), quindi a 1024 px il contenuto è largo circa 736 px. Togliendo il pannello (circa 340 px) e la colonna "Da posizionare" restano circa 200-400 px per 30 colonne, cioè 7-13 px per casella. I tavoli piccoli scendono sotto i 24 px (WCAG 2.5.8) e i nomi non si leggono. Il pannello di oggi è un `Sheet` modale (`TableSheet.tsx:140`, `PanelContent` laterale da 768 px). La variante non modale è un componente nuovo, con gestione del focus e 2.4.11 da curare (DES-3).
Proposta, la più economica: il pannello resta il `Sheet` di oggi a tutte le larghezze. "Sposta" chiude il foglio e apre una **barra di spostamento** non modale agganciata sotto la sala (4 frecce da 44 px e "Fatto", focus sulla barra e poi di nuovo sul tavolo). È la stessa barra su telefono, tablet e computer, e rende D2 quasi gratuito. "Da posizionare" va sotto la sala fino a 1280 px. Se il pannello affiancato serve davvero, solo da 1280 px. Domanda D-1.

## Should

**ARC-4 (should) — Controlli nel database (AC10, BR1, BR3).**
I check sulle coordinate riguardano l'**ancora** (casella in alto a sinistra): `(pos_x is null) = (pos_y is null)`, intere (`pos_x = floor(pos_x)`), `0 <= pos_x < COLS`, `0 <= pos_y < ROWS`. L'ingombro dipende dalla tabella delle grandezze di `design.md`: non va duplicato in SQL. Le colonne restano `numeric` (cambiare tipo non è additivo). Lo stop al bordo (BR3, anche quando cresce la capienza) si calcola in fase di disegno come `min(pos, COLS - w)` e non scrive nulla. Il primo spostamento salva la posizione mostrata.
`orientation text not null default 'horizontal' check (in ('horizontal','vertical'))`, senza vincolo incrociato con `shape`: per il rotondo l'orientamento si ignora.
Le righe esistenti hanno tutte `pos_*` null (l'interfaccia di R-03 non le scrive, il seed nemmeno: `seeds/04_guests.sql:19`), quindi un check normale si convalida subito.
Il grant è per colonna: aggiungere `orientation` a insert e update (`guests.sql:250-251`) e agli oracoli `guests_model.test.sql:311-314` (allowlist dell'audit: strutturale) e `qa_catalog_matrix.test.sql:65-66`. COLS e ROWS stanno in una costante TS e nel check SQL: cambiare la sala vuol dire una migrazione, quindi la misura va fissata al Gate B.

**ARC-5 (should) — BR8 (80 tavoli) contro una griglia 30×20 con BR5 "non tocca".**
Con un ingombro minimo di 2×2 più 1 casella di distacco entrano circa 60 tavoli piccoli, molti meno se sono da 10 o rettangolari. "Posiziona tutti" con 80 tavoli lascerebbe metà dei tavoli in "Da posizionare".
Proposta: BR8 vale per la resa e le prestazioni (80 tavoli disegnati e trascinabili). Per lo spazio si fissa un obiettivo realistico, per esempio 40 rotondi da 10, e design sceglie griglia e gradini di conseguenza: una griglia più fitta, come 40×24, rende anche più fluido lo spostamento. Domanda D-2.

**ARC-6 (should) — Tastiera: salvataggi, annunci, focus.**
(a) Un salvataggio per ogni freccia contraddice il requisito "un solo salvataggio per spostamento". Si salva circa 700 ms dopo l'ultimo tasto o all'uscita del focus, con un solo Annulla per sequenza. Lo stesso vale per i pulsanti di direzione.
(b) Un'unica regione `aria-live="polite"` fuori dalla mappa, già presente nel DOM, con il testo sostituito a ogni passo.
(c) Con i lettori di schermo in modalità lettura le frecce non arrivano al tavolo: niente `role="application"`, chi usa un lettore di schermo sposta con "Sposta". QA non deve chiedere le frecce con NVDA o VoiceOver.
(d) L'ordine di tabulazione per posizione riordina il DOM mentre il tavolo si muove, e un nodo spostato perde il focus. L'ordine resta fermo durante la sequenza e si riordina dopo il salvataggio (in alternativa si ripristina il focus con un ref).

**ARC-7 (should) — AC1 `?vista=sala`: la scheda Tavoli non è nell'indirizzo.**
Evidenza: `const [tab, setTab] = useState(...)` (`GuestsScreen.tsx:191`, `503-508`). Al ricaricamento con `?vista=sala` si atterrerebbe su "Invitati".
Proposta: `vista=sala` implica la scheda Tavoli. Il cambio si fa con `history.pushState`/`replaceState` (Next sincronizza `useSearchParams` senza ricaricare dal server) invece di `router.push`, che rifarebbe `loadGuests`. Prima va verificato in `node_modules/next/dist/docs/` (AGENTS.md). La Sala va in componenti nuovi (`RoomView`, dominio puro `src/domain/guests/room.ts`): `GuestsScreen.tsx` ha già 905 righe e deve fare solo da scambio.

**ARC-8 (should) — Prestazioni e aggiornamento dopo lo spostamento.**
Durante il trascinamento si muove solo il nodo trascinato (`transform` via ref e `requestAnimationFrame`), mai lo stato React degli 80 tavoli. I conteggi esistono già (mappa `occupancies`, `TablesTab.tsx:21`); i nomi delle persone solo nel pannello e nella stampa. Con 40×50 = 2000 invitati il carico è quello di oggi.
`revalidatePath("/invitati")` resta per ogni salvataggio: senza, Indietro mostrerebbe dalla cache del router le posizioni vecchie. Il costo è una `loadGuests` per salvataggio, che con il debounce di ARC-6 è accettabile. Il client tiene le posizioni ottimistiche per tavolo finché lo snapshot aggiornato non le conferma, così il tavolo non torna indietro per una risposta arrivata fuori ordine.

## Note

**ARC-9 (note) — Nessuna libreria di trascinamento.** Pointer events con `setPointerCapture`, una soglia di circa 4 px per distinguere il clic, `touch-action: none` solo sui tavoli da 768 px, Esc che annulla. Posizioni in % della sala (con `aspect-ratio`), così stampa e larghezze scalano da sole. Zero kB in più, nessun costo.

**ARC-10 (note) — Stampa (AC12) solo con CSS.** `@page { size: A4 landscape }` iniettato solo quando la Sala è montata (non nel CSS globale), `print:hidden` su barra, comandi, toast e portali, variabili del tema chiaro forzate in stampa (bianco e nero), elenco tavoli e persone come sezione solo di stampa. Costo basso.

**ARC-11 (note) — Punti di contatto piccoli.** `tableFields` (`data.ts:369-371`, `tables-data.ts:68-72`) e `TABLE_FIELD_LABELS` ricevono forma e orientamento, per il dialogo tra due modifiche. La scorciatoia "nessuna modifica" (`TableSheet.tsx:114`) deve confrontare anche forma e orientamento. `addTable` (`tables-data.ts:58-61`) riceve forma, orientamento e posizione. L'esportazione aggiunge 4 campi a `ExportGuestTable` (`domain/export/types.ts:82-88`) e alla mappatura `export/data.ts:115-121`, dallo stesso snapshot e quindi coperta dal fallback di ARC-2; i CSV non toccano i tavoli. Novità non legge `guest_tables` (`home/data.ts:356`): BR7 è già rispettata.

**ARC-12 (note) — "Posiziona tutti".** Le posizioni si calcolano nel dominio puro e si salvano con N update diretti in un'unica server action, a concorrenza limitata (ultimo vince per tavolo; un fallimento parziale si riporta con un conteggio). Nessuna RPC: ogni posizione è indipendente e le sovrapposizioni sono ammesse (BR4).

## Questions for the developer

- **D-1 (question-for-developer, ARC-3):** a 1024 px pannello affiancato non modale (componente nuovo, sala molto stretta) **oppure** il foglio di oggi più una barra "Sposta" sotto la sala (proposta, più economica, uguale su telefono)? Affiancato, eventualmente, solo da 1280 px.
- **D-2 (question-for-developer, ARC-5):** quanti tavoli devono entrare **nella sala senza sovrapporsi**? Proposta: circa 40 rotondi da 10. Con 80 tavoli la Sala resta usabile, ma alcuni restano da posizionare o si sovrappongono.

---

# Secondo giro — 2026-12-08 (AC16-AC27, BR3, BR10-BR12, D22)

Verdetto: fattibile, ma è la parte rischiosa della feature. Tocca R-04/R-07 (link e presenze), R-08 (stima), Opzioni e ogni test che conta invitati o tavoli. 3 blocking, 8 should, 2 note, 2 domande. Una L in una PR sola non basta: vedi ARC-25.

## Blocking

**ARC-13 (blocking) — Codice vecchio su schema nuovo (finestra di deploy e rollback): gli sposi entrano nei link e rompono le azioni di massa.**
Evidenza: "Crea link per tutti" calcola i destinatari nel client e `rsvp_create_links` accetta ogni persona viva senza gruppo (`rsvp.sql:354-359`). Con il codice vecchio quindi gli sposi ricevono un link. Una guardia che rifiuta gli sposi farebbe fallire per intero `guests_bulk` (eliminazione e assegnazione, `guests.sql:325-388`), `rsvp_mark_presence` (`rsvp_couple.sql:214-272`) e `rsvp_restore_responses` appena la selezione contiene uno sposo.
Proposta: la regola sta nel database, dove vale anche per il codice vecchio. `create or replace` di quelle 4 RPC (stesse firme): gli sposi si saltano e si contano in `skipped`/`left`. `rsvp_cover` li esclude per difesa. Check `spouse is null or group_id is null`: uno sposo non entra in un gruppo, quindi mai in un link di gruppo né nella pagina pubblica. Le scritture singole del codice vecchio (elimina, sposta a un altro tavolo, "No") ricevono il rifiuto della guardia e mostrano il messaggio generico, come previsto dal NFR.

**ARC-14 (blocking) — Codice nuovo su schema vecchio: le colonne nuove bloccano Invitati, Presenze ed Esporta.**
Evidenza: `seat`, `witness`, `spouse`, `spouses`, `seat_witnesses` entrano in `GUEST_COLUMNS` e `TABLE_COLUMNS` (`data.ts:169-173`), letti da `loadGuests`, unica fonte di Invitati ed Esportazione (`invitati/page.tsx:49`, `export/data.ts:86`). L'errore `42703` non è "not migrated" (`data.ts:92`).
Proposta: due fallback `*_LEGACY` come per `rsvp_mode` (`data.ts:187-196`), con test in `data.fallback.test.ts`. Scegliere `shape` a tre valori (ARC-2) non evita più il fallback, perché le colonne nuove ci sono comunque. Va bene così.

**ARC-15 (blocking) — Gli sposi non hanno sempre un nome, e B può non esistere.**
Evidenza: `wedding_partners.first_name` può essere null (`core.sql:140`). `create_wedding` crea solo A, senza nome (`core.sql:569-573`); B è facoltativo (`upsert_partner_b`). `guests.first_name` invece è obbligatorio, 1-80 caratteri (`guests.sql:76-77`).
Proposta:
- una funzione DEFINER `private.ensure_wedding_spouses(wedding)`, idempotente: inserisce solo ciò che manca, con indici unici parziali `(wedding_id) where spouses` su `guest_tables` e `(wedding_id, spouse)` su `guests`. Crea il tavolo, i due sposi ai posti 1 e 2 e le loro risposte "yes"/`couple`;
- la funzione è chiamata dal riempimento iniziale per i matrimoni esistenti e da un trigger AFTER INSERT su `weddings` (copre `create_wedding` e il seed `01_core.sql:34`);
- un trigger su `wedding_partners` (insert/update dei nomi) copia nome e cognome nello sposo. Il nome di uno sposo non si modifica da Invitati: una guardia lo blocca, salvo un flag di sessione come `r2y.rsvp_restore` (`rsvp_couple.sql:234`);
- con il nome vuoto serve un nome provvisorio (testo per design, per esempio l'etichetta "Sposo"/"Sposa" oppure "Partner 2").

## Should

**ARC-16 (should) — "Sì" degli sposi come risposta salvata, non calcolata.**
Una riga `rsvp_responses` (`yes`, `couple`) per ciascuno sposo. La stima della location la conta già da sola (`location_costs.sql:335-344`), e così Presenze e l'esportazione. Una guardia su `rsvp_responses` impedisce di eliminare la riga o di metterla a `no`; le preferenze alimentari restano modificabili (AC17). Calcolare il "Sì" nell'app richiederebbe di toccare ogni conteggio, SQL compreso.

**ARC-17 (should) — Regressione: con due sposi la lista non è mai vuota.**
Evidenza:
- la stima usa la fascia di invitati solo se la lista è vuota (`domain/location-costs/people.ts:91-108`): con gli sposi la stima diventa "2 persone" invece di 50/80/120;
- in Opzioni la fascia sparisce appena `guestCount > 0` (`SettingsForm.tsx:128,228`, `settings/data.ts:104-108`);
- lo stato vuoto di Invitati non compare più (`GuestsScreen.tsx:694`).
Proposta: "lista vuota" = nessun invitato oltre agli sposi (`countGuests` con `spouse is null` e il fallback; i conteggi della stima tolgono i 2 sposi adulti). Va scritto in AC17.

**ARC-18 (should) — Il posto lo assegna un trigger, non ogni percorso.**
Evidenza: `table_id` si scrive in tanti punti: `assignGuest` (`data.ts:467-480`), `guests_bulk` (`guests.sql:388`), `create_guest_family`, `import_guests`, il ripristino e il codice vecchio.
Proposta: un trigger BEFORE `guests_a_seat`, il cui nome lo fa scattare prima di `guests_guard_refs` (precedente: `rsvp_responses_a_stamp`):
- quando cambia il tavolo o al ripristino: primo posto libero entro la capienza, altrimenti null (BR11); tavolo null → posto null;
- serve anche perché la FK fa `set null (table_id)` all'eliminazione definitiva di un tavolo (`guests.sql:102-103`) e non può azzerare `seat`. L'UPDATE a cascata passa dal trigger: va coperto con un pgTAP;
- blocca la riga del tavolo `FOR NO KEY UPDATE`. Il `FOR SHARE` di `guests_guard_refs` (`guests.sql:159`), se preso per primo, porterebbe a un deadlock da promozione del lock;
- vincoli: indice unico parziale `(table_id, seat) where deleted_at is null and seat is not null`, `seat >= 1`; "entro la capienza" e "posto solo con tavolo" nel trigger;
- un AFTER UPDATE OF capacity su `guest_tables` azzera i posti oltre la nuova capienza (AC25).
"In ordine di lista" (AC21): oggi `guests_bulk` aggiorna tutti in un solo UPDATE e l'ordine delle righe non è garantito, quindi va riscritto con un ciclo nell'ordine ricevuto.

**ARC-19 (should) — Scegliere e scambiare un posto (AC22, AC23, AC26).**
Una sola RPC `guests_set_seat(p_guest, p_table, p_seat, p_expected_occupant uuid|null)`:
- blocca i tavoli coinvolti in ordine di id;
- se il posto non è più com'era quando il partner l'ha visto, risponde `seat_taken` (P0001) → "Il posto 3 è appena stato occupato" (vince il primo);
- lo scambio si fa in tre istruzioni (null, poi B, poi A), perché un indice parziale non può essere `deferrable`;
- Annulla = la stessa RPC con lo stato di prima.
Anche `guests_bulk_undo` deve ripristinare `seat`: oggi ripristina solo `table_id` (`guests.sql:404-450`). Senza questo, l'Annulla di AC19 e AC22 non "rimette tutto com'era".

**ARC-20 (should) — Cambiare posto non deve alzare `version` dell'invitato.**
Stesso principio di ARC-1, esteso a `guests`: se cambia solo `seat` la versione resta. Altrimenti il riempimento iniziale, ogni scambio e ogni posto assegnato in automatico fanno comparire il dialogo di conflitto a chi sta modificando quella persona. Il cambio di tavolo continua ad alzarla, come oggi in R-03.

**ARC-21 (should) — BR3 contro BR9: "passa in Da posizionare" vuol dire riscrivere la posizione dopo una modifica.**
BR3 vuole togliere la posizione anche quando si siede una persona a un tavolo senza capienza o a quello degli sposi, che crescono con le persone. Servirebbe una scrittura di `pos_*` decisa su uno snapshot che può essere vecchio, in contraddizione con BR9.
Proposta: nessuno spostamento automatico. Un tavolo che esce dalla sala o ne tocca un altro si mostra con lo stesso avviso delle corse di AC11 ("Tavoli sovrapposti: spostane uno") e si disegna fermato al bordo. Un solo meccanismo, nessuna scrittura (con design).

**ARC-22 (should) — Riempimento iniziale e costo dei test.**
- I posti di chi è già seduto (solo le persone vive): `row_number()` per tavolo, in ordine di cognome, nome e id, fino alla capienza; gli altri restano "Senza posto". Ora che contano i neonati (AC24) qualche tavolo può finire oltre la capienza.
- La migrazione va solo in avanti. Annullarla a mano cancellerebbe sposi, risposte, posti e preferenze alimentari: è un punto critico per il Gate B.
- Il trigger su `weddings` aggiunge 2 invitati e 1 tavolo a ogni matrimonio del seed e dei test. pgTAP ed e2e che contano invitati o tavoli, o si aspettano liste vuote, cambiano in molti punti: va messo nel budget.

## Note

**ARC-23 (note) — AC27 contro la classificazione di oggi.** `table_id`, `group_id` e `category` sono già nell'audit come dati strutturali (`guests.sql:197-199`); `seat`, `witness` e `spouse` non sono dati personali. Proposta: anche loro strutturali, con l'allowlist aggiornata. Escluderli costringe a ricreare il trigger dell'audit e la riga UPDATE resterebbe comunque. Novità non legge `guests` (`home/data.ts:356`): non serve nulla.

**ARC-24 (note) — Posti dei tavoli senza capienza.** Quando una persona va via restano dei buchi (1, 2, 4). Proposta: si disegnano max(numero di posto, persone sedute) posti, i buchi sono "libero" e chi arriva prende il più basso. Va definito in `design.md`.

## Should — taglia

**ARC-25 (should) — Una L non basta in una PR sola.**
Stima: Sala circa M, posti circa M, sposi e testimoni circa M (soprattutto nel database e nella compatibilità). Insieme fanno L+.
Proposta: una feature, tre passi e tre PR in ordine, ognuna rilasciabile da sola: (1) Sala (tavoli, forma, spostamento, stampa senza nomi); (2) posti e neonati; (3) sposi, testimoni e tavolo degli sposi, con le RPC rifatte. Le guardie degli sposi e le esclusioni di ARC-13 vanno nella stessa migrazione che crea gli sposi.
Da tagliare per primi:
- AC22, il trascinamento delle persone tra i posti: AC23 fa le stesse cose a ogni larghezza;
- in AC19, la regola "chi viene segnato testimone dopo si siede lì".
Serve un ADR (L, righe create dal sistema e non eliminabili, posti assegnati dal database, versione per colonna).

## Questions for the developer (secondo giro)

- **D-3 (question-for-developer, ARC-15/ARC-22):** nel vostro matrimonio avete già aggiunto **voi due** come invitati? La migrazione crea comunque i due sposi, quindi i totali e la stima salirebbero di 2. Proposta: un avviso una tantum in Invitati, "Se avevi già aggiunto voi due, elimina quelle righe". Il riconoscimento automatico per nome è sconsigliato.
- **D-4 (question-for-developer, ARC-25):** va bene la feature in tre PR in sequenza, rilasciando la Sala per prima? E si può rimandare AC22, il trascinamento delle persone tra i posti (resta "Cambia posto")?
