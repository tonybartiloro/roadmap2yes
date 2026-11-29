# roadmap2yes — roadmap

<!-- Owner: product-owner with the architect. Read and updated by the ADF CLI (adf roadmap ...):
     keep the table columns and the "Approval:" line as they are.
     Approving the roadmap approves the requirements of every item at high level (gate A for its features);
     each feature still needs its plan approved (gate B). Adding or changing items needs the developer's approval again. -->

Approval: approved 2026-11-29 by tonybartiloro

Vision: `.adf/project.md → What this project is` · Stack decision: [ADR-0001](../docs/adr/0001-stack-auth-ambienti.md)

## Items

<!-- Size ≤ M (split anything bigger). Status: todo | in-progress | done | dropped.
     Depends on: comma-separated item IDs, or "—". R-00 is always the foundations (walking skeleton). -->

| ID | Title | Size | Depends on | Status | Feature |
|---|---|---|---|---|---|
| R-01 | Fondamenta, onboarding guidato, Percorso e budget | L | — | done | FEAT-2026-001 |
| R-02 | Guida d'uso nell'app | S | R-01 | done | FEAT-2026-002 |
| R-03 | Invitati: anagrafica, gruppi/famiglie, tavoli facoltativi | L | R-01 | done | FEAT-2026-003 |
| R-04 | Conferme di presenza (RSVP) con link personale | L | R-03 | done | FEAT-2026-004 |
| R-08 | Location: costi a persona, extra e totale stimato | M | R-01, R-03 | in-progress | FEAT-2026-006 |
| R-05 | Lista nozze | M | R-01 | todo | |
| R-06 | Sala: disposizione visuale dei tavoli | M | R-03 | todo | |
| R-07 | RSVP: strumenti della coppia (conteggi, filtri, risposta manuale, riepilogo alimentare, scadenza, coda invii) | M | R-04 | done | FEAT-2026-005 |

Le voci R-02…R-05 formano insieme la release "R2", approvata dallo sviluppatore il 2026-11-25. Fornitori, scheda location e confronto data×location (indicati come "R2" nel brief di FEAT-2026-001) sono rimandati a dopo questa release. R-03 e R-04 sono L per il rischio (dati personali di terzi, pagina pubblica senza login), non per la quantità di lavoro.

L'ordine della tabella è la priorità (`adf roadmap next` prende la prima voce pronta): R-08 è stata messa prima di R-05 e R-06 dallo sviluppatore il 2026-11-29, perché è la prima cosa che gli serve.

## Details

### R-01 — Fondamenta, onboarding guidato, Percorso e budget
- **Goal:** prima versione usabile dell'app privata della coppia.
- **Scope:** vedi `.adf/features/FEAT-2026-001/brief.md`. In produzione dal 2026-11-24 (PR #1).

### R-02 — Guida d'uso nell'app
- **Goal:** la coppia trova dentro l'app come si usa ogni sezione, senza andare sul repository.
- **Scope:** voce di menu "Guida" che mostra le pagine della documentazione funzionale (`docs/functional`), con indice e collegamenti tra le pagine; il contenuto viene dagli stessi file Markdown, così la guida resta allineata a ogni aggiornamento della documentazione (F4 delle feature successive).
- **Main acceptance criteria (high level):** la Guida è raggiungibile dal menu su mobile e desktop; mostra l'indice e ogni pagina con formattazione leggibile in tutti i temi; i collegamenti tra pagine restano nella Guida; è visibile solo agli utenti autenticati.
- **Out:** ricerca nel testo, guida contestuale nelle singole schermate, modifica dei contenuti dall'app.

### R-03 — Invitati: anagrafica, gruppi/famiglie, tavoli facoltativi
- **Goal:** la coppia costruisce e mantiene la lista degli invitati e sa quante persone aspettarsi.
- **Scope:** anagrafica degli invitati (nome, contatti facoltativi, lato sposo/sposa o entrambi, adulto/bambino, note come allergie); gruppi/famiglie (nuclei) che raggruppano più persone; conteggi e riepiloghi; tavoli facoltativi (si possono creare e assegnare, ma l'app funziona anche senza); importazione/esportazione semplice. Accesso solo alla coppia (RLS).
- **Main acceptance criteria (high level):** aggiungere, modificare, eliminare invitati e gruppi; filtri e conteggi per lato, gruppo, categoria; assegnazione facoltativa ai tavoli con capienza; i dati sono inclusi nell'esportazione; nessun dato reale nel repository.
- **Out:** RSVP (R-04), sito pubblico, disposizione grafica della sala (R-06).

### R-04 — Conferme di presenza (RSVP) con link personale
- **Goal:** ogni invitato (o gruppo) conferma la presenza da un link personale, e la coppia vede le risposte in tempo reale.
- **Scope:** link personale non indovinabile per invitato o gruppo, condiviso a mano (copia link / WhatsApp) finché le email sono spente; pagina pubblica senza login con i dati minimi del matrimonio, risposta per ogni persona del gruppo (sì/no, eventuali preferenze alimentari), modifica entro una scadenza; revoca e rigenerazione del link; stato delle risposte nella lista invitati.
- **Main acceptance criteria (high level):** un link mostra solo i dati del proprio invitato/gruppo; link revocato o scaduto non funziona; la coppia vede chi ha risposto e chi no; protezione contro abusi (limiti, nessuna indicizzazione).
- **Out:** invio automatico via email/SMS finché Resend non è attivo, sito pubblico completo del matrimonio.
- **Divisione (2026-11-26, decisione D1 dello sviluppatore in F1 di FEAT-2026-004):** conteggi, filtri, risposta manuale, riepilogo alimentare, scadenza delle risposte, colonne CSV e coda di invio passano a R-07; R-04 resta il nucleo (link, pagina pubblica, risposta, stato in lista, scadenza dei link, abusi e privacy, export JSON).

### R-05 — Lista nozze
- **Goal:** la coppia gestisce la propria lista nozze e tiene traccia dei regali ricevuti.
- **Scope:** voci della lista (regalo, link, prezzo indicativo, quote), stato dei regali, ringraziamenti; visibilità agli invitati da decidere in F1 (se pubblica, passa dalla pagina di R-04 e dipende da R-04).
- **Main acceptance criteria (high level):** aggiungere, modificare, eliminare voci; segnare un regalo come ricevuto e da chi; riepilogo; nessun pagamento gestito dall'app.
- **Out:** pagamenti online, integrazione con negozi.

### R-06 — Sala: disposizione visuale dei tavoli
Aggiunta dallo sviluppatore il 2026-11-25 durante la F1 di FEAT-2026-003 (risposta alla domanda 7): i tavoli devono essere anche visuali e riorganizzabili in una stanza virtuale. Separata da R-03 perché R-03 arrivi prima in produzione.
- **Goal:** la coppia vede la sala come una mappa e sposta i tavoli finché la disposizione la convince.
- **Scope:** mappa della sala con i tavoli di R-03 (forma, posizione, capienza, invitati seduti); spostamento e riorganizzazione dei tavoli; alternativa senza trascinamento per l'accessibilità; pensata per tablet e computer, con la lista di R-03 come alternativa sul telefono. R-03 prevede già posizione e forma nel modello dei tavoli, così R-06 non richiede migrazioni distruttive.
- **Main acceptance criteria (high level):** creare e spostare i tavoli sulla mappa; la disposizione resta salvata per entrambi i partner; ogni azione è possibile anche da tastiera; la lista dei tavoli resta coerente con la mappa.
- **Out:** planimetria reale importata dalla location, misure in scala, posti numerati del singolo invitato (da decidere in F1).

### R-07 — RSVP: strumenti della coppia (conteggi, filtri, risposta manuale, riepilogo alimentare, scadenza, coda invii)
Separata da R-04 durante la F1 di FEAT-2026-004 per decisione dello sviluppatore (D1, 2026-11-26): è il passo 2 del brief di FEAT-2026-004 (ex AC15-AC21, `.adf/features/FEAT-2026-004/brief.md → Rimandato a R-07`); le decisioni D6, D7, D11, D12 e D13 di quel brief valgono anche qui.
- **Goal:** la coppia usa le risposte raccolte con R-04 per organizzarsi: numeri per location e catering, chi sollecitare, risposte avute a voce, una data limite.
- **Scope:** riepilogo "Presenze" in Invitati (Sì con adulti/bambini/neonati e posti, No, In attesa) cliccabile come filtro; filtri Presenza, Con preferenze alimentari, Link; risposta inserita a mano dalla coppia e "Segna presenza" multipla (conferma e Annulla che ripristina anche le preferenze); riepilogo alimentare sui soli Sì; scadenza delle risposte facoltativa (fine giornata Europe/Rome, poi pagina pubblica in sola lettura); colonne presenza e preferenze nel CSV degli invitati, ignorate dall'importazione; coda "Invia i link" per condividere i link uno dopo l'altro; avviso se la data viene scelta dopo le prime risposte.
- **Main acceptance criteria (high level):** i numeri delle presenze tornano con la lista e ignorano gli eliminati; ogni filtro è usabile da tastiera e lettore di schermo; una risposta a mano non sovrascrive in silenzio quella dell'invitato (dialogo di conflitto); dopo la scadenza l'invitato non può più cambiare le risposte, la coppia sì; nessuna preferenza persa senza conferma e Annulla; CSV con andata e ritorno dell'anagrafica invariata.
- **Out:** avvisi di nuove risposte (email o Home), invio automatico dei link, filtro "Risposte degli ultimi 7 giorni" (da valutare).

### R-08 — Location: costi a persona, extra e totale stimato
Aggiunta dallo sviluppatore il 2026-11-29, come prima voce da fare: oggi una location candidata ha un solo "Costo indicativo" in euro, senza dire se è a persona o in totale, e gli extra si possono scrivere solo nelle note. È una parte della "scheda location" rimandata dopo la release R2.
- **Goal:** la coppia confronta le location candidate su quanto costerebbero davvero, con il proprio numero di invitati.
- **Scope:** per ogni location candidata (le opzioni della scelta "Location" di R-01): prezzo a persona con importi distinti per adulti e bambini (neonati da decidere in F1); costi fissi una tantum (per esempio l'affitto della sala); voci extra con nome e importo, ognuna a persona o una tantum, facoltative e incluse o no nel totale; totale stimato calcolato su un numero di invitati (fascia dell'onboarding, lista invitati di R-03 o Sì delle risposte: da decidere in F1); confronto dei totali tra le location candidate; cosa succede al "Costo indicativo" già inserito (da decidere in F1, senza perdere dati); dati inclusi nell'esportazione.
- **Main acceptance criteria (high level):** inserire, modificare ed eliminare prezzi ed extra di una location; il totale stimato torna con i prezzi, gli extra e il numero di invitati usato, che è sempre visibile; si capisce a colpo d'occhio cosa è a persona e cosa è una tantum; i due partner vedono gli stessi dati e un conflitto non sovrascrive in silenzio; tutto usabile da telefono, tastiera e lettore di schermo.
- **Out:** anagrafica dei fornitori, confronto completo data × location, pagamenti e acconti della location (restano nel Budget di R-01; un collegamento al Budget è da decidere in F1), preventivi in PDF o allegati.
