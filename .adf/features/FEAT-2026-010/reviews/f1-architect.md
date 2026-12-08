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
