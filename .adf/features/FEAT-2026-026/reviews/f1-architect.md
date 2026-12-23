# FEAT-2026-026 — F1, sfida dell'architetto

Fonti esterne lette il 2026-12-22. Fattibile a costo zero e senza Storage; il rischio vero è il telefono.

## Bloccanti (2)

**ARC-1 — La prova sui telefoni va fatta prima del Gate B, non prima del passo 2 (NFR "Da provare presto").** Le scene sono le stesse per pagina, video e GIF: se cambiano, cambia anche il passo 1.
- *Certo:* `VideoEncoder` c'è da iOS 16.4 e Chrome Android 94, la condivisione di file da iOS 14 e Chrome Android 76 (MDN compat data). La condivisione vuole un tocco recente, valido "a few seconds" in WebKit (webkit.org/blog/13862). Quindi **due tocchi, "Prepara" e poi "Manda", servono**: AC9-AC10 sono già giusti.
- *Certo, e non visto finora:* `filter` del canvas in Safari è spento di serie (MDN). Il prototipo lo usa in `kit.js:144` e `wedding.js:148,150,160`: su iPhone ombre e rilievi non sono sfumati. Da rifare senza `filter`.
- *Solo su telefono vero:* H.264 a 720×900 (900 non è multiplo di 16: provare anche 720×896), tempi, memoria, calore, colori; MP4 senza audio in WhatsApp e Telegram; GIF in Gmail, Apple Mail, Outlook.
- *Mai provato:* il contenitore MP4. `bench.html` conta i byte, non crea un file. Inoltre la GIF ha `repeat: 0`, cioè gira all'infinito: AC13 vuole che si fermi.

**Prova più economica:** una pagina usa e getta su una preview Vercel (serve https), nomi finti, mai su main. Un pulsante crea MP4 e GIF e mostra secondi e MB; un secondo condivide; la GIF si manda a mano a tre caselle. Passa se: ≤ 20 s per gruppo, 10 gruppi di fila senza ricarica, video che parte nelle due chat. Se fallisce: video dal computer, o Q3 da rivedere. `question-for-developer` Q-1.

**ARC-2 — Chi è solo al party riceve l'email del party ma apre l'invito al matrimonio (AC5 contro AC13).** In un gruppo misto il link è uno e la pagina mostra prima il matrimonio: chi tocca "Apri l'invito" nell'email del party vede l'invito rivolto ad altri. Proposta: il pulsante dell'email del party aggiunge `?invito=party`, che sceglie solo quale invito si vede per primo; valore non valido = regola di AC5.

## Da fare (8)

**ARC-3 — "Export JSON con le scelte" (Scope) non esiste più.** Tolta con R-18 (ADR-0002:104). Proposta: togliere la frase.

**ARC-4 — Immagine nell'email: allegato interno (cid), con regole per il file.** Un indirizzo ospitato è un file pubblico con i nomi (contro Q3); `data:` non va in Gmail (caniemail). `EmailMessage` va esteso con gli allegati (`types.ts:6`).
- Vercel: richiesta massima 4,5 MB su Hobby (docs, 2026-12-11): una GIF di 2,1 MB passa.
- Non una server action: il limite è 1 MB, globale, e il repo non lo alza (`guests/schemas.ts:25`). Serve una route POST con controllo di `Origin`, sessione e `guests/write`.
- Dal browser arrivano solo id, tipo di invito e GIF; il resto lo compone il server. Controlli: ≤ 3 MB, firma GIF, dimensioni attese.
- **Manca un AC:** il server non sa leggere i nomi nell'immagine. Il browser manda l'impronta dei dati usati (nomi, data, ora, luogo, stile); se non è quella attuale, niente invio e si rifà il file.
- Una email per persona, come AC13. La GIF si carica una volta per invito. Ogni invio può durare 25 s (`gmail.ts:17`): la route non ne inizia altri a tempo quasi finito e il browser richiede i rimasti.

**ARC-5 — Registro degli invii proprio, con esito incerto anche per l'interruzione (AC14, AC15).** `notification_log` non va riusato: conta nei 50 al giorno e dopo 15 minuti **riprende** un invio rimasto a metà (`20261201300000:118,474-485`), cioè un possibile doppione. Proposta: tabella nuova; prenotazione atomica per persona e invito prima di spedire, con il conteggio dei 300 nella stessa transazione; una prenotazione mai chiusa diventa "Non sappiamo se è partita" (da scrivere in AC15).

**ARC-6 — Limite di Gmail (BR8).** Google: oltre 500 email al giorno, blocco da 1 a 24 ore (support.google.com/mail/answer/22839). 300 + 50 promemoria regge; il tetto di 1500 al mese non vale per gli inviti. Mancano: (a) oggi ogni 550 è uguale (`gmail.ts:71`): per distinguere "limite raggiunto" da "indirizzo rifiutato" va letto il codice esteso; (b) le prove contano nei 300; (c) molti messaggi quasi uguali da una casella nuova rischiano lo spam o il blocco: consigliare prima pochi invii; (d) le risposte arrivano alla casella dedicata (`.env.example:40`). `question-for-developer` Q-2.

**ARC-7 — "Prepara il video di chi viene dopo mentre si manda il precedente" (AC10) non è garantito.** Aprendo WhatsApp la pagina va in secondo piano e il telefono può fermarla; il file è solo in memoria. Proposta: prepara il successivo **solo in primo piano** e, se il file si perde, lo rifà. Anche AC14: "pagina aperta e in primo piano", meglio da un computer.

**ARC-8 — "Invito superato" (AC11): di cosa, e con quali dati salvati.** Chi ha avuto solo il link vede sempre i dati attuali: non è superato. Lo è chi ha ricevuto un **file**, ma AC10 non registra il passaggio 1. Proposta: a video condiviso o email inviata si salvano data, ore, luogo e, per i nomi, solo id delle persone e impronta (motivo: "I nomi sono cambiati"), cancellati con la persona (BR12). Il video scaricato vale come mandato solo se la coppia lo conferma.

**ARC-9 — Primo secondo e prestazioni (AC6, AC7, NFR).** Misurato: three.js + effetti + 6 scene = 201 KB gzip. AC6 (prima l'invito) e "risposte leggibili entro 2 s" si contraddicono. Proposta: entro 2 s si vedono la busta con i nomi (HTML/CSS dal server, come DES-2/3) e "Salta" funzionante. Il motore si carica subito dopo, non al tocco su "Apri", mai con "riduci movimento". "Fluido" = ≥ 30 fps medi sui telefoni della prova; sotto 20 fps nel primo secondo si riduce la risoluzione, poi versione ferma; anche se il contesto WebGL si perde. CSP: basta `media-src 'self' blob:` per l'anteprima del video.

**ARC-10 — Caratteri e nomi lunghi (BR1, Leggibilità).** Cormorant Garamond, corsivo e Italiana = 87 KB (latin), più latin-ext. Il controllo attuale è 4 file/120 KB **per tema** (`check-font-budget.ts:17`): serve un budget separato, solo con l'invito. Italiana non ha latin-ext: per uno sposo "Łukasz" serve un ripiego. Il prototipo carica i caratteri con un testo fisso (`main.js:15`): vanno caricati con i nomi veri. `line()` rimpicciolisce su una riga fino a 10 px: le due righe di BR1 sono da fare, con una misura minima nella GIF.

## Note (4)

**ARC-11 — Dati della pagina.** Estendere `rsvp_page` con una chiave `invitation` (null se spenti) è additivo e reversibile: il codice vecchio ignora le chiavi nuove (`public-rpc.ts:96-99`), quello nuovo sullo schema vecchio legge null. **Nessuna sotto-pagina** `/rsvp/{token}/…`: il controllo del 404 neutro copre un solo segmento (`proxy.ts:47`). Il ritorno dalla lista nozze (`?esito=`) salta l'invito.

**ARC-12 — Conservazione.** L'app non conserva file, ma restano copie nella posta inviata di Gmail e sul telefono di chi condivide: da dire nella guida; aggiornare ADR-0002 (l'email ora serve a scrivere agli invitati).

**ARC-13 — Dipendenze nuove (Gate B):** three (MIT), gifenc (MIT, ferma al 2022), un contenitore MP4: mediabunny (MPL-2.0); mp4-muxer è deprecata. Tutte solo nel browser.

**ARC-14 — AC da rendere verificabili:** AC7 "non parte entro 5 s" (da quando: dal tocco su "Apri"); AC9 durata massima e peso (proposta ≤ 60 s, ≤ 8 MB); AC13 peso GIF (obiettivo ≤ 1,5 MB, massimo 3; il ≤ 1 MB di DES-11 si decide con la prova); AC15 "quando si può riprendere" = 24 ore dal più vecchio invio contato.

## Tre passi
D'accordo: prova di ARC-1, poi pagina, chat, email, ognuno con migrazione additiva. Il passo 1 vale da solo. L'email per ultima: è spenta in produzione e non si ritira. La GIF non usa `VideoEncoder`: se il video fallisse sui telefoni, il passo 3 può precedere il 2.

## Domande per lo sviluppatore (risposta proposta)
- **Q-1** Quali telefoni avete (modello e versione), e potete aprire una pagina di prova e mandarvi un video? **Sì, prima di approvare il piano.**
- **Q-2** Le risposte degli invitati alle email vanno bene nella casella Gmail dedicata? **Sì, se la guardate**; altrimenti un indirizzo di risposta vostro, che gli invitati vedranno.

## Risposte F1 (product-owner, 2026-12-22)
- ARC-1: accettata. Prova sui telefoni prima del Gate B, con i tuoi criteri (NFR); Q-1 diventa la richiesta in fondo al brief. `filter` e contenitore MP4 vanno nel piano.
- ARC-2: accettata (AC5).
- ARC-3: accettata, frase tolta.
- ARC-4: accettata. Nel brief l'esito (AC14: con dati cambiati l'animazione vecchia non parte; peso); cid, route e controlli nel piano.
- ARC-5: accettata (AC15, AC16: invio interrotto = esito incerto); tabella nel piano.
- ARC-6: accettata (BR8: prove nel conto, limite distinto da indirizzo rifiutato, prima pochi invii); Q-2 è Q7.
- ARC-7: accettata (AC11, AC15).
- ARC-8: accettata (AC12, AC10, BR12), con il segno unico "Da rimandare" al posto di "Invito superato".
- ARC-9: accettata (NFR Prestazioni, AC7); soglia dei 20 fps e CSP nel piano.
- ARC-10: accettata per l'esito (BR1, Leggibilità); budget dei caratteri e caricamento nel piano, misura minima in `design.md`.
- ARC-11: accettata; nel brief solo il ritorno dalla lista nozze (AC6), il resto nel piano.
- ARC-12: accettata (BR12, NFR Privacy).
- ARC-13: presa in nota, si decide al Gate B.
- ARC-14: accettata (AC7, AC9, AC14, BR8). I 60 s sono la soglia oltre cui si propone il solo messaggio.
