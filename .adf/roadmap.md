# roadmap2yes — roadmap

<!-- Owner: product-owner with the architect. Read and updated by the ADF CLI (adf roadmap ...):
     keep the table columns and the "Approval:" line as they are.
     Approving the roadmap approves the requirements of every item at high level (gate A for its features);
     each feature still needs its plan approved (gate B). Adding or changing items needs the developer's approval again. -->

Approval: approved 2026-12-25 by tonybartiloro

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
| R-08 | Location: costi a persona, extra e totale stimato | M | R-01, R-03 | done | FEAT-2026-006 |
| R-09 | Location: altri costi "A quantità" (prezzo unitario × quantità) | S | R-08 | done | FEAT-2026-007 |
| R-13 | Invitati: chiamare "gruppo" anche la famiglia (una sola parola) | XS | R-03 | done | FEAT-2026-008 |
| R-05 | Lista nozze | M | R-01 | done | FEAT-2026-009 |
| R-06 | Sala: disposizione visuale dei tavoli, posti al tavolo, tavolo degli sposi | L | R-03 | done | FEAT-2026-010 |
| R-07 | RSVP: strumenti della coppia (conteggi, filtri, risposta manuale, riepilogo alimentare, scadenza, coda invii) | M | R-04 | done | FEAT-2026-005 |
| R-10 | Invitati solo al party: categoria, conteggi, RSVP e prezzo party per location | M | R-03, R-04, R-08 | done | FEAT-2026-012 |
| R-11 | Costi oltre la location: fotografo e altri fornitori, inclusi o facoltativi | M | R-01 | done | FEAT-2026-013 |
| R-12 | Logo e favicon (più proposte di logo tra cui scegliere) | M | R-01 | done | FEAT-2026-014 |
| R-14 | Location: operatori (fotografo, DJ, …) nel totale con prezzo agevolato, senza essere invitati | S | R-09, R-11 | done | FEAT-2026-015 |
| R-15 | Lista nozze sulla pagina degli invitati ("Lo regalo io") | M | R-04, R-05 | done | FEAT-2026-016 |
| R-17 | Costi "a persona" anche per chi viene solo al party (confettata, open bar, …) | M | R-10, R-11 | done | FEAT-2026-017 |
| R-18 | Togliere le funzioni di esportazione e importazione che non servono | M | — | done | FEAT-2026-018 |
| R-16 | Email gestite dall'app, con modelli modificabili dagli sposi (anche quelle di accesso) | L | R-04, R-12 | done | FEAT-2026-020 |
| R-19 | Inviti digitali animati per matrimonio e party, con i nomi degli invitati | L | R-04, R-10, R-16 | done | FEAT-2026-026 |
| R-25 | Save the date: "Manda una prova", come per l'invito, e piccoli difetti | S | R-19 | done | FEAT-2026-033 |
| R-20 | Fornitori e pagamenti: acconti, saldi e scadenze | M | R-11 | done | FEAT-2026-034 |
| R-21 | Compiti che si completano da soli | M | R-01 | in-progress | FEAT-2026-036 |
| R-22 | Pagina degli invitati dopo il sì: il programma della giornata | M | R-04, R-19 | in-progress | FEAT-2026-037 |
| R-23 | Suggerimenti per i tavoli | M | R-06 | in-progress | FEAT-2026-038 |
| R-24 | Foto e video degli ospiti con un codice QR | L | R-04 | in-progress | FEAT-2026-035 |

Le voci R-02…R-05 formano insieme la release "R2", approvata dallo sviluppatore il 2026-11-25. Fornitori, scheda location e confronto data×location (indicati come "R2" nel brief di FEAT-2026-001) sono rimandati a dopo questa release. R-03 e R-04 sono L per il rischio (dati personali di terzi, pagina pubblica senza login), non per la quantità di lavoro.

L'ordine della tabella è la priorità (`adf roadmap next` prende la prima voce pronta): R-08 è stata messa prima di R-05 e R-06 dallo sviluppatore il 2026-11-29, perché è la prima cosa che gli serve. R-09, R-10 e R-11 sono state aggiunte dallo sviluppatore il 2026-11-29 dopo l'uso di R-08: R-09 subito, R-10 e R-11 "le faremo poi" (in fondo finché non dice altrimenti). R-12 è stata aggiunta lo stesso giorno, anche lei da fare poi. R-13 è stata aggiunta lo stesso giorno, da fare subito dopo R-09. R-14 è stata aggiunta lo stesso giorno, da fare poi. R-15 è stata separata da R-05 il 2026-12-05 (decisione D1 di FEAT-2026-009, confermata dallo sviluppatore). R-16 è stata aggiunta dallo sviluppatore il 2026-12-12 durante R-12, da fare dopo. R-17 è stata aggiunta dallo sviluppatore il 2026-12-20, dopo R-15, da fare prima di R-16. R-18 è stata aggiunta dallo sviluppatore lo stesso giorno, durante R-17, dopo R-17 e prima di R-16.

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

### R-09 — Location: altri costi "A quantità" (prezzo unitario × quantità)
Aggiunta dallo sviluppatore il 2026-11-29 dopo aver usato R-08: gli altri costi sono solo "A persona" (moltiplicati per tutto il numero per le stime) o "Una volta sola", e manca un costo con prezzo e quantità propria, per esempio gli ospiti che vengono solo al party.
- **Goal:** la coppia inserisce un costo della location come prezzo unitario × quantità, senza toccare il numero per le stime.
- **Scope:** terzo tipo "A quantità" in "Come si paga" degli altri costi di una location: prezzo unitario e quantità intera scritta a mano per quel costo; "Contalo nel totale" come gli altri; riga del calcolo ("Ospiti solo al party · 30 × € 40 = € 1.200"); totale stimato, Costi a confronto, Confronta 2, Porta nel Budget / stima cambiata ed esportazione lo includono; migrazione solo additiva (il controllo dei costi accetta il nuovo tipo).
- **Main acceptance criteria (high level):** inserire, modificare ed eliminare un costo a quantità; il totale torna con prezzo × quantità; il numero per le stime non cambia; si capisce a colpo d'occhio che è a quantità; tutto usabile da telefono, tastiera e lettore di schermo; il codice precedente continua a funzionare sul nuovo schema.
- **Out:** quantità presa in automatico dagli invitati (R-10), importo diverso per i bambini nel costo a quantità (da decidere in F1).

### R-10 — Invitati solo al party: categoria, conteggi, RSVP e prezzo party per location
Aggiunta dallo sviluppatore il 2026-11-29 ("mi servirà una funzionalità per invitati solo al party"), da fare dopo.
- **Goal:** la coppia segna gli invitati che vengono solo al party e l'app li conta a parte, nei numeri e nei costi.
- **Scope (da precisare in F1):** in Invitati, segnare persone o gruppi come "solo al party"; conteggi e filtri separati; la pagina di risposta (R-04) e gli strumenti RSVP (R-07) ne tengono conto; il numero per le stime di R-08 distingue invitati a tutto e solo al party; prezzo party a persona per ogni location, con il totale stimato che lo include; rapporto con i costi "A quantità" di R-09 (per esempio la quantità presa dal numero degli invitati solo al party).
- **Main acceptance criteria (high level):** i conteggi tornano con la lista; un invitato solo al party non entra nel prezzo a persona del pranzo/cena; il totale stimato di ogni location include il prezzo party; CSV ed esportazione includono il nuovo dato; tutto usabile da telefono, tastiera e lettore di schermo.
- **Out:** inviti separati o pagine pubbliche diverse per il party (da decidere in F1).

### R-11 — Costi oltre la location: fotografo e altri fornitori, inclusi o facoltativi
Aggiunta dallo sviluppatore il 2026-11-29 ("mi servirà anche inserire i costi che esulano dalla location, come fotografo ecc."), da fare dopo; probabilmente una sezione apposta.
- **Goal:** la coppia raccoglie in un posto i costi che non dipendono dalla location (fotografo, musica, fiori, abiti, …) e vede quanto spende in tutto.
- **Scope (da precisare in F1):** una sezione dedicata con i costi oltre la location, ognuno con nome, importo (eventualmente a persona, una volta sola o a quantità come in R-08/R-09) e la scelta se è incluso nel totale o facoltativo; un totale complessivo che somma location scelta (o candidata) e altri costi; rapporto con il Budget di R-01 (categorie e voci "Previsto" già esistenti: evitare doppioni, eventualmente "Porta nel Budget" come per la location); eventuali candidati alternativi per lo stesso fornitore (da decidere in F1).
- **Main acceptance criteria (high level):** inserire, modificare ed eliminare costi; distinguere a colpo d'occhio inclusi e facoltativi; il totale torna con le voci incluse; i due partner vedono gli stessi dati; dati nell'esportazione.
- **Out:** anagrafica completa dei fornitori (contatti, contratti, allegati), pagamenti e acconti (restano nel Budget).

### R-12 — Logo e favicon (più proposte di logo tra cui scegliere)
Aggiunta dallo sviluppatore il 2026-11-29 ("in roadmap metti anche un logo e la favicon (il logo devi farmi diverse proposte)"), da fare dopo.
- **Goal:** l'app ha un'identità riconoscibile: un logo scelto dalla coppia e la favicon/icona coerente.
- **Scope (da precisare in F1):** il designer prepara diverse proposte di logo (almeno 3, diverse tra loro per stile), mostrate allo sviluppatore per sceglierne una ed eventualmente rifinirla; il logo scelto in SVG, nell'intestazione dell'app e nella pagina di accesso, leggibile in tema chiaro e scuro; favicon e icone (favicon.ico/SVG, apple-touch-icon, icone del manifest se presente) generate dal logo.
- **Main acceptance criteria (high level):** lo sviluppatore ha scelto una proposta prima dello sviluppo; logo e favicon si vedono bene in chiaro e scuro, su telefono e desktop; il logo ha un testo alternativo; nessuna risorsa esterna o con licenza incerta.
- **Out:** sito pubblico, materiale stampabile (partecipazioni, segnaposto), identità completa (palette e font restano quelli attuali, salvo decisione in F1).

### R-13 — Invitati: chiamare "gruppo" anche la famiglia (una sola parola)
Aggiunta dallo sviluppatore il 2026-11-29: in Invitati "famiglia" e "gruppo" sono la stessa cosa (un solo livello), ma le due parole fanno pensare a due cose diverse. Lo sviluppatore: "va bene così ma li chiamerei solo gruppi".
- **Goal:** l'app usa solo la parola "gruppo" per i nuclei di invitati.
- **Scope:** testi dell'interfaccia (per esempio "Una famiglia" → "Un gruppo", "Nuova famiglia" → "Nuovo gruppo", "Lato di tutta la famiglia"), pagina pubblica di risposta e guida (`docs/functional`); il modulo resta lo stesso (nome del gruppo, lato, righe delle persone). Nessun cambio di dati o di schema. Gli esempi di nome come "Famiglia Rossi" restano, perché sono nomi scelti dalla coppia.
- **Main acceptance criteria (high level):** nessun testo dell'app chiama "famiglia" il gruppo; i test e la guida sono allineati; nessun cambio di comportamento.
- **Out:** gruppi su due livelli (lo sviluppatore ha confermato che un livello va bene).

### R-14 — Location: operatori (fotografo, DJ, …) nel totale con prezzo agevolato, senza essere invitati
Aggiunta dallo sviluppatore il 2026-11-29: "gli operatori (es: fotografo, dj ecc..) devono poter essere conteggiati nel totale del costo della location ma con un prezzo agevolato che va imputato a mano per tutta la categoria (ma non devono risultare invitati)", da fare dopo.
- **Goal:** il totale stimato di ogni location include i pasti degli operatori a un prezzo agevolato, senza che gli operatori entrino tra gli invitati o nel numero per le stime.
- **Scope (da precisare in F1):** per ogni location un prezzo agevolato per gli operatori, scritto a mano una volta per tutta la categoria; il numero di operatori (scritto a mano, oppure preso dai fornitori di R-11 quando ci saranno); riga del calcolo e totale stimato, confronto, Budget ed esportazione lo includono; gli operatori non compaiono in Invitati, nelle conferme di presenza né nei conteggi degli ospiti.
- **Nota:** con R-09 si può già scrivere un costo "A quantità" (per esempio "Pasti operatori · 4 × € 35"); R-14 serve a renderlo una voce dedicata, con il numero condiviso tra le location e collegato ai fornitori. Da decidere in F1 se basta R-09.
- **Main acceptance criteria (high level):** il totale torna con prezzo agevolato × numero di operatori; gli operatori non cambiano i numeri degli invitati; tutto usabile da telefono, tastiera e lettore di schermo.
- **Out:** anagrafica dei fornitori (R-11), prezzi diversi per singolo operatore (da decidere in F1).

### R-15 — Lista nozze sulla pagina degli invitati ("Lo regalo io")
Separata da R-05 il 2026-12-05 (FEAT-2026-009, decisione D1 confermata dallo sviluppatore): in R-05 la lista è visibile solo alla coppia.
- **Goal:** gli invitati vedono la lista nozze dalla propria pagina personale di R-04 e possono segnare "Lo regalo io", così la coppia evita i doppioni.
- **Scope (da precisare in F1):** sezione della lista sulla pagina pubblica di R-04 (stessi link personali, nessun login); "Lo regalo io" che segna la voce come promessa da quel gruppo, con annullamento; contributo alle quote solo come promessa (nessun pagamento); cosa vedono gli altri invitati (voce già presa, senza nomi); limiti contro gli abusi, nessuna indicizzazione; la coppia vede chi ha prenotato cosa.
- **Main acceptance criteria (high level):** un invitato vede solo la lista, mai i ricevuti, gli importi o i nomi degli altri; due prenotazioni sulla stessa voce non passano entrambe; la coppia può togliere una prenotazione; tutto usabile da telefono, tastiera e lettore di schermo.
- **Out:** pagamenti online, IBAN, raccolta di denaro.

### R-16 — Email gestite dall'app, con modelli modificabili dagli sposi (anche quelle di accesso)
Aggiunta dallo sviluppatore il 2026-12-12 durante R-12 (FEAT-2026-014): "i template delle mail dovrebbe gestirli l'app e non supabase (possono modificarli gli sposi che sono come degli admin)". Da fare dopo.
- **Goal:** tutte le email (inviti, promemoria, avvisi di sicurezza e anche quelle di accesso come il recupero password) le manda e le compone l'app, con il logo nel colore del tema; gli sposi possono modificarne i testi.
- **Scope (da precisare in F1):** invio delle email di accesso dall'app al posto dei modelli fissi di Supabase (per esempio con l'hook di invio email di Supabase); modelli modificabili dagli sposi con anteprima, segnaposto controllati e ritorno al testo predefinito; chi può modificarli (permessi); cosa resta non modificabile (link di sicurezza, avvisi obbligatori).
- **Main acceptance criteria (high level):** nessuna email dipende più da un modello salvato a mano nella dashboard di Supabase; un modello modificato non può rompere il link o iniettare contenuti; le email di accesso funzionano anche se il modello degli sposi è vuoto o errato.
- **Out:** editor grafico libero, invio massivo di newsletter.

### R-17 — Costi "a persona" anche per chi viene solo al party (confettata, open bar, …)
Aggiunta dallo sviluppatore il 2026-12-20, da fare prima di R-16: "Manca costo per party di confettata ecc… quindi van modificate le voci di costo indicando un costo anche per chi viene solo al party". Oggi un costo "A persona" (altri costi della location di R-08, costi stimati di R-11) conta solo le persone "a tutto": chi viene solo al party non conta, e ciò che vale anche per loro va nel prezzo party della location (D4 di R-10), che però è un prezzo unico e non dice per quale voce.
- **Goal:** la coppia indica, per ogni costo a persona, quanto costa anche per chi viene solo al party, e il totale stimato lo conta.
- **Scope (da precisare in F1):** importo party facoltativo nei costi "A persona" (altri costi della location e costi stimati del Budget), con le regole dei prezzi party (bambini vuoto come gli adulti? neonati? vuoto = chi viene solo al party non conta, come oggi); riga del calcolo con le persone solo al party ("Confettata · 92 persone × € 5 + 30 solo al party × € 5"); totale stimato, Costi a confronto, Confronta 2, Porta nel Budget / stima cambiata ed esportazione lo includono; rapporto con il prezzo party della location e con l'avviso "non contarli due volte"; migrazione solo additiva, i costi già scritti non cambiano.
- **Main acceptance criteria (high level):** inserire, modificare e togliere l'importo party di un costo a persona; il totale torna con le persone a tutto e solo al party; un costo senza importo party si comporta come oggi; si capisce a colpo d'occhio chi è contato; tutto usabile da telefono, tastiera e lettore di schermo; il codice precedente continua a funzionare sul nuovo schema.
- **Out:** importo party per i costi "Una volta sola" e "A quantità" (da decidere in F1), prezzi diversi per ogni invitato.

### R-18 — Togliere le funzioni di esportazione e importazione che non servono
Aggiunta dallo sviluppatore il 2026-12-20, durante R-17: "aggiungi una voce in roadmap che rimuove tutte le funzionalità di export e import che non servono a niente".
- **Goal:** l'app è più semplice: niente pulsanti, menu, promemoria e codice per esportare o importare dati che la coppia non usa.
- **Scope (da precisare in F1):** oggi ci sono **Opzioni > Esporta** (JSON completo e quattro CSV: Compiti, Budget, Invitati, Regali), il **promemoria dell'ultimo export**, **Esporta CSV** e **Importa** (incolla o CSV, modello, Annulla importazione) nel menu Altro di Invitati e nello stato vuoto di Persone. In F1 si decide cosa togliere e cosa tenere; da chiarire in particolare la **copia di sicurezza**: la guida dice che il JSON è l'unico backup fuori dall'app, perché il piano gratuito del database non offre copie scaricabili. Rimozione di codice, test, pagine della Guida (`docs/functional/esportazione.md`, sezioni di `invitati.md`) ed eventuali dati usati solo da queste funzioni (per esempio la data dell'ultimo export), con migrazione solo se serve.
- **Main acceptance criteria (high level):** nessun punto dell'app offre più le funzioni tolte, e nessun link porta a pagine sparite; le altre funzioni (risposte, conteggi, filtri, coda invii) restano uguali; Guida e documentazione allineate; nessun dato della coppia perso.
- **Out:** cambiare le funzioni tenute.

### R-19 — Inviti digitali animati per matrimonio e party, con i nomi degli invitati
Aggiunta dallo sviluppatore il 2026-12-22, dopo un prototipo visto e scelto insieme: "vorrei scegliere tra diversi template animati tipo con la busta che si apre, con all'interno i nomi degli invitati"; "che venissero visualizzate già nelle mail, con un tasto per aprirlo nel browser; su WhatsApp invece deve funzionare già lì (o anche su Telegram)"; i testi "gestibili dall'app e automatici in base a nomi sposi, data evento, location".
- **Goal:** ogni gruppo di invitati riceve un invito animato con i propri nomi, elegante per il matrimonio e di festa (ma sempre elegante) per il party, via email o in chat, e da lì risponde.
- **Scope (da precisare in F1):** sei stili scelti dallo sviluppatore (matrimonio: Ceralacca, Fioritura, Fedi; party: Nero e oro, Champagne, Luci in giardino), ognuno in quattro varianti di colore; scelta di stile e colori con anteprima; testi automatici da nomi degli sposi, data, location e orari, con le frasi modificabili; orari di matrimonio e party (oggi non ci sono nell'app); invito al matrimonio per tutti e invito al party per chi viene solo al party; pagina dell'invito aperta dal link personale; animazione dentro l'email (GIF) con pulsante per aprirla nel browser; video da mandare in chat; file con i nomi di ogni gruppo creati dal browser degli sposi, senza costi.
- **Main acceptance criteria (high level):** la coppia sceglie stile, colori e testi e vede l'anteprima; ogni gruppo vede i propri nomi nell'email, in chat e nella pagina; chi ha già un link continua a usarlo; se data, location o nomi cambiano la coppia lo vede; chi ha chiesto meno animazioni, usa un lettore di schermo o un telefono vecchio legge comunque l'invito; nessun dato di un gruppo è raggiungibile da un altro.
- **Out:** editor grafico libero, musica, inviti stampati, sito del matrimonio.

### R-20…R-25 — Novità scelte dallo sviluppatore il 2026-12-25
Dall'elenco proposto dopo la nuova grafica. Lo sviluppatore ha detto sì a queste sei e no a "copia di sicurezza dei dati e avvisi sul budget". R-25 va per prima perché il save the date è vicino. Ogni voce si precisa in F1.

### R-20 — Fornitori e pagamenti: acconti, saldi e scadenze
- **Goal:** la coppia sa chi deve pagare, quanto e quando.
- **Scope (da precisare in F1):** fornitori con contatti; acconti e saldi con importo, scadenza e stato; rapporto con le voci di Soldi e con i Costi stimati, senza doppioni.
- **Main acceptance criteria (high level):** i prossimi pagamenti si vedono a colpo d'occhio; un pagamento segnato aggiorna il pagato in Soldi; il totale torna.
- **Out:** pagamenti fatti dall'app, copia di sicurezza, avvisi sul budget.

### R-21 — Compiti che si completano da soli
- **Goal:** un compito già risolto altrove nell'app non resta "da fare".
- **Scope (da precisare in F1):** quali compiti si riconoscono (per esempio data scelta, location scelta, inviti mandati), come si dice e come si annulla.
- **Main acceptance criteria (high level):** il compito si chiude quando il fatto è vero; la coppia vede il perché e può riaprirlo; un compito riaperto a mano non si richiude da solo.
- **Out:** completare compiti che l'app non può verificare.

### R-22 — Pagina degli invitati dopo il sì: il programma della giornata
- **Goal:** chi ha risposto sì trova nel proprio link ciò che serve per la giornata.
- **Scope (da precisare in F1):** programma della giornata scritto dalla coppia; differenze per chi viene solo al party.
- **Main acceptance criteria (high level):** si vede solo dopo il sì e solo con il link personale; chi viene solo al party vede solo la sua parte.
- **Out:** sito pubblico del matrimonio; proposta di canzoni e informazioni sulla navetta (deciso dallo sviluppatore il 2026-12-25).

### R-23 — Suggerimenti per i tavoli
- **Goal:** la coppia parte da una proposta di posti invece che da zero.
- **Scope (da precisare in F1):** proposta che tiene insieme i gruppi e rispetta la capienza; anteprima, accettazione anche in parte, annullamento.
- **Main acceptance criteria (high level):** niente cambia senza conferma; i posti già assegnati restano.
- **Out:** invio dei dati degli invitati a servizi esterni.

### R-24 — Foto e video degli ospiti con un codice QR
Lo sviluppatore il 2026-12-25: "gli ospiti potranno caricare foto e video della giornata? Perché quella è una cosa che vorrei".
- **Goal:** gli ospiti inquadrano un codice QR e caricano foto **e video** della giornata, senza registrarsi; la coppia li ritrova tutti nell'app.
- **Scope (da precisare in F1):** codice QR da stampare; caricamento dal telefono con rete debole; raccolta, eliminazione e scaricamento per la coppia; chi può vedere le foto; limiti contro gli abusi. **Spazio:** i video superano in fretta i piani gratuiti: opzioni e costi vanno portati allo sviluppatore prima di costruire.
- **Main acceptance criteria (high level):** foto e video arrivano alla qualità scelta; un caricamento interrotto riprende o lo dice; solo chi ha il codice può caricare; la coppia può scaricare tutto.
- **Out:** montaggio dei video, riconoscimento dei volti.

### R-25 — Save the date: "Manda una prova", come per l'invito, e piccoli difetti
- **Goal:** la coppia manda la cartolina a sé stessa prima di mandarla agli altri.
- **Scope:** dal foglio del save the date, prova con il video, su WhatsApp o copiando il testo. Nella stessa uscita i piccoli difetti trovati con la nuova grafica ("Sistema anche i piccoli difetti che hai trovato"):
  1. Percorso: il cerchio delle iniziali di "Entrambi" si confonde con lo sfondo della riga scelta (`timeline/TaskRow.tsx`, tema Velluto);
  2. Percorso: molti "Suggerimenti da rivedere" spingono giù la lista (`timeline/Notices.tsx`);
  3. Sala: "Posiziona tutti" ammassa i tavoli in alto (`domain/guests/room.ts`, `placeAll`);
  4. Invitati: l'indirizzo tiene `?vista=inviti` dopo il cambio di scheda (`guests/GuestsScreen.tsx`, `changeTab`); da verificare anche il passaggio da Sala a Inviti;
  5. Opzioni sul computer: il lettore di schermo legge Guida prima dei gruppi (`altro/page.tsx`, REV-41);
  6. Guida: frasi superate su funzioni "nelle prossime versioni" (`scelte.md`, `panoramica.md`).
- **Main acceptance criteria (high level):** la prova è uguale alla cartolina vera; non compare tra i mandati e non tocca la tappa; ogni difetto ha un test, dove il comportamento cambia.
- **Out:** email (il save the date si manda solo in chat).
