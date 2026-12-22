# Code review 1 - FEAT-2026-023 (commit fbbc028)

Verdetto: **approvato con richieste** (nessun blocking, 3 should, 5 note). Nessun brief né piano: ho giudicato contro il log (3 voci approvate). Non ho eseguito e2e né DB.

## Esito sui punti chiesti

- **Chi legge l'anteprima, cosa arriva al client**: niente di privato. `guestView` passa solo da `pickGifts` (chiavi id, kind, name, url, price_cents, state); note, "promesso da", nomi di chi prenota e importi delle quote non entrano (il test lo controlla con `JSON.stringify`). Le props di `GuestPreview` sono solo `couple` e `gifts`. Letture con il client dell'utente (RLS).
- **Può prenotare?** No, né con né senza JS. Il pulsante è `type="button"`, la sezione non ha campi di testo (Invio non invia) e l'`action` è un client `async () => GIFT_IDLE`: non esiste un percorso verso la server action pubblica. L'e2e clicca con `force` e controlla le righe in `gift_reservations`. Manca solo la prova senza JS (vedi N2).
- **GiftSection reale**: `preview` vale `false` di default; l'unica differenza sul ramo reale è `aria-disabled` con `|| preview` (uguale a prima). `useReportUnavailable` e `GiftClosedContext` hanno un default senza provider: fuori da `UnavailableBoundary` va bene.
- **Parità `guestView` con SQL**: interruttore spento (SQL restituisce null, l'anteprima mostra comunque la lista con l'avviso: scelta voluta e dichiarata), voci cancellate fuori, `gifts_received` cancellati non contano, prenotazioni contate tutte (la RPC elenca tutte le righe, anche di ospiti poi eliminati, come `gift_item_taken`), Quota sempre `open`, `price_cents` null per le Quote: tutto uguale. **Eccezione: l'ordinamento, vedi S2.**

## Should

**S1 - `src/features/email-texts/send-test.ts:22-26` - l'indirizzo viene da `getClaims()`, quindi può essere vecchio dopo un cambio email.**
Scenario: la persona cambia email, conferma, e subito apre Anteprima e preme "Mandami una prova": il JWT firmato porta ancora la email precedente (si aggiorna solo al refresh del token, fino a circa un'ora). La prova va al vecchio indirizzo, che può non essere più suo, e la UI scrive "Prova inviata a <vecchio>". Il documento promette "al tuo indirizzo di accesso". L'app ha già una notifica `email_changed` proprio perché il cambio è un evento che conta.
Fix: leggere l'indirizzo con `db.auth.getUser()` (chiamata al server Auth, valore corrente) e usare `user.email`; tenere `getClaims` solo se serve. Aggiungere un test con claims e utente diversi.

**S2 - `src/features/gifts/guest-preview.ts:19-20` - l'ordinamento perde i microsecondi.**
`Date.parse` tronca ai millisecondi (verificato: `.123456` e `.123999` danno lo stesso valore) mentre SQL ordina `created_at, id` con precisione al microsecondo. Due voci create a meno di 1 ms una dall'altra (import, due richieste in parallelo) possono uscire in ordine diverso dalla pagina vera; l'`id` fa da spareggio solo nel caso di tempi uguali al ms. Raro, ma la parità è proprio lo scopo della funzione e l'e2e non lo vede (le voci del seed hanno tempi distinti).
Fix: confrontare i `createdAt` come testo normalizzato (stesso offset, 6 cifre frazionarie) oppure leggere i microsecondi dalla stringa e usarli prima dell'`id`. Aggiungere un test con `.123456` e `.123400`.

**S3 - `src/features/email-texts/actions.ts:54-59` - nessun limite proprio (non concordo del tutto con la scelta del log).**
La tesi "solo i due partner" è vera per l'uso normale, ma l'azione è raggiungibile anche da una sessione rubata o da un ciclo di richieste di un partner, e ogni invio consuma la quota del provider (Resend gratuito: 100/giorno) **fuori** dal tetto di 50/giorno dell'app (`email-e-job.md`, riga 87, lo dichiara: "fuori dal conteggio"). A quota esaurita falliscono i promemoria e, peggio, le email di recupero e di sicurezza (stesso mittente). Il danno è piccolo ma il rimedio costa poco.
Fix minimo: un intervallo per persona (per esempio 30 s e un tetto giornaliero basso, 10) con un contatore su DB, come fa il login (`features/auth/login.ts`); risposta "Aspetta un momento" con un nuovo motivo `"wait"`. Se si preferisce non farlo, almeno registrare la scelta come rischio accettato nel log con questo motivo (oggi dice solo "la usano solo i due partner").

## Note

- **N1 - `src/features/email-texts/EmailPreview.tsx` (area esito)**: `Alert` ha già `role="alert"` e sta dentro un `div aria-live="polite"`: lo screen reader legge due volte, e il successo viene letto come allarme. Altrove (`regali/anteprima/page.tsx`) si passa `role="status"`. Fix: `role={test.failed ? "alert" : "status"}` sull'`Alert` e togliere l'`aria-live` dal contenitore (o tenerlo solo per lo stato). Inoltre lo stato "Invio in corso…" cambia solo l'etichetta del pulsante, non è annunciato nella regione viva.
- **N2 - test**: `gift-section.test.tsx` non è stato toccato: nessun test unitario che `preview` dia `type="button"` e `aria-disabled`; l'e2e prova solo il caso con JS. Un test unitario con `renderToString` (senza JS) coprirebbe il "senza JavaScript" in modo deterministico. Manca anche un test per l'accesso negato: la protezione di `/regali/anteprima` senza `gifts/read` è implicita (la RPC `gift_reservations_list` lancia `42501`, `loadReservations` lo trasforma in `GiftsLoadError` non infra, la pagina fa `redirect("/regali")`). Funziona, ma chi toccasse `loadReservations` (per esempio con un degrado come in `regali/page.tsx`) aprirebbe la pagina a chi non ha il permesso e RLS restituirebbe liste vuote. Fix: controllo esplicito `has_permission(gifts, read)` come `canReadGifts` e un test della redirect.
- **N3 - `send-test.ts:40-46` / `EmailPreview.tsx`**: tutti i fallimenti dell'invio sono muti: né log né codice distinguibile (`resend_http_429` e `invalid_recipient` diventano lo stesso "Riprova tra un attimo"). Un log con solo il codice fisso di `sent.error` (nessun indirizzo, nessun testo) rispetta la regola sui dati personali e rende diagnosticabile un problema di chiave o quota.
- **N4 - parte testo della prova**: `html` ha i link tolti, ma `text` conserva `Entra: https://example.test/anteprima` (verificato in `templates/recovery.ts`): un client lo rende cliccabile. L'host è riservato e non risolve, quindi è inerte, ma la prova "recupero" nel corpo è identica a una vera e solo l'oggetto dice "[Prova]". Fix: sostituire l'URL nella parte testo con "(link di esempio)" e aggiungere una riga "Email di prova" all'inizio di html e text.
- **N5 - `EmailPreview.tsx`**: l'esito resta visibile dopo aver cambiato i campi; non c'è test di componente per gli stati del pulsante (inviando, forbidden, off, errore); li coprono solo l'unit di `sendTestEmail` e un e2e del caso felice. `aria-disabled={test.sending}` produce `aria-disabled="false"` quando è libero: valido, ma meglio `|| undefined` come in `GiftSection`.

## Bene

Destinatario solo dalla sessione (l'azione non accetta `to`, lo schema zod scarta le chiavi estranee), permesso `email_texts/write` verificato prima di comporre, `try/catch` che non lascia uscire testi, oggetto su una riga garantito da `singleLine` dei sender, risposta d'errore senza testi del provider, e2e che controlla il destinatario nella casella Mailpit e che nulla venga salvato. Intestazione del confronto: `flex-wrap` minimo e un e2e con asserzione sullo scorrimento orizzontale a 320 px.

## Risposte (2026-12-22)
- S1 corretto (`getUser`), S2 corretto con test. N1, N3, N4, N5 corretti; N2: aggiunto l'e2e per chi non ha `gifts/read`.
- S3 rischio accettato: la usano solo i due partner collegati, solo verso il proprio indirizzo. Da rivedere quando si accendono le email, insieme alla scelta del fornitore.
