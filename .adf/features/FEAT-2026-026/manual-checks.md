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

## Uscita 3 — chat con il video (da fare prima di "Manda l'invito" con il video)

| # | Cosa | Come | Esito |
|---|---|---|---|
| 15 | Video vero in WhatsApp | Manda a te stesso il video con la didascalia: si vede, si sente (muto va bene), i nomi si leggono, 720 × 900. | |
| 16 | Testo sotto il video | Dopo la condivisione manca il testo? Incollalo: il testo deve essere già copiato (iPhone lo perde spesso). | |
| 17 | Safari e Chrome del Mac | Il video si prepara e il foglio arriva a "Video pronto" senza blocchi. Annotare i secondi. | |

## Uscita 4 — email (da fare prima di "Manda a tutti")

| # | Cosa | Come | Esito |
|---|---|---|---|
| 18 | Gmail e Apple Mail del telefono | L'email con GIF, testo, pulsante e riga fissa; con le immagini bloccate restano alt, nomi, data, luogo e pulsante. | |
| 19 | Outlook (se hai un account) | Primo fotogramma al posto della GIF, stesso resto. | |
| 20 | Spam | L'email di prova non finisce in spam con il servizio scelto; rifare cambiando da Gmail a Resend. | |

Annota sempre: telefono, sistema, browser, data. Un'anomalia va a QA come QA3-n con una foto.
