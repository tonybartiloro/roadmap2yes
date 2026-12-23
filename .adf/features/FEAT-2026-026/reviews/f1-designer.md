# FEAT-2026-026 — F1, sfida del designer

Base: brief, log, code-map, prototipo, QueueSheet/ShareActions/GuestsScreen. Gli stili del log non sono riaperti. Le proposte sono già applicate nella bozza `design.md`.

## Bloccanti (4)

**DES-1 — Chat in due invii x 150 gruppi: troppo lungo e fragile (AC10).** Evidenza: 2 condivisioni + preparazione per ogni famiglia; su iOS `navigator.share` vale solo subito dopo un tocco, quindi il video deve essere già pronto prima del tocco (non si può preparare e condividere con lo stesso tocco). Proposta: un foglio con **un solo pulsante grande che cambia etichetta** (1 di 2 "Manda il video" → 2 di 2 "Manda il messaggio") nello stesso punto, così il pollice non si muove. Il video è preparato in anticipo (coda: il prossimo mentre mandi il precedente) e, se non è pronto, il pulsante dice "Preparo il video… 40%" ed è disattivato. Nella coda un interruttore all'inizio "Con il video" (acceso) permette di fare tutto in un passo solo, col solo messaggio, quando la coppia ha fretta. `question-for-developer` Q-A.

**DES-2 — Passaggio invito → risposte non definito (AC6, AC7).** Evidenza: "Rispondi" porta "alle risposte" ma non dice dove sta il focus, se il tasto Indietro del telefono esce dalla pagina, né cosa vede chi aspetta il caricamento. Proposta: l'invito è uno **strato a tutto schermo sopra la pagina delle risposte, già presente** (così le risposte sono usabili in 2 s, NFR). "Salta" e "Rispondi" chiudono lo strato, il focus va al titolo della pagina, Esc = Salta, niente voci nella cronologia (Indietro esce come oggi), pagina sotto `inert` finché lo strato è aperto. Lo stato "chiuso" è HTML/CSS vero visibile subito (busta con i nomi), il WebGL si carica dopo il tocco su "Apri".

**DES-3 — Versione ferma = 24 combinazioni da disegnare e verificare (AC7).** Evidenza: 3 stili x 4 colori x 2 eventi, e la versione ferma deve servire anche 2 casi di fallback reali (telefono vecchio, riduci movimento). Proposta: la versione ferma è una **carta HTML/CSS** per stile (sfondo, motivo SVG, 4 colori da variabili) con testo vero, non uno screenshot del WebGL; il contrasto testo/fondo si verifica una volta per le 24 combinazioni con un test (valori calcolati), non a mano.

**DES-4 — La scheda Inviti è troppo lunga per due persone su 320 px (AC1-AC5, AC11-AC15).** Evidenza: interruttore, 2 sotto-schede, stile, colori, 8 frasi, orari, ordine, anteprima, invio, superati, "Manda a tutti". Più schede dentro le schede (Persone/Tavoli/Inviti, poi Matrimonio/Party). Proposta: dentro Inviti **nessun'altra scheda**: tre blocchi in colonna, con "Matrimonio | Party" come scelta a due pulsanti dentro il blocco "Aspetto": (1) Interruttore e riepilogo (quanti inviati, quanti da rimandare, "Manda a tutti"), (2) Aspetto (stile, colori, anteprima, orari, ordine), (3) Frasi, chiuso di default. **Lo stato di invio per destinatario resta nell'elenco Persone** (dove c'è già "Condiviso il"), non in una seconda lista.

## Da fare (7)

**DES-5 — Troppi stati sullo stesso destinatario (AC11, AC15).** "Condiviso il", "Da rimandare", "Invito superato", "Inviata il", "Non partita", "Non sappiamo se è partita". Proposta: **un solo segno per riga**, in ordine: Da rimandare > Invito superato > Non partita > Non sappiamo > Condiviso/Inviata. Il motivo è sempre una riga di testo sotto. `question-for-developer` Q-B (fonderli).

**DES-6 — Conferma d'invio a tutti con 100+ indirizzi (AC12).** Un elenco intero in un dialogo non si legge. Proposta: la conferma mostra i numeri ("58 gruppi, 112 email, oggi ne partono 112 su 300"), "Chi resta fuori" raggruppato per motivo con conteggio, e l'elenco completo dietro "Vedi chi riceve" (con casella per togliere). Il pulsante dice il numero: "Manda 112 email". Se supera il limite: "Servono 2 giorni: oggi 300, il resto dopo le 14:00 di domani".

**DES-7 — Avanzamento della preparazione (AC9).** Su telefono può durare 10-30 s e iOS ferma il lavoro se lo schermo si spegne o si cambia app. Proposta: barra determinata ("Preparo il video per Anna e Luca… 40%", `role="progressbar"`), "Annulla", "Tieni aperta questa pagina" sempre visibile, schermo acceso (Wake Lock, se c'è); dopo 60 s "Ci sta mettendo troppo" e propone il solo messaggio.

**DES-8 — Frasi: 8 campi sono troppi (AC3).** Proposta: al primo livello solo "Frase dell'invito" per evento; oggetto e testo email e messaggio in chat sotto "Messaggi per email e chat", chiuso. Segnaposto come pulsanti con etichetta in chiaro ("Nomi", "Data") che inseriscono il segnaposto nel punto del cursore, come l'editor di FEAT-2026-020 (da riusare, non rifare).

**DES-9 — Accensione senza dati (AC1, BR4).** Chi accende l'interruttore con data o luogo mancanti pubblica "Data da confermare" ai link già mandati. Proposta: la conferma lo dice ("La data non è ancora scelta: l'invito dirà Data da confermare") con "Accendi lo stesso".

**DES-10 — Gruppo misto: il secondo invito si perde (AC5).** La riga "C'è anche un invito al party" sotto l'invito si salta facilmente; nelle chat il gruppo misto manda due video. Proposta: sull'invito fermo un pulsante secondario "Vedi anche l'invito al party"; in chat il video del party è un passaggio opzionale "Manda anche il video del party", non obbligatorio.

**DES-11 — Email: il primo fotogramma è l'unica cosa che molti vedono (AC13).** Outlook e immagini bloccate mostrano il primo fotogramma; se è la busta chiusa senza nomi, il messaggio è muto. Proposta: il primo fotogramma contiene già i nomi; peso della GIF a budget (≤ 1 MB, deciso in F2 dall'architetto) perché 100+ email da 2 MB pesano su Gmail e sul telefono dell'invitato.

## Note (4)

**DES-12** — Le 4 varianti sono due pallini + nome ("Salvia e rosso"); mai solo colore, gruppo radio con frecce. **DES-13** — "Invito superato" suona burocratico: proposta "Invito da aggiornare" (vedi Q-B). **DES-14** — L'invitato che apre dal link dell'email rivede la busta chiusa dopo averla già vista: accettabile, "Salta" basta. **DES-15** — Anteprima inline in 4:5 occupa lo schermo a 320 px: altezza massima 60 dvh e "A tutto schermo".

## Domande per lo sviluppatore (risposta proposta)
- **Q-A** Video opzionale nella coda con interruttore "Con il video" (acceso)? Sì.
- **Q-B** Unire "Invito superato" e "Da rimandare" in un solo segno "Da rimandare" con motivo ("Il link non funziona più" / "Aveva la data 12 giugno")? Sì; altrimenti rinominare in "Invito da aggiornare".
- **Q-C** Frasi di email e chat chiuse di default sotto "Messaggi"? Sì.

## Risposte F1 (product-owner, 2026-12-22)
- DES-1: accettata (AC10, AC11), con il limite di ARC-7: il video successivo si prepara solo in primo piano.
- DES-2: accettata (AC6), tranne un punto **rifiutato**: l'animazione non si carica dopo il tocco su "Apri" ma subito dopo la busta (ARC-9), altrimenti chi tocca aspetta.
- DES-3: accettata (AC7).
- DES-4: accettata (AC1), con una variante: la frase dell'invito sta in Aspetto, accanto all'anteprima; il terzo blocco, chiuso, è "Messaggi".
- DES-5: accettata (AC16), senza "Invito superato", unito a "Da rimandare".
- DES-6: accettata (AC13).
- DES-7: accettata (AC9); schermo acceso nel piano.
- DES-8: accettata (AC3).
- DES-9: accettata (AC1).
- DES-10: accettata (AC5, AC10).
- DES-11: accettata per i nomi nel primo fotogramma (AC14); **rifiutato** per ora il limite di 1 MB: vale obiettivo 1,5 MB e massimo 3 (ARC-14), da rivedere con la prova sui telefoni.
- DES-12: accettata (AC2).
- DES-13: superata da Q-B.
- DES-14: accettata, nessun cambiamento.
- DES-15: accettata, resta in `design.md`.
- Q-A, Q-B, Q-C: sì a tutte, decise dal product-owner. Per Q-B: con un dato cambiato il link resta valido, quindi "Da rimandare" non deve proporre di crearne uno nuovo (AC12).
