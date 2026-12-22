# Revisione codice 1 — FEAT-2026-025 (trasporto Gmail)

Commit rivisto: 4616333. Taglia S, nessun brief né piano: criteri presi da `log.md` e dalla richiesta.
Letto nodemailer 10.6.1 in `node_modules/nodemailer/dist/cjs/smtp-connection/index.js`. Nessun test eseguito, nessuna rete.

**Verdetto: modifiche richieste** (2 blocking, 4 should, 4 note). Con le email spente oggi non c'è rischio in produzione, ma la garanzia "mai due volte" dichiarata nel log non regge.

## Blocking

**B1. `gmail.ts:52-53` — il ramo `command === "DATA"` non scatta mai per i guasti di rete.**
nodemailer segna `command: "CONN"` su ogni timeout (connessione, saluto, `SOCKET_TIMEOUT`: righe 437 e 1065) e su ogni chiusura improvvisa (righe 864, 1041). `command: "DATA"` esce solo con una risposta del server (`EMESSAGE`/`EENVELOPE`, righe 1961-2005), che ha già un `responseCode` e finisce nel ramo `gmail_smtp_NNN`.
Scenario: Gmail prende il testo, poi la connessione tace per 15 s (`socketTimeout`) durante la risposta al `.` finale. L'errore è `ETIMEDOUT`/`CONN`, quindi `gmail_network_error` con `retryable: true`. La mail può essere già partita.
Il test usa una forma che nodemailer non produce (`ETIMEDOUT` + `DATA`): passa, ma non prova niente.
Fix: non dedurre la fase dall'errore. Tenere un flag di fase (per esempio ascoltare gli eventi del transport) oppure decidere solo per "certamente non partito" (`ECONNREFUSED`, `EDNS`, `ETLS`, `CONNECT_TIMEOUT`, `GREETING_TIMEOUT`, `EAUTH`, risposte 4xx/5xx) e trattare tutto il resto come esito incerto. Rifare il test con gli errori veri.

**B2. `run-daily-job.ts:365-373` + `gmail.ts:11-14` — `retryable` non lo legge nessuno, quindi "non si riprova" non è vero.**
`grep retryable` in `src` non trova consumatori, solo produttori. Il job chiama sempre `db.fail`, e `claim` (migrazione `20261201300000`, righe 407, 474-522) riprende le righe `failed` fino a 5 tentativi con lo stesso `batch_key`. Per Resend il duplicato è fermato dalla `Idempotency-Key`. Per Gmail non c'è niente.
Scenari di doppio invio ai due sposi:
- timeout dopo il testo (B1): `fail` e il giorno dopo `resumed`, la stessa email parte di nuovo;
- `markSent` fallisce o la funzione viene uccisa a 60 s tra l'invio e `markSent`: la riga `claimed` scade dopo 15 minuti, poi `resumed` (il commento a riga 379 conta su una chiave che qui non esiste).
Fix: aggiungere a `EmailSendResult` un esito "incerto" (per esempio `maybeSent: true`) e fare in modo che il job lo registri come inviato o come `failed_final`, non come `failed` da riprendere. Una mail persa è meglio di due, come scrive il log. In alternativa correggere il log e accettare il rischio, decisione dello sviluppatore. Invito e recupero non riprovano da soli: lì il rischio è solo il messaggio "non partita" quando forse è partita (nota N3).

## Should

**S1. `ambienti-e-rilascio.md:246` — la prova indicata non esiste.**
"Opzioni > Testi delle email > Anteprima > Mandami una prova": in `src` non c'è nessun invio di prova. Le anteprime sono di sola lettura. Chi segue la guida non trova il pulsante e non può verificare la connessione da Vercel, che il log lascia da controllare all'attivazione. Fix: indicare una prova reale (invito al partner o "Invia di nuovo" in Opzioni > Invito, poi il recupero del codice).

**S2. `email-e-job.md:19` e `README.md:32` restano indietro.**
"due implementazioni reali: smtp e resend" e "Email con Resend solo quando esiste un dominio" ora sono falsi. Aggiornare. Inoltre `email-e-job.md:90` dice che il job è idempotente: va precisato che con Gmail lo è solo sul ledger (vedi B2).

**S3. Nessun test sulla configurazione di rete (`gmail.ts:56-71`).**
Nessun test controlla host, porta 465, `secure: true` o i timeout. Togliere `secure` o aggiungere `tls: { rejectUnauthorized: false }` lascerebbe tutti i test verdi. La verifica del certificato dipende dai default di nodemailer, che ho controllato (nessun `rejectUnauthorized` nel codice di nodemailer, `servername` impostato a `smtp.gmail.com`). Fix: spiare `nodemailer.createTransport` e fissare le opzioni, e controllare che `tls` non ci sia.

**S4. Tempi fuori scala (`gmail.ts:66-68`).**
`socketTimeout: 15_000` vale per ogni comando: nel caso peggiore 10 s di connessione, 10 s di saluto e circa 8 comandi da 15 s, cioè più di 60 s. Il recupero ha un limite suo di 20 s (`RECOVERY_TIMEOUT_MS`): oltre, la risposta all'utente è già andata e l'invio continua senza log, fino alla fine di `after()`. Il cron (`maxDuration` 60) invia in serie e non ha un budget di tempo: con Gmail irraggiungibile bastano 6 invii da 10 s per farlo uccidere, anche a metà di un invio (vedi B2). Con pochi destinatari al giorno è improbabile. Fix: un limite totale per invio (per esempio 12 s con `Promise.race` o un `AbortSignal`) e, nel job, un tetto di tempo prima di avviare un nuovo invio.

## Note

**N1. `gmail.ts:44-46` — `EAUTH` copre anche risposte temporanee e blocchi di Google.**
`454 4.7.0 Too many login attempts` o `534 5.7.9` (accesso da una posizione nuova) escono come `gmail_auth_failed`, e la guida dice "password sbagliata o revocata". Diagnosi fuorviante, non un rischio. Si può aggiungere nella guida "o Google ha bloccato l'accesso".

**N2. `app-config.ts:97-99` — la regola `^[a-z]{16}$` è un controllo debole.**
Una password dell'account di 16 lettere minuscole passa. Il commento e il log ("la password dell'account è rifiutata") promettono più di quello che garantisce. Dirlo in guida. Il nome mittente è pulito bene (`"`, `\`, `<`, `>`, CR, LF tolti; nodemailer codifica il resto), nessuna iniezione di intestazioni.

**N3. Invito: "non partita" può essere falso.**
In caso di esito incerto (B1) `deliverInvite` risponde `not_sent`, l'utente preme "Invia di nuovo", `rotate_invitation` invalida il primo link. Il danno è piccolo (arriva la seconda con il link valido), ma il messaggio può dire una cosa non vera.

**N4. `senders.test.ts:170` — l'indirizzo finto è composto con `join` per aggirare `check-test-emails`.**
Il controllo (`scripts/check-test-emails.ts`, repository pubblico) esiste proprio per fermare indirizzi fuori da `@example.test`. Qui si aggira di proposito. Meglio un'eccezione esplicita in `ALLOWED_ADDRESSES` o una costante a parte, scritta e motivata, non un trucco. Nessun segreto reale nei test; la password finta è `abcdefghijklmnop`.

## Verificato e a posto

- Segreti e indirizzi: `failure()` restituisce solo codici fissi (`gmail_auth_failed`, `gmail_smtp_NNN`, `gmail_network_error`); il messaggio di nodemailer non esce. Il test con messaggio contenente indirizzo e password lo prova con `toEqual`. nodemailer non stampa niente senza `logger`. Le stringhe di `reason` non hanno valori. Il recupero registra `send:<codice>`: `safeCode` accetta i tre codici (max 24 caratteri).
- `readEmailConfig` non viene mai passato a componenti client: sempre solo `.enabled`.
- TLS: porta 465 con `tls.connect`, `servername` impostato, verifica del certificato attiva per default.
- Interruttori: `emailEnabled`, `getEmailSender`, il tipo `transport` e `ci.yml` (solo `smtp`) sono coerenti. Il job controlla `transport !== "none"`. Le variabili assenti lasciano le email spente.
- `smtp` resta vietato su `VERCEL_ENV=production`; `gmail` no, come deve essere.
- Dipendenza: `nodemailer` è in `dependencies`, versione fissa.

## Risposte (2026-12-22)
- B1, B2, S2, S3, S4 corretti: vedi `gmail.ts`, `run-daily-job.ts`, i test "with real connections" e quello del job. Tetto complessivo di 25 s per invio.
- S1: il pulsante arriva con FEAT-2026-023, che va su `main` prima.
- Nota `EAUTH`: un 4xx ora è ritentabile. Le altre note restano, senza effetti pratici.
