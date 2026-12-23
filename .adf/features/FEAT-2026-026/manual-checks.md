# FEAT-2026-026 — prove a mano (solo con un telefono)

<!-- QA, T14. Da compilare al rilascio: chi, quando, esito. Solo dati finti: un invitato finto con la tua email, mai un invitato vero. Le prove automatiche e quelle in browser sono in reviews/qa-3.md. -->

Obbligatorie **prima del primo invito a un invitato vero** e, per le righe dell'uscita 3 e 4, prima di "Manda a tutti". Si rifanno quando cambia il servizio email. Chi: lo sviluppatore, con il suo iPhone e, se ce l'ha, un Android.

Preparazione: in produzione, un invitato finto (nome "Prova", email tua), un gruppo finto con tre nomi (adulti, un bambino, un neonato), data e luogo scelti. Il link si apre solo dopo "Manda l'invito" (copia link va bene).

## Uscita 2 — pagina dell'invitato (mandare il link e aprirlo)

| # | Cosa | Come | Esito, chi, quando |
|---|---|---|---|
| 1 | Il link apre l'invito dentro WhatsApp | Incolla il link in una chat con te stesso e toccalo: si apre il browser interno di WhatsApp. Busta con i nomi, "Apri", animazione, "Rispondi". | |
| 2 | Come sopra in Telegram e Messenger (se li usi) | Stessa prova nel browser interno. Se l'animazione non parte deve comparire la carta ferma entro 5 secondi. | |
| 3 | Safari su iPhone | Apri lo stesso link in Safari: nessuna barra bianca o nera ai bordi (area sicura), la busta sta tutta, i nomi non toccano i bordi. | |
| 4 | Velocità vera | Dal tocco sul link alla busta con i nomi: a occhio sotto 2 secondi con 4G. Poi "Apri": l'animazione non scatta; se scatta e a metà si ferma sulla carta ferma, va bene ma segnalalo. | |
| 5 | Carattere | I nomi sono in corsivo elegante, non nel carattere di sistema (se è di sistema il font non è arrivato: riprova con rete lenta e annota). | |
| 6 | Pulsanti con il pollice | "Apri", "Salta", "Rispondi", "Rivedi l'invito" si toccano al primo colpo con una mano. | |
| 7 | Indietro | Dal browser interno, "Indietro" torna alla chat (non resta dentro l'invito). | |
| 8 | Risparmio dati | Con il "risparmio dati" acceso e con "riduci movimento" (Impostazioni → Accessibilità): carta ferma subito, "Rispondi" funziona. | |
| 9 | Rispondere davvero | Rispondi sì per tutti: arriva la conferma, poi riapri il link: pagina di oggi con "Rivedi l'invito". | |
| 10 | Gruppo con più inviti | Dividi il gruppo con "Scegli tu", mandane due: ogni link mostra solo i nomi del suo invito. | |
| 11 | Lo stile e i colori | Per ciascuno dei sei stili guardane uno in anteprima nell'app e sullo stesso link da telefono: i colori della carta ferma e dell'animazione sono gli stessi. | |

## Uscita 2 — la coppia sul telefono

| # | Cosa | Come | Esito |
|---|---|---|---|
| 12 | Scheda Inviti | Invitati → Inviti: Riepilogo, Aspetto, Messaggi in colonna, niente scorrimento laterale, anteprima che parte da sola. | |
| 13 | Condividere da iPhone | "Invia il link di…" → Condividi: si apre il foglio di sistema con testo e link; dopo l'invio compare "Condiviso il…" con Annulla. Annulla davvero: il link torna alla pagina di oggi. | |
| 14 | Tastiera | Scrivere la frase con la tastiera del telefono: i pulsanti dati non finiscono sotto la tastiera. | |

## Uscita 3 — video in chat (prima di mandarlo a invitati veri)

Con un iPhone e, se c'è, un Android. Solo invitati finti (per esempio Anna, Luca e Marta) e chat con te stesso.

| # | Cosa | Come | Esito (iPhone / Android) |
|---|---|---|---|
| 15 | Il video in WhatsApp | Manda l'invito a te stesso: il video parte, è nitido e i nomi si leggono (non ha suono). | |
| 16 | Il testo sotto il video | Sotto il video ci sono testo e link? Se mancano, tieni premuto, "Incolla": devono essere già copiati. | |
| 21 | Annullare la condivisione | Tocca "Manda l'invito" e chiudi senza scegliere la chat: non deve comparire "Condiviso il". | |
| 22 | Condividere e tornare | Manda davvero e torna nell'app: c'è "Condiviso il" con "Annulla", e una riga in "Inviti mandati". | |
| 23 | Bloccare il telefono | Mentre dice "Preparo il video…" blocca lo schermo, aspetta un minuto e sblocca: riprende e arriva a "Video pronto". | |
| 24 | Un telefono più vecchio | Prepara un video e segna quanti secondi ci mette; se non riesce, "Manda solo il messaggio" deve funzionare. | |
| 25 | La coda con tre invitati | "Altro > Invia i link": mandane uno, chiudi, riapri: riparte dagli altri due; mandali. | |

Per il team:

| # | Cosa | Come | Esito |
|---|---|---|---|
| 17 | Safari e Chrome del Mac | Il foglio arriva a "Video pronto" senza blocchi. Annotare i secondi. | |
| 26 | Il segno parte con il pannello aperto | Link mai mandato: tocca "Manda l'invito" e **lascia aperto** il pannello di condivisione; da un altro dispositivo il link apre già l'invito. Chiudi il pannello: il link torna alla pagina di prima. | |
| 27 | Pannello che non risponde mai | Se succede, annotare telefono e app. Se la pagina era sparita ed è tornata, dopo circa 4 secondi compare "Condiviso il" con "Annulla". Se non era mai sparita, lo stesso succede dopo circa 45 secondi; fino ad allora i pulsanti restano su "Un attimo…". | |

## Uscita 4 — email (da fare prima di "Manda a tutti")

Circa un quarto d'ora. Aggiungi un invitato finto, per esempio "Prova Anna", con un **tuo** indirizzo, senza gruppo. Servono la data scelta e le email accese. Per rimandare la stessa email: **Manda di nuovo**, poi conferma. Alla fine elimina l'invitato **definitivamente**.

| # | Cosa | Come | Esito |
|---|---|---|---|
| 18 | Gmail | Tocca **Manda per email**, guarda l'anteprima e manda. In Gmail, sul telefono e sul computer, l'email è uguale all'anteprima: nome degli sposi come mittente, animazione, testo, nomi, data, luogo, pulsante. L'animazione si muove una volta e si ferma. | |
| 28 | Mail dell'iPhone | Apri la stessa email nell'app Mail: l'animazione parte, i nomi si leggono, niente esce dallo schermo. | |
| 29 | Tema scuro | Metti il telefono in modalità scura e riapri l'email: ogni scritta si legge bene, anche quella del pulsante. | |
| 30 | Immagini bloccate | Spegni le immagini (Gmail sul computer: Impostazioni, "Chiedi prima di visualizzare le immagini esterne"; iPhone: Impostazioni, Mail). Se l'immagine non c'è, si leggono lo stesso nomi, data, luogo e pulsante. Se si vede comunque, va bene: è dentro l'email. Poi rimetti com'era. | |
| 20 | Spam | L'email è nella posta in arrivo e non nello spam. Se è nello spam, segnalalo **prima** di mandare agli altri. | |
| 31 | Il pulsante | Tocca **Apri l'invito**: si apre l'invito con il nome giusto. Rispondi, poi guarda in Invitati: la risposta c'è. | |
| 19 | Outlook (solo se hai un account) | Può mostrare solo la prima immagine, ferma: va bene se ha i nomi e il resto è uguale. | |

Se cambi servizio email (da Gmail a Resend o al contrario), rifai almeno 18, 20 e 31.

Annota sempre: telefono, sistema, browser, data. Un'anomalia va a QA come QA3-n con una foto.
