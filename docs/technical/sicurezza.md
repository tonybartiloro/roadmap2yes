# Sicurezza

Questo documento raccoglie le regole di sicurezza dell'app, i loro limiti e i rischi accettati per R1. Ogni rischio residuo ha un identificativo (R20, R26, R27) che rimanda al piano di FEAT-2026-001.

Il repository è **pubblico**: niente dati reali di invitati, niente segreti, niente email vere, né nel codice né nei log CI.

## Modello in breve

- La **RLS** e i privilegi di colonna sono l'unico confine di autorizzazione. Vedi [Architettura](architettura.md#autorizzazione).
- La **chiave segreta** di Supabase è usata solo in sette ambiti server-only (il sesto è il recupero del codice, FEAT-2026-020; il settimo è il servizio email, FEAT-2026-026). Vedi [Architettura](architettura.md#la-chiave-segreta).
- I **cookie di sessione** sono `httpOnly`. Vedi [Cookie](#cookie).
- Le intestazioni di risposta limitano indicizzazione, framing e referrer. Vedi [Intestazioni](#intestazioni).

## Ordine DB-prima per le operazioni sugli account

Le operazioni che creano, cambiano o cancellano un account Auth seguono una regola: **prima la mutazione nel database con il JWT dell'utente, poi la chiamata admin con la chiave segreta, solo sull'id restituito dal database**. Mai l'ordine inverso.

Il database fa tre cose nel primo passo: blocca le righe, ricontrolla lo stato, scrive l'evento di account e restituisce il bersaglio. Così la decisione è sua, e nessun account attivo può essere toccato da una chiamata admin basata su uno stato vecchio.

Regole:

- mai un id ottenuto da una ricerca per email (`auth_user_id_by_email` serve solo al bootstrap) né da `wedding_partners.user_id` letto a parte;
- le funzioni restano chiamabili con il JWT, e il database decide. La chiave segreta serve solo a eseguire;
- se la chiamata admin fallisce, si compensa o si riprova: l'ordine di partenza non si rovescia.

| Operazione                             | 1. Database (JWT)                                                                                                                           | 2. Admin (chiave segreta)                                                                                                    | Se il passo 2 fallisce                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Creare il partner con codice           | `create_invitation(email,'code')`: controlla che l'account sia riutilizzabile, crea o riconsegna l'invito, scrive `partner_account_created` | `createUser` se manca l'account, poi lega l'id con `create_invitation`; oppure `updateUserById` su un account riutilizzabile | "Non riuscito, riprova": ripetere converge                                             |
| Invito via email                       | Token generato dal server; al database arriva solo l'sha256                                                                                 | `createUser` senza codice se serve, poi l'invio                                                                              | Invito pendente, "Invia di nuovo"                                                      |
| Accettare l'invito (`/invito/[token]`) | `invitation_by_token(hash)`, solo chiave segreta: blocca, controlla pendenza e scadenza                                                     | `updateUserById(user_id, password)`, login, `accept_pending_invitation`                                                      | Il link resta valido finché non è accettato: ripetere converge                         |
| Cambiare l'email del partner in attesa | `update_partner_email`: rifiuta se è già entrato, restituisce `target_user_id` e `old_email`                                                | `updateUserById(target, { email })`                                                                                          | Compensazione: `update_partner_email` con la vecchia email, poi errore                 |
| Revocare il partner in attesa          | `revoke_invitation`: rifiuta se accettato; restituisce `delete_user_id` solo se riutilizzabile                                              | `deleteUser(delete_user_id)`                                                                                                 | Revoca completata, account orfano senza membership; ripetere restituisce di nuovo l'id |
| Codice temporaneo                      | `authorize_account_op('set_temp_code')`: sceglie il bersaglio e scrive `temp_code_set`                                                      | `updateUserById(target, { password, app_metadata: r2y_must_change_code = true })`                                            | Evento senza cambio: falso allarme accettato                                           |
| Cambio del proprio codice              | Verifica del codice attuale, poi `authorize_account_op('change_own_code')` (evento `code_changed`)                                          | `updateUserById(self, { password, r2y_must_change_code: false })`, poi nuovo login                                           | Evento senza cambio (sicuro): errore e nuovo tentativo                                 |
| Cambio della propria email             | Verifica del codice attuale, poi `authorize_account_op('change_own_email')` (`email_in_use` o evento `email_changed`)                       | `updateUserById(self, { email, email_confirm: true })`, poi `sync_my_email`                                                  | Evento senza cambio. Se fallisce solo `sync_my_email`, la ripete il login              |

### Account riutilizzabile

Un solo predicato, `private.account_reusable(user_id, wedding_id)`, decide quando un account può ricevere un codice, cambiare email o essere cancellato da chi non ne è il titolare. È vero solo se l'account Auth:

1. esiste e non è cancellato;
2. non è mai entrato (`last_sign_in_at` nullo);
3. non ha membership in nessun matrimonio;
4. non è un fondatore (`r2y_founder`);
5. non ha un invito in sospeso di un **altro** matrimonio, né per id né per email.

### Eventi di account

- Li scrive **solo il database**, nella stessa transazione del passo 1, con `actor_id = auth.uid()`. Tipo e bersaglio dipendono dall'operazione e dallo stato, non da ciò che dichiara il chiamante.
- L'evento è scritto **prima** dell'operazione admin. Il rischio è un evento per un'operazione poi fallita: è accettato, perché un avviso in più è sicuro e uno mancante no.
- Il cambio diretto via API di Auth (R26) non produce eventi.

### Ordine dei lock

Tutte le funzioni prendono i lock nello stesso ordine:

1. lock advisory, se presenti (`create_wedding:uid`, `accept:uid`);
2. `weddings` (`for update`);
3. `wedding_partners`;
4. `invitations`;
5. inserimenti in `memberships` e `account_events`.

Le funzioni che partono da un id di invito leggono prima il `wedding_id` senza lock (è immutabile per trigger), bloccano il matrimonio, poi l'invito, e ricontrollano lo stato. Vale anche per le scelte: `choose_option` e `reopen_decision` bloccano `weddings` per primo, come le altre. Il ragionamento sui lock è scritto nell'intestazione delle funzioni nelle migrazioni.

Le corse coperte: se B accetta mentre A cambia l'email o revoca, la funzione del primo passo blocca l'invito e risponde `already_accepted` o `partner_already_joined`. Nessuna chiamata admin tocca un account attivo.

## Codici d'accesso

### Policy

- Il codice è la password di Supabase Auth: hashata da Supabase, mai salvata dall'app e mai nei log.
- **Lunghezza 10–72 caratteri** (72 è il limite di bcrypt), con almeno una lettera e una cifra. Il minimo a 10 è imposto dal server Auth e vale anche per chiamate dirette.
- L'app aggiunge: una lista di codici comuni (`content/weak-codes.ts`), il divieto di contenere la parte locale dell'email o il nome o il cognome.
- "Genera un codice" usa `crypto.getRandomValues` su un alfabeto senza caratteri ambigui: 12 caratteri in gruppi di 4.
- I campi sono `type="password"`, con mostra/nascondi e `autocomplete` `current-password` o `new-password`.

### Impostazioni di Supabase Auth

Locali (in `supabase/config.toml`) e remote (dal pannello, con la checklist nel [runbook](ambienti-e-rilascio.md#checklist-auth-remota)).

| Impostazione             | Valore                                | Perché                                                                                    |
| ------------------------ | ------------------------------------- | ----------------------------------------------------------------------------------------- |
| Registrazione pubblica   | Disattivata (`enable_signup = false`) | Solo chi ha un invito entra                                                               |
| Lunghezza minima         | 10                                    | Il login è raggiungibile da Internet                                                      |
| Requisiti                | Lettere e cifre (`letters_digits`)    | Idem                                                                                      |
| `enable_confirmations`   | Attiva ("Confirm email")              | Un cambio di email chiesto direttamente a GoTrue non si applica senza conferma            |
| `double_confirm_changes` | Attiva ("Secure email change")        | La conferma serve su **entrambi** gli indirizzi                                           |
| `secure_password_change` | Attiva ("Secure password change")     | Un cambio di codice diretto richiede una sessione di meno di 24 ore, o un nonce via email |

Le tre impostazioni di indurimento sono state **approvate dallo sviluppatore il 2026-11-24 (P2)**. Non richiedono un fornitore email: l'app non usa `PUT /user` per codice ed email, e `admin.updateUserById` con `email_confirm: true` non è toccato.

### Cosa offre Supabase e cosa no

Offre: hash bcrypt, limite per IP sul login (circa 30 richieste ogni 5 minuti per IP, configurabile), requisiti del codice, stesso messaggio per email inesistente e codice sbagliato.

Non offre, sul piano gratuito: blocco dell'account dopo N errori, controllo delle password trapelate (a pagamento), CAPTCHA (solo con un servizio esterno, rimandato).

## Limitatore di accesso

Il limitatore applicativo protegge il percorso dell'app (la server action di login). Il percorso diretto a GoTrue con la chiave pubblicabile non è protetto da lui: per quello valgono il limite per IP di Supabase e la robustezza del codice (R20).

Funzionamento di `signIn(email, code)`:

1. validazione zod;
2. se l'email è quella di bootstrap, `ensureBootstrapUser()` (vedi [Residui](#residui-accettati-r27));
3. `login_gate(chiave_email, chiave_ip)` con la chiave segreta: se una chiave è bloccata risponde "Troppi tentativi. Riprova tra 15 minuti.", **uguale per qualunque email**;
4. `signInWithPassword` dal server, con i cookie di sessione;
5. errore: `login_record(failure)` e "Email o codice non corretti.";
6. successo: `login_record(success)`, che azzera il contatore dell'email **solo se non è bloccata**. Un blocco attivo non si cancella né si accorcia con un successo, e la chiave IP non si azzera mai da un successo.

Dettagli:

- `login_record` si chiama solo se il gate era aperto: un tentativo bloccato non scrive righe. Niente righe per email casuali.
- Un successo arrivato mentre un blocco è attivo (una raffica di tentativi paralleli) è onorato: il codice era giusto e la sessione è già emessa. Il blocco resta per gli altri tentativi.
- Un 429 di GoTrue è mappato sullo stesso testo dei troppi tentativi.

Soglie (configurabili; default tra parentesi):

| Variabile                      | Default | Significato                             |
| ------------------------------ | ------- | --------------------------------------- |
| `R2Y_LOGIN_MAX_FAILURES_EMAIL` | 5       | Errori per email nella finestra         |
| `R2Y_LOGIN_MAX_FAILURES_IP`    | 20      | Errori per IP nella finestra            |
| `R2Y_LOGIN_LOCK_MINUTES`       | 15      | Durata del blocco, uguale alla finestra |

Le chiavi sono HMAC-SHA256 (non l'email in chiaro, non l'IP in chiaro). Non c'è storico oltre la finestra.

**IP del client.** Si legge `x-vercel-forwarded-for`, poi `x-forwarded-for` (primo valore), poi `x-real-ip`. Il valore deve essere un IP valido, altrimenti è `null`. Vedi i residui R27.

## Recupero del codice e testi della coppia (FEAT-2026-020, ADR-0009)

- **Sesto ambito della chiave segreta**: solo `src/features/auth/recovery.ts`. Fa quattro cose: chiama `recovery_take`, chiama `generateLink` di tipo `recovery`, legge la riga `wedding_partners` dell'utente restituito da Auth, legge tema e testi di quel matrimonio. Non scrive su nessuna tabella e non accetta id dal chiamante. Lo tengono la regola ESLint (`ADMIN_ALLOWED_SCOPES`) e `tests/unit/recovery-scope.test.ts`.
- **Risposta uguale**: l'azione risponde sempre con la stessa frase e non aspetta limiti, ricerca o invio (`after()`). Il tempo di risposta non rivela se l'account esiste.
- **Limiti propri** (`recovery_take`, solo `service_role`): 5 per indirizzo e 20 per rete in 15 minuti; 10 per indirizzo in 24 ore; finestre mobili. Contano anche gli indirizzi sconosciuti. Riceve solo impronte HMAC-SHA256 (chiave segreta, prefisso `r2y-recovery:`, IPv6 al /64). Un rifiuto non scrive nulla, quindi non allunga il blocco. Se la funzione non risponde, non parte nulla.
- **Conservazione**: le righe contano 24 ore. Ogni chiamata, accettata o rifiutata, cancella per prima le righe più vecchie di 24 ore. Senza nuove chiamate restano, inutilizzate.
- **Token e link**: il link `/auth/conferma?token_hash=…&type=recovery` esiste solo nell'email. Non va mai in log, audit o risposte. I log contengono solo codici; l'oggetto di `generateLink` (con `action_link` ed `email_otp`) non viene registrato.
- **Testi della coppia**: il trigger `email_texts_0_check` rifiuta ogni scrittura senza partner collegato (`42501`) e applica le regole dei testi (B10) anche alle scritture dirette. Permesso `email_texts` solo per `partner`, nessun `DELETE`. L'audit registra chi, quando e quale email, mai i testi (B6). Un testo non può togliere parti fisse, link o avvisi. Una lettura che fallisce dà il predefinito e un log con il solo codice.
- **Giro di sicurezza**: ogni modifica a `recovery.ts` o a `recovery_take` si controlla contro ADR-0009.

## Servizio email (FEAT-2026-026, ADR-0010)

- **Settimo ambito della chiave segreta**: solo `src/lib/email/service-store.ts`. Chiama due RPC riservate a `service_role`: `email_service_read` (anche la riga accesa, senza argomenti) e `email_service_report` (segna un guasto). Nessun grant sulla tabella. Lo tengono la regola ESLint (`ADMIN_ALLOWED_SCOPES`) e un test sul sorgente. Nessun altro file importa `service-store` e `secret-box`, salvo `service.ts` e `features/email-service/{run,actions}.ts`.
- **Cassetta cifrata.** `email_services.secret_box` contiene la password o la chiave cifrata con AES-256-GCM (IV casuale, dati associati = matrimonio + servizio). La colonna non ha grant per nessun ruolo. La chiave di cifratura è derivata da `RSVP_LINK_SECRET` con HKDF-SHA256, contesto `r2y-email-service:v1`: per leggere il segreto servono sia il database sia quella variabile.
- **Il segreto non torna mai indietro**: né nello stato del modulo, né negli errori, né in `use-form-draft`, né nei log. `logging.serverFunctions: false` evita che `next dev` scriva gli argomenti delle action.
- **Si salva solo dal server**, mai con una scrittura diretta della sessione dell'utente: la server action controlla il permesso (`email_service` in scrittura, solo `partner`) prima di ogni lettura, poi il codice d'accesso, poi la prova accettata dal servizio, e solo allora scrive con l'id di chi agisce. Con permesso negato la cassetta non viene nemmeno letta.
- **Codice d'accesso** (`verifyCurrentCode`, con il suo limitatore) per una password o chiave nuova **e** per un indirizzo di invio o di risposta diverso da quello salvato (SEC-4): chi ha una sessione rubata non può dirottare le risposte degli invitati.
- **Prove limitate nel database** (`email_service_test_take`): 5 in 10 minuti e 20 in 24 ore per matrimonio. Un limite per istanza non reggerebbe su Vercel.
- **Accesso rifiutato = email spente.** Un rifiuto in un invio qualunque (`gmail_auth_failed`, oppure un 401 o 403 di Resend con il nome di un suo errore) segna il guasto con `email_service_report`: Home avvisa "Le email non partono." e la pagina chiede di riscrivere la password. Un 401 o 403 che non è di Resend (firewall, proxy) non segna nulla (SEC4-2). Nemmeno 534 5.7.14 di Gmail, "entra dal browser" (SEC4-6): le email si fermano ma Home non avvisa; che cosa fare è nella Guida.
- **Avviso ai due partner.** Ogni cambio (password o chiave, accensione, spegnimento, rimozione) manda un'email a entrambi dal servizio in uso, dopo la risposta e senza valori, e crea un evento in Novità. È best effort: se l'invio fallisce il cambio resta.
- **Stati.** `loadEmailService()` risponde `on`, `off` o `unknown`; non lancia mai, con limite di 1,5 s. `unknown` (database lento o fermo) non è `off`: le pagine non dicono "spente", il recupero non parte e lascia un codice nei log, il job non prenota nulla e fallisce (lo vede il controllo settimanale).
- **Limiti.** Job: 50 al giorno, 20 con Resend (così 80 per gli invitati più 20 stanno nei 100 gratuiti). Email agli invitati: 300 in 24 ore con Gmail (fino a 400), 80 con Resend (fino a 1000), vedi [Email agli invitati](#email-agli-invitati-feat-2026-026-uscita-4).
- **Rotazione di `RSVP_LINK_SECRET`**: la password o la chiave salvata non si legge più, le email si fermano (anche il recupero del codice) e pagina e Home chiedono di riscriverla. I link RSVP già condivisi restano validi (vedi [Rotazione dei segreti](ambienti-e-rilascio.md#rotazione-dei-segreti)). Si fermano anche gli avvisi sul telefono, finché la pagina Avvisi non viene aperta e ogni telefono riacceso.
- **Una copia del database in un altro ambiente non può mandare nulla**: manca `RSVP_LINK_SECRET`.
- **Rilascio.** La migrazione e il deploy partono insieme al merge: per circa un minuto il codice nuovo può girare sullo schema vecchio, o il contrario, e lo stato è `unknown` (niente email, nessun errore per gli utenti). Poi torna normale.

## Residui accettati (R26, R27 e R28)

### R26 — sessione rubata e cambio diretto

Se una sessione viene rubata (per esempio con un XSS che agisce nella pagina), chi la usa può chiamare direttamente `PUT /user` di GoTrue e cambiare codice o email senza il codice attuale. Con le tre impostazioni P2 accese:

- l'email non cambia mai senza conferma su **entrambi** gli indirizzi;
- il codice si cambia direttamente solo entro 24 ore dal login.

**Residuo:** entro 24 ore dal login il codice si può ancora cambiare senza il codice attuale. Rimedi: il partner imposta un codice temporaneo, che chiude anche le sessioni del bersaglio; la CSP; il runbook dal pannello. Il cambio diretto non produce eventi in Novità. Approvato per R1 il 2026-11-24.

I cookie sono `httpOnly`: l'XSS può agire nella pagina, ma non leggere il refresh token (vedi [Cookie](#cookie)).

### R28 — dirottamento del recupero entro 24 ore da una sessione rubata (SEC-3)

Catena possibile con una sessione rubata del partner A, **entro 24 ore dal suo login**: 1) per R26 si imposta un codice nuovo senza quello attuale; 2) in Servizio email si scrive un proprio account Resend, con quel codice, e la prova passa; 3) lo si accende; 4) da `/accesso` si chiede il recupero per il partner B: il link passa dall'account dell'attaccante e vi si legge; 5) si imposta il codice di B. ADR-0010 ammette che il codice d'accesso ferma la catena solo dopo le 24 ore.

**Mitigazioni**: l'avviso a entrambi i partner per ogni cambio, l'evento in Novità, il codice temporaneo e le sessioni chiuse. **Residuo**: la finestra di 24 ore di R26 resta, e l'avviso è best effort. L'avviso parte dal servizio che era acceso **prima** del cambio, altrimenti da quello nuovo se è acceso (`notify.ts`). Rimedio facoltativo non fatto: rifiutare una password nuova se il codice è cambiato nelle ultime 24 ore. Rischio residuo noto, comunicato allo sviluppatore al Gate C dell'uscita 1.

### R27 — residui del limitatore e del bootstrap

R27 raccoglie quattro residui, tutti a rischio basso.

**(a) Bootstrap prima del gate.** Per la sola email di bootstrap, `ensureBootstrapUser` gira prima del gate. Chi conosce quell'indirizzo può distinguere il caso da una differenza di tempo (una query in più), e i tentativi bloccati la raggiungono. Il danno è limitato a un'email, che i partner conoscono già. Accettato per R1. Se servirà, il gate va separato dal login.

**(b) IP affidabile solo dietro Vercel.** Su Vercel la piattaforma sovrascrive `x-forwarded-for` e `x-real-ip` con l'indirizzo vero del client, quindi il primo valore è affidabile. Fuori da Vercel (`next start` dietro un altro host, o un CDN che aggiunge valori) l'intestazione è controllabile dal client:

- chi attacca può cambiare IP a ogni richiesta e aggirare il limite per IP;
- chi attacca può anche far bloccare un IP innocente.

Il limite per **email** non dipende dall'IP e resta valido. In più: IPv6 è più debole perché un attaccante può ruotare dentro un /64, e senza un IP utilizzabile il gate per IP è aperto (il controllo vero è il token a 256 bit degli inviti). **Non mettete un altro proxy davanti all'app senza rivedere questa regola.**

**(c) La chiave segreta è anche la chiave HMAC del limitatore.** Ruotare `SUPABASE_SECRET_KEY` azzera tutti i contatori del limitatore: è un effetto benigno, ma va sapere che succede. Dai digest salvati nel database non si ricava la chiave, perché HMAC non è reversibile. Però la chiave segreta esce dall'ambito admin e finisce su un percorso raggiungibile da chiunque. Un segreto dedicato per il limitatore, con ripiego sulla chiave segreta, sarebbe una modifica piccola e non è ancora stata fatta.

**(d) Il cambio di codice obbligatorio è una regola di navigazione, non di autorizzazione.** Il proxy rimanda alla pagina di cambio, ma chi ha il flag può ancora chiamare altre server action per id. Nessun buco di autorizzazione: la RLS resta il confine, e il flag forza solo a cambiare un codice che l'altro partner ha impostato. Vale solo per la navigazione.

### Altri residui documentati

- **Token dell'invito nel percorso.** Vedi [Token di invito](#token-di-invito-nel-percorso).
- **Lettura con la chiave segreta in `peekInviteToken`.** Vedi [Lettura con la chiave segreta](#lettura-con-la-chiave-segreta-in-peekinvitetoken).
- **Limiti dei piani gratuiti.** Nessun blocco degli account, nessun CAPTCHA, nessun backup scaricabile. Il piano gratuito non è verificato di nuovo a ogni release: va riletto alla creazione di servizi nuovi.

### Residui del recupero (B8 e B9)

- **B8 — blocco per un giorno.** Chi conosce il vostro indirizzo può esaurire il limite di 10 richieste in 24 ore e bloccare il recupero via email per un giorno. Rischio accettato (Q6): resta il codice temporaneo impostato dall'altro partner. Il limite protegge anche le email gratuite di Resend (100 al giorno), che servono a promemoria e inviti.
- **B9 — endpoint pubblico di Supabase.** `/auth/v1/recover` di Supabase resta raggiungibile e non si può spegnere. Chi lo chiama direttamente, senza passare dall'app, può capire se un account esiste: succede già oggi e questa modifica non lo peggiora. Perché da lì non partano email agli utenti, l'SMTP personalizzato di Supabase resta spento anche con Resend acceso (ADR-0009). Accettato.

## Bootstrap del primo utente

- Le variabili `R2Y_BOOTSTRAP_EMAIL`, `R2Y_BOOTSTRAP_ACCESS_CODE` e `R2Y_BOOTSTRAP_ROLE` sono solo server-side, mai `NEXT_PUBLIC_`, mai nel repository.
- Il bootstrap è **create-only**: se l'utente esiste, non fa nulla. Un codice cambiato in app non viene mai sovrascritto.
- Il codice di bootstrap è un segreto in Vercel: consigliato cambiarlo al primo accesso e poi togliere `R2Y_BOOTSTRAP_ACCESS_CODE` (non serve più).
- Cambiare `R2Y_BOOTSTRAP_EMAIL` crea un **nuovo** fondatore. È voluto.
- Il bootstrap gira prima del gate del limitatore per la sola email di bootstrap: vedi il residuo (a) in [R27](#r27--residui-del-limitatore-e-del-bootstrap).

Dettagli operativi nel [runbook](ambienti-e-rilascio.md#primo-utente-bootstrap).

## Cookie

I cookie di Supabase sono impostati con:

- `httpOnly: true`: non leggibili da JavaScript nella pagina;
- `sameSite: lax`, `path: /`;
- `secure: true` quando il sito è su Vercel (`VERCEL` definita) o `NEXT_PUBLIC_SITE_URL` inizia con `https://`. In locale e nei test e2e, su http, è falso.

Non esiste un client Supabase nel browser: l'app parla con Supabase solo dal server, quindi `httpOnly` non rompe nulla.

## Token di invito nel percorso

Il link d'invito è `/invito/[token]`: il token sta nel **percorso dell'URL**.

- Il token è casuale a 32 byte, generato dal server. Il database conserva solo il suo sha256.
- Vale 7 giorni o finché non viene accettato. Dopo l'accesso non serve più.
- La pagina è `no-store`, `noindex`, e il proxy mette `Referrer-Policy: no-referrer` su `/invito/*`.
- Il codice dell'app non scrive mai il token nei log.

**Residuo (code-16 REV-8):** il percorso dell'URL finisce nei log delle richieste della piattaforma di hosting (Vercel) e nella cronologia del browser. Dura fino al primo accesso o per 7 giorni. Non si risolve nel codice; il rischio è accettato per R1.

## Lettura con la chiave segreta in `peekInviteToken`

La pagina `/invito/[token]` mostra solo il nome di chi invita e un'email mascherata. Per farlo, `peekInviteToken` in `features/accounts/admin-ops.ts` legge `invitations` e `wedding_partners` con la chiave segreta, usando id che il database ha restituito.

**Residuo (code-16 REV-7):** è una lettura di tabelle con il client che bypassa la RLS, più ampia di "chiamata admin + un RPC". Gli id non vengono dall'utente, quindi il rischio è basso. Miglioria possibile: un RPC solo-chiave che restituisce nome e email mascherata. Accettato per R1. Da FEAT-2026-022 il permesso su `invitations` copre solo `id`, `wedding_id` ed `email`: l'impronta del token non è leggibile.

## Token di disattivazione delle email

I link di disattivazione sono firmati con HMAC-SHA256 usando `EMAIL_LINK_SECRET` (almeno 32 caratteri). La firma copre un contesto fisso, il tipo (`reminders` o `digest`) e l'id dell'utente. Non c'è email né nome nell'URL.

- Il GET non cambia nulla; la conferma è un POST.
- Ruotare `EMAIL_LINK_SECRET` rende non validi tutti i link già inviati. Gli utenti possono comunque disattivare le email da Opzioni > Promemoria.

## Guida: lettura dei file e Markdown

La Guida legge i file di `docs/functional` e li mostra nell'app. Le regole di sicurezza:

- **Nessun percorso dall'input.** Lo slug nell'URL è accettato solo se coincide con un nome reale della cartella. `/guida/../x`, `..%2F…`, più segmenti o nomi fuori elenco rispondono "Pagina non trovata" (vedi [Architettura](architettura.md#guida-duso-guida)).
- **Nessun HTML grezzo.** Il renderer usa `skipHtml` e non include `rehype-raw`: un tag nel Markdown non diventa mai markup.
- **Link esterni** `http(s)` e `mailto`: nuova scheda con `rel="noopener noreferrer"`. Link `javascript:`, ancore e percorsi fuori cartella sono testo semplice.
- **Contenuto pubblico.** I file sono nel repository pubblico: devono contenere solo testi funzionali, senza dati reali, segreti o indirizzi veri (regola già valida per tutto il repository).
- **Accesso.** La Guida sta nell'area autenticata, con la stessa regola di default-deny delle altre pagine. Un utente anonimo viene portato all'accesso (e2e in `login.spec.ts`).

## Avvisi sul telefono (FEAT-2026-039, ADR-0022)

- **Decimo ambito della chiave segreta**: solo `src/features/alerts/push-store.ts`, cinque funzioni `push_*` e nessuna tabella.
- **Indirizzi di invio**: solo i servizi di notifica noti, controllati dal database e dal server; nessun rimando seguito.
- **Dispositivi**: la coppia vede i propri, senza indirizzo né chiavi del browser; un altro matrimonio non legge e non toglie niente. Si tolgono con Esci, con l'uscita dal matrimonio e con un codice temporaneo. Il cambio del proprio codice (anche dal recupero) scollega gli altri dispositivi e ne ferma gli avvisi (`push_keep_only`).
- **Testo**: di norma solo il numero delle risposte; il nome dell'invito solo se scelto sul dispositivo. Mai diete o allergie. Nei log solo codici (`[push] http_403`).

## Intestazioni

- `noindex` su tutto, anche sul login.
- `frame-ancestors 'none'` (niente iframe).
- CSP di base. Una CSP con nonce è un passo successivo (vedi ADR, follow-up).
- `Referrer-Policy: no-referrer` su `/invito/*`, `/auth/*` ed `/email/*`, perché il token sta nel percorso o nella query. Su `/rsvp/*` il `no-referrer` vale per la pagina neutra 404 e per il 429; la pagina con il modulo usa `same-origin` (ADR-0003, D15), perché con `no-referrer` l'invio senza JavaScript fallisce.
- Le pagine autenticate sono dinamiche e non vengono messe in cache (una regola di lint vieta `use cache` nelle aree autenticate). Le risposte di uscita e quelle delle pagine con token sono `no-store`, così il pulsante Indietro non mostra dati dopo l'uscita.

## Dati personali degli invitati (ADR-0002)

Sono i primi dati di persone che non usano l'app: nomi, telefoni, email, note (anche allergie). Le regole, con la motivazione, sono nell'[ADR-0002](../adr/0002-dati-personali-invitati.md).

- **Solo RLS.** L'area `guests` è solo per `partner`, con `read`, `write` e `delete`. Nessun grant né policy per `anon`, ora e in R-04. Famiglia e planner non hanno righe. I pgTAP negano l'accesso ad `anon`, a un altro matrimonio e a `family`/`planner`.
- **Cancellazione vera.** Il `DELETE` è permesso dalla RLS solo su righe già eliminate logicamente e con `guests/delete`. Le chiavi esterne dei membri si azzerano (`on delete set null`).
- **Audit senza dati personali.** `audit_row` esclude `first_name`, `last_name`, `phone`, `email` e `notes` di `guests`, e `name` di gruppi e tavoli. Il test pgTAP controlla `audit_log.old_data` e `new_data` dopo insert, update, delete e svuota. Le tabelle non entrano in "Novità". Da FEAT-2026-010 l'audit registra anche posizione, forma, posto, testimone e sposo: sono dati strutturali, come tavolo e gruppo.
- **Nessun valore nei log né negli errori.** Le server action restituiscono codici e messaggi fissi, mai `message` o `details` di Postgres. Le RPC sollevano codici stabili (`invalid_row`, `too_many_rows`, `payload_too_large`, `group_deleted`, `table_deleted`) e `42501` per i dinieghi. Un test di integrazione spia `console` e non trova valori.
- **Nessun dato reale nel repository.** Il seed `supabase/seeds/04_guests.sql` usa nomi inventati, telefoni finti ed email `@example.test`. Una guardia Vitest (`tests/unit/guests-seed.test.ts`) e `check:test-emails` lo verificano.
- **Residui accettati.**
  - REV-8: se una scrittura diretta viola un vincolo, Postgres scrive nei propri log la riga ("Failing row contains (...)"). L'app non lo restituisce né lo registra, ma i log del fornitore lo conservano fino alla rotazione.
  - I backup gestiti da Supabase ruotano da soli.
  - I file CSV o JSON già scaricati dalla coppia restano sul loro dispositivo.
  - Residuo noto, non introdotto da R-06 (SEC-11): l'audit di `wedding_partners` (R-01) registra nome, cognome ed email delle parti. Va chiuso con una voce di backlog che esclude le tre colonne, da aprire a cura dello sviluppatore. R-06 non lo cambia.
- **Revisione.** Il round di sicurezza del reviewer ha riguardato la migrazione e le server action (code-2, REV-5..10). È un requisito del piano prima del merge.

## Pagina pubblica RSVP (ADR-0003)

La pagina `/rsvp/{token}` è l'unica area pubblica che legge e scrive dati di terzi. Le regole, con la motivazione, sono nell'[ADR-0003](../adr/0003-link-rsvp-token-derivato-accesso-pubblico.md). Qui c'è il quadro di sicurezza.

- **Token derivato.** Il token è `HMAC-SHA256(RSVP_LINK_SECRET, "r2y-rsvp:v1:" + id del link)`. Il database conserva solo lo sha256 (`token_hash`), che non si legge né compare in audit. Il server ricalcola il link per la coppia e confronta l'hash: se non coincide, il foglio chiede di rigenerarlo.
- **Accesso solo con la chiave segreta.** Le RPC pubbliche (`rsvp_gate`, `rsvp_page`, `rsvp_submit` e, da FEAT-2026-016, `rsvp_gift_choose`) hanno `EXECUTE` solo per `service_role`, nessun grant per `anon`. `src/features/rsvp/public-rpc.ts` è il quinto ambito che importa `admin.ts`. Espone solo quelle funzioni e restituisce codici, mai messaggi di Postgres.
- **Insiemi di chiavi chiusi.** Ogni RPC pubblica restituisce solo le chiavi previste. Il test pgTAP ne controlla l'insieme esatto: nessun altro invitato, contatto, nota, lato o tavolo.
- **Tempo dal server.** La scadenza usa `resolveNow()`, mai un orario della richiesta. Il cookie di test `r2y-test-now` è ignorato senza `E2E_CLOCK` e su Vercel.
- **Limiti (BR9).** Chiave IP = HMAC con contesto `r2y-rsvp:ip:` (IPv6 ridotto al /64). Link non validi: 10 per IP in 15 minuti, poi blocco di 15 minuti (429 in apertura). Invii: 20 per link in 15 minuti. Un token valido non è mai bloccato dal limite per IP. IP assente: nessun limite per IP, resta quello per link.
- **Risposte.** Link che non funziona in apertura: 404 neutro dal proxy, byte identici per ogni causa. Invio su un link che non funziona: stessa pagina neutra con stato 200, perché una server action non cambia lo stato HTTP. Il messaggio di blocco compare nel modulo.
- **Log.** Il codice non scrive token, hash, note, stato o id negli errori. Il browser riceve solo codici. Un test di integrazione spia `console`.
- **Dati di salute.** Preferenze alimentari e nota sono fuori dall'audit, da "Novità" e dai log. Nessun invio da link genera un evento di analytics.
- **Colonne esplicite.** Le letture di `rsvp_links` elencano sempre le colonne, mai `select('*')`: la colonna `token_hash` non è leggibile da `authenticated` e un `*` farebbe fallire la query invece di tacere (REV-105).
- **Residui accettati.** Sono elencati in una tabella sotto: si accettano per il rischio e l'uso del link, e sono tracciati nella revisione di sicurezza di F3.

| Residuo                                                                                                                                                                                                                                                                                                  | Perché si accetta                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Il token sta nel percorso: resta nei log delle richieste di Vercel (breve conservazione su Hobby, visibili solo al proprietario) e nella cronologia del browser (D5, ADR-0003 §8)                                                                                                                        | Residuo dichiarato. Il codice non lo scrive mai nei log                                                                                                                                                  |
| Il blocco per IP blocca solo i token sbagliati e non limita le ricerche da un IP già bloccato verso link validi (REV-114)                                                                                                                                                                                | Il limite non ferma il probing: lo ferma il token da 256 bit                                                                                                                                             |
| Fuori da Vercel `clientIp` si fida del primo valore di `x-forwarded-for`, quindi è falsificabile (REV-115). In locale e nei test l'IP è sintetico (QA-2)                                                                                                                                                 | Stessa regola del limitatore di login; su Vercel è affidabile                                                                                                                                            |
| Le anteprime dei messenger e i crawler leggono l'HTML completo di un link valido (REV-120)                                                                                                                                                                                                               | L'anteprima è statica e senza nomi; `noindex` resta                                                                                                                                                      |
| La CSP mantiene `script-src 'unsafe-inline'`. L'escaping di React è l'unica barriera contro XSS su una pagina con dati di salute; nessun punto di iniezione trovato                                                                                                                                      | Vedi il follow-up della CSP con nonce                                                                                                                                                                    |
| L'id dell'invitato nella pagina è l'`id` reale di `guests` (REV-121)                                                                                                                                                                                                                                     | È opaco per l'invitato e vale solo con il token e la RLS                                                                                                                                                 |
| Payload malformati su un token valido non hanno un limite (REV-119b)                                                                                                                                                                                                                                     | Il token valido non consuma il limite per IP; ogni chiamata fa solo una RPC                                                                                                                              |
| Degradi: gate con timeout di 3 s e fail-open; un link morto può rispondere 200 con la neutra; worst case del proxy 9 s; possibile doppio conteggio se la chiamata scade dopo la scrittura (REV-122)                                                                                                      | Solo con backend lento. Nessuna differenza di dati fra le cause                                                                                                                                          |
| Il token compare nel payload Flight della pagina, nel campo `$ACTION` e nel body del POST senza JavaScript                                                                                                                                                                                               | Stesso visualizzatore del link: nessuna esposizione in più                                                                                                                                               |
| Il Referer `same-origin` porta il percorso nei log delle richieste di asset del sito (log drain)                                                                                                                                                                                                         | Stesso pubblico e durata del primo residuo                                                                                                                                                               |
| Diete e note di tutti gli invitati stanno nel payload della lista per chi ha `guests/read` (REV-124)                                                                                                                                                                                                     | Stesso accesso della RLS; la coppia le vede già in Invitati                                                                                                                                              |
| Il link esce dall'app solo con Copia link, Condividi e WhatsApp: il messaggio WhatsApp con l'URL passa dalla query di `wa.me` e può restare nella cronologia (REV-126). La tastiera può inviare il campo con l'URL a servizi cloud (REV-125)                                                             | Scelta della coppia, sempre manuale. Lo spellcheck è disattivato sui campi con il link                                                                                                                   |
| `getLinkUrlAction` non ha limite di frequenza né audit                                                                                                                                                                                                                                                   | Solo chi ha `guests/write` può chiamarla; ricalcola il link e lo confronta con l'hash                                                                                                                    |
| La derivazione del token è un invariante dell'app, non del database: `rsvp_create_links` e `rsvp_rotate_link` ricevono `link_id` e `token_hash` dal client, quindi un partner può registrare l'hash di un token scelto da lui (solo nel proprio matrimonio; il foglio mostra poi "Nuovo link") (REV-104) | Il rischio resta nel perimetro della coppia. Regola per il codice futuro: derivare il token solo per un link letto tramite RLS (come fa `getLinkUrlAction`), mai per un `link_id` indicato dal chiamante |
| Finestra fissa dei limiti: al confine di due finestre un IP o un link può fare fino al doppio del limite (per esempio 20 link non validi, 40 invii per link) (REV-106)                                                                                                                                   | Il limite serve a frenare, non a contare con precisione; il token da 256 bit resta la difesa principale. Un IP `null` non ha limite per IP, come da P5                                                   |

## Risposte scritte dalla coppia (ADR-0004)

Le risposte inserite da `authenticated` passano solo dalle RPC della coppia (vedi [Modello dati](modello-dati.md#risposte-della-coppia-adr-0004)). La motivazione è nell'[ADR-0004](../adr/0004-risposte-della-coppia-annulla-e-scadenza.md).

- **Permesso.** Ogni RPC controlla `guests/write` del matrimonio di `auth.uid()` e che la persona sia viva. Nessun grant di scrittura sulle tabelle, nessuna policy di scrittura.
- **Eccezione a REV-7 (D7).** L'origine (`source`) e la data (`answered_at`) non si prendono dal client. Un solo caso le tiene come scritte: il ripristino di Annulla, con il flag di transazione `r2y.rsvp_restore` acceso solo da `rsvp_restore_responses` e spento prima di uscire. Le altre RPC che scrivono lo forzano a `off`.
- **Rischio accettato.** Un partner può far sembrare "dall'invitato" una risposta che ha scritto lui, nel proprio matrimonio. È accettato tra partner alla pari e documentato: la matrice di QA (`qa_rsvp_couple_security.test.sql`) prova che il valore falso è accettato solo per questo caso.
- **Dati sanitari.** Le preferenze e la nota non entrano nell'audit (`rsvp_responses` esclude `status`, `diet` e `diet_note`), né in "Novità", né nei log. `rsvp_settings` è in audit per intero perché non contiene dati personali.
- **Concorrenza.** Il gettone è `updated_at`, come stringa opaca: il client non lo parsa e non lo converte in `Date`, che perderebbe i microsecondi.
- **Orologio.** `p_now` viene dal server; gli istanti timbrati sono sempre `now()` del database.

## Costi delle location (FEAT-2026-006)

I costi e il numero per le stime seguono le regole delle decisioni. La voce in Soldi segue le regole di Soldi. Il modello è in [Modello dati](modello-dati.md#costi-delle-location-feat-2026-006).

- **Permessi.** Prezzi e `cost_items` si leggono con `decisions/read` e si scrivono con `decisions/write` del proprio matrimonio. `location_estimates` segue la stessa area. Anonimi e altri matrimoni sono negati. La voce del Budget si crea solo con `budget/write`, e il trigger chiede in più `decisions/read`: chi ha solo il Budget non può collegare una scelta che non vede.
- **Errore uniforme.** `location_not_chosen` è lo stesso per opzione inesistente, di un altro matrimonio, non leggibile, non location, non scelta o eliminata. Chi chiama non può capire quale caso sia. Il codice `23505` non è un errore di permesso: significa che la location ha già una voce viva nel Budget (l'app dice "È già nel Budget").
- **Solo aggregati.** `location_estimate_counts()` non restituisce mai una riga di invitato, un nome o una preferenza alimentare. Senza `guests/read` restituisce `null`, mai zero: un "nessuna persona" falso sarebbe un dato sbagliato. Il calcolo usa le stesse regole di Invitati e Presenze, con un test di parità.
- **Funzioni `private`.** L'unica funzione dello schema `private` eseguibile dai ruoli API è `private.cost_items_ok(jsonb)`, per `authenticated` e `service_role`: lo chiama il check di colonna con i diritti di chi scrive. Le altre (`cents_json_ok`, `cost_item_ok`, `convert_cost_cents`, `budget_item_guard_location`) non sono eseguibili dai ruoli API. Le usano trigger o altre funzioni `SECURITY DEFINER`, tutte con `search_path` fissato.
- **Storico e audit.** Lo storico di una scelta registra solo i nomi dei campi (`per_person_prices`, `cost_items`), mai importi o nomi di costi. `location_estimates` è in audit per intero, perché contiene solo numeri e nessun dato personale. Il totale non si salva in nessuna tabella e non si scrive nell'audit.
- **Conversione.** `convert_cost_cents()` accende `r2y.cost_convert` solo dentro la propria transazione e lo spegne prima di uscire. Lo storico tace mentre è acceso e nessun altro percorso lo imposta.

## Lista nozze (FEAT-2026-009)

La lista nozze contiene nomi di chi regala e importi: sono dati di terzi, come gli invitati, ma senza dati sanitari. Le regole sono quelle dell'[ADR-0002](../adr/0002-dati-personali-invitati.md), applicate con la stessa forma. Non serve un ADR nuovo (P7).

- **Solo RLS.** Area `gifts` in `private.role_permissions`, solo per `partner`, con `read` e `write`. Nessun `delete`: anche il partner non elimina per sempre (D11). Famiglia, planner, `anon` e altri matrimoni non hanno righe né grant. Nessuna RPC pubblica.
- **Nessun `DELETE`.** Né grant né policy di cancellazione: le voci e i ricevuti si eliminano in modo logico con `deleted_at`, e si ripristinano con Annulla.
- **Guardie con codici stabili.** Le regole tra le due tabelle sono in due funzioni `SECURITY DEFINER` con `search_path` fissato, eseguibili da nessun ruolo API (`revoke all` per `public`, `anon` e `authenticated`). Gli errori sono `P0001` con codice stabile (`item_deleted`, `amount_required`, `item_already_received`, `kind_locked`), mai un valore. Il negato dà `42501`.
- **Audit senza dati personali.** `audit_row` esclude `name`, `url`, `notes` e `promised_by` delle voci, e `giver`, `what` e `notes` dei ricevuti. Il registro dice chi, quando e l'operazione. Una allowlist pgTAP fallisce se compare una colonna nuova non classificata.
- **Nessun dato verso la pagina pubblica: superata da FEAT-2026-016.** Dalla pagina pubblica ora esce una parte della lista, solo con l'interruttore acceso: vedi [Lista nozze sulla pagina pubblica](#lista-nozze-sulla-pagina-pubblica-feat-2026-016). Resta vero che `anon` non legge né scrive le tabelle della lista.
- **Nessuna richiesta verso i link.** Il link inserito è solo testo. Si apre con `<a target="_blank" rel="noopener noreferrer">` e non con `next/link`, quindi niente prefetch. Il server non fa richieste verso l'indirizzo (né anteprime, né controlli).
- **Nessun valore nei log.** Le server action restituiscono codici e messaggi fissi, come per gli invitati; `mapGiftsError` non mostra mai `message` o `details` di Postgres.
- **Residuo.** Chi regala è testo libero, senza legame con gli invitati: un invitato rinominato o eliminato non cambia i regali (BR6).

## Lista nozze sulla pagina pubblica (FEAT-2026-016)

Sostituisce la parte di AC14 di FEAT-2026-009 che vietava ogni dato della lista verso la pagina pubblica. La decisione è nell'[ADR-0008](../adr/0008-lista-nozze-pagina-pubblica-scritture-col-token.md): è la prima scrittura di un invitato sull'area di un'altra funzione, e la prima lettura pubblica di dati della coppia oltre a nomi, data e luogo.

- **Superficie.** Le RPC pubbliche sono quattro, tutte solo `service_role`: `rsvp_gate`, `rsvp_page`, `rsvp_submit` e `rsvp_gift_choose`. La lista esce da `rsvp_page` (blocco `gifts`); la scelta entra da `rsvp_gift_choose(p_token_hash, p_ip_key, p_item_id, p_op, p_kind, p_now)`, che risponde con lo stesso blocco. `p_kind` è il tipo mostrato in pagina: se non coincide con quello attuale della voce non scrive nulla ed esito `gone`; un valore non valido dà `invalid_choice`. Il wrapper resta in `public-rpc.ts`.
- **Insieme di chiavi chiuso.** Il blocco `gifts` contiene solo: identificativo casuale della voce, tipo, nome, link, prezzo indicativo (solo per i regali con prezzo maggiore di zero, mai per le quote), stato per il destinatario (regali `mine`, `taken`, `available`; quote `joined`, `open`) e un solo `limit_reached`. Un test pgTAP ne controlla l'insieme esatto.
- **Invariante di privacy.** Mai note, "promesso da", ricevuti, "Da chi", obiettivi, raccolto, importi dei ricevuti, nomi o numero di altri destinatari, voci eliminate. Promesso, prenotato da altri e ricevuto danno lo stesso `taken` e la stessa risposta, in tutti i casi.
- **Interruttore.** Nessuna riga in `gift_settings` vuol dire acceso (decisione del 2026-12-20: l'app non è ancora distribuita, quindi non c'è un rilascio al buio da proteggere). Con l'interruttore spento la pagina non riceve dati della lista e ogni scrittura risponde `list_off`. La scadenza delle risposte non conta: conta solo che il link funzioni.
- **Nomi.** I nomi dei destinatari e lo stato "link attivo" arrivano solo dalla RPC `gift_reservations_list()` (STABLE), con `guests/read`. Senza, il testo è "un invitato". Nessun dato di `guests` passa in un'area senza quel permesso.
- **Anonimi.** `anon` non legge né scrive `gift_settings` e `gift_reservations`. Le scritture passano solo dalle funzioni col token.
- **Limiti separati.** Le azioni sulla lista hanno un contatore per link (`digest('gifts:' ‖ link_id)` in `private.rsvp_attempts`, stessi numeri di `rsvp_limits()`: 20 azioni in 15 minuti), diverso da quello delle risposte. Un blocco della lista non blocca le risposte. I link non validi contano sull'IP come oggi. Il limite di 5 regali vale solo quando prenota l'invitato: i ripristini e Annulla della coppia non sono mai bloccati.
- **Ordine dei lock.** L'invitato prende prima un lock advisory di transazione sul destinatario, poi `for update` sulla voce. La coppia blocca solo la voce, mai il destinatario, quindi non c'è un ciclo. Una richiesta tocca una sola voce. Le gare si decidono nel database, nell'ordine in cui le operazioni vengono registrate (BR10).
- **Senza JavaScript.** Post/Redirect/Get: 303 verso `/rsvp/{token}?esito=…#voce-{id}`, con un codice preso da una lista chiusa; ogni altro valore è ignorato. Un link che non funziona più non fa redirect: la pagina resa dal POST è quella neutra, con stato 200.
- **Audit e log.** Le righe contengono solo id; l'audit è completo, con `actor_id` nullo per l'invitato. Nessun token, id o scelta nei log dell'app, e nulla in "Novità".
- **Residuo accettato (Gate B del 2026-12-19).** Chi ha un link, anche inoltrato, può prenotare fino a 5 regali a nome del destinatario (20 azioni ogni 15 minuti), come già può rispondere per lui. Vale anche per le Quote, che non hanno un tetto: un link inoltrato può far partecipare il destinatario a ogni Quota, entro le 20 azioni ogni 15 minuti del contatore della lista. Non passa nessun importo. La coppia vede le partecipazioni e può toglierle o revocare il link. Per i regali, la coppia lo vede in "Prenotato da" e può togliere la scelta o revocare il link. Il gruppo non riceve avvisi (D7).
- **Pagina.** `noindex`, `no-store`, nessuna risorsa di terzi, nessuna richiesta verso i link inseriti: niente anteprime né prefetch. I link dei negozi si aprono con `rel="noopener noreferrer"`.

## Sala, posti e sposi (FEAT-2026-010)

Le regole sono nell'[ADR-0005](../adr/0005-righe-di-sistema-posti-e-versione-per-colonna.md). Si applicano le stesse regole di ADR-0001 e ADR-0002: RLS resta l'unico livello di autorizzazione.

- **Solo RLS per `guests`.** La RLS non cambia. Le colonne nuove seguono i grant: `witness` si scrive dal partner (insert e update), `seat_witnesses` in update. `spouse` e `spouses` non sono concesse a nessun ruolo degli utenti: solo il database le scrive.
- **Guardie degli sposi nel database.** Gli sposi non si eliminano, non cambiano tavolo, nome, gruppo o presenza. Le violazioni danno `P0001` con codici stabili (`spouse_locked`, `spouses_table_locked`, `spouse_presence_locked`). Le guardie valgono per ogni ruolo, anche per il proprietario del database.
- **Eliminazione futura.** Le guardie bloccano anche il `DELETE` fisico di uno sposo, del Tavolo degli sposi e della risposta di uno sposo. Una cancellazione futura (di matrimonio, di account o a mano) deve girare dentro una funzione `SECURITY DEFINER` che imposta `r2y.spouse_admin` (SEC-12). Senza, fallisce con `spouse_locked` o `spouses_table_locked`.
- **Flag di transazione.** `r2y.spouse_admin` e `r2y.spouse_sync` aggirano le guardie solo quando a scrivere non è un ruolo dell'app (`anon`, `authenticated`). Sono locali alla transazione: dopo il commit uno sposo torna protetto (SEC-8).
- **Funzioni admin non eseguibili.** `private.admin_mark_spouse` e `private.admin_unmark_spouse`, insieme alle guardie, non hanno grant per `public`, `anon`, `authenticated` né `service_role`. Le usa solo l'operazione una tantum, fuori dall'app, con l'OK dello sviluppatore. Non sono una funzione dell'app e non hanno un comando nell'interfaccia.
- **Trigger sui posti con un lock di tabella.** `guests_a_seat` (DEFINER) prende un lock `FOR NO KEY UPDATE` sul tavolo. Scatta anche su `INSERT` prima del controllo RLS: con un `wedding_id` falsificato e un UUID di tavolo indovinato, blocca per la durata di una singola istruzione una riga di un altro matrimonio. È lo stesso effetto del `FOR SHARE` di `guests_guard_refs`. Accettato: serve un UUID non indovinabile e il lock dura una sola istruzione. `seat` non è inseribile, quindi non c'è un oracolo sulla capienza (SEC-6).
- **Nessun dato personale nell'audit.** L'audit registra posizione, forma, posto, testimone e sposo, mai nomi, note o preferenze. Una allowlist pgTAP fallisce su ogni colonna non classificata. Il residuo di `wedding_partners` è descritto sopra, nei dati personali degli invitati.
- **Nessun valore negli errori.** Le server action restituiscono codici fissi (`seat_taken`, `seat_out_of_range`, `not_spouses_table`, ...). Un'azione singola su uno sposo, da codice vecchio, riceve un codice stabile che il codice vecchio mostra come messaggio generico.
- **Test.** La matrice di sicurezza (`qa_sala_sposi_security.test.sql`) copre sola lettura, altro matrimonio, `anon`, colonne non concesse, funzioni admin e guardie non eseguibili, `private` non esposto. Il contratto del codice vecchio è in `tests/acceptance/old-client.contract.test.ts` (To be confirmed: ancora in lavorazione con i test di QA, da chiudere alla fine di S5).

## Operatori dei costi (FEAT-2026-015)

Decisione: [ADR-0007](../adr/0007-operatori-conteggio-fra-aree.md). Un conteggio dell'area `budget` esce verso `decisions` solo come numero.

- **Funzione DEFINER** `location_operator_count()`: `execute` solo ad `authenticated` (revocato a `public` e `anon`), `search_path` fisso, nessun argomento. Legge il matrimonio del chiamante e richiede `decisions/read`; restituisce un solo intero, o `null` senza permesso. Mai nomi di fornitori, importi, ruoli o righe.
- **Esposizione accettata**: il numero di operatori contati, solo del proprio matrimonio, uguale per tutti chi può leggere le stime. L'elenco per fornitore resta sotto la RLS dell'area `budget`.
- **Regola per il futuro**: nessun altro numero derivato dall'area `budget` attraversa le aree senza un nuovo ADR. Ogni funzione DEFINER che legge `budget`, e ogni migrazione che tocca `other_cost_operators` o `other_costs`, si controlla contro ADR-0007.
- **Guardia**: `other_cost_operators_guard` controlla `budget/write` (`42501`) prima di leggere la riga, e rifiuta le scritture su un fornitore eliminato (`supplier_deleted`). `other_cost_id` è immutabile, quindi un ruolo non cambia fornitore.
- **Ruolo in testo libero, nell'audit**: il ruolo finisce in `audit_log`, che è append-only (SEC-5). Se qualcuno scrive il nome di una persona, una cancellazione non lo toglie dal log: è lo stesso compromesso dei nomi dei costi. Mitigazioni: il campo accetta solo il ruolo ("Il ruolo, non il nome della persona."), e nel repository solo dati finti.
- **Limite di 99 come tetto di coerenza** (SEC-4): non è una quota di spazio. Le righe eliminate restano, quindi chi crea ed elimina in ciclo può far crescere le righe e l'audit. Il rischio è di spazio sul piano gratuito. Il limite vale solo per l'inserimento, sotto un lucchetto per matrimonio.
- **Test di sicurezza**: `supabase/tests/qa_operators_security.test.sql` copre la matrice ruolo × operazione, `execute`, il ritorno intero, `search_path`, l'altro matrimonio e i facoltativi o eliminati.

## Invito animato sulla pagina pubblica (FEAT-2026-026)

Uscita 2, ADR-0003 (terzo bersaglio e chiave `invitation`), ADR-0008 (prenotazioni per invito), ADR-0011, ADR-0012. Round di sicurezza 1 e 2 con riscontri SEC2-1 e SEC2-7.

- **Un solo bersaglio per persona.** `private.rsvp_targets` dà a ogni persona viva gruppo, persona o invito, mai due. `rsvp_cover`, la creazione dei link e lo stato ne derivano: un link non può coprire più persone di quelle che la pagina dichiara. Ogni modifica a `rsvp_targets` o a `rsvp_cover` richiede un giro di sicurezza.
- **Privilegi delle tabelle nuove.** `rsvp_splits`, `rsvp_split_people`, `rsvp_name_order`, `invite_settings`, `invite_texts`: RLS con `guests/read`, `select` per `authenticated`, nessuna scrittura diretta; `anon` e `service_role` non ricevono nulla, con `revoke` esplicito (in locale `service_role` riceve tutto, in produzione nulla: l'errore non si vedrebbe). Le RPC di scrittura sono `SECURITY DEFINER`, con `guests/write`, `revoke` da tutti i ruoli e un solo `grant`. `rsvp_page` resta solo di `service_role`. I pgTAP leggono i privilegi dal catalogo (`qa_catalog_matrix`).
- **La chiave `invitation` di `rsvp_page` è un insieme chiuso** (AC8): `first`, `people` (gli id già presenti nella pagina, nell'ordine dei nomi), e per ciascun evento `style`, `palette`, `phrase`, `time`. Niente altri destinatari, contatti, stato di invio né l'istante del segno. Chi è solo al party non riceve la parte del matrimonio, e viceversa. `pickPage` ignora le chiavi sconosciute e un `invitation` malformata vale `null`, mai un errore. Un test sull'insieme esatto delle chiavi copre i casi: non mandato, mandato, persona, solo party, misto.
- **Il segno.** `rsvp_links.invite_at` apre l'invito: senza segno, `invitation` è `null` e la pagina è identica a quella di prima, senza importare nulla di nuovo. Si scrive **prima** che parta la condivisione (BR16). Pagina chiusa o risposta persa lasciano il segno: il foglio lo dice (`MARK_UNSURE`) e propone di riprovare. I segni sono al massimo 10 per link e fuori dall'audit (SEC2-5).
- **Intestazioni e CSP invariati.** L'anteprima è l'animazione viva, non un `<video>`; niente worker, niente risorse di terzi, caratteri serviti dall'app (`next/font`). Restano `noindex`, `no-store`, titolo e anteprima del link senza nomi.
- **Testo sempre come testo.** Nomi e frasi dell'invito sono resi come testo React o disegnati sul canvas, mai come HTML. I nomi nella carta ferma sono testo vero, letto una volta dal lettore di schermo.
- **Ripiego automatico.** Il livello dell'invito sta in un confine d'errore: se cade restano le risposte. `inert` si mette solo dopo l'idratazione e mai se il livello si è rotto (SEC2-3), così "Rivedi l'invito" non può chiudere fuori da una pagina utilizzabile.
- **Ganci di prova solo con `E2E_CLOCK`.** `window.r2yInvite` (`freeze`, `stats`) esiste solo se `isTestClockAllowed()`: `E2E_CLOCK=1` e `VERCEL` non definita. Su Vercel non c'è mai: lo decide il server (`src/lib/clock.ts`, con i test in `src/lib/clock.test.ts`) e lo passa alla pagina.

**Residuo accettato (SEC2-2).** Il link di un invito resta di quell'invito: chi lo ha ricevuto continua ad aprirlo anche se la persona a cui lo aveva mandato è stata spostata, e vede le persone che ci sono ora, con le loro risposte e note sul cibo. Il link **personale** di una persona, invece, la segue sempre e non mostra più chi ha lasciato. La conferma prima di salvare la divisione conta solo i link che smettono davvero di funzionare. Per separare davvero due persone serve **Nuovo link** sull'invito che si lascia; la Guida lo dice.

**Residuo noto (SEC2-9).** Se la persona che aveva ricevuto un link personale va nel cestino o è eliminata, quel link continua ad aprire l'invito per gli altri dello stesso invito, come succede già con i link di gruppo: altrimenti chi resta perderebbe il proprio. Lo chiude solo "Nuovo link".

## Inviti mandati e video (FEAT-2026-026, uscita 3)

Decisione: [ADR-0013](../adr/0013-inviti-mandati-ed-email-agli-invitati.md). Migrazione `20261224100000_invites_sent.sql`.

- **Due tabelle.** `sent_invites` ha una riga per invio: canale (`video` o `message`), chi e quando, stile, colori, sposi, data, ora, luogo, frase e messaggio. `sent_invite_people` ha una riga per persona, con il nome di battesimo; `address` è sempre nullo in chat.
- **Chi legge.** Solo `authenticated` con `guests/read` del proprio matrimonio, sotto RLS. `anon` e `service_role` non ricevono nulla, con `revoke` esplicito. La pagina pubblica non vede mai l'archivio.
- **Chi scrive.** Nessuna scrittura diretta. `invite_mark_sent` e `invite_unmark_sent`, come `invite_prepare`, chiedono `guests/write`; `invite_sent_list` e `invite_sent_latest` chiedono `guests/read`. Sono tutte `SECURITY DEFINER` con `search_path` fissato ed `execute` solo ad `authenticated`.
- **Mai il link.** Nella copia al posto dell'indirizzo c'è `{link}`; un messaggio o una frase che contiene `/rsvp/{token}` è rifiutato dal database (`invalid_message`) e bloccato già nel foglio.
- **Cancellazione vera.** Il trigger `guests_sent_delete` svuota la persona in ogni copia e toglie `message_text`; un invio che arriva dopo, con una persona già eliminata, non conserva né il nome né il testo ritoccato; un vincolo vieta un nome senza la sua persona. Una colonna nuova con dati personali va aggiunta al trigger.
- **Nessun audit** sulle due tabelle, eccezione ad ADR-0002: vedi la sua nota del 2026-12-23.
- **Tetto di 5000 copie** per matrimonio (`too_many_sent`), di 100 persone al massimo ciascuna: protegge lo spazio del piano gratuito. Oltre, non si scrive nulla, nemmeno il segno: il foglio lo dice, e dice se il link apre l'invito oppure no.
- **Il video nasce e resta nel browser.** Si disegna e si codifica sul dispositivo (WebCodecs, H.264, 1080 × 1350, con il brano scelto dalla coppia o senza audio, al massimo 15 MB; 720 × 900 sui telefoni che non reggono il formato pieno). Nessun file va al server: partono solo i dati della copia. Il file si chiama sempre `invito.mp4`, senza nomi. `mp4-muxer`, l'unica dipendenza nuova, si carica solo quando si prepara un video.
- **Musica.** I brani sono file dell'app (`/musica/*.m4a`), uguali per tutti e senza dati: sono fuori dal `proxy`, come le immagini, perché l'invitato non ha una sessione. La pagina chiede il file solo se la coppia ha scelto un brano; nessun servizio esterno, la CSP non cambia (`default-src 'self'`). Il suono parte solo dopo un tocco.
- **Segno prima della condivisione.** La richiesta parte nello stesso tocco. Condivisione annullata: segno e copia si tolgono. Se il telefono non risponde e la pagina è di nuovo visibile da 4 secondi, o non è mai sparita e sono passati 45 secondi, il segno resta, con **Annulla**.

**Residui accettati (ADR-0013).** La copia dice ciò che il browser dichiara di aver disegnato: il server controlla la forma e che almeno una delle persone disegnate sia dietro il link, non l'immagine; le altre possono essere qualunque invitato dello stesso matrimonio. Un nome scritto a mano nella frase o nel messaggio salvati resta nelle copie dopo "Elimina definitivamente"; resta anche in un testo ritoccato a mano, se nomina qualcuno fuori da quell'invito. Ciò che è partito resta nelle chat.

## Email agli invitati (FEAT-2026-026, uscita 4)

Decisione: [ADR-0013](../adr/0013-inviti-mandati-ed-email-agli-invitati.md), punti 10-15 e nota. Migrazione `20261225100000_invite_emails.sql`, route `POST /api/inviti/email`. Revisione: `.adf/features/FEAT-2026-026/reviews/security-4.md`.

- **Una richiesta, un indirizzo.** Dalla richiesta arrivano solo id, impronte e la GIF. Indirizzo e testi si leggono dal database con il client dell'utente, quindi sotto RLS; nessuna chiave segreta. Le risposte non portano mai indirizzi, nomi o parole del servizio, e sono `no-store`.
- **Controlli, in ordine, prima di prenotare:** `Origin` uguale all'host, sessione, `guests/write`, servizio acceso, corpo ≤ 4,3 MB (contato anche in lettura), campi esatti e mai ripetuti, GIF, link e impronta della carta, data e testi, indirizzo e parole uguali a quelli sullo schermo, tempo rimasto. Senza sessione e permesso il corpo non si legge.
- **La GIF** si controlla blocco per blocco: `GIF89a`, 600×750, ≤ 4 MB, da 1 a 90 immagini mai più grandi della carta, nessun ciclo, commento o byte dopo la fine. **Che cosa mostra non si controlla.**
- **Prenotazione e chiave monouso (SEC4-1).** `invite_email_claim` scrive la copia `claimed` e risponde con una chiave; `private.invite_email_slots` ne tiene solo lo sha256. `invite_email_settle` la chiede, funziona una volta e solo per chi ha prenotato. La chiave resta nella route, mai verso il browser, nei log o in un errore.
- **Limite in 24 ore mobili,** contato in `private.invite_email_slots` con l'orologio del database. Contano prenotate, inviate e incerte; "Non partita" restituisce il posto. Il numero salvato vince: chi chiama può passare solo un numero più basso. La cancellazione di un invitato non cambia il conto (SEC4-4). La tabella non ha dati di persone né grant.
- **Privilegi.** `invite_email_claim` e `invite_email_settle` con `guests/write`, `invite_email_usage` con `guests/read`: `execute` solo ad `authenticated`, `search_path` fissato. `anon` e `service_role` non ricevono nulla.
- **Contenuto.** Testo della coppia e nomi passano da `escapeHtml`; intestazioni su una riga, un solo destinatario; l'unica immagine è `cid:invito`; il pulsante accetta solo http(s) e il link lo costruisce il server. L'anteprima sta in un `iframe` con `sandbox=""`.
- **Log.** Solo `[invite-email] <codice>`.

**Che cosa può ancora fare un membro del matrimonio con `guests/write`** (o chi ne ruba la sessione). Accettato:

- chiamare direttamente la prenotazione: riceve la chiave di **quella**, con cui non parte nulla. Può scrivere una propria "Inviata" o "Non partita" falsa, o riempire il limite del proprio matrimonio per 24 ore. **Non** può liberare il posto di un'email vera né cambiarne l'esito;
- mandare un proprio testo, o un'altra immagine delle stesse misure, a un indirizzo qualunque, aggiungendolo fra gli invitati, entro il limite;
- mandare due volte la stessa email: `p_after` e `p_confirmed` li dichiara il browser, proteggono da un errore.

**Copie fuori dall'app.** Ogni email, con nomi, indirizzo e link personale, resta nella posta inviata di Gmail o per 30 giorni nell'archivio di Resend, anche dopo "Elimina definitivamente". La coppia può cancellarla a mano dalla propria casella. Un nome scritto a mano nell'oggetto o nel testo salvati resta nelle copie dell'app.

**Dipendenza.** `gifenc` 1.0.3 (MIT, nessuna dipendenza) è fermo dal 2022: versione fissa, gira solo nel browser sui nostri pixel (SEC4-7).

## Save the date (FEAT-2026-028)

Migrazione `20261226100000_save_the_date.sql`, struttura in [Modello dati](modello-dati.md#save-the-date-m5-feat-2026-028).

- **Che cosa si conserva.** Nomi degli sposi, data, comune, stile, colori, frase, messaggio, canale, chi e quando. **Nessun dato di invitati**: nessun nome, nessun link, nessun legame con `guests`, `rsvp_links` o `sent_invites`. Un nome scritto a mano nella frase o nel messaggio resta nell'archivio: è il residuo già noto per le copie degli inviti. Il video nasce nel browser e non passa dal server: arrivano solo i dati della cartolina.
- **Chi legge.** Solo `authenticated` con `guests/read` del proprio matrimonio, sotto RLS. `anon` e `service_role` non ricevono nulla: `revoke all` da `public, anon, authenticated, service_role`, poi solo `select` ad `authenticated`.
- **Chi scrive.** Nessuna scrittura diretta. `save_the_date_mark_sent` e `save_the_date_unmark_sent` sono `SECURITY DEFINER` con `search_path` fissato, chiedono `guests/write` e agiscono solo sul matrimonio del chiamante; `execute` solo ad `authenticated`.
- **Nessun audit e nessuna Novità** su questa tabella (BR5): la funzione non scrive in `audit_log`, e nessun log riporta i testi o i nomi.
- **Cancellazione.** "Elimina definitivamente" di un invitato non tocca questa tabella, perché non la lega a nessuna persona. "Annulla" cancella una sola riga, quella che l'utente sta annullando.
- **Tetto** di 500 cartoline per matrimonio (`too_many_sent`), contato sotto un lock per matrimonio.
- **Ripetizioni.** L'`id` nasce sul telefono: riprovare dopo una risposta persa non crea una seconda riga (`on conflict do nothing`).
- **Residui accettati.** Ciò che è partito resta nelle chat. Un nome scritto a mano nei testi resta nelle righe anche dopo "Elimina definitivamente", come per gli inviti.

## Fornitori (FEAT-2026-034)

Migrazione `20261227100000_suppliers.sql`, struttura in [Modello dati](modello-dati.md#fornitori-m6-feat-2026-034).

- **Che cosa si conserva.** Nome, persona di riferimento, telefono, email, sito e note di terzi: la prima volta che l'app tiene contatti di persone esterne. Nessun IBAN, nessun allegato, nessun dato di pagamento.
- **Chi legge.** Solo `authenticated` con `budget/read` del proprio matrimonio, sotto RLS. `anon` non riceve nulla. La chiave segreta (`service_role`) legge solo `id`, `wedding_id` e `name`: il job delle email non vede mai telefono, email, sito o note.
- **Chi scrive.** Inserimenti e modifiche diretti solo sulle colonne di contatto e solo con `budget/write`. Creazioni e legami avvengono nelle funzioni `save_supplier` e `restore_supplier`; la cancellazione in `delete_supplier` (`SECURITY DEFINER`, con `search_path` fissato, che legge prima la riga e chiede `budget/read` e `budget/write`).
- **Nessun `DELETE` diretto.** La cancellazione è definitiva e passa solo da `delete_supplier`. Le voci e i pagamenti restano; il loro `supplier_id` diventa nullo.
- **Audit senza dati personali.** Il trigger registra che un fornitore è stato creato, cambiato o eliminato, senza nome, contatti, sito o note. Nel registro dei cambi di una voce compare solo l'identificativo del fornitore.
- **Link sicuri.** `WhatsApp` solo per numeri con `+` o `00` e per i cellulari italiani; un sito senza schema diventa `https://`, gli altri schemi sono rifiutati (BR6). Il controllo è nel dominio e il database limita il sito a `http(s)://`.
- **Tetto** di 100 fornitori per matrimonio (`too_many_suppliers`), sotto un lucchetto per matrimonio.
- **Ripetizioni.** La `request_key` riconosce un salvataggio ripetuto; il secondo invio di un fornitore esistente riceve `supplier_changed`. Nessun secondo fornitore.
- **Residui accettati.** Un nome scritto a mano in una voce di Soldi o nelle email che mandate resta lì: l'app non può riconoscerlo (come per gli invitati, ADR-0002). I backup del provider conservano i contatti cancellati fino alla rotazione, come per gli invitati.

## Programma della giornata sulla pagina pubblica (FEAT-2026-037)

- **Rischio principale**: chi è invitato solo al party scopre che c'è altro. Il filtro è nel database: la pagina riceve solo i momenti di quel link. Nessun conteggio, nessun identificativo, nessuna chiave in più.
- `rsvp_programme` è una funzione a parte, solo per `service_role`: `rsvp_page` e `rsvp_submit` non cambiano. Si chiama dopo che una delle due ha risposto per lo stesso link, quindi non consuma il limite dei tentativi.
- Se la lettura non riesce o supera 3 secondi, la pagina funziona senza programma e nel log va solo un codice fisso. Se le risposte sono cambiate e la lettura non riesce, il programma di prima sparisce.
- **Residuo accettato**: su un link di gruppo con tutti e due i tipi di invitati, chiunque lo apra legge i momenti di chi ha detto sì. La Guida lo dice, con il rimedio: un link proprio.
- Prove: `supabase/tests/programme.test.sql`, `tests/acceptance/rsvp.programme.test.ts` (cerca i titoli nell'HTML e nella risposta).

## Pagina del matrimonio (FEAT-2026-039, ADR-0019)

- **Scrittura e lettura della coppia**: solo da funzioni con `guests/write`; RLS in lettura con `guests/read`, niente per `anon` e `service_role` sulle tabelle. Testi, punto, disegno, colori e foto fuori dall'audit.
- **Ospite**: `rsvp_info` e `rsvp_info_image` solo per `service_role`, dopo che `rsvp_page` ha risposto per lo stesso link; non dicono chi è invitato a cosa. La pagina non riceve le parti spente, né indirizzo e mappa di un luogo cambiato.
- **Foto**: `/rsvp/{token}/immagine/...`, cache privata e immutabile; un link morto conta nel limite per IP e dà 404 vuoto. Il server accetta solo JPEG senza metadati, entro misure e peso.
- **Calendario**: `/rsvp/{token}/calendario`, 404 neutro se il link non vale o manca la data; l'identificativo dell'evento è un hash. Il file contiene il link personale: chi lo inoltra inoltra anche il link.
- **Servizi di mappe**: due sole chiamate in uscita, dal server, con il testo cercato o il numero del tassello; indirizzo del servizio controllato, nessun reindirizzamento, 5 secondi a richiesta (8 in tutto), 1 MB al massimo. Il link di Google Maps incollato si legge senza chiamare Google.
- **Residui accettati**: il link vive un anno (ADR-0003, nota del 2026-12-27); un caricamento di foto iniziato entro il trentesimo giorno può finire dopo.

## Segreti

| Dove               | Cosa                                                                                             | Regola                                                                                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel             | `SUPABASE_SECRET_KEY`, `R2Y_BOOTSTRAP_*`, `CRON_SECRET`, `EMAIL_LINK_SECRET`, `RSVP_LINK_SECRET` | Marcati _Sensitive_. Non stampati, non nei log. `RSVP_LINK_SECRET` ha valori diversi fra Production e Preview ed è anche la base della chiave che cifra la password o la chiave del servizio email e la chiave degli avvisi sul telefono |
| Database (cifrata) | Password per le app di Gmail o chiave di Resend, in `email_services.secret_box`                  | Scritta dall'app, mai riletta dall'interfaccia. Non più su Vercel (`GMAIL_*`, `RESEND_*`, `EMAIL_FROM`)                                                                                            |
| GitHub             | Secret di ambiente (`production`, `staging`, `production-keepalive`)                             | Solo per i job su `main`. Elenco nel runbook                                                                                                                                                       |
| Repository         | Nessun segreto. `.env*` è ignorato dal git                                                       | gitleaks sull'intera cronologia in CI                                                                                                                                                              |
| Dati               | Nessuna email reale, nessun codice reale, nessun dato di invitati                                | Ogni email di test è `@example.test`: lo verifica `npm run check:test-emails`                                                                                                                      |

Il file `.env.example` contiene solo valori finti. Le chiavi locali le genera `npm run db:env` sul proprio computer, e non vanno mai committate.

## Manda una prova: biglietto cifrato (FEAT-2026-030, ADR-0015 e ADR-0020)

Il link di prova è un secondo tipo di link pubblico, accanto al link RSVP (ADR-0003). Non ha una riga nel database, non si revoca da solo e non porta nomi in chiaro.

- **Biglietto.** `src/features/invites/test/ticket.ts`: base64url di versione (1 byte), nonce (12), testo cifrato e tag (16). AES-256-GCM, con la chiave da HKDF-SHA256 su `RSVP_LINK_SECRET` e l'etichetta `r2y-invite-test:v1`. Il tipo (`page` o `mail`) e, per `mail`, l'utente stanno nei dati associati; la scadenza sta dentro il testo cifrato.
- **Due tipi.** `page` vale 72 ore e porta i dati dell'invito (nomi, data, luogo, frase, tema) e l'identificativo del matrimonio, fino a 1200 byte. `mail` vale 30 minuti, solo per chi l'ha preparato: è ciò che `POST /api/inviti/prova` manda.
- **Nessun nome nell'indirizzo.** Il link di prova contiene solo il biglietto. Il biglietto non si legge senza la chiave.
- **Sola lettura (ADR-0020).** La pagina e le route sotto `/rsvp/prova/{biglietto}` (foto, calendario) ricontrollano il biglietto a ogni richiesta e leggono la pagina del matrimonio con `test_page` e `test_page_image`, concesse solo a `service_role` e chiamate solo da `src/features/rsvp/public-rpc.ts`. Nessun dato degli invitati: solo ciò che gli sposi hanno scritto, più i nomi già nel biglietto. L'identificativo del matrimonio non compare nella pagina, nell'indirizzo o nei log. La risposta (`answer-action.ts`) non importa Supabase né `public-rpc`, non scrive nulla e lo dice. Le letture di un biglietto valido non sono contate.
- **Tema e pagina neutra.** `src/proxy.ts` legge il tema dal biglietto e risponde la pagina neutra per un biglietto alterato o scritto male.
- **Revoca.** Un singolo link non si revoca: chi lo ha lo apre fino alla scadenza. Si spengono tutti insieme cambiando la versione dell'etichetta (`v2`), oppure cambiando `RSVP_LINK_SECRET`, perché la chiave ne deriva.
- **Freni dell'email.** Prima di ogni invio: origine stessa del sito, sessione, permesso `guests/write`, servizio email acceso, un solo indirizzo valido (massimo 254 caratteri), GIF riconosciuta, dimensioni. Il posto nel contatore delle prove si prende per ultimo, appena prima dell'invio (`send.ts`). Il limite (5 in 10 minuti, 20 in 24 ore) è condiviso con Servizio email: vedete [Email e job](email-e-job.md).
- **Dati personali.** Nessun nome, indirizzo o biglietto nei log o nelle risposte: il codice scrive solo codici di errore. La prova non scrive nulla in `localStorage`. Gli esempi e i test usano dati inventati (`@example.test`).

## Foto degli ospiti: archivio esterno (FEAT-2026-035, ADR-0017, SEC-11)

Le foto e i video stanno nello spazio della coppia (Google Drive o Backblaze B2), non nel database. Il database tiene solo i metadati e i riferimenti.

- **Minacce.** Un ospite che carica file troppo grandi o troppi; un link del QR inoltrato; un telefono che tenta di scrivere due volte la stessa foto; un servizio che risponde in modo strano; una chiave di spazio letta dal browser; un file che resta in uno spazio dopo la cancellazione nell'app.
- **Limiti.** Massimo 300 file per ospite. Foto, video e totale hanno tetti configurabili dalla coppia, con minimi e massimi nei limiti di `src/domain/photos/limits.ts`. Il controllo è fatto dal server, non solo dal browser.
- **Caricamento.** Il file arriva a Google Drive direttamente dal browser con una sessione `resumable`. Se il browser non ci riesce, passa dal nostro server (relay), con un tetto di 2 volte la dimensione del file più 8 MB. Backblaze B2 usa SigV4 e parti da 5 MiB.
- **Prenotazione del posto.** Un file in arrivo tiene il suo posto nel conto: 15 minuti senza byte, 2 ore dopo i primi byte, mai oltre 24 ore (regola nell'intestazione della migrazione `20261231100000_guest_photos.sql`).
- **Tetti di traffico.** `private.photo_traffic_fits`, su 30 giorni mobili, ora di Roma: 8 GB in totale; 5 GB per il relay di Google Drive; 6 GB per il totale degli ospiti. Il contatore è `photo_traffic`, separato dai dati. Un tetto superato ferma il relay, non il resto dell'app.
- **Per telefono.** Byte: `photo_guest_take` (3 tentativi per anteprima, pezzi fino a 2 volte il file più 8 MB, 600 MB al giorno e 1,5 GB in 30 giorni). Chiamate: `photo_hit`, contatori per ora solo per telefoni che hanno detto il nome (al massimo 96 righe al giorno per telefono, cancellate dopo un giorno); un indirizzo sbagliato lascia solo una riga per IP.
- **Chiavi.** Due chiavi per spazio: quella di Google (Client ID e Client secret, rimasti in una cassetta cifrata finché la coppia non collega davvero) e quella di Backblaze (la chiave principale è usata una sola volta, per creare uno spazio privato e una chiave che apre solo quello; la chiave principale non si conserva). Le chiavi stanno nelle cassette cifrate (`src/lib/email/secret-box.ts`, legate a sposo e servizio) e si aprono solo nel nono ambito della chiave segreta.
- **Ambiti della chiave `service_role`.** Ottavo e nono ambito (ADR-0017): `src/features/photos/public-rpc.ts` (solo le RPC `photo_*` della pagina ospiti) e `src/features/photos/service-store.ts` (solo le RPC `photo_service_*`, le uniche che aprono o chiudono le chiavi degli spazi). Nessun altro file importa `createAdminClient` per le foto. Il test `tests/unit/photos-scope.test.ts` lo verifica.
- **Privilegi delle tabelle.** `anon` e `service_role` non hanno privilegi diretti sulle tabelle foto. `authenticated` legge solo alcune colonne, senza hash, senza riferimenti agli spazi, senza `upload_ref`, `device_hash` e `ip_key`. Le scritture passano da RPC `SECURITY DEFINER` con il permesso `guests/write`.
- **Biglietti firmati** (`src/features/photos/tickets.ts`): vedere un'anteprima o aprire un originale, 12 ore; mandare pezzi e anteprime, 24 ore. Ogni scrittura controlla di nuovo indirizzo, interruttore e blocco.
- **Log.** Solo codici (per esempio `D2-API-SPENTA`). Mai nomi di file, indirizzi del QR, chiavi, token o nomi degli ospiti.
- **Nome dello spazio.** Non compare mai nei testi, negli errori o negli indirizzi della pagina ospiti (BR16).
- **Eliminazione.** Un file eliminato diventa `deleting` e sparisce dall'app subito. La rimozione dallo spazio è fatta dal job giornaliero `/api/cron/foto` (05:30 UTC) e dal passo manuale, sempre con batch limitati.
- **Residui.** (1) Il video caricato può contenere il luogo: arriva agli sposi nel file originale, mai in anteprima. (2) Un ospite con il link può inoltrarlo e caricare: il limite per telefono e per totale lo contiene, non lo impedisce. (3) Una foto scaricata dalla coppia resta fuori dall'app. (4) I backup di Supabase e dello spazio online non si cancellano con l'app. (5) Il traffico è un conto nostro, non una garanzia del servizio. (6) L'indirizzo `/foto/dati/o/{biglietto}` apre l'originale (con il luogo) senza sessione per 12 ore: resta nei log di Vercel e nella cronologia del browser, e chi lo copia in quel tempo apre il file. (7) Un ospite malintenzionato sulla stessa rete Wi-Fi può esaurire i nuovi telefoni per IP (300 l'ora, 600 senza file) e le prenotazioni per IP (6 GB): chi non ha ancora un file arrivato legge «riprova». (8) Il tetto di 2.000 telefoni per matrimonio si può riempire da più IP per un giorno; «Cambia il codice» ferma chi scrive, non svuota il conto.

## Foto degli ospiti, uscita 2: galleria e link personale (FEAT-2026-035)

Per la prima volta persone anonime scrivono nell'app, con foto di persone (anche bambini) e nomi scritti a mano. Due nuovi punti usano la chiave `service_role` (ottavo e nono ambito, già sopra). Le chiavi degli spazi restano cifrate.

**Chi ha solo il QR, o un link personale, può:** vedere e salvare le anteprime, anche con uno script; passare un indirizzo per un giorno; nascondere al massimo 20 file al giorno da un indirizzo e 30 in tutto, finché la coppia non decide; fermare la galleria o i video fino a mezzanotte da un solo indirizzo; finire i tetti di 30 giorni solo da più indirizzi.

**Non può:** leggere le foto originali e il loro luogo, i cognomi, chi è invitato o chi ha segnalato; toccare i file di altri; nascondere di nuovo una foto che la coppia ha rimessa.

**Cache.** Le anteprime sono in cache condivisa solo per `g` e `v`; `Range`, `Authorization`, `HEAD`, query string o un percorso diverso da quello che scriveremmo vengono rifiutati prima di leggere (nessuna RPC, nessun byte). Una foto nascosta esce dalla galleria al caricamento successivo, ma chi l'aveva già aperta può riaprirla fino alla scadenza dell'indirizzo, al massimo 26 ore (ADR-0017).

**Link personale.** Su un link di famiglia una persona può scegliere il nome di un'altra ed eliminarne i file. È un rischio accettato (P5), e lo dice la Guida. "Nuovo link" spegne un link inoltrato.

**Residui da verificare su telefoni e account veri** (prima dell'accensione per gli ospiti):

1. Vercel potrebbe non cachare come documentato. I conteggi si leggono in "Traffico del mese"; i tetti valgono comunque.
2. I video HEVC dell'iPhone possono non vedersi su Android: l'ospite legge il messaggio, la coppia scarica l'originale.
3. L'iPhone può non riprodurre i pezzi di Drive o esaurire la memoria: l'interruttore parte spento, il limite è 150 MB.
4. Backblaze può rifiutare download prima del nostro tetto. Un limite in lettura non segna il servizio come guasto (G5).
5. Le anteprime reali possono essere più grandi di quelle previste: il contatore conta i byte veri.
6. Le funzioni dell'uscita 1 riscritte possono rompere i caricamenti: i test pgTAP e e2e restano invariati.
7. Non vediamo gli hit della cache: 40 + 30 GB di tetti lasciano spazio a circa 100.000 aperture di foto grandi. Nei giorni dopo le nozze si guarda l'uso su Vercel.
8. **I video sono originali.** Chi li guarda riceve il file com'era, luogo compreso se il telefono l'ha scritto; l'indirizzo di Backblaze si può riusare per un'ora ed è contato una volta. Lo dicono la pagina di chi carica e la Guida. Un limite di spesa su Backblaze protegge chi ha messo una carta.
9. **Un indirizzo solo** (per esempio il Wi-Fi della location) usa in 30 giorni al massimo il tetto di un giorno: 15 GB di anteprime, 20 GB di video di Drive, due terzi del mese per Backblaze. Chi abusa può fermare la galleria fino a mezzanotte, non per il mese (SEC2-2). Due indirizzi insieme possono invece finire il mese, e chi abusa dal Wi-Fi della location consuma la parte di tutti quelli che lo usano.
10. **Impronta dell'indirizzo.** Per questi conti teniamo 31 giorni l'impronta cifrata dell'indirizzo di rete e i byte del giorno, mai l'indirizzo. Poi li toglie il lavoro giornaliero (SEC2-12).

**Limiti delle richieste.** Elenco: 150 l'ora e 600 al giorno per telefono, 6.000 l'ora e 20.000 al giorno per indirizzo. Video: 60 e 200 per telefono, 1.500 e 3.000 per indirizzo. Segnalazioni: oltre 20 per telefono o 60 per indirizzo in 24 ore non si scrive niente. Verbale: `.adf/features/FEAT-2026-035/reviews/security-2.md`.

**Traffico.** Vercel Hobby: 10 GB al mese dalle funzioni, 100 GB dalla CDN. I tetti di `private.photo_traffic_fits` sono in [modello dati](modello-dati.md), sezione Uscita 2.

## Foto degli ospiti, uscita 3: Cloudflare, Scarica tutto, cartoncino (FEAT-2026-035)

Per la prima volta il browser della coppia riceve chiavi per leggere i file: una di Cloudflare (per un indirizzo firmato) e, solo per "Scarica tutto", una di Google di breve durata. Nessun segreto nuovo sul server: le chiavi di Cloudflare entrano nella cassetta cifrata come quelle di Backblaze.

| Nuovo per un attaccante                                                                                                                                                                                                  | Risposta                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| La chiave breve di Google nel browser del partner: per al massimo un'ora può leggere, cambiare, cancellare o condividere i file creati dall'app su Drive (ambito `drive.file`). Non altri file di Drive, né posta o foto | Data solo a chi può scrivere, e solo in un gruppo che contiene file di Drive, ricavata dal collegamento già fatto. Non è registrata, né nei log, né nell'errore, né in storage. Non si revoca mai: revocarla scollegherebbe Drive. "Scollega" revoca il permesso dato a Google e chiude l'accesso |
| La policy della pagina accetta qualsiasi bucket dei due servizi S3: uno script nella nostra pagina potrebbe mandarci dati                                                                                                | Solo su quelle pagine, come oggi per la pagina ospiti. Residuo accettato                                                                                                                                                                                                                          |
| Cloudflare ha una carta dietro: un indirizzo firmato ripetuto in un ciclo per un'ora costa operazioni oltre le gratuite                                                                                                  | Indirizzi per un file e un'ora, limiti per telefono; l'avviso nella guida; rimedio: cancellare il token su Cloudflare. Residuo, detto nella guida                                                                                                                                                 |
| Nomi scritti dagli ospiti che finiscono in zip, cartella e CSV                                                                                                                                                           | `fileName` lascia solo lettere, cifre e trattini, e al massimo 50 caratteri del nome (`src/domain/photos/names.ts`, SEC3-3): niente percorsi, niente formule                                                                                                                                      |
| File di sconosciuti tutti insieme sul computer della coppia                                                                                                                                                              | Tipo controllato all'arrivo, nessun antivirus: lo dice la Guida                                                                                                                                                                                                                                   |

- **Cloudflare.** `connectR2({ address, keyId, key, accessCode })` accetta solo l'indirizzo nella forma attesa: 32 caratteri esadecimali, `.eu.`, nome del bucket, nessun percorso. Qualsiasi altro host non viene chiamato. Una piccola lettura della lista prova chiavi e bucket; poi parte la prova vera.
- **Lettura diretta (`directRead`).** Ogni servizio espone `directRead(ref)`. Per Cloudflare e Backblaze: indirizzo firmato di un'ora per un file (`GetObject`, un solo file). Per Drive: `files/{id}?alt=media` con il token breve, ricavato dal collegamento di Drive già fatto (`drive-auth.ts`), senza una conferma nuova nella pagina. Nessun byte degli originali passa dalle nostre funzioni.
- **Azione `downloadBatch(ids)`.** Al massimo 20 id, tutti UUID. A ogni chiamata controlla il partner collegato e il permesso `guests/write`, legge le righe con la sessione del partner e solo dopo apre il servizio. Un indirizzo scaduto viene chiesto di nuovo una volta. Nessun id, nessuna chiave, nessun indirizzo nei log o negli errori.
- **Partner in sola lettura.** Vede la card del cartoncino, ma la pagina "Scarica tutto" gli spiega perché non può scaricare e l'azione rifiuta.
- **SEC3-1, residuo accettato.** La Content-Security-Policy più larga di `/invitati/foto/scarica` appartiene al documento. Una navigazione "morbida" dalla stessa pagina (il link indietro, il menu dell'app) la conserva fino al caricamento completo successivo. Accettato: serve che uno script giri già nella nostra pagina, e la pagina la apre solo un partner collegato.
- **Policy** (`next.config.ts`): `connect-src` con `https://www.googleapis.com`, `https://*.backblazeb2.com` e `https://*.r2.cloudflarestorage.com` su `/foto/*`, su `/altro/foto-ospiti/prova` e su `/invitati/foto/scarica`; `media-src` con i due servizi S3 solo su `/foto/*`. Sempre come documento intero, mai dentro un frame.
- **Cartoncino.** Il PDF lo scrive il nostro codice (`src/lib/pdf/`): nessun testo, nessun font, nessun dato personale nei metadati. Il QR è disegnato con rettangoli sopra l'immagine, non dentro: nessun dato del QR esce dal foglio.
- **Revisione di sicurezza prima del merge:** `directRead`, `downloadBatch`, indirizzo di Cloudflare, policy. Fatta il 2026-12-26 (`.adf/features/FEAT-2026-035/reviews/security-3.md`): nessun rilievo bloccante; tre note minori, una corretta e due accettate.

## Storico delle modifiche

| Data       | Feature       | Modifica                                                                                                                                                                                                                                                                                                               |
| ---------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-24 | FEAT-2026-001 | Prima stesura con ordine DB-prima, codici, limitatore, R26 e R27, cookie, token di invito (F4, T18)                                                                                                                                                                                                                    |
| 2026-11-25 | FEAT-2026-002 | Guida: slug solo da elenco reale, nessun HTML grezzo, regole dei link esterni; "Altro" diventa "Opzioni"                                                                                                                                                                                                               |
| 2026-11-25 | FEAT-2026-003 | Dati personali degli invitati (ADR-0002): permesso `delete`, `DELETE` solo su righe eliminate, audit senza dati personali, nessun valore nei log, residuo REV-8                                                                                                                                                        |
| 2026-11-28 | FEAT-2026-005 | PR2: risposte della coppia solo da RPC; eccezione D7 per il ripristino dell'origine (ADR-0004); dati sanitari fuori da audit e log                                                                                                                                                                                     |
| 2026-11-28 | FEAT-2026-004 | Pagina pubblica RSVP (ADR-0003): token derivato, quinto ambito della chiave segreta, limiti, intestazioni per tipo di pagina, residui REV-114..126; `RSVP_LINK_SECRET` tra i segreti                                                                                                                                   |
| 2026-11-29 | FEAT-2026-006 | Costi delle location: RLS su `decisions` e `budget`, errore uniforme `location_not_chosen`, conteggi solo aggregati, `private.cost_items_ok` come unica funzione `private` eseguibile dai ruoli API, storico con soli nomi di campo                                                                                    |
| 2026-12-08 | FEAT-2026-009 | Lista nozze: area `gifts` solo per il partner, nessun `DELETE` né `anon`, guardie `SECURITY DEFINER` senza esecuzione per i ruoli API, audit senza nomi, link, note e "Da chi"                                                                                                                                         |
| 2026-12-19 | FEAT-2026-016 | Lista nozze sulla pagina pubblica (ADR-0008): quarta RPC pubblica `rsvp_gift_choose`, insieme di chiavi chiuso, invariante di privacy che sostituisce AC14 di FEAT-2026-009, contatore separato, ordine dei lock, PRG senza JavaScript, residuo del link inoltrato                                                     |
| 2026-12-09 | FEAT-2026-010 | Sala, posti e sposi: guardie degli sposi nel database (anche contro il `DELETE`), flag di transazione validi solo fuori dai ruoli dell'app, funzioni admin senza grant, `guests_a_seat` e il lock (SEC-6), audit strutturale, residuo di `wedding_partners` (SEC-11)                                                   |
| 2026-12-12 | FEAT-2026-015 | Operatori dei costi: `location_operator_count()` DEFINER con `decisions/read` (solo intero, ADR-0007), guardia con `supplier_deleted` e limite 99, ruolo in audit (SEC-5), limite come tetto di coerenza (SEC-4)                                                                                                       |
| 2026-12-20 | FEAT-2026-018 | Importazione ed esportazione tolte (R-18): tre funzioni `SECURITY DEFINER` in meno (`import_guests`, `undo_guest_import`, `record_export`); nessuna eccezione alle regole di ADR-0002; resta il residuo dei file già scaricati                                                                                         |
| 2026-12-21 | FEAT-2026-020 | Sesto ambito della chiave segreta (recupero del codice, ADR-0009): limiti in `recovery_take`, token mai in log, residui B8 e B9; testi della coppia con trigger `email_texts_0_check`, audit senza testi                                                                                                               |
| 2026-12-22 | FEAT-2026-022 | `service_role` legge solo 14 tabelle e non scrive direttamente; controllo settimanale senza la chiave di staging                                                                                                                                                                                                       |
| 2026-12-22 | FEAT-2026-025 | `GMAIL_APP_PASSWORD`: casella dedicata, la password dell'account è rifiutata, errori solo come codici                                                                                                                                                                                                                  |
| 2026-12-23 | FEAT-2026-026 | Uscita 4: route delle email e suoi controlli, chiave monouso, conto delle 24 ore, copie fuori dall'app, che cosa può ancora fare un membro, guasto segnato solo da un vero rifiuto (SEC4-1..7)                                                                                                                         |
| 2026-12-23 | FEAT-2026-026 | Uscita 3 (ADR-0013): `sent_invites` e `sent_invite_people`, accessi, cancellazione, nessun audit, tetto di 5000 copie, video solo nel browser                                                                                                                                                                          |
| 2026-12-23 | FEAT-2026-026 | Uscita 2 (ADR-0011, ADR-0012): `rsvp_targets` come unica regola, privilegi delle tabelle nuove, chiave `invitation` chiusa, segno `invite_at`, ganci di prova solo con `E2E_CLOCK`, residui SEC2-2 e SEC2-9                                                                                                            |
| 2026-12-22 | FEAT-2026-026 | Servizio email (ADR-0010): settimo ambito della chiave segreta, cassetta cifrata, codice d'accesso anche per gli indirizzi, prove limitate, avviso ai due partner, rotazione di `RSVP_LINK_SECRET`, nuovo residuo R28 (SEC-3); `RESEND_*`, `GMAIL_*` e `EMAIL_FROM` tolti dai segreti di Vercel                        |
| 2026-12-24 | FEAT-2026-028 | Save the date: tabella `sent_save_the_dates` con lettura solo ad `authenticated` con `guests/read`, due funzioni `SECURITY DEFINER` con `guests/write`, nessun audit, nessun dato di invitati, tetto di 500 cartoline                                                                                                  |
| 2026-12-24 | FEAT-2026-030 | Manda una prova: biglietto AES-256-GCM su `RSVP_LINK_SECRET` (etichetta `v1`), link di 72 ore senza database e non revocabili uno per uno, email di 30 minuti per chi l'ha preparata, freni dell'email (sessione, `guests/write`, un indirizzo, limite condiviso); ADR-0015                                            |
| 2026-12-26 | FEAT-2026-035 | Foto degli ospiti: archivio esterno (ADR-0017), ottavo e nono ambito della chiave segreta, tetti di traffico e di prenotazione, SEC-11 con minacce, limiti, residui e biglietti (release 1)                                                                                                                            |
| 2026-12-26 | FEAT-2026-035 | Uscita 2: cosa può fare chi ha solo il QR o un link, cache condivisa per `g` e `v`, link personale, residui da verificare prima dell'accensione e revisione di sicurezza ancora da fare (release 2)                                                                                                                    |
| 2026-12-25 | FEAT-2026-034 | Fornitori: primi contatti di terzi, lettura con `budget/read`, `service_role` solo su id, matrimonio e nome, `DELETE` solo via `delete_supplier`, audit senza dati personali, link sicuri (BR6), residui del nome scritto a mano e dei backup                                                                          |
| 2026-12-26 | FEAT-2026-035 | Uscita 3: chiave di Cloudflare nella cassetta cifrata, `directRead` (indirizzo firmato per file, token breve di Google), `downloadBatch` con il permesso di ogni chiamata, policy di `/invitati/foto/scarica`, nomi ripuliti, residui di Cloudflare e della chiave di Google; revisione prima del merge ancora da fare |
| 2026-12-25 | FEAT-2026-037 | Programma sulla pagina pubblica: filtro nel database, funzione a parte, residuo dei link misti                                                                                                                                                                                                                         |
| 2026-12-27 | FEAT-2026-039 | Pagina del matrimonio: permessi, letture pubbliche, foto, calendario, chiamate ai servizi di mappe, residui                                                                                                                |
