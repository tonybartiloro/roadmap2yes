# Email e job

## Interruttore unico

`emailEnabled()` (`src/lib/email/index.ts`, solo server) decide se le email sono accese. È vero solo se:

- `EMAIL_TRANSPORT=resend`, con `RESEND_API_KEY` ed `EMAIL_FROM` presenti; oppure
- `EMAIL_TRANSPORT=gmail`, con `GMAIL_USER` e `GMAIL_APP_PASSWORD` presenti; oppure
- `EMAIL_TRANSPORT=smtp`, con `SMTP_HOST` presente. È il trasporto locale e di CI, verso il mail catcher.

Con `EMAIL_TRANSPORT` assente, `none` o incompleto le email sono **spente**. La funzione non lancia mai eccezioni: il login non dipende dalle email.

`smtp` è rifiutato quando `VERCEL_ENV=production`: è in chiaro e serve solo in locale e in CI.

Quando le email sono spente, si usa `NullSender`, che non viene mai chiamato perché i chiamanti controllano prima `emailEnabled()`.

## Trasporti e template

- `EmailSender` ha tre implementazioni reali: `smtp` (nodemailer, solo locale e CI), `gmail` (nodemailer, TLS 465) e `resend`.
- **Gmail non ha una chiave di idempotenza.** Se la connessione cade quando il testo potrebbe essere già partito, il risultato è `uncertain`: il job chiude la voce e non la ripete, quindi un promemoria può mancare ma non arrivare doppio. Resta un caso raro: se il processo muore fra l'invio e la registrazione, il giro dopo ripete.
- Escape HTML di ogni testo scritto dagli utenti, rimozione di `\r\n` da oggetti e intestazioni, firme esplicite, nota "data provvisoria" quando serve, `APP_NAME = "roadmap2yes"`.
- Template dell'app (`src/lib/email/templates/`): invito con link, promemoria raggruppato, riepilogo settimanale, recupero del codice (`recovery.ts`), notifica di codice temporaneo (`renderTempCodeNotice`) e notifica di email cambiata (`renderEmailChangedNotice`). Il testo che vede chi riceve è descritto in [Promemoria email](../functional/promemoria-email.md).
- **Nessun template e nessun SMTP in Supabase Auth.** Il recupero del codice è composto e inviato dall'app (ADR-0009). Supabase crea solo il link (`auth.admin.generateLink`). Il template `supabase/templates/recovery.html` è stato eliminato.

## Logo nelle email (FEAT-2026-014)

- **Dove**: `renderLayout` in `src/lib/email/templates/layout.ts` mette in cima alla card un `<img>` con `src` = `{siteUrl}/brand/email/logo-{themeId}.png`, 280×66 mostrato a 140×33, `alt="roadmap2yes"`. Il nome in fondo al piè di pagina resta.
- **Input**: `LayoutInput` accetta `siteUrl?` (default `readSiteUrl()` in `src/lib/app-config.ts`, come i link delle email) e `themeId?`. I tre template (invito, promemoria, avvisi) inoltrano `themeId` come già fanno con `palette`. La palette delle email resta Giardino.
- **Tema assente o sconosciuto**: `giardino`. L'id non entra mai nell'URL senza essere controllato contro i temi approvati (`isApprovedThemeId`).
- **Da dove arriva il tema**:
  - job giornaliero: `WeddingJobData.themeId?` letto da `loadWeddingData` in `src/features/jobs/supabase-job-db.ts` (una query in più, `weddings.theme_id`);
  - azioni con utente collegato (invito del partner, codice temporaneo, cambio email): `getActiveThemeId()` (`src/themes/server.ts`), passato a `src/features/invitations/service.ts` tramite `deps.themeId` e direttamente in `src/features/auth/actions.ts`.
- **Nessun cambiamento** a schema, migrazioni, RLS o variabili d'ambiente.
- **Ambienti**: `siteUrl` viene dalla configurazione dell'URL del sito. In preview è `VERCEL_BRANCH_URL` e in locale `localhost:3000`: lì il PNG può non caricarsi, e resta l'`alt`. Le immagini sono servite da `public/brand/email/`, generate con `npm run gen:icons`.
- **Privacy**: l'immagine è una richiesta remota dal client di chi apre l'email. IP e ora finiscono nei log di Vercel. L'URL è statico per tema, senza token, e non identifica nessuno. `src/proxy.ts` non intercetta `.png` e la CSP non cambia.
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
   - `task_7d` (7 giorni prima) e `task_due` (il giorno stesso);
   - destinatari per assegnatario, **solo partner con membership**: per il partner B vuol dire dopo il suo primo accesso;
   - niente "7 giorni" per le scadenze impostate o cambiate dentro la finestra;
   - il compito con il promemoria spento è escluso.
4. **Una sola email al giorno per utente**, con due blocchi ("tra 7 giorni" e "oggi").
5. **Riepilogo del lunedì**, con recupero da lunedì a mercoledì, una volta per settimana ISO. Se non c'è nulla da segnalare non si scrive nulla.
6. **Claim e tetti.** Ogni elemento è reclamato con un `claimed_at`; i claim scaduti (15 minuti) si riprendono con la stessa `batch_key`. Tetti: 50 email al giorno e 1500 al mese, solo per le email dell'app. Oltre il tetto l'elemento è `skipped_quota` e il flag resta visibile.

Il job è idempotente: per ogni elemento c'è una riga in `notification_log`, quindi un secondo passaggio non rimanda la stessa email.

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

## Storico delle modifiche

| Data | Feature | Modifica |
|---|---|---|
| 2026-11-24 | FEAT-2026-001 | Prima stesura (F4, T18) |
| 2026-12-12 | FEAT-2026-014 | Logo per tema nelle email: `siteUrl` e `themeId` in `renderLayout`, tema letto dal job e dalle azioni, fallback Giardino |
| 2026-12-21 | FEAT-2026-020 | Recupero del codice mandato dall'app (sesto ambito, `after()`, limiti, log con codici); testi salvati letti con ripiego; notifiche di sicurezza con destinatari corretti; via il template e l'SMTP di Supabase per il recupero |
| 2026-12-22 | FEAT-2026-022 | Permessi di lettura del job in produzione (prima i promemoria sarebbero falliti con le email accese); via il ping dello staging |
| 2026-12-22 | FEAT-2026-025 | Trasporto `gmail` |
