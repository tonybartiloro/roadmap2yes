# Email e job

## Interruttore unico

`loadEmailService()` (`src/lib/email/service.ts`, solo server, ADR-0010) decide se le email sono accese e con quale mittente. Sostituisce `emailEnabled()` e `getEmailSender()`, che non esistono più. Risponde `{ state: "on" | "off" | "unknown", source: "env" | "app", service, problem, replyTo, guestDailyCap, jobDailyCap, sender }`.

**Precedenza.** `EMAIL_TRANSPORT` ha solo due valori:

- `smtp`, con `SMTP_HOST`: trasporto locale e di CI, verso il mail catcher. Vince su tutto e la pagina Servizio email è in sola lettura;
- `none`: tutto spento (il freno), anche questo in sola lettura.

Con la variabile assente vale quello che è salvato nell'app (Opzioni > Servizio email). Le variabili `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `RESEND_API_KEY`, `EMAIL_FROM` e `EMAIL_FROM_NAME` non sono più lette: i valori stanno nel database, cifrati. `smtp` è rifiutato quando `VERCEL_ENV=production`.

**Stati.** `on` e `off` sono i due casi normali. `unknown` vuol dire che il database è lento (oltre 1,5 s) o fermo: la funzione non lancia mai, usa `cache()` di React per richiesta e nessuna memoria fra richieste, quindi un cambio vale subito. Con `unknown`: le pagine non dicono "spente"; il modulo di accesso resta e il recupero risponde uguale per ogni indirizzo; dopo la risposta non parte nulla e nei log c'è un codice; il job non prenota niente, scrive l'heartbeat e fallisce (se ne accorge il controllo settimanale).

**Limiti.** Job: 50 al giorno (`EMAIL_DAILY_CAP`), 20 con Resend, perché 80 agli invitati più 20 stanno nei 100 al giorno del piano gratuito. Email agli invitati: 300 in 24 ore con Gmail e 80 con Resend, da cambiare in Servizio email (massimo 400 e 1000, `src/lib/email/guest-cap.ts`). Prove: 5 in 10 minuti e 20 in 24 ore per matrimonio, contate nel database.

**Guasti e avvisi.** Un accesso rifiutato segna il guasto e spegne di fatto le email; Home avvisa. Lo segnano solo `gmail_auth_failed` (535, e 534 tranne 5.7.14), `resend_http_401` e `resend_http_403`, e per Resend solo se la risposta porta il nome di un suo errore. Un altro 401 o 403 è `resend_blocked_…` e non segna nulla. Gmail 534 5.7.14 ("entra dal browser") ferma le email agli invitati ma non segna: **Home non avvisa**; i passi sono in [Servizio email](../functional/servizio-email.md#con-gmail). Ogni cambio del servizio manda un avviso ai due partner (`features/email-service/notify.ts`, senza valori, dopo la risposta, best effort).

**Uscita 1: migrazione e deploy partono insieme.** Per circa un minuto lo stato è `unknown`: nessuna email parte e nessun utente vede un errore.

Quando le email sono spente, si usa `NullSender`, che non viene mai chiamato perché i chiamanti controllano prima lo stato.

## Trasporti e template

- `EmailSender` ha tre implementazioni reali: `smtp` (nodemailer, solo locale e CI), `gmail` (nodemailer, TLS 465) e `resend`.
- **Gmail non ha una chiave di idempotenza.** Se la connessione cade quando il testo potrebbe essere già partito, il risultato è `uncertain`: il job chiude la voce e non la ripete, quindi un promemoria può mancare ma non arrivare doppio. Resta un caso raro: se il processo muore fra l'invio e la registrazione, il giro dopo ripete.
- Escape HTML di ogni testo scritto dagli utenti, rimozione di `\r\n` da oggetti e intestazioni, firme esplicite, nota "data provvisoria" quando serve, `APP_NAME = "roadmap2yes"`.
- Template dell'app (`src/lib/email/templates/`): invito con link, promemoria raggruppato, riepilogo settimanale, recupero del codice (`recovery.ts`), notifica di codice temporaneo (`renderTempCodeNotice`) e notifica di email cambiata (`renderEmailChangedNotice`). Il testo che vede chi riceve è descritto in [Promemoria email](../functional/promemoria-email.md).
- **Nessun template e nessun SMTP in Supabase Auth.** Il recupero del codice è composto e inviato dall'app (ADR-0009). Supabase crea solo il link (`auth.admin.generateLink`). Il template `supabase/templates/recovery.html` è stato eliminato.

## Email agli invitati (FEAT-2026-026, uscita 4)

Mandano gli inviti dallo schermo, mai il job. Le tiene `sent_invites`, non `notification_log`, che dopo 15 minuti ritenta: qui sarebbe un doppione.

- **Messaggio** (`templates/guest-invite.ts`): a nome degli sposi, senza logo né `List-Unsubscribe`, con HTML, testo e GIF in linea `cid:invito`, uguali su ogni trasporto. Tutto quello che dice l'immagine è anche scritto.
- **Trasporto.** `sender.deliver(message)` restituisce un esito (`EmailOutcome`), mai un'eccezione. `send()`, usato dalle altre email, non cambia.
- **Chiave di idempotenza** `r2y-guest/{send_id}`: serve a Resend, Gmail non ne ha.

| Esito (`status`, `reason`) | Gmail e SMTP | Resend | Che cosa succede |
|---|---|---|---|
| `sent` | accettata | 2xx | "Inviata" |
| `stop`, `limit` | `5.4.5`, `x.7.28`, troppi accessi (4xx al login) | 429 `daily_quota_exceeded`, `monthly_quota_exceeded` | "Non partita" per quella persona, si ferma tutto |
| `stop`, `configuration` | login 5xx, 530, `550 5.7.0`, `5.1.7`, `5.1.8` | 401 o 403 con il nome di un errore di Resend; indirizzo di risposta mancante | come sopra; il guasto si segna solo con i codici detti in "Guasti e avvisi" |
| `failed`, `address` | altri `5.1.x`, `5.2.1` | indirizzo non valido | solo quella persona, da correggere |
| `failed`, `later` | altri 4xx | due 429 di velocità; 401 o 403 non di Resend | solo quella persona, "Riprova" |
| `failed`, `refused` | altri 5xx | altri 4xx | solo quella persona, "Riprova" |
| `failed`, `connection` | connessione mai aperta, login senza risposta | — | solo quella persona, "Riprova" |
| `uncertain` | connessione caduta dopo | rete, 20 s senza risposta, 408, 409, 5xx, dopo un secondo tentativo non accettato | mai ritentata dall'app |

- **Un solo nuovo tentativo, solo con Resend,** nella stessa richiesta, con stessa chiave e stesso contenuto. Dopo un dubbio, solo un'accettazione lo scioglie. 409 `invalid_idempotent_request` è subito incerto.
- **Limiti a confronto.** Il nostro è di 24 ore mobili; quello di Resend riparte a mezzanotte UTC. Quando si ferma il servizio non c'è un'ora di ripresa.
- **"Inviata" vuol dire accettata.** I ritorni non si leggono.
- **Log.** `[invite-email] <codice>`, per esempio `gmail_smtp_534_5_7_14`, `resend_blocked_403`, `no_answer_in_time`, `not_settled` (esito non scritto: dopo 2 minuti si legge incerta).

## Testata, colori e piè di pagina (FEAT-2026-039)

- **Colori**: `renderLayout` prende quelli chiari del tema (`getTheme(themeId).light`); senza tema, o con un nome sconosciuto, Giardino. Un `palette` passato a mano vince ancora.
- **Rose**: primo `<img>`, `{siteUrl}/brand/email/header-{themeId}.jpg`, 1120×380 mostrato a 560 px, `alt=""` perché è decorativo. Le crea `npm run gen:roses` insieme a quelle della Home; sono JPEG perché non tutti i programmi di posta mostrano il WebP.
- **Piè di pagina**: fascia nel colore del testo del tema (`foreground`), scritte in `paper`. `footerHtml` è una funzione che riceve lo stile dei collegamenti, così non restano blu sullo sfondo scuro.
- **Lettera agli invitati** (`guest-invite.ts`): resta senza logo e senza nome dell'app; in fondo ha una fascia con i nomi degli sposi e la data, nei colori dell'invito scelto.
- **Contrasto**: `templates.test.ts` controlla ogni testo della cornice, almeno 4.5:1, in tutti i temi.

## Logo nelle email (FEAT-2026-014)

- **Dove**: `renderLayout` in `src/lib/email/templates/layout.ts` mette sotto le rose un `<img>` con `src` = `{siteUrl}/brand/email/logo-{themeId}.png`, 280×66 mostrato a 140×33, `alt="roadmap2yes"`. Il nome in fondo al piè di pagina resta.
- **Input**: `LayoutInput` accetta `siteUrl?` (default `readSiteUrl()` in `src/lib/app-config.ts`, come i link delle email) e `themeId?`. I tre template (invito, promemoria, avvisi) inoltrano `themeId` come già fanno con `palette`.
- **Tema assente o sconosciuto**: `giardino`. L'id non entra mai nell'URL senza essere controllato contro i temi approvati (`isApprovedThemeId`). Dal FEAT-2026-029 un nome dei dodici tolti si traduce nel tema più vicino prima di quel controllo (`currentThemeId` in `approved.ts`, [ADR-0014](../adr/0014-temi-tradotti-in-lettura.md)): il valore salvato non viene riscritto.
- **Da dove arriva il tema**:
  - job giornaliero: `WeddingJobData.themeId?` letto da `loadWeddingData` in `src/features/jobs/supabase-job-db.ts` (una query in più, `weddings.theme_id`);
  - azioni con utente collegato (invito del partner, codice temporaneo, cambio email): `getActiveThemeId()` (`src/themes/server.ts`), passato a `src/features/invitations/service.ts` tramite `deps.themeId` e direttamente in `src/features/auth/actions.ts`.
- **Nessun cambiamento** a schema, migrazioni, RLS o variabili d'ambiente.
- **Ambienti**: `siteUrl` viene dalla configurazione dell'URL del sito. In preview è `VERCEL_BRANCH_URL` e in locale `localhost:3000`: lì le immagini possono non caricarsi: del logo resta l'`alt`, le rose sono solo decorazione. Sono servite da `public/brand/email/`: il logo (PNG) da `npm run gen:icons`, le rose (JPEG) da `npm run gen:roses`.
- **Privacy**: le due immagini sono richieste remote dal client di chi apre l'email. IP e ora finiscono nei log di Vercel. Gli URL sono statici per tema, senza token, e non identificano nessuno. `src/proxy.ts` non intercetta `.png` e `.jpg` e la CSP non cambia.
- **Recupero del codice**: dal FEAT-2026-020 (R-16) l'email di recupero passa da `renderLayout` come le altre e ha il logo. Il vecchio modello di Supabase non esiste più.

## Testi salvati dalla coppia (FEAT-2026-020)

Le quattro email modificabili (invito, promemoria, riepilogo, recupero) leggono i testi salvati con `readStoredTexts` (`src/features/email-texts/read.ts`), che riceve il client e non lancia mai:

- **Chi legge**: `invitations/service.ts` (invito), `supabase-job-db.ts` (promemoria e riepilogo, dentro `WeddingJobData.texts`), `auth/recovery.ts` (recupero, con il matrimonio letto dall'id che Auth restituisce).
- **Ripiego**: tabella mancante, errore o campo non valido → `null` per quella riga o quel campo. Il renderer usa `resolveTexts` (`src/domain/email-texts`), campo per campo, quindi il predefinito è sempre presente. Per il promemoria, l'oggetto è scritto dall'app e non si legge.
- **Log**: solo un codice, mai il testo. Esempi: `[email-texts] read:PGRST205` (tabella assente) e `[email-texts] invalid:digest.subject:too_long`.
- **Regole**: stesse regole in TypeScript (`src/domain/email-texts`) e nel trigger SQL `email_texts_0_check`; i casi condivisi in `tests/fixtures/email-text-cases.ts` provano che coincidano. Ogni renderer chiama comunque `resolveTexts`, quindi un campo non valido arrivato in lettura torna al predefinito.
- **Segnaposto e HTML**: i valori (nomi, tema, testi) passano da `escapeHtml`; il testo composto ha `\n` → `<br>` solo nell'HTML; nei testi sostituiti i segnaposto non si rileggono.

## Notifiche di sicurezza (chi riceve)

| Email | Chi la riceve | Da dove parte | Modificabile |
|---|---|---|---|
| Codice temporaneo | il partner per cui è stato impostato il codice (`set.targetEmail` in `invitations/service.ts`) | `setTemporaryCode`, dopo il cambio | no, solo anteprima |
| Email di accesso cambiata | il vecchio indirizzo (`changed.oldEmail` in `auth/actions.ts`), non il nuovo | `changeOwnEmail` | no, solo anteprima |

Entrambe sono "best effort": un errore di invio non annulla il cambio. Non usano `texts`.

## Recupero del codice (FEAT-2026-020, ADR-0009)

- **Azione** (`requestRecoveryAction`, `src/features/auth/actions.ts`): se le email sono spente risponde come prima e non registra nulla. Altrimenti valida l'indirizzo, legge l'IP e registra `after(() => sendRecovery(...))`. La risposta è sempre la stessa, e non aspetta né i limiti né la ricerca né l'invio.
- **`after()`**: gira dopo la risposta, dentro la durata della funzione. La route `/accesso` ha `maxDuration = 60` (`src/app/(public)/accesso/page.tsx`). `sendRecovery` ha un tempo massimo totale di 20 secondi (`RECOVERY_TIMEOUT_MS`): oltre, nessun passo nuovo e nessun altro log.
- **Passi di `sendRecovery`** (`src/features/auth/recovery.ts`, il sesto ambito di `admin.ts`):
  1. `recovery_take(email_key, ip_key)` (solo `service_role`): se non è `allowed` non parte nulla;
  2. `auth.admin.generateLink({ type: 'recovery', email })`: un indirizzo sconosciuto (`user_not_found`) finisce qui senza log;
  3. nomi, tema e testi del membro (`wedding_partners` per `user_id`; se manca: predefiniti e tema Giardino, B3);
  4. un solo invio con `EmailSender` a `{sito}/auth/conferma?token_hash=…&type=recovery`, all'indirizzo restituito da Auth.
- **Chiavi del limitatore**: HMAC-SHA256 con la chiave segreta e prefisso `r2y-recovery:`, così non collidono con login e RSVP. L'IPv6 si riduce al /64 con `ipBucket`.
- **Nessun nuovo tentativo.** Un invio fallito non si ripete: si richiede un nuovo link.
- **Log**: solo `[recovery] <codice>`, per esempio `limiter:<sqlstate>`, `link:<codice>`, `link:no_token`, `send:<codice del mittente>`, `timeout`, `unexpected`. Mai indirizzo, link, token o l'oggetto di `generateLink` (contiene `action_link` ed `email_otp`). Limite raggiunto e indirizzo sconosciuto non lasciano log.
- **Email spente**: il modulo di recupero non viene caricato e `after` non è registrato.
- **Durata del link**: `otp_expiry = 3600` in `supabase/config.toml` (locale) e nel pannello per l'ambiente remoto (vedi [runbook](ambienti-e-rilascio.md#checklist-auth-remota)). L'email dice "un'ora": i due valori cambiano insieme.

## Job giornaliero

- Schedulazione in `vercel.json`: `0 5 * * *` UTC, route `/api/cron/daily`.
- La route accetta solo `Authorization: Bearer <CRON_SECRET>`, che Vercel Cron invia da solo quando la variabile esiste. Senza segreto configurato la route rifiuta tutto.
- Funzione principale: `runDailyJob({ clock, sender, db, caps })`. Riceve il clock, quindi si può testare con date fissate.

Passi, in ordine:

1. **Heartbeat**, sempre. È la prova che il job gira, letta dal controllo settimanale.
2. **Se `emailEnabled()` è falso, finisce qui.** Nessun claim: nulla resta "consumato". Quando le email si accendono, si parte dagli elementi la cui finestra include oggi, senza recuperare il passato.
3. **Pianificazione dei promemoria** (`planReminders(today)`):
   - `task_7d` (7 giorni prima) e `task_due` (il giorno stesso); per i pagamenti `payment_7d` e `payment_due`;
   - destinatari per assegnatario, **solo partner con membership**: per il partner B vuol dire dopo il suo primo accesso;
   - niente "7 giorni" per le scadenze impostate o cambiate dentro la finestra;
   - il compito con il promemoria spento è escluso;
   - i compiti chiusi dall'app sono esclusi, anche dal riepilogo del lunedì (`auto_done_tasks`, letta una volta per matrimonio); se la lettura non riesce si scrive il codice nel log e l'email parte come se non ce ne fossero;
   - pagamenti: a tutti e due i partner, solo da pagare, vivi, con data e di voci `agreed`. La chiave contiene la data, quindi una data nuova si ricorda di nuovo.
4. **Una sola email al giorno per utente**, con due blocchi ("tra 7 giorni" e "oggi") per i compiti e uno per i pagamenti.
5. **Riepilogo del lunedì**, con recupero da lunedì a mercoledì, una volta per settimana ISO. Se non c'è nulla da segnalare non si scrive nulla.
6. **Claim e tetti.** Ogni elemento è reclamato con un `claimed_at`; i claim scaduti (15 minuti) si riprendono con la stessa `batch_key`. Tetti: 50 email al giorno e 1500 al mese, solo per le email dell'app. Oltre il tetto l'elemento è `skipped_quota` e il flag resta visibile.

Il job è idempotente: per ogni elemento c'è una riga in `notification_log`, quindi un secondo passaggio non rimanda la stessa email.

## Job delle foto (FEAT-2026-035)

- Route: `/api/cron/foto` (`src/app/api/cron/foto/route.ts`), metodo `GET`.
- Pianificazione: `30 5 * * *` in `vercel.json`, cioè ogni giorno alle 05:30 UTC, dopo il job giornaliero delle 05:00.
- Autorizzazione: senza `CRON_SECRET` valido risponde 401 (`isAuthorizedCron`), come gli altri job.
- Lavoro: chiama `runPhotoJob(await getNow())` (`src/features/photos/jobs/daily.ts`): ripulisce i caricamenti rimasti a metà, rimuove dagli spazi i file cancellati e i file di prova scaduti, e azzera i contatori di traffico dei giorni fuori finestra.
- Esito: risponde 500 se il job non è riuscito; `maxDuration = 60`.
- Log: solo contatori, mai nomi di file, indirizzi o chiavi.
- Il job non manda email e non ha bisogno di nessun segreto degli spazi: li apre solo tramite le RPC del terzo ambito segreto (ADR-0017).

## Disattivazione

- Ogni email di promemoria ha un link firmato (HMAC-SHA256 con `EMAIL_LINK_SECRET`) che disattiva un tipo di email per un utente.
- Il **GET** mostra la conferma e non cambia nulla. Il **POST** disattiva. Il POST è idempotente.
- Le intestazioni includono `List-Unsubscribe`.
- Le email di accesso e di invito non hanno il link: non sono disattivabili.
- La route di disattivazione è in `src/app/(public)/email/disattiva/`, con `Referrer-Policy: no-referrer`.

## Controllo del servizio

Il workflow `keepalive.yml` (lunedì alle 06:17 UTC) gira con `scripts/keepalive-check.ts`. In **produzione** controlla che gli heartbeat `daily_job` degli ultimi 8 giorni siano recenti (non più vecchi di 36 ore, senza buchi di 36 ore) e che nessun run riporti un errore o un superamento della quota.

Il controllo fallisce, e GitHub avvisa il proprietario del repository. Il controllo non stampa indirizzi, segreti né errori grezzi del database.

Il cron di Vercel è il meccanismo principale. Il workflow GitHub è il secondario: su un repository pubblico GitHub disattiva le schedulazioni dopo 60 giorni senza attività.

## Manda una prova per email (FEAT-2026-030, ADR-0015)

Una prova per email è una route propria, `POST /api/inviti/prova` (`src/app/api/inviti/prova/route.ts`, logica in `src/features/invites/test/send.ts`). Non è `POST /api/inviti/email`, che non legge mai un indirizzo dalla richiesta: questa lo legge, ed è l'unica a farlo, per un indirizzo scritto a mano da chi è loggato.

- **Richiesta.** Multipart con `ticket`, `to` e `gif`: il corpo ha il limite delle email più quello del biglietto, la GIF ha il suo limite (`MAX_EMAIL_GIF_BYTES`), e va riconosciuta come GIF dell'invito. Un solo indirizzo (il campo non si può ripetere), con la forma delle email che `invite_email_claim` accetta, al massimo 254 caratteri.
- **Ordine dei controlli.** Origine stessa del sito → sessione → permesso `guests/write` nel matrimonio → servizio email acceso → forma della richiesta → biglietto `mail` (30 minuti, legato all'utente) → tempo rimasto (serve almeno 23 secondi: 8 per il contatore e 15 per l'invio) → contatore → invio. Il contatore è **l'ultimo passo**: prima di lui nulla è scritto, e se non arriva la risposta non parte nulla.
- **Contatore.** `email_service_test_take(actor)` (migrazione `20261222200000_email_service.sql`): per matrimonio, con il permesso `email_service/write`, 5 prove in 10 minuti e 20 nelle ultime 24 ore, con righe in `private.email_service_tests`. È lo stesso conto della prova di Servizio email. Risponde solo sì o no: nessun motivo, nessuna attesa. Un errore del database conta come no.
- **Esito.** `sent`, `uncertain` (la risposta è arrivata tardi o il servizio ha lasciato il messaggio in dubbio: "Non so se è partita", **mai ritentato da solo**), oppure `refused` con un motivo (`limit`, `off`, `address`, `rejected`, `unavailable`, `expired`, `too_big`, `bad_request`, `forbidden`, `session`).
- **Limite di invio.** Le prove non passano dal conteggio degli invitati di `guest-cap.ts` (300 con Gmail, 80 con Resend): non creano righe di invio. Contano invece nel limite giornaliero del servizio di posta: con Resend, il piano gratuito ha 100 email al giorno (`src/lib/email/service.ts`).
- **Contenuto.** Oggetto con `[Prova] ` davanti (`test/prepare.ts`), stesso corpo di `inv/email/compose.ts`. Il biglietto porta il messaggio già composto: la route non compone nulla di nuovo e non legge gli invitati.
- **Log.** Solo codici (`[invite-test-email] …`). Nessun indirizzo, nome o biglietto nei log né nelle risposte.

## Storico delle modifiche

| Data | Feature | Modifica |
|---|---|---|
| 2026-11-24 | FEAT-2026-001 | Prima stesura (F4, T18) |
| 2026-12-26 | FEAT-2026-039 | Testata con le rose, colori del tema e piè di pagina nelle email; fascia finale nella lettera agli invitati |
| 2026-12-12 | FEAT-2026-014 | Logo per tema nelle email: `siteUrl` e `themeId` in `renderLayout`, tema letto dal job e dalle azioni, fallback Giardino |
| 2026-12-23 | FEAT-2026-026 | Uscita 4: email agli invitati, tabella degli esiti per servizio, quali rifiuti segnano il guasto |
| 2026-12-26 | FEAT-2026-035 | Secondo cron `/api/cron/foto` alle 05:30 UTC, job delle foto degli ospiti (release 1) |
| 2026-12-22 | FEAT-2026-026 | `loadEmailService()` al posto di `emailEnabled()`; `EMAIL_TRANSPORT` solo `smtp` o `none`; stati on/off/unknown; limiti; avvisi; variabili `GMAIL_*`, `RESEND_*`, `EMAIL_FROM` non più usate |
| 2026-12-21 | FEAT-2026-020 | Recupero del codice mandato dall'app (sesto ambito, `after()`, limiti, log con codici); testi salvati letti con ripiego; notifiche di sicurezza con destinatari corretti; via il template e l'SMTP di Supabase per il recupero |
| 2026-12-22 | FEAT-2026-022 | Permessi di lettura del job in produzione (prima i promemoria sarebbero falliti con le email accese); via il ping dello staging |
| 2026-12-22 | FEAT-2026-025 | Trasporto `gmail` |
| 2026-12-24 | FEAT-2026-030 | Manda una prova per email: route `POST /api/inviti/prova`, contatore `email_service_test_take` preso per ultimo, esiti e limiti (5 in 10 minuti, 20 in 24 ore), ADR-0015 |
| 2026-12-25 | FEAT-2026-036 | Il job lascia fuori i compiti chiusi dall'app |
