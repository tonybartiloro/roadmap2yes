# FEAT-2026-005 — F1 round 1: obiezioni dell'architetto

Riassunto: 2 blocking, 8 should, 5 note. Fattibile con lo stack attuale, nessun servizio o dipendenza nuova. Una sola migrazione additiva. La taglia L è giusta per l'insieme; propongo di consegnarlo in due PR (ARC-11).

## Blocking

**ARC-1 (blocking) — La coppia scrive le risposte tramite RPC, non tramite RLS: AC15 va riscritto.**
Evidenza: `20261203100000_rsvp.sql:11-12` ("`authenticated` può solo fare SELECT; ogni scrittura passa da RPC SECURITY DEFINER"), `:171-178` (solo policy e grant di select). Il trigger imposta `source` da `auth.uid()` (`:122`, `:130`): una RPC DEFINER chiamata dal partner produce già `couple`.
Proposta: niente grant né policy di scrittura per `authenticated`. Tre RPC DEFINER con `guests/write`, matrimonio del chiamante, persona viva (`guest_deleted` altrimenti), errori P0001/42501 come oggi:
- `rsvp_set_response(guest, status|null, diet, note, expected)`: AC4 e AC5; `null` = "In attesa", cioè cancellazione della riga;
- `rsvp_mark_presence(ids[≤1000], 'yes'|'no')`: AC7; restituisce `previous` e `after`;
- `rsvp_restore_responses(items[≤1000])`: Annulla di AC6 e AC7 (vedi ARC-2).

Nuovo testo di AC15: "le scrivono solo le funzioni della coppia con `guests/write` del proprio matrimonio; nessun permesso di scrittura diretto sulle tabelle (pgTAP)". La parte "l'esportazione JSON include l'origine" esiste già (`src/features/export/data.ts:139,157`): resta da aggiungere la scadenza.

**ARC-2 (blocking) — L'Annulla che ripristina "origine e data" (AC6, AC7, DES-7) oggi è impossibile e richiede una decisione sulla fiducia.**
Evidenza: `rsvp_responses_stamp` (`rsvp.sql:121-134`):
- l'INSERT impone sempre `answered_at = now()` e `source` dal chiamante;
- l'UPDATE impone `source = couple`.

Quindi non si può riportare una riga a "dall'invitato, il 12 marzo", né ricrearla dopo "In attesa". In più lo stato precedente viaggia nel client, come in `guests_bulk_undo` (`20261202100000_guests.sql:399-458`). Il precedente REV-7/103 (`rsvp.sql:515-520`) dice però di non fidarsi dell'attribuzione che arriva dal client.

Proposta (opzione A, consigliata):
- `create or replace` del trigger: accetta `source` e `answered_at` espliciti solo con un flag locale alla transazione (`set_config('r2y.rsvp_restore','on',true)`), impostato soltanto da `rsvp_restore_responses`;
- la RPC valida `source ∈ {guest,couple}` e `answered_at ≤ now()`;
- ripristina solo le righe il cui gettone (ARC-3) è ancora quello lasciato dall'azione (BR7).

Il rischio residuo è che un partner falsifichi "dall'invitato" nel proprio matrimonio, accettabile con partner alla pari. Va scritto come eccezione motivata a REV-7.

Opzione B, più economica: l'Annulla ripristina risposta e preferenze, ma l'origine diventa "da voi, adesso". In questo caso AC6, AC7 e DES-7 cambiano, e l'avviso di AC14 conta male: chi è stato ripristinato risulta aver risposto dopo la data. `question-for-developer` QD-2.

## Should

**ARC-3 (should) — Il gettone di concorrenza per AC5 e BR7 deve essere `updated_at`, non `version`.**
Evidenza: "In attesa" cancella la riga (P1, `rsvp.sql:85`). Al reinserimento `version` riparte da 1, quindi può tornare uguale a prima (problema ABA) e il conflitto non viene visto. `updated_at` cambia invece a ogni scrittura reale, anche dopo un ripristino (`core.sql:66-67`), e la riscrittura identica viene saltata (`rsvp.sql:126-129`).
Proposta: `expected = updated_at` letto, oppure `null` = "nessuna riga". `loadRsvp` legge anche `source, updated_at` (`src/features/rsvp/data.ts:78`); oggi il foglio scrive fisso "dall'invitato" (`GuestSheet.tsx:84-85`). In caso di conflitto la RPC restituisce la riga salvata per il dialogo esistente.

**ARC-4 (should) — Dove salvare la scadenza: nuova tabella `rsvp_settings`, non `weddings`.**
Evidenza: `weddings_update` richiede `wedding/write` (`core.sql:476-478`), mentre il brief vuole `guests/write`. Inoltre la regola "da oggi in poi" va controllata con l'orologio iniettabile, cosa che RLS e CHECK non possono fare.
Proposta:
- tabella `rsvp_settings(wedding_id PK, responses_until date, date_notice_dismissed_for timestamptz, version, colonne di audit)`, con RLS di lettura `guests/read`;
- scrittura solo tramite `rsvp_set_deadline(date|null, expected_version, p_now)` e `rsvp_dismiss_date_notice(chosen_at)`;
- la riga si crea al primo salvataggio;
- `rsvp_status` aggiunge le chiavi `responses_until`, `date_chosen_at` e `date_notice_dismissed_for` (additivo: il codice vecchio le ignora).

La scadenza non è un dato personale: si registra in audit come ogni dato di dominio (ADR-0002). AC15 deve escludere dall'audit solo risposte e preferenze, come fa già (`rsvp.sql:147-148`; Novità legge solo `tasks`, `budget_versions` e `payments`, `src/features/home/data.ts:356`).

**ARC-5 (should) — Funzioni pubbliche: una chiave sola, ma con dentro anche lo stato "chiuso"; `rsvp_submit` deve restituire il caso "chiuso".**
Evidenza: `rsvp_page` (`20261203200000_rsvp_public.sql:244-256`); `pickPage` ricostruisce solo le chiavi note (`public-rpc.ts:100-115`, REV-117), quindi una chiave nuova non arriva alla pagina se non la si aggiunge anche lì; `SubmitResult` (`public-rpc.ts:52-57`).
Proposta:
- la chiave `deadline` vale `{on, closed}` oppure `null`; `closed` si calcola in SQL con la stessa forma di `rsvp_is_expired` (`rsvp.sql:205`), così la regola sta in un posto solo e AC10 resta "una chiave";
- `rsvp_submit` controlla la chiusura dopo la risoluzione del link e prima di limitatore e scritture, nella stessa transazione, e restituisce `{ok:false, closed:true, people}`, così AC11 mostra le risposte salvate;
- pgTAP sugli insiemi di chiavi di page e submit; round di sicurezza in F3.

**ARC-6 (should) — Contraddizione tra AC11 e Q2 sul "chiudere subito".**
Evidenza: la scadenza vale fino alle 23:59 del giorno scelto (AC9); Q2 accetta date "da oggi in poi"; AC11 dice "spostata a oggi o prima → le risposte si chiudono subito". Scegliere oggi non chiude subito, e "prima di oggi" Q2 non lo permette.
Proposta:
- il server rifiuta le date precedenti a oggi (Europe/Rome, con `p_now`);
- AC11 diventa "spostata a oggi: 'Le risposte si chiudono stasera alle 23:59'";
- se la scadenza cade dopo quella dei link, si mostra la prima delle due (BR6).

**ARC-7 (should) — AC14 si può calcolare con i dati esistenti; servono due precisazioni.**
Evidenza:
- `decisions.chosen_at` viene impostato a ogni scelta (`20261201200000_decisions_timeline.sql:44,899`) e azzerato alla riapertura (`:960`);
- una data già presa non si modifica senza riaprirla (`:633-639`), quindi `chosen_at` è un riferimento affidabile;
- le risposte hanno `answered_at`.

Proposta:
- il conteggio si fa nel client, su persone vive con `answered_at < date_chosen_at`;
- "Ho capito" salva il `chosen_at` del momento (ARC-4); l'avviso ricompare quando `chosen_at` è diverso.

Precisazioni da scrivere nel brief:
- riscegliere la stessa data dopo una riapertura segnala di nuovo tutti;
- chi reinvia la stessa risposta dopo la data resta contato, perché la riscrittura identica non aggiorna `answered_at` (`rsvp.sql:126-129`).

**ARC-9 (should) — Coda dei link: "a un tocco su iOS" richiede l'URL già pronto prima del tocco.**
Evidenza:
- `navigator.share` e gli appunti richiedono un'attivazione dell'utente ancora valida; il foglio carica l'URL all'apertura (`LinkSheet.tsx:125-128`);
- ogni URL costa due chiamate al DB (`data.ts:180-185`).

Proposta:
- la coda carica in anticipo l'URL del destinatario corrente e del successivo, riusando il blocco di condivisione estratto da `LinkSheet`;
- `link_not_working` su un'istantanea vecchia → si salta il destinatario con un messaggio;
- l'ordine segue le sezioni della lista (`src/features/guests/view.ts:91-124`), non `recipientsOf` (`src/features/rsvp/view.ts:87`);
- a scadenza delle risposte passata, la coda resta attiva con l'avviso "Chi apre il link vede solo le risposte" (QD-3).

**ARC-10 (should) — "Segna presenza" su selezioni grandi non è atomico.**
Evidenza: il massimo di selezione è 5000 (`src/features/guests/schemas.ts:27`); le RPC esistenti accettano al più 1000 elementi per chiamata (`20261202100000_guests.sql:344`); `next.config.ts` non imposta `bodySizeLimit` (1 MB per Server Action), e il `previous` contiene preferenze e note.
Proposta:
- lotti da 1000, con una Server Action per lotto, e così anche l'Annulla;
- un lotto fallito si segnala come in R-03;
- i numeri della conferma vengono dall'istantanea; il risultato riporta quelli reali.

**ARC-11 (should, `question-for-developer` QD-1) — Consegnare in due PR.**
Evidenza: AC1-AC3, AC8, AC12 e AC13 usano solo dati già letti da `loadRsvp` (`data.ts:56-106`) e le RPC esistenti `rsvp_create_links` e `rsvp_mark_shared`: nessuna migrazione. AC4-AC7, AC9-AC11, AC14 e AC15 richiedono invece la migrazione, la modifica delle funzioni pubbliche e il round di sicurezza.
Proposta: una sola feature L, due passi e due PR.
- PR1: riepiloghi, filtri, riepilogo alimentare, CSV, coda. Solo client, rischio basso.
- PR2: risposte a mano, Annulla, scadenza, avviso data.

## Note

- **ARC-8 (note) — CSV:** oggi l'importazione tratta come dati un'intestazione che contiene colonne sconosciute (`csv-import.ts:313`), quindi AC12 è necessario così com'è. `diet_note` è testo libero scritto dall'invitato: serve un test sulla neutralizzazione delle formule di `toCsv` (`csv-export.ts:7`). Va testato anche un file senza intestazione con 10 colonne.
- **ARC-12 (note, designer) — Foglio della persona:** salvare anagrafica (tabella `guests` con versione, `GuestSheet.tsx:288-301`) e risposta (RPC) con un unico "Salva" significa due scritture non atomiche e due possibili dialoghi di conflitto. Propongo una sezione "Risposta" con un salvataggio suo.
- **ARC-13 (note) — Migrazione:** una sola, additiva:
  - contenuto: `rsvp_settings`, cinque RPC nuove, `create or replace` con le stesse firme di `rsvp_responses_stamp`, `rsvp_status`, `rsvp_page` e `rsvp_submit` (i grant restano);
  - compatibilità: il codice vecchio gira sullo schema nuovo (`pickPage` ignora le chiavi in più; un invio "chiuso" diventa la pagina neutra); il codice nuovo sullo schema vecchio non trova le chiavi e le tratta come `null`;
  - rollback: Instant Rollback più una migrazione in avanti;
  - da aggiornare: allowlist di `rsvp_model.test.sql:126`, `qa_catalog_matrix`, `core_schema` e i tipi del DB.
- **ARC-14 (note) — Prestazioni:** `presenceOf` usa `responses.find` dentro dei cicli (`src/features/rsvp/view.ts:156-157`), cioè circa n×m operazioni con più di 1000 persone. Va usata una Map. I filtri RSVP vanno passati a `filterGuests` (`src/domain/guests/filters.ts:44`) come funzione di lookup, così il dominio non dipende dalle feature.
- **ARC-15 (note) — Messaggio WhatsApp:** "Rispondi entro il {data}" (Q2) cambia `whatsappText` (`src/features/rsvp/view.ts:225-240`); dopo la scadenza la frase non va inserita.

## Questions for the developer
- **QD-1** Due PR (prima i riepiloghi solo client, poi le scritture con la scadenza)? *Proposta: sì.*
- **QD-2** L'Annulla ripristina anche "dall'invitato" e la data originale (opzione A, con eccezione motivata a REV-7) o segna "da voi, adesso" (opzione B)? *Proposta: A.*
- **QD-3** A risposte chiuse la coda dei link resta usabile? *Proposta: sì, con avviso.*
