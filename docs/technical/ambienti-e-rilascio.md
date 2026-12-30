# Ambienti e rilascio (runbook)

Questo è il runbook di roadmap2yes: come si avvia l'app in locale, come si crea il primo utente, quali variabili e segreti servono, come si rilascia e come si rimedia quando qualcosa si ferma.

Regole che valgono sempre:

- **Mai valori di segreti, codici o email reali in questo documento, in chat o nel repository.** Qui si scrivono solo i **nomi**.
- **Mai `supabase db reset --linked`.** Il reset cancella il database remoto e riapplica i seed, che contengono account di prova con codici noti.
- **I seed non arrivano mai a un progetto remoto.** Il workflow di migrazione esegue solo `supabase db push`, senza `--include-seed`.
- **Il merge su `main` deploya la produzione.** Non esiste un passaggio intermedio.

## Ambienti

| Ambiente          | Dove gira                   | Database                                  | Email                              | Note                                      |
| ----------------- | --------------------------- | ----------------------------------------- | ---------------------------------- | ----------------------------------------- |
| Locale            | Il proprio computer, Docker | Stack Supabase CLI locale (porte `544xx`) | SMTP verso Mailpit                 | Dati finti                                |
| Preview (staging) | Vercel, una per PR          | Progetto Supabase **staging** (free)      | Spente (`EMAIL_TRANSPORT` assente) | Account di smoke da variabili, dati finti |
| Production        | Vercel, al merge su `main`  | Progetto Supabase **produzione** (free)   | Spente finché non c'è il dominio   | Oggi fa anche da staging della coppia     |

Un solo progetto Vercel con gli ambienti Preview e Production. Le variabili per ambiente si impostano nel progetto Vercel, con lo scope giusto (Preview, Production o entrambi).

## Setup locale con Docker

Requisiti: Node 24 (`.nvmrc`), npm 11, Docker. La CLI di Supabase è una devDependency: non serve installarla globalmente.

```
npm ci
npm run db:start
npm run db:reset
cp .env.example .env.local
npm run -s db:env >> .env.local
npm run dev
```

L'app è su `http://127.0.0.1:3000`. Per fermare lo stack: `npm run db:stop`.

- `npm run db:start` avvia lo stack Supabase in Docker, senza Studio e senza i servizi non necessari, e avvia **Mailpit** (il catcher dell'app).
- `npm run db:reset` riapplica le migrazioni e i seed. È locale: non tocca mai un progetto remoto.
- `npm run -s db:env` stampa URL e chiavi dello stack locale. Le chiavi sono quelle del proprio computer: non vanno copiate nel repository.

### Porte

| Porta   | Cosa                                                                                |
| ------- | ----------------------------------------------------------------------------------- |
| `54420` | Database ombra del CLI Supabase                                                     |
| `54421` | API Supabase                                                                        |
| `54422` | Database Postgres                                                                   |
| `54424` | Catcher delle email di **Auth** (il mail server dello stack Supabase, `local_smtp`) |
| `54425` | SMTP dell'app (Mailpit, avviato da `npm run mail:start`)                            |
| `54426` | Interfaccia web e API di Mailpit (usata dagli e2e)                                  |
| `3000`  | App (`npm run dev`)                                                                 |

Ci sono **due catcher di email** in locale: quello di Auth (`54424`), per le poche email che Supabase Auth ancora manda, e quello dell'app (`54425`/`54426`), per promemoria, inviti, notifiche e **recupero del codice**. Le email dell'app si leggono su `http://127.0.0.1:54426`.

### Se la porta 3000 è occupata

- Per l'app: `npx next dev -H 127.0.0.1 -p 3100`, poi impostate `NEXT_PUBLIC_SITE_URL` di conseguenza in `.env.local`.
- Per gli e2e: `E2E_PORT=3100 npm run e2e`. Il server e2e usa la porta indicata.

**Attenzione:** fuori da CI Playwright riusa un server già attivo sulla porta (`reuseExistingServer`). Se sulla porta c'è un'altra applicazione, i test girano contro di lei. Fermate i processi inutili prima di lanciare gli e2e.

### Browser per gli e2e

`npm run e2e:install` installa Chromium e WebKit con le dipendenze di sistema. Va fatto una volta, e di nuovo dopo un aggiornamento di Playwright.

Gli e2e richiedono una build (`npm run build`) con le variabili locali già esportate da `db:env`.

## Primo utente (bootstrap)

Il primo utente è il **fondatore**: è l'account da cui nasce lo spazio del matrimonio. Si crea da tre variabili d'ambiente, mai dal repository.

| Variabile                   | Valore                                                      |
| --------------------------- | ----------------------------------------------------------- |
| `R2Y_BOOTSTRAP_EMAIL`       | L'email del fondatore                                       |
| `R2Y_BOOTSTRAP_ACCESS_CODE` | Il codice iniziale, almeno 10 caratteri con lettere e cifre |
| `R2Y_BOOTSTRAP_ROLE`        | `sposo` oppure `sposa`                                      |

Tutte e tre servono: se ne manca una, il bootstrap non fa nulla. Se il codice non rispetta la policy o il ruolo non è valido, l'app registra un errore di configurazione (senza valori) e non crea nulla.

### Come si crea

- **In produzione e in staging**: al **primo accesso** con l'email di bootstrap, il login crea l'account e lo spazio. Non serve nessun passaggio manuale. Il controllo avviene nella server action di login, perché Vercel non ha un hook dopo il deploy.
- **In locale e in staging, a mano**: `npm run bootstrap`. Legge `.env.local` (o le variabili della shell). Stampa solo l'esito (`created`, `exists`, `absent`, `invalid-config`, `failed`), mai email o codici.
- **Il target remoto richiede un'opzione esplicita.** Lo script si rifiuta di scrivere su un progetto remoto senza `--remote`: `npm run bootstrap -- --remote`. Non usatelo mai su produzione dal portatile: `vercel env pull` scarica i valori di produzione in `.env.local`.

Il bootstrap è **create-only**: se l'utente esiste già, non cambia nulla. Un codice cambiato in app non viene mai sovrascritto.

### Dopo il primo accesso

1. Cambiate il codice subito, in **Opzioni > Account**. Il codice iniziale è solo un punto di partenza.
2. Togliete `R2Y_BOOTSTRAP_ACCESS_CODE` da Vercel: non serve più, perché il bootstrap è create-only. Dopo la modifica serve un nuovo deploy.
3. Se cambiate `R2Y_BOOTSTRAP_EMAIL`, il bootstrap crea un **nuovo** fondatore. È voluto, ma è raro: non cambiatela per caso.

In staging le stesse variabili, nell'ambiente Preview, definiscono l'**account di smoke**: sempre con un'email `@example.test` e un codice finto.

## Variabili d'ambiente

Nomi, dove servono e a cosa servono. I valori non sono in questo documento.

| Variabile                                                                                                                                   | Locale                                                                                | Preview                                                            | Production                                                             | Note                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`                                                                                                                  | `http://127.0.0.1:54421`                                                              | URL del progetto **staging**                                       | URL del progetto **produzione**                                        | Pubblica per design, ma per ambiente                                                                                                                                                                                                                                                     |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`                                                                                                      | Chiave locale (`db:env`)                                                              | Chiave pubblicabile di staging                                     | Chiave pubblicabile di produzione                                      | Pubblica per design                                                                                                                                                                                                                                                                      |
| `SUPABASE_SECRET_KEY`                                                                                                                       | Chiave locale (`db:env`)                                                              | Chiave segreta di staging. **Sensitive**                           | Chiave segreta di produzione. **Sensitive**                            | Bypassa la RLS. Solo i sette ambiti server-only (vedi [Sicurezza](sicurezza.md))                                                                                                                                                                                                         |
| `NEXT_PUBLIC_SITE_URL`                                                                                                                      | `http://localhost:3000`                                                               | Facoltativa: senza, l'app usa l'URL della branch                   | URL pubblico. Facoltativa: senza, usa l'URL di produzione del progetto | Serve per link nelle email e per il cookie `secure`                                                                                                                                                                                                                                      |
| `R2Y_BOOTSTRAP_EMAIL`                                                                                                                       | Email `@example.test`                                                                 | Email di smoke `@example.test`                                     | Email del primo partner. **Sensitive**                                 | Vedi [Primo utente](#primo-utente-bootstrap)                                                                                                                                                                                                                                             |
| `R2Y_BOOTSTRAP_ACCESS_CODE`                                                                                                                 | Codice finto                                                                          | Codice finto                                                       | Codice iniziale. **Sensitive**                                         | Da togliere dopo il primo accesso                                                                                                                                                                                                                                                        |
| `R2Y_BOOTSTRAP_ROLE`                                                                                                                        | `sposo` o `sposa`                                                                     | `sposo` o `sposa`                                                  | `sposo` o `sposa`                                                      |                                                                                                                                                                                                                                                                                          |
| `R2Y_LOGIN_MAX_FAILURES_EMAIL`                                                                                                              | Facoltativa (5)                                                                       | Facoltativa (5)                                                    | Facoltativa (5)                                                        | Errori per email nella finestra                                                                                                                                                                                                                                                          |
| `R2Y_LOGIN_MAX_FAILURES_IP`                                                                                                                 | Facoltativa (20)                                                                      | Facoltativa (20)                                                   | Facoltativa (20)                                                       | Errori per IP nella finestra                                                                                                                                                                                                                                                             |
| `R2Y_LOGIN_LOCK_MINUTES`                                                                                                                    | Facoltativa (15)                                                                      | Facoltativa (15)                                                   | Facoltativa (15)                                                       | Durata del blocco                                                                                                                                                                                                                                                                        |
| `EMAIL_TRANSPORT`                                                                                                                           | `smtp`                                                                                | **Assente**                                                        | **Assente**                                                            | Solo `smtp` (locale e CI) o `none` (freno: tutto spento). Assente = vale il servizio scelto nell'app. `smtp` è rifiutato in produzione                                                                                                                                                   |
| `SMTP_HOST`, `SMTP_PORT`                                                                                                                    | `127.0.0.1`, `54425`                                                                  | Non usate                                                          | Non usate                                                              | Solo locale e CI                                                                                                                                                                                                                                                                         |
| `MAILPIT_API_URL`                                                                                                                           | `http://127.0.0.1:54426`                                                              | Non usata                                                          | Non usata                                                              | Solo locale e CI, per gli e2e                                                                                                                                                                                                                                                            |
| `EMAIL_FROM`                                                                                                                                | Facoltativa                                                                           | Non usata                                                          | Non usata                                                              | Solo per `smtp` locale e di CI. `RESEND_API_KEY`, `GMAIL_USER`, `GMAIL_APP_PASSWORD` ed `EMAIL_FROM_NAME` **non sono più lette** (FEAT-2026-026): password e chiave si scrivono in Opzioni > Servizio email e stanno cifrate nel database. Togliere quelle vecchie da Vercel, se ci sono |
| `EMAIL_DAILY_CAP`                                                                                                                           | Facoltativa (50)                                                                      | Facoltativa (50)                                                   | Facoltativa (50)                                                       | Tetto di email al giorno, solo app                                                                                                                                                                                                                                                       |
| `EMAIL_MONTHLY_CAP`                                                                                                                         | Facoltativa (1500)                                                                    | Facoltativa (1500)                                                 | Facoltativa (1500)                                                     | Tetto di email al mese, solo app                                                                                                                                                                                                                                                         |
| `CRON_SECRET`                                                                                                                               | Finto                                                                                 | Casuale. **Sensitive**                                             | Casuale. **Sensitive**                                                 | Vercel Cron lo invia da solo come `Authorization: Bearer`                                                                                                                                                                                                                                |
| `EMAIL_LINK_SECRET`                                                                                                                         | Finto (almeno 32 caratteri)                                                           | Casuale, almeno 32 caratteri. **Sensitive**                        | Casuale, almeno 32 caratteri. **Sensitive**                            | Firma i link di disattivazione. Generazione: `openssl rand -base64 32`                                                                                                                                                                                                                   |
| `RSVP_LINK_SECRET`                                                                                                                          | Finto, solo locale (almeno 32 caratteri); in `.env.example` e in CI come valore finto | Casuale, almeno 32 caratteri, diverso da Production. **Sensitive** | Casuale, almeno 32 caratteri, diverso da Preview. **Sensitive**        | Firma i token dei link RSVP (ADR-0003). Lo legge solo il foglio della coppia. Generazione: `openssl rand -base64 48`. Vedi [Link RSVP](#link-rsvp-segreto-e-revoca-totale)                                                                                                               |
| `MAP_GEOCODER_URL`                                                                                                                          | Facoltativa                                                                           | Facoltativa                                                        | Facoltativa                                                            | Ricerca dell'indirizzo (Nominatim). Assente = servizio pubblico di OpenStreetMap; `off` = spenta. Nei test e in CI è spenta se non impostata                                                                                                                                             |
| `MAP_TILES_URL`                                                                                                                             | Facoltativa                                                                           | Facoltativa                                                        | Facoltativa                                                            | Tasselli per disegnare la mappa (`{z}/{x}/{y}`). Stesse regole; `off` = nessun disegno nuovo, quelli salvati restano                                                                                                                                                                     |
| `E2E_CLOCK`                                                                                                                                 | `1` solo per gli e2e                                                                  | **Mai**                                                            | **Mai**                                                                | Abilita il cookie `r2y-test-now`. Con `VERCEL` definita è ignorata, ma non va mai impostata su Vercel                                                                                                                                                                                    |
| `E2E_PORT`, `E2E_DEGRADED_PORT`, `E2E_EMAIL_OFF_PORT`, `E2E_DEGRADED_SUPABASE_URL`, `E2E_ALL_SERVERS`, `E2E_AXE_MATRIX`, `HEADERS_REQUIRED` | Solo strumenti                                                                        | Mai                                                                | Mai                                                                    | Strumenti di test e di controllo. Predefiniti in `playwright.config.ts` e negli script                                                                                                                                                                                                   |

Impostate da Vercel, mai da noi: `VERCEL`, `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_BRANCH_URL`, `VERCEL_PROJECT_PRODUCTION_URL`.

**Un solo indirizzo.** In Production l'app risponde su più nomi `*.vercel.app`, ma sessione, cookie e ritorno da Google valgono per uno solo. Il proxy (`src/lib/one-address.ts`) porta le pagine aperte da un altro nome a `readSiteUrl()`, stessa pagina (307). Restano fermi: l'indirizzo del singolo deployment (`VERCEL_URL`, per i controlli), i domini non Vercel, `/api`, le scritture e le parti di una pagina già aperta.

Regole:

- Le variabili che contengono segreti si marcano **Sensitive** in Vercel.
- Un segreto mancante fa fallire in modo chiuso: per esempio senza `CRON_SECRET` la route del cron rifiuta tutto. Nessun valore finisce nei messaggi di errore.
- Il prefisso `NEXT_PUBLIC_` è solo per valori pubblici. `SUPABASE_SECRET_KEY`, `R2Y_BOOTSTRAP_*`, `CRON_SECRET`, `EMAIL_LINK_SECRET` e `RSVP_LINK_SECRET` non lo hanno mai.

## Segreti su GitHub

Il repository è pubblico. Le CI di pull request non usano alcun segreto (il workflow `ci.yml` non ne ha). I segreti esistono solo negli **environment** e sono usati solo dai workflow su `main`.

| Environment            | Usato da                                                   | Segreti (Secrets)                                                                                     | Variabili (Variables, non segrete) | Reviewer richiesti                                                                                                      |
| ---------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `production`           | `migrate.yml` (push su `main`, solo se ci sono migrazioni) | `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`                                                       | `SUPABASE_PROJECT_REF`             | No (verificato il 2026-11-29: solo la regola dei branch). Il Gate C si dà prima del merge: il merge **è** la produzione |
| `staging`              | `migrate.yml` (avvio manuale)                              | `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`. `SUPABASE_SECRET_KEY` non serve più da FEAT-2026-022 | `SUPABASE_PROJECT_REF`             | No                                                                                                                      |
| `production-keepalive` | `keepalive.yml` (controllo settimanale)                    | `SUPABASE_SECRET_KEY`                                                                                 | `NEXT_PUBLIC_SUPABASE_URL`         | No, di proposito: il controllo settimanale non deve aspettare un'approvazione                                           |

I workflow leggono `SUPABASE_PROJECT_REF` e `NEXT_PUBLIC_SUPABASE_URL` da `vars.*`, gli altri da `secrets.*`.

Il segreto `SUPABASE_SECRET_KEY` di `production-keepalive` è quello di **produzione**. Per questo l'environment non ha reviewer, e per questo deve avere la regola sui branch qui sotto.

### Regola obbligatoria: deployment solo da `main`

**Tutti e tre gli environment devono avere "Deployment branches" impostato su `main`.** Senza questa regola, un branch con un workflow modificato potrebbe leggere i segreti. I workflow hanno un `if: github.ref == 'refs/heads/main'` su ogni job, ma è una seconda barriera, non il controllo principale.

Come si imposta: GitHub > Settings > Environments > nome dell'environment > **Deployment branches and tags** > "Selected branches" > aggiungete `main`. Ripetete per `production`, `staging` e `production-keepalive`.

Questa impostazione sta fuori dal codice: va verificata a mano a ogni nuovo environment o a ogni cambio di proprietario del repository.

## Checklist Auth remota

Il file `supabase/config.toml` vale **solo per locale e CI**. Le impostazioni di Auth dei progetti remoti (staging e produzione) si fanno dal pannello di Supabase, seguendo questa lista. Non si usa `supabase config push`.

Da rifare su **entrambi** i progetti, e da rivedere a ogni rilascio:

- [ ] **Registrazione pubblica disattivata** (signup off): solo gli account creati dall'app o dal bootstrap possono entrare.
- [ ] **Provider email attivo**, con **Confirm email** attiva (`enable_confirmations`).
- [ ] **Secure email change** attiva (`double_confirm_changes`).
- [ ] **Secure password change** attiva (`secure_password_change`).
- [ ] **Lunghezza minima della password: 10**.
- [ ] **Requisiti della password: lettere e cifre**.
- [ ] Limiti di frequenza del login lasciati ai valori predefiniti (circa 30 richieste ogni 5 minuti per IP).
- [ ] **Site URL**: l'URL pubblico dell'ambiente (produzione per il progetto di produzione, l'URL di staging per quello di staging).
- [ ] **Redirect URL**: solo gli URL dell'app. Con le email spente non servono, ma è bene averli corretti.
- [ ] **Nessun template di recupero da copiare**: l'email di recupero la compone e la manda l'app (ADR-0009). Il file `supabase/templates/recovery.html` non esiste più. Se nel pannello c'è ancora un modello di "Reset password" di prima, l'app non lo usa più: si può lasciare com'è.
- [ ] **SMTP personalizzato: sempre spento**, in staging e in produzione, **anche dopo l'attivazione di Resend**. Resend lo usa l'app, non Supabase: se Supabase mandasse email agli utenti, si perderebbe il controllo di testi e limiti (vedi B9 in [Sicurezza](sicurezza.md#residui-del-recupero-b8-e-b9)).
- [ ] **Durata del link di recupero (OTP expiry): 3600 secondi**, come `otp_expiry` in `config.toml`. L'email dice "un'ora": i due valori si cambiano insieme.
- [ ] Scadenza del JWT a 3600 secondi e rotazione dei refresh token attiva, come in `config.toml`.

Dopo ogni modifica, annotate la data e chi l'ha fatta nel log del rilascio (non nel repository).

## Migrazioni

Le migrazioni stanno in `supabase/migrations/` e si applicano da GitHub Actions con `migrate.yml`.

**Produzione.** Il push su `main` che tocca `supabase/migrations/**` avvia il job nell'environment `production`. Il job collega il progetto, fa un `db push --remote --dry-run`, e poi `db push --remote` (la CLI 3.x punta al database locale senza `--remote`). Nessun reviewer richiesto, per decisione dello sviluppatore (2026-11-24): le migrazioni partono al merge.

**Staging.** Il progetto di staging riceve le migrazioni solo con l'avvio manuale del workflow (`workflow_dispatch`), e solo da `main`. Questo significa che **le migrazioni di una PR non arrivano allo staging prima del merge**. È una differenza rispetto al piano di FEAT-2026-001 (che parlava di staging sulle PR): va decisa la procedura (vedi [Punti da confermare](#punti-da-confermare)).

Regole:

- **Migrazioni solo additive.** Nessuna colonna rimossa, nessun tipo cambiato, nessuna tabella eliminata in un colpo solo. Un cambio distruttivo richiede un piano separato e revisionato. Eccezioni una tantum: la migrazione `20261220200000_drop_export_import.sql` (R-18) che toglie tre funzioni, vedi [Rilascio R-18](#rilascio-r-18-feat-2026-018); la migrazione `20261220300000_drop_export_import_columns.sql` (FEAT-2026-019) che toglie tre colonne con i loro indici, vedi [Rilascio FEAT-2026-019](#rilascio-feat-2026-019).
- **Compatibili con il codice precedente.** Il deploy di Vercel e la migrazione partono in parallelo: per un breve periodo può girare il codice nuovo sullo schema vecchio. Una migrazione che rompe il codice precedente non si fa.
- **Non esiste un rollback di migrazione.** Si rimedia in avanti, con una nuova migrazione additiva.
- **Migrazioni di proprietario su `email_texts`.** Il trigger `email_texts_0_check` rifiuta ogni scrittura senza un partner collegato (`42501`), anche quella del proprietario o di `service_role`. Una migrazione che deve scrivere quella tabella lo disattiva e lo riattiva **nella stessa transazione** (`alter table public.email_texts disable trigger email_texts_0_check;` … `enable trigger …;`). Senza, fallisce; se la riattivazione manca, le scritture future restano bloccate.
- **Mai `supabase db reset --linked`.** Mai `--include-seed` su un progetto remoto.
- I seed (`supabase/seeds/`) servono solo in locale e in CI. Contengono account di prova con codici noti.
- Dopo ogni migrazione che cambia lo schema, `npm run db:types` rigenera `database.types.ts`. La CI controlla che il file committato sia aggiornato.

## Keep-alive, cron e controllo

Il progetto Supabase gratuito va in pausa dopo circa 7 giorni senza attività nel database. Per evitarlo ci sono tre meccanismi.

- **Cron giornaliero di Vercel** (`vercel.json`, `0 5 * * *` UTC) chiama `/api/cron/daily`. Il job scrive sempre un heartbeat, e manda le email solo se sono accese. Vercel Hobby esegue i cron al massimo una volta al giorno, in un orario approssimato entro l'ora.
- **Workflow `keepalive.yml`** (lunedì alle 06:17 UTC) controlla che gli heartbeat del job giornaliero di **produzione** degli ultimi 8 giorni siano recenti (non più vecchi di 36 ore) e che nessun run abbia fallito o superato la quota.
  Se il controllo fallisce, il run diventa rosso e GitHub avvisa il proprietario del repository.
  Lo **staging** non è più controllato (FEAT-2026-022): il progetto è in pausa (visto il 2026-12-22) e nessun job lo tiene attivo. Finché resta in pausa, le preview delle PR mostrano "L'app è in pausa". Il job di produzione falliva a ogni run dal 2026-11-30 perché `service_role` non poteva leggere `heartbeats`.
- **Controllo dall'app**: in **Opzioni > Info** c'è l'ultimo controllo del servizio.

Se il controllo settimanale è rosso:

1. guardate i log del cron su Vercel: il job è girato? c'è stato un errore?
2. se il database risponde `540` o "progetto in pausa", seguite la sezione [Progetto in pausa](#progetto-in-pausa);
3. una prova manuale del cron si fa chiamando la route con `Authorization: Bearer` e il valore di `CRON_SECRET` copiato dal pannello Vercel. Il valore non va scritto in chat, nei file o nei log.

Il workflow `keepalive.yml` si può lanciare a mano da `main` (`workflow_dispatch`). Su un repository pubblico GitHub disattiva le schedulazioni dopo 60 giorni senza attività: se il controllo smette di girare, il cron di Vercel resta il primario.

## Progetto in pausa

Quando il progetto Supabase è in pausa, l'app mostra "L'app è in pausa" (vedi [Servizio in pausa](../functional/servizio-in-pausa.md)). Non si riattiva da sola.

1. Aprite il pannello di Supabase, il progetto interessato (staging o produzione).
2. Premete il pulsante di ripristino del progetto (**Restore project**, con il nome esatto del pannello da verificare). Attendete che lo stato torni attivo.
3. Ricaricate l'app: se risponde, l'heartbeat successivo riporta il controllo al verde.
4. Verificate il controllo settimanale o lanciate `keepalive.yml` a mano.

**Da verificare:** una nota di architettura segnala che un progetto gratuito fermo da più di 90 giorni potrebbe non essere più ripristinabile dal pannello. Dal rilascio R-18 l'app non esporta più i dati, quindi questo controllo non ha più uno strumento nell'app. Lo sviluppatore ha deciso di non tenere una copia dei dati fuori dall'app (FEAT-2026-018, D1, 2026-12-20): il rischio resta e si evita usando il progetto almeno una volta ogni 90 giorni.

## Reimpostare un codice dimenticato dal pannello

È l'**ultima risorsa**. Si usa solo quando nessuno dei due partner ricorda il codice e le email sono spente. Il partner che lo dimentica può quasi sempre farselo impostare dall'altro.

1. Verificate l'identità di chi lo chiede di persona, o al telefono. Il codice non si manda mai via chat o via email.
2. Dal pannello di Supabase: **Authentication > Users**, scegliete l'utente, e impostate una nuova password (**da confermare** il percorso del menu nella versione corrente del pannello).
3. Per costringere al cambio al prossimo accesso, impostate anche `app_metadata.r2y_must_change_code = true` (**da confermare** che il pannello consenta di modificare `app_metadata`; altrimenti avvisate la persona di cambiare il codice subito).
4. Consegnate il codice temporaneo di persona. Non scriverlo in nessun file o messaggio.
5. Non toccate `r2y_founder`, né il ruolo.
6. Il cambio dal pannello **non crea un evento** in Novità: avvisate l'altro partner.

## Attivare Gmail (senza dominio)

È la strada gratuita: le email partono da una casella Gmail creata apposta. Dal rilascio FEAT-2026-026 **non si imposta più nulla su Vercel**: i passi (casella, verifica in due passaggi, password per le app, prova, accensione) sono nella pagina della Guida [Servizio email](../functional/servizio-email.md) e si fanno in Opzioni > Servizio email. Google blocca l'invio oltre 500 email al giorno; il tetto per gli invitati (300) resta sotto.

Se le email non partono, nei log si trova solo un codice: `gmail_auth_failed` (password per le app sbagliata o revocata: Google le revoca quando cambia la password dell'account; l'app segna il guasto e avvisa in Home), `gmail_smtp_NNN` (risposta di Google; per gli inviti anche con il codice esteso: `gmail_smtp_534_5_7_14` vuol dire che Google chiede di entrare dal browser, e Home non avvisa), `gmail_network_error` (niente è partito), `gmail_outcome_unknown` (forse è partita: non si ripete). Per spegnere: **Spegni le email** nella pagina, oppure `EMAIL_TRANSPORT=none` su Vercel come freno.

**Da verificare** alla prima attivazione: la connessione da Vercel a `smtp.gmail.com` sulla porta 465.

## Attivare Resend

Serve un dominio vostro: è l'unica spesa del progetto. Dal rilascio FEAT-2026-026 **non si imposta più nulla su Vercel**: i passi (account, dominio, record DNS, verifica, chiave di solo invio, mittente e indirizzo di risposta, prova, accensione) sono nella pagina della Guida [Servizio email](../functional/servizio-email.md) e si fanno in Opzioni > Servizio email. Il piano gratuito dà 100 email al giorno e 3.000 al mese. **Non impostare nessun SMTP in Supabase**: resta spento (vedi [Checklist Auth](#checklist-auth-remota)). Il recupero del codice passa da Resend senza altri passi nel pannello.

Dopo l'accensione:

6. **Prova end-to-end del recupero**, in produzione, con un indirizzo di prova di un partner: "Hai dimenticato il codice?" → email ricevuta con logo e testi della coppia → link aperto → nuovo codice scelto → il link una seconda volta non funziona più. Un altro link chiesto nel frattempo deve rendere il primo inutilizzabile.
7. Verificare in produzione, una cosa alla volta: promemoria e riepilogo arrivano una sola volta; il link di disattivazione funziona; il recupero del codice arriva; l'invito via email arriva; l'avviso "email spente" è sparito.
8. Nei log di Vercel si cercano solo i codici: `[recovery]` e `[email-texts]` compaiono solo con un guasto, mai con un indirizzo, un link o un testo.

Per tornare indietro: **Spegni le email** nella pagina, oppure `EMAIL_TRANSPORT=none` su Vercel e un nuovo deploy. Tutte le email si fermano.

**Attenzione al rollback con Resend acceso.** Il codice precedente a FEAT-2026-020 vuole il modello e l'SMTP di Supabase per il recupero: con Resend acceso, tornare a quel codice **spegne il recupero via email**. Resta il codice temporaneo impostato dall'altro partner. Non serve intervenire sul database.

**Controllo della durata.** La route `/accesso` ha `maxDuration = 60`, perché l'invio del recupero gira dopo la risposta (`after()`). Dopo il deploy si controlla nei log che non ci siano interruzioni per tempo (`[recovery] timeout`, codice a 20 secondi).

Le email di staging restano spente finché non c'è una decisione esplicita di accenderle.

## Release

Il percorso è:

1. Pull request: la CI deve essere verde (lint, typecheck, unit, build, pgTAP, integration, e2e mobile, gitleaks). Su `main` non si ripete ciò che la PR ha già superato sugli stessi file: vedi [Cosa gira in CI](sviluppo-locale-e-test.md#cosa-gira-in-ci).
2. Vercel crea la **preview**, collegata al progetto Supabase di staging, con le email spente. Il preview è protetto da Deployment Protection. Prima del merge si controlla anche la Guida: `/guida` e `/guida/budget` (vedi punto 12 dei controlli post-deploy).
3. **Gate C**: approvazione del proprietario, dopo aver provato la preview.
4. **Merge su `main`**: parte il deploy di produzione di Vercel e, in parallelo, `migrate.yml` in produzione (se ci sono migrazioni; nessuna approvazione da dare, parte da sola).
5. Controlli post-deploy (sotto).

### Controlli post-deploy

1. Primo accesso con le variabili di bootstrap, poi cambio del codice in app.
2. Secondo accesso con l'email di bootstrap: il codice cambiato resta valido.
3. Email o codice errati: messaggio neutro. Dopo i tentativi sbagliati previsti (per default 5 con la stessa email) scatta il blocco di 15 minuti.
4. Creazione dell'account del partner e suo primo accesso.
5. Un codice di 9 caratteri viene rifiutato dal server Auth.
6. Intestazioni e `robots` corretti (noindex su tutto).
7. Cron lanciato a mano: heartbeat in **Opzioni > Info**, nessuna email.
8. `keepalive.yml` verde.
9. Preview collegata allo staging.
10. `/servizio` raggiungibile.
11. Avviso "email spente" visibile.
12. Guida: `/guida` mostra l'indice e `/guida/budget` mostra la pagina con la tabella, senza pagina d'errore. Se compare la pagina d'errore, controllate che `docs/functional` sia incluso nella build: il tracciamento è in `next.config.ts` (`outputFileTracingIncludes`).

Controlli specifici di FEAT-2026-003 (Invitati), dopo il job `migrate` verde:

13. Il job `migrate` ha applicato `20261202100000_guests.sql` e `20261202200000_guests_import.sql`, senza errori.
14. Nella Guida e in Opzioni: a 320 px la barra del telefono ha cinque voci (Home, Percorso, Invitati, Soldi, Altro), nessun troncamento; "Guida" è in cima a Opzioni; "Aiuto" nelle intestazioni. Dal FEAT-2026-029 la barra non ha più "Scelte" né "Budget": il controllo vale per "Data e location" e "Soldi".
15. `/invitati` mostra lo stato vuoto ("Ancora nessun invitato"), senza errore di tabella.
16. Con un invitato finto (nome e email `@example.test`): aggiunta, eliminazione, "Elimina definitivamente". Il dato non compare più.
17. Opzioni > Esporta: il JSON completo contiene `guests`, `guestGroups` e `guestTables`; il CSV "Invitati" è scaricabile.
18. Nel pannello Supabase, l'ultima riga di `audit_log` per `guests` non contiene nome, telefono, email o note.
19. Se `/invitati` mostra "Non riesco a caricare gli invitati" per qualche minuto dopo il merge, è la finestra in cui il codice nuovo gira sullo schema vecchio: "Riprova" dopo il job `migrate`. Se persiste, il rollback è l'Instant Rollback di Vercel, non lo schema.

### Rilascio R-04 (conferme di presenza)

Checklist di FEAT-2026-004. Nessun feature flag: finché la coppia non crea un link, la superficie pubblica non dà nulla.

**Prima del merge**

- [ ] Lo sviluppatore crea `RSVP_LINK_SECRET` in Vercel, **Sensitive**, per Production e per Preview, con **due valori diversi** generati in locale (`openssl rand -base64 48`). Mai in chat, nei file o nei log.
- [ ] Il release manager controlla **solo che il nome esista** nei due ambienti (mai il valore) prima di proporre il Gate C.
- [ ] CI verde e preview provata. La preview non ha le migrazioni di R-04 (decisione D-A, vedi [Punti da confermare](#punti-da-confermare)): il foglio dei link si prova in locale.

**Al merge** (Vercel e `migrate.yml` partono in parallelo)

1. Parte il deploy di produzione di Vercel.
2. `migrate.yml` applica le due migrazioni di R-04 nell'environment `production`, senza approvazione (parte da sola al merge).
3. Per qualche minuto la lista Invitati è senza stati RSVP e la pagina pubblica dà la risposta neutra (nessun link esiste ancora). È atteso.

**Controlli post-deploy**, con un invitato finto (nome ed email `@example.test`) da cancellare alla fine:

20. Il job `migrate` è verde sulle due migrazioni di R-04.
21. Creare il link per l'invitato finto, aprirlo in una finestra in incognito e da WhatsApp sul telefono, rispondere: la lista mostra lo stato.
22. **Revoca link**: il link apre la pagina neutra (404).
23. `curl -I` sul link: presenti `X-Robots-Tag`, `Referrer-Policy` e `Cache-Control`.
24. Nel pannello Supabase, l'ultima riga di `audit_log` per `rsvp_responses` non contiene `status` né `diet`.
25. Opzioni > Esporta: il JSON non contiene `token_hash`.
26. **Elimina definitivamente** l'invitato finto: risposta e link spariti. Poi nessun dato di prova resta in produzione.

**Il seed non gira mai in remoto (QA-17).** `supabase/seeds/05_rsvp.sql` (account e invitati finti) è raggiunto solo da `supabase db reset` locale. Verifica del 2026-11-28:

- `supabase/config.toml:28-31`: i seed (`./seeds/*.sql`) sono attivi, ma `config.toml` vale solo per locale e CI.
- `package.json:72`: `db:reset` è `supabase db reset` senza `--linked`, quindi locale.
- `.github/workflows/migrate.yml:59` e `:65`: l'unico comando verso il remoto è `db push --remote` (dry-run e applicazione), senza `--include-seed`. I commenti a `:6-10` e `:63` vietano seed e `reset --linked`.
- Nessun workflow fa `db reset` o `--linked` verso un database remoto. `.github/workflows/ci.yml` esegue `npm run db:reset` solo sullo stack locale del runner, senza `--linked` né `supabase link`: il seed gira lì e basta.
- `supabase/seeds/05_rsvp.sql:2-3` dichiara che è solo locale e CI.

Resta fuori dal codice: un comando manuale `supabase db reset --linked` dal portatile. Il runbook lo vieta (regole in cima).

### Rollback di R-04

- **Codice**: Instant Rollback di Vercel. Lo schema additivo resta compatibile con il codice precedente.
- **Schema**: si corregge con una migrazione nuova, mai cancellando quella applicata.
- **Fuga del segreto**: runbook in [Link RSVP](#link-rsvp-segreto-e-revoca-totale), poi **Crea link per tutti**.

### Rilascio R-07 PR1 (strumenti della coppia, solo client)

Checklist di FEAT-2026-005, prima PR. Solo codice del client: nessuna migrazione (`migrate.yml` non parte), nessuna variabile nuova, nessun feature flag.

**Prima del merge**

- [ ] PR con CI verde, più l'etichetta `e2e-full` e il job `e2e-full` verde (QA-28). Senza, non si fa il merge.
- [ ] Preview Vercel aperta: la pagina si carica senza errori. Non prova il modulo Invitati (vedi "Punti da confermare"): la verifica funzionale è in locale (e2e) e nei controlli post-deploy.
- [ ] Reviews chiuse e Gate C approvato dallo sviluppatore: il merge su `main` **è** la produzione.

**Al merge**: squash su `main`. Parte solo il deploy di produzione di Vercel.

**Controlli post-deploy**, con un invitato finto (nome ed email `@example.test`) da cancellare alla fine. Preparazione: crea l'invitato in Invitati, poi "Crea link" dal suo foglio; apri il link in una finestra in incognito e rispondi **Sì** con una preferenza (per esempio Vegetariano e "Allergie o altro: prova"). Torna in Invitati e ricarica.

27. La scheda dell'invitato è coerente con la lista (stesso stato, stesse persone).
28. Filtro **Sì**: la lista dice "N di M" con i numeri giusti.
29. **Riepilogo alimentare** chiuso all'apertura della pagina.
30. Opzioni > Esporta, CSV "Invitati": 10 colonne e l'avviso sui dati sanitari.
31. Reimport di quel CSV: il messaggio dice che le colonne RSVP sono **ignorate**.
32. Coda **Invia i link**: copia del messaggio, "Condiviso il" al tocco, **Annulla**.
33. **Elimina definitivamente** l'invitato finto. Nessun dato di prova resta in produzione.

**Rollback**: Instant Rollback di Vercel alla deploy precedente. Non c'è schema da correggere.

### Rilascio R-07 PR2 (migrazione, scritture, scadenza)

Checklist di FEAT-2026-005, seconda PR, solo dopo che PR1 è in produzione e verde. Ha una migrazione (`rsvp_settings` e RPC). Nessun feature flag: finché nessuno imposta la scadenza, la pagina pubblica non cambia. Nessuno staging remoto: `migrate.yml` gira solo da `main`, quindi la preview non ha la migrazione e le scritture lì restano nascoste.

**Prima del merge**

- [ ] CI verde, con pgTAP sulla migrazione, più l'etichetta `e2e-full` e il job `e2e-full` verde (QA-28).
- [ ] Verifica in locale sullo stack Supabase con la migrazione, a tutti i livelli di test, e compatibilità provata nei due sensi: chiavi vecchie come sovrainsieme in pgTAP, `degraded` negli e2e.
- [ ] Reviews chiuse e Gate C approvato dallo sviluppatore: il merge su `main` **è** la produzione.

**Al merge** (Vercel e `migrate.yml` partono in parallelo, commento "Ordering" di `migrate.yml`)

1. Parte il deploy di produzione di Vercel.
2. Il job `migrate` parte da solo nell'environment `production` (nessuna approvazione, come in PR #10): il release manager lo segue fino al verde.
3. Per qualche minuto le scritture restano nascoste, senza messaggi (DES-96). È atteso: il codice vecchio sullo schema nuovo ignora le chiavi nuove, il codice nuovo sullo schema vecchio ha `writesReady=false` e scadenza assente.

**Controlli post-deploy**, con un invitato finto (nome ed email `@example.test`) da cancellare alla fine.

Preparazione (dopo il controllo 34): crea l'invitato finto con almeno 2 persone e il suo link con **Crea link**; il link va aperto solo da te, in incognito, dove rispondi **Sì** con una preferenza alimentare. Servono ai controlli 35-37.

34. Il job `migrate` è verde sulla migrazione di PR2.
35. Risposta a mano "da voi", poi **Annulla**: lo stato torna come prima.
36. **Segna presenza** su 2 persone, poi **Annulla**.
37. Imposta la scadenza a oggi: il foglio dice "stasera alle 23:59"; il link in incognito mostra "Rispondi entro". Poi **Togli la scadenza subito**, senza altri passi in mezzo: finché c'è, ogni pagina già mandata a invitati veri la mostra. Verifica che il foglio non la riporti più.
38. Nel pannello Supabase, l'ultima riga di `audit_log` per `rsvp_responses` non contiene `status` né `diet`; per `rsvp_settings` c'è la riga della scadenza.
39. Opzioni > Esporta: il JSON contiene la scadenza.
40. `curl -I` sul link: `X-Robots-Tag`, `Referrer-Policy` e `Cache-Control` invariati.
41. **Elimina definitivamente** l'invitato finto. Nessun dato di prova resta in produzione.

**Rollback di R-07 PR2** (decisione P13)

- **Codice**: Instant Rollback di Vercel **solo per un guasto vero**. Schema e dati restano.
- **Stato degradato**: il codice di PR1 non conosce la scadenza, ma il database continua ad applicarla in `rsvp_submit`. Con una scadenza passata la pagina mostra il modulo e l'invio dà la vista neutra "link non funzionante": le risposte **non** si riaprono e nessun dato si perde. La scadenza non si tocca mai in automatico.
- Il release manager scrive questo stato nel log del rilascio e lo dice subito allo sviluppatore.
- **Schema**: si corregge solo con una migrazione nuova, in avanti.

### Rilascio R-08 (costi delle location)

Checklist di FEAT-2026-006, una PR. Ha **una migrazione** additiva (`20261205100000_location_costs.sql`). Nessun feature flag, nessun servizio o dipendenza nuovi.

**Cosa arriva**

- `decision_options`: prezzi per adulto, bambino e neonato (`price_*_cents`) e le voci di costo (`cost_items`, jsonb).
- Tabella `location_estimates` (con RLS) e funzione `location_estimate_counts()`, che dà solo i conteggi, senza righe di invitati né diete.
- `budget_items.location_option_id`: il collegamento tra una location scelta e una voce del Budget.
- Funzione `private.convert_cost_cents()`, chiamata alla fine della migrazione per convertire i `cost_cents` esistenti.
- Nell'app: "Costi" della location, "Per quante persone?", "Costi a confronto", "Porta nel Budget" e "Aggiorna il previsto"; l'esportazione ha le chiavi nuove.

**Prima del merge**

- [ ] CI verde, con pgTAP sulla migrazione, più l'etichetta `e2e-full` e il job `e2e-full` verde.
- [ ] Reviews chiuse e Gate C approvato dallo sviluppatore: il merge su `main` **è** la produzione.

**Al merge** (Vercel e `migrate.yml` partono in parallelo, commento "Ordering" di `migrate.yml`; ciascuno dei due può finire per primo)

1. Parte il deploy di produzione di Vercel.
2. Il job `migrate` parte da solo nell'environment `production` (nessuna approvazione, come in R-07 PR #10): il release manager lo segue fino al verde.
3. Per qualche minuto il codice nuovo può girare sullo schema vecchio: "Costi" in sola lettura senza numero di persone, nessun avviso nel Budget. È atteso.

**Compatibilità nei due sensi**

- **Codice nuovo sullo schema vecchio**: Scelte con `writesReady = false`; le voci del Budget non hanno `location_option_id`; l'esportazione ha le chiavi nuove vuote (`pricePerPerson: { adultCents: null, childCents: null, infantCents: null }`, `costItems: []`, `locationEstimate: null`, `locationOptionId: null`), senza errori.
- **Codice vecchio sullo schema nuovo**: grant e `cost_cents` intatti, le patch vecchie non toccano le colonne nuove, esportazione a colonne vecchie.

**Come si verifica che la migrazione sia applicata.** Il job `migrate` è verde (controllo 42) e, dal lato app, "Costi" è modificabile invece che in sola lettura. Nessun SQL in produzione.

**Controlli post-deploy.** Quelli del release manager (senza accesso):

42. Il job `migrate` è verde sulla migrazione `20261205100000_location_costs.sql` (dry-run e applicazione, senza errori).
43. `curl -I` sulla home e sulle pagine pubbliche: `X-Robots-Tag`, `Referrer-Policy` e le altre intestazioni invariate.
44. Le pagine pubbliche si caricano, senza pagina d'errore.
45. Nei log di Vercel, dopo il deploy e dopo `migrate`, nessun errore nuovo sulle route di Scelte, Budget ed Esportazione.

Quelli dello sviluppatore, con una location finta (nome `@example.test` o simile) da cancellare alla fine:

46. Aggiungi costi alla location finta (a persona, fissi): il totale e la ripartizione tornano.
47. "Per quante persone?": cambiando il numero, totale e ripartizione si aggiornano. Nessun dato di invitati o diete compare.
48. "Costi a confronto": la location finta compare con i suoi numeri accanto alle altre.
49. Scegli la location e "Porta nel Budget": nasce una voce collegata, con l'importo visto. Poi cambia un costo, "Aggiorna il previsto" chiede la conferma con i due importi.
50. Opzioni > Esporta: il JSON contiene le chiavi nuove (`pricePerPerson`, `costItems`, `locationEstimate`, `locationOptionId`).
51. **Elimina** la location finta e la voce del Budget collegata. Nessun dato di prova resta in produzione.

**Rollback di R-08**

- **Codice**: Instant Rollback di Vercel **solo per un guasto vero**. Schema e dati restano: il codice vecchio gira sullo schema nuovo.
- **Schema**: solo in avanti, con una migrazione nuova. Non si cancella quella applicata.

### Rilascio R-09 (costi "A quantità")

Checklist di FEAT-2026-007, una PR. Ha **una migrazione** additiva (`20261206100000_location_costs_per_unit.sql`): `cost_item_ok` rifatto con `per_unit` e `quantity` (le regole nuove contengono le vecchie), colonna `decision_options.cost_items_writer` (con il grant di update) e guardia nel trigger `options_before_write`. Nessun dato riscritto, nessun flag, nessun servizio nuovo.

**Prima del merge**

- [ ] CI verde, con pgTAP sulla migrazione, più l'etichetta `e2e-full` e il job `e2e-full` verde.
- [ ] Reviews chiuse e Gate C approvato dallo sviluppatore: il merge su `main` **è** la produzione.

**Al merge** (Vercel e `migrate.yml` in parallelo, ciascuno può finire per primo)

1. Parte il deploy di produzione di Vercel; il job `migrate` parte da solo, senza approvazione: lo si segue fino al verde.
2. **Codice nuovo sullo schema vecchio** (qualche minuto): salvando un costo "A quantità" compare "Controlla i prezzi e i costi". Nessun dato perso. È atteso.
3. **Codice vecchio sullo schema nuovo** (anche dopo un rollback): una location con costi "A quantità" non si può salvare (`cost_items_outdated`, "Non sono riuscito a salvare"). Il dato resta intatto.

**Controlli post-deploy.** Quelli del release manager (senza accesso):

52. Il job `migrate` è verde sulla migrazione `20261206100000_location_costs_per_unit.sql` (dry-run e applicazione).
53. Deploy Vercel in stato READY; `curl -I` sulla home e sulle pagine pubbliche: intestazioni invariate, nessuna pagina d'errore.
54. Nei log di Vercel, dopo il deploy e dopo `migrate`, nessun errore nuovo su Scelte, Budget ed Esportazione.

Quelli dello sviluppatore, con una location finta (`@example.test` o simile) da cancellare alla fine:

55. Aggiungi un costo "A quantità" (prezzo e quantità): il totale e la ripartizione tornano; riaprendo il foglio il costo c'è.
56. In "Costi a confronto" la riga della location mostra "Costi fissi" = i costi "Una volta sola" più quelli "A quantità" (ciascuno contato come importo × quantità).
57. Scegli la location e "Porta nel Budget"; cambia la quantità: il Budget mostra "La stima della location è cambiata".
58. Opzioni > Esporta: il JSON ha `quantity` su ogni costo (numero per "A quantità", `null` per gli altri).
59. **Elimina** la location finta e la voce del Budget collegata. Nessun dato di prova resta in produzione.

**Rollback di R-09** (non automatizzabile: lo coprono il test HTTP con payload R-08 e questa checklist)

- **Codice**: Instant Rollback di Vercel **solo per un guasto vero**. Il codice vecchio nasconde i costi "A quantità" (totali più bassi, accettato) e non salva quelle location. Durante il rollback **non premere "Aggiorna il previsto"**: scriverebbe nel Budget un importo senza quei costi. I dati tornano al deploy successivo.
- **Schema**: solo in avanti, con una migrazione nuova. Non si cancella quella applicata.

### Rilascio R-05 (Lista nozze)

Checklist di FEAT-2026-009, una PR. Ha **una migrazione** additiva, in transazione (`20261207100000_gifts.sql`): tabelle `gift_items` e `gifts_received`, area `gifts` (partner: lettura e scrittura, nessuna cancellazione), RLS, trigger di controllo, audit senza dati personali. Nessun flag (i permessi della barra fanno da interruttore), nessun servizio nuovo. Se la migrazione fallisce non applica nulla e "Regali" resta nascosta: si corregge con una migrazione nuova.

**Prima del merge**

- [ ] CI verde: `db` (pgTAP sulla migrazione), preview, `e2e-mobile`, più l'etichetta `e2e-full` e il job `e2e-full` verde. Il flusso completo lo provano gli e2e, non la produzione.
- [ ] La preview non ha la migrazione: lì "Regali" non compare. È atteso.
- [ ] Reviews chiuse e Gate C approvato dallo sviluppatore: il merge su `main` **è** la produzione.

**Al merge** (Vercel e `migrate.yml` in parallelo, ciascuno può finire per primo)

1. Parte il deploy di produzione di Vercel; il job `migrate` parte da solo, senza approvazione: lo si segue fino al verde.
2. **Codice nuovo sullo schema vecchio** (qualche minuto): "Regali" non compare in barra e l'Esportazione dà `giftItems` e `giftsReceived` come elenchi vuoti. Nessun dato perso. È atteso.
3. **Codice vecchio sullo schema nuovo** (anche dopo un rollback): "Regali" sparisce, i dati restano nel database. Non serve fare nulla.
4. Staging: `workflow_dispatch` di `migrate.yml` da `main` dopo il merge, per allinearlo.

**Controlli post-deploy.** Quelli del release manager (senza accesso):

60. Il job `migrate` è verde sulla migrazione `20261207100000_gifts.sql` (dry-run e applicazione).
61. Deploy Vercel in stato READY; `curl -I` sulla home e sulle pagine pubbliche: intestazioni invariate, nessuna pagina d'errore.
62. `curl -I` su `/regali` senza accesso: reindirizza a `/accesso`, nessuna pagina d'errore.
63. Nei log di Vercel, dopo il deploy e dopo `migrate`, nessun errore nuovo su layout, Regali ed Esportazione.

Quelli dello sviluppatore, con la **prima voce vera** della lista (Q1: nessun dato finto in produzione; i dati di prova eliminati restano nel database e nel JSON come `deleted`):

64. La barra mostra "Regali" a 320 px, senza troncamenti; la pagina `/regali` apre con il vuoto ("Qui tieni i regali che desiderate e quelli che arrivano...") e senza errore di tabella.
65. "Aggiungi un regalo": crea un **Regalo** vero (tipo, nome, prezzo): la voce compare, annuncio "Voce aggiunta". Poi una **Quota** vera (obiettivo facoltativo).
66. Sul Regalo: "Segna promesso" (con "Da chi" facoltativo), poi "Togli promesso". Il Regalo torna "Da regalare".
67. "Segna ricevuto" su una voce, poi "Segna ringraziato": il riepilogo cambia ("Lista", "Ricevuti", "Denaro ricevuto", "Da ringraziare") e "Da ringraziare (N)" filtra l'elenco.
68. Una Quota: il contributo ricevuto compare in "Contributi (N)" e nella barra di avanzamento ("raccolti di").
69. Opzioni > Esporta: il JSON ha `giftItems` e `giftsReceived`; il CSV "Regali" è il quinto file.
70. Nel pannello Supabase, l'ultima riga di `audit_log` per `gift_items` e per `gifts_received` non contiene nome, link, note, "Da chi" né "Cosa".
71. Chi prova comunque con dati finti usa una voce **senza dati di terzi** (nome inventato, niente link, niente "Da chi" reale) e sa che resta nel database come eliminata.

**Rollback di R-05** (non automatizzabile: lo copre questa checklist)

- **Codice**: Instant Rollback di Vercel **solo per un guasto vero**. Cosa vedono gli utenti: "Regali" sparisce dalla barra e `/regali` non c'è; l'Esportazione torna ai file precedenti. I dati restano e tornano al deploy successivo.
- **Schema**: solo in avanti, con una migrazione nuova. Non si cancella quella applicata né le tabelle.

### Rilascio R-06 (Sala, posti al tavolo, tavolo degli sposi)

Checklist di FEAT-2026-010, una PR, taglia L. Ha **due migrazioni** in ordine: M1 `20261208100000_sala_posti.sql` (posizione dei tavoli, posti dal database, versione per colonna) e M2 `20261208200000_sposi_testimoni.sql` (righe di sistema, regole degli sposi, RPC rifatte con la stessa firma). Nessun flag, nessun servizio nuovo. Ogni file è **atomico** sotto `supabase db push` (niente `begin`/`commit` espliciti: la prova è in `reviews/code-1.md`, REV-1, con una migrazione di prova che finiva con un errore e non lasciava né tabella né riga di storico).

**Prima del merge**

- [ ] CI verde: `db` (pgTAP su M1 e M2), preview, `e2e-mobile`.
- [ ] `e2e-full` verde. Attenzione: l'etichetta `e2e-full` messa **alla creazione** della PR annulla la corsa completa. Si aggiunge **dopo** l'apertura, oppure si spinge un commit vuoto.
- [ ] La preview non ha le migrazioni: lì gira il livello di compatibilità `r03` (nessun posto dal database, nessuno sposo). È atteso.
- [ ] Reviews chiuse e **Gate C esplicito** dello sviluppatore. Poi merge **squash** su `main`: il merge **è** la produzione.

**Al merge** (Vercel e `migrate.yml` partono insieme, ciascuno può finire per primo)

1. Il job `migrate` parte da solo, senza approvazione: lo si segue fino al verde. Applica M1 e poi M2, ciascuna in transazione.
2. Nella finestra in parallelo il codice nuovo può girare sullo schema vecchio: la lettura a tre livelli (`r03`, `m1`, `m2`) e la regola "colonne nuove scritte solo quando rilevate" la coprono. Nessun errore atteso per gli utenti.
3. **Se M2 fallisce**: M1 resta applicata, M2 non applica nulla e l'app gira al livello `m1`. Si corregge con una **migrazione nuova**; non si tocca né si cancella M1.
4. Staging: `workflow_dispatch` di `migrate.yml` da `main` dopo il merge, per allinearlo.

**Controlli post-deploy** (release manager, senza accesso ai dati)

72. Il job `migrate` è verde su `20261208100000_sala_posti.sql` e `20261208200000_sposi_testimoni.sql` (dry-run e applicazione).
73. Deploy Vercel in stato READY; `curl -I` sulla home e sulle pagine pubbliche: intestazioni invariate.
74. Nei log di Vercel, dopo il deploy e dopo `migrate`, nessun errore nuovo su Invitati, Presenze, Esporta e Scelte.
75. Conteggio di `guest_tables` in produzione (sola lettura): prima era 0; ora ogni matrimonio esistente ha **1** tavolo degli sposi.

**Operazione una tantum (T16): solo produzione, dopo `migrate` verde**

Segna come sposi le due righe che la coppia ha già in lista. Non è automatica: l'app funziona anche senza (AC28). Lo script è generico (nessun nome né id) in `.adf/features/FEAT-2026-010/oneoff/sposi.sql` e usa le funzioni `private.admin_*`, senza grant. Si raggiunge la produzione con lo strumento `execute_sql` del MCP di Supabase: niente psql né password. Sono **tre blocchi indipendenti**, ognuno una chiamata (un solo batch, quindi nessuna transazione aperta tra una chiamata e l'altra e nessun lock che resta): Lookup, Segna+Verifica, Annulla. I segnaposto `'<<WEDDING>>'`, `'<<GUEST_A>>'`, `'<<GUEST_B>>'`, `'<<PREVIOUS_A>>'`, `'<<PREVIOUS_B>>'` si sostituiscono a mano; un segnaposto lasciato com'è fa fallire il blocco prima di scrivere. "Segna+Verifica" è atomico: se una guardia o un controllo fallisce, solleva un errore e non resta nulla. Provato in locale su un matrimonio finto (segna, controlli tutti veri, scambio A/B rifiutato, un controllo forzato che annulla tutto, annulla due volte).

- [ ] **L'OK esplicito dello sviluppatore in quel momento.** Senza OK non si fa nulla.
- [ ] **Lookup** (blocco 1, sola lettura): matrimoni senza sposi, nomi di Opzioni dei due partner con il flag `STOP_partner_name_empty`, totale delle persone vive, persone vive con id, gruppo, risposta, tavolo, link e `matches_partner` (A/B se il nome coincide con quello di Opzioni). Se un nome in Opzioni è vuoto, ci si ferma.
- [ ] Lo sviluppatore **conferma i due id e i rispettivi slot** (A e B).
- [ ] **Segna+Verifica** (blocco 2). Si ferma, senza scrivere, se: nome vuoto, id uguali, il matrimonio ha già sposi, una persona non è viva o non è di quel matrimonio, il nome della persona A non coincide con quello del partner A (o B con B; un soprannome si decide a mano con lo sviluppatore). Poi segna A e B e controlla: 2 sposi (A e B) adulti ai posti 1-2 del tavolo degli sposi, risposte `yes`, nessun link attivo per loro, totale delle persone vive invariato. L'esclusione dai "da rimandare" di `rsvp_status` è per costruzione (coperta dal pgTAP, SEC-10), non un controllo del blocco.
- [ ] **Subito**, prima di fare altro: i due `previous` restituiti si salvano in un file locale **fuori dal repo** (il repo è pubblico).
- [ ] Se la risposta del blocco 2 si perde dopo il commit, **non** rieseguirlo (si ferma comunque: "ha già sposi"): i `previous` si ricostruiscono da `guests_audit`. Prima del blocco 2, controlla che il progetto collegato allo strumento SQL sia quello di produzione e che non sia in sola lettura. Se i due partner hanno lo stesso nome, il controllo sul nome non basta: confronta a mano anche il cognome nella ricerca.
- [ ] **Annulla**, se serve (blocco 3): incolla i due `previous` salvati. È atomico e idempotente: una seconda esecuzione risponde `unchanged`.

**Controlli dello sviluppatore, dopo l'operazione una tantum**

76. La Sala mostra "Metti il Tavolo degli sposi per cominciare".
77. Voi due avete il segno "Sposi" ai posti 1-2.
78. Totali e stima del budget sono invariati.
79. In Presenze non c'è alcun link per voi due.
80. I posti sono numerati ovunque.
81. I "posti" di Presenze contano anche i neonati.

**Rollback di R-06**

- **Codice**: Instant Rollback di Vercel, **solo per un guasto vero**.
- **Schema**: solo in avanti, con una migrazione nuova. Il codice vecchio sullo schema nuovo è provato dal test di contratto `old-client`.
- **Dati dell'una tantum**: si annulla con `admin_unmark_spouse`, non con il rollback del codice.

### Rilascio R-18 (FEAT-2026-018)

Checklist di FEAT-2026-018, una PR. Ha **una migrazione**, `20261220200000_drop_export_import.sql`: tre `drop function if exists` con le firme esatte, senza `cascade`, per `import_guests`, `undo_guest_import` e `record_export`. È l'**eccezione unica** alla regola "migrazioni solo additive", decisa dallo sviluppatore (P1, 2026-12-20): il codice nuovo non chiama più le tre funzioni, e la finestra di rilascio resta senza errori per gli utenti (B5). Restano colonne (`guests.import_batch_id`, `user_wedding_state.last_export_at`), indici, trigger e `private.touch_state`: nessuna tabella, colonna o dato viene cancellato. Nessun flag, nessun servizio nuovo.

- [ ] Prima del merge, lo sviluppatore conta in sola lettura (`begin read only;` … `rollback;`), solo aggregati e con l'ora annotata. Le query sono nella sezione Release di `plan.md` di FEAT-2026-018.
- [ ] Il catalogo delle tre funzioni dà 3 righe prima del merge.
- [ ] La preview ha lo schema vecchio: lì il codice nuovo non chiama le funzioni tolte. È atteso.

Dopo il deploy:

1. `migrate` è verde.
2. Il catalogo delle tre funzioni dà 0 righe, e i conteggi sono uguali a quelli annotati (le differenze devono spiegarsi con righe create o eliminate dopo l'ora annotata).
3. `/altro/esporta` risponde 404 a chi è loggato e va al login a chi non lo è. Non c'è nessun redirect (D2).
4. Nei log di Vercel nessun errore nuovo; prova dello sviluppatore su Opzioni, Home e Invitati.

**Rollback.** Codice: `vercel promote` del deploy precedente, dallo sviluppatore. Con il codice vecchio, l'esportazione funziona senza la data di ultimo export, mentre importazione e annullamento mostrano il loro errore senza scrivere nulla. Per riavere le tre funzioni serve una migrazione nuova che le ricrea con i loro grant; non c'è nessun dato da ripristinare.

### Rilascio FEAT-2026-019

Checklist di FEAT-2026-019, una PR. Ha **una migrazione**, `20261220300000_drop_export_import_columns.sql`: elimina le colonne `guests.import_batch_id`, `guest_groups.import_batch_id` e `user_wedding_state.last_export_at` con i loro due indici parziali, e toglie il ramo `export` di `private.touch_state` e l'argomento `import_batch_id` dei trigger `guests_guard` e `guest_groups_guard`. È la **seconda eccezione una tantum** alla regola "migrazioni solo additive", decisa dallo sviluppatore (2026-12-20). Nessun codice usa più le colonne, e tutti i loro valori erano vuoti (B1). Nessun flag, nessun servizio nuovo.

- [ ] Prima del merge, lo sviluppatore conta in sola lettura (`begin read only;` … `rollback;`), solo aggregati e con l'ora annotata. Le ultime tre voci devono essere 0, altrimenti ci si ferma. Le query sono nella sezione Release di `plan.md` di FEAT-2026-019.
- [ ] Il catalogo dà 3 colonne, 2 indici, 1 funzione e 2 trigger con l'argomento prima del merge.
- [ ] La preview ha lo schema vecchio: lì il codice nuovo non usa le colonne. È atteso.

Dopo il deploy:

1. `migrate` è verde.
2. Il catalogo dà 0 per tutte e quattro le voci, e i conteggi sono uguali a quelli annotati (le differenze devono spiegarsi con righe create o eliminate dopo l'ora annotata).
3. Nei log di Vercel nessun errore nuovo; prova dello sviluppatore su Home (Novità come prima) e Invitati.

**Rollback.** Codice: `vercel promote` dallo sviluppatore, **solo verso un deploy R-18 o successivo** (`dpl_FmGoveoaEh2U8qfvVkfkCzHMsg1H` o dopo): i deploy precedenti leggono `last_export_at`. Schema: una migrazione nuova può ridare colonne nullable, indici, argomento dei trigger e ramo di `touch_state`; i valori non tornano, erano tutti vuoti.

### Rilascio FEAT-2026-020 (R-16: testi delle email e recupero)

- [ ] Migrazione `20261221100000_email_texts_and_recovery.sql`: additiva (due tabelle, una funzione pubblica, tre private), nessuna eccezione alla regola additiva. Il job `migrate` è verde.
- [ ] Prima del merge: CI verde con l'etichetta `e2e-full`; `npm run test:integration` e `npm run db:test` lanciati a mano, perché `adf verify` non li esegue.
- [ ] Dopo il deploy, **sola lettura**: `/accesso` si apre e, con le email spente, non mostra "Hai dimenticato il codice?"; i log di Vercel non contengono `[recovery]` né `[email-texts]`; il giorno dopo l'heartbeat del job è regolare.
- [ ] Prova dello sviluppatore: Opzioni > Testi delle email mostra quattro "Predefinito" e due email in sola anteprima; si modifica e si salva un testo; si apre l'anteprima; si ripristina con "Torna al testo predefinito". **Nessuna email parte.**
- [ ] Rollback: `vercel promote` del deploy precedente, dallo sviluppatore. Tabelle e testi restano. Con Resend acceso, il recupero via email si spegne (vedi sopra). Nessun intervento a mano sul database.

## Rilascio dell'uscita 1 di FEAT-2026-026 (servizio email nell'app)

Una migrazione additiva, `20261222200000_email_service.sql` (tabella `email_services`, RPC, limitatore delle prove). Nessun flag.

- [ ] **Prima del merge**, su Vercel Production si controllano i soli **nomi**: `RSVP_LINK_SECRET` ed `EMAIL_LINK_SECRET` presenti, `EMAIL_TRANSPORT` assente. CI verde con `e2e-full`.
- [ ] **Migrazione e deploy partono insieme** al merge: per circa un minuto il codice e lo schema non coincidono e lo stato delle email è `unknown`. Nessuna email parte e nessun utente vede un errore; si aspetta il verde di `migrate`.
- [ ] **Dopo**, in sola lettura: accesso regolare, email ancora spente ("Le email sono spente."); i log non contengono password né chiavi.
- [ ] Lo sviluppatore prova da Opzioni > Servizio email (guida Gmail o Resend nella Guida), accende, e si manda il recupero del codice a un partner; arriva l'avviso a entrambi.
- [ ] Il giorno dopo l'heartbeat del job è regolare.
- [ ] Rollback: Instant Rollback di Vercel. Le email restano spente col codice vecchio (le variabili non ci sono più); i dati salvati riprendono col codice nuovo.

## Rilascio dell'uscita 2 di FEAT-2026-026 (inviti animati, divisione dei gruppi)

Due migrazioni additive: `20261223100000_rsvp_splits.sql` (M1) e `20261223200000_invite_settings.sql` (M2). Nessun flag e **nessun interruttore**: dal merge, ogni link che la coppia manda apre l'invito animato; i link già mandati e quelli mai mandati aprono la pagina di sempre. Nessuna variabile nuova; `three` entra nelle dipendenze.

- [ ] **Prima del merge**: CI verde con `e2e-full`, compresi `check:invite` e `check:fonts` dopo la build e il passo `old-schema` (codice nuovo su database di prima di M1). Round di sicurezza 2 senza punti bloccanti aperti. Si aspetta una decisione dello sviluppatore sul Gate C.
- [ ] **Migrazioni e deploy partono insieme**: per qualche minuto il codice può essere avanti rispetto allo schema. È voluto e provato: sullo schema vecchio la scheda Inviti, "Scegli tu" e l'invito non compaiono, "Condiviso" va senza segno e la pagina dell'invitato è quella di sempre. Si segue `migrate` fino al verde.
- [ ] **Subito dopo**, in sola lettura: aprire un link di **gruppo** e uno **personale già mandati**, e controllare che mostrino la pagina di sempre, con le stesse persone e gli stessi regali. Accesso regolare, nessun errore nei log di runtime.
- [ ] **Prima di mandare inviti a invitati veri**: la prova della Guida ([Manda una prova](../functional/inviti.md#manda-una-prova)), con la propria email e il proprio telefono: anteprima, invio con Copia link, apertura da WhatsApp e da Safari, "Apri", "Salta", risposta. Da FEAT-2026-030 non serve più un invitato finto da eliminare.
- [ ] **Rollback** (mai SQL in produzione): Instant Rollback di Vercel. Il codice precedente gira sullo schema nuovo: tutti i link aprono la pagina di sempre e i gruppi in "Scegli tu" si vedono "ognuno per sé" (link, risposte e regali funzionano), senza poterli gestire. Lo schema si corregge in avanti.
- Il freno non è un interruttore: ogni errore del livello dell'invito riporta alla pagina di prima (carta ferma o risposte), poi resta il rollback.

## Rilascio dell'uscita 3 di FEAT-2026-026 (video in chat, inviti mandati)

Una migrazione **additiva**, `20261224100000_invites_sent.sql` (M3): due tabelle, funzioni nuove, un trigger su `guests`. Nessuna funzione, colonna o riga esistente cambia. Nessun flag, nessuna variabile nuova; `mp4-muxer` entra nelle dipendenze. Va dopo l'uscita 2.

- [ ] **Prima del merge**: CI verde con `e2e-full`, giro di sicurezza su copie e cancellazione senza punti bloccanti, OK dello sviluppatore al Gate C.
- [ ] **Migrazione e deploy partono insieme.** Il codice precedente continua a funzionare sullo schema nuovo: manda come prima e non lascia copie. Il codice nuovo sullo schema vecchio manda come nell'uscita 2: Copia link, Condividi e WhatsApp dal foglio del link scrivono il segno, senza copia; il video non è offerto, archivio e "Da rimandare" non compaiono (`InviteSendSource.archive` falso). Vale anche per la coda. Si segue `migrate` fino al verde.
- [ ] **Subito dopo**, in sola lettura: Invitati si apre, i segni "Condiviso il" sono quelli di prima, un link già mandato apre la stessa pagina, nessun errore nei log. Nessuno risulta "Da rimandare": gli invii di prima non hanno una copia.
- [ ] **Prima di mandare il video a invitati veri**: lo sviluppatore fa le prove dell'uscita 3 di `.adf/features/FEAT-2026-026/manual-checks.md` con invitati finti, poi li elimina definitivamente.
- [ ] **Tornare indietro** (mai SQL in produzione): Instant Rollback di Vercel. Si torna al messaggio con il link; i link già mandati continuano ad aprire l'invito. Le due tabelle restano, e il trigger continua a togliere i nomi con "Elimina definitivamente". Gli invii fatti con il codice vecchio non lasciano copia; con il codice nuovo l'archivio riappare. Lo schema si corregge in avanti.

## Rilascio dell'uscita 4 di FEAT-2026-026 (email agli invitati)

Una migrazione **additiva**, `20261225100000_invite_emails.sql` (M4): cinque colonne su `sent_invites`, una tabella in `private`, tre RPC, cinque funzioni riscritte con lo stesso contratto. Nessuna riga esistente cambia. Nessun flag, nessuna variabile nuova; `gifenc` entra nelle dipendenze. Va dopo l'uscita 3. Con un servizio email già acceso, i pulsanti compaiono subito: nessuna email parte finché la coppia non la manda.

- [ ] **Prima del merge**: CI verde con `e2e-full`, revisioni `security-4.md` e `code-4.md` chiuse, OK dello sviluppatore al Gate C.
- [ ] **Migrazione e deploy partono insieme.** Il codice precedente continua a funzionare sullo schema nuovo: le risposte senza email sono identiche. Il codice nuovo sullo schema vecchio non mostra i comandi delle email. Si segue `migrate` fino al verde.
- [ ] **Subito dopo**, in sola lettura: Invitati e la scheda Inviti si aprono, segni e archivio sono quelli di prima, un link già mandato apre la stessa pagina, nessun errore nei log.
- [ ] **Prima di "Manda a tutti per email"**: lo sviluppatore fa la prova per email di [Manda una prova](../functional/inviti.md#manda-una-prova), con il proprio indirizzo, e controlla l'arrivo e il pulsante. Si rifà se cambia il servizio.
- [ ] **Tornare indietro** (mai SQL in produzione): Instant Rollback di Vercel all'uscita 3. Le email partite non si ritirano e i loro link continuano ad aprire l'invito. **Con il codice vecchio non si vedono**: le email in "Inviti mandati", "Non partita" e "Non sappiamo se è partita", "Manda per email", "Manda a tutti", oggetto e testo dell'email. "Da rimandare" guarda solo la chat; chi ha un'email inviata risulta "Condiviso il". I dati restano e riappaiono con il codice nuovo; "Elimina definitivamente" toglie ancora nomi e indirizzi. Lo schema si corregge in avanti.
- **Freno senza rollback**: **Spegni le email** ferma anche i promemoria e il recupero del codice.

## Rilascio di FEAT-2026-028 (save the date)

Una migrazione **additiva**, `20261226100000_save_the_date.sql` (M5): una tabella nuova, due funzioni pubbliche, una funzione privata. Nessuna riga, colonna o funzione esistente cambia. Nessun flag, nessuna variabile nuova, nessuna dipendenza nuova. Va dopo l'uscita 4 di FEAT-2026-026. Il save the date è facoltativo: senza di lui gli inviti funzionano come prima.

- [ ] **Prima del merge**: CI verde con `e2e-full`, OK dello sviluppatore al Gate C. Le prove a vista delle sei cartoline sono in locale, con dati finti.
- [ ] **Migrazione e deploy partono insieme.** Il codice nuovo sullo schema vecchio legge "non migrato": la scheda Inviti resta quella di oggi, senza il punto d'ingresso. Il codice vecchio, o una pagina rimasta aperta, sullo schema nuovo ignora la tabella. Si segue `migrate` fino al verde.
- [ ] **L'anteprima della PR non ha la migrazione**: lì il punto d'ingresso non compare. La prova si fa in locale.
- [ ] **Subito dopo**, in sola lettura: Invitati si apre; i numeri di "Mandati" e "Da mandare" sono quelli di prima del merge; un link già mandato apre la stessa pagina; nessun errore nei log.
- [ ] **Poi la coppia** fa la prova dal proprio telefono, con se stessa: si manda la cartolina in chat, si tocca **Annulla** in "Save the date mandati" e si cancella il messaggio dalla chat (vedi [Inviti](../functional/inviti.md#save-the-date)).
- [ ] **Tornare indietro** (mai SQL in produzione): Instant Rollback di Vercel. La tabella resta, inutilizzata; le righe riappaiono con il codice nuovo. Lo schema si corregge in avanti.

## Rilascio di FEAT-2026-029 (nuova grafica, uscita 1)

Una PR, con l'etichetta `e2e-full`. Nessuna migrazione, nessun interruttore: il merge va in produzione.

1. Vercel crea la preview con dati finti. Prima del merge: `check:fonts` e `check:invite` verdi dopo la build, la prova dei dodici nomi di tema e la prova che nessuna lettura scriva `theme_id`.
2. Dopo il merge, in sola lettura, su telefono e computer, chiaro e scuro: Home (ogni stato che l'account permette), Altro, Aspetto, una pagina di risposta degli invitati e la lista nozze per gli ospiti.
3. Nessun tocco su "Fatto", "Annulla" o "Tieni" in produzione. Il registro errori di Vercel resta pulito dopo il deploy.
4. Un account con un tema tolto vede il tema più vicino e l'avviso in Aspetto; il valore nel database non cambia (vedi [ADR-0014](../adr/0014-temi-tradotti-in-lettura.md)).

**Rollback.** Instant Rollback di Vercel, poi revert della PR. Non ci sono dati da ripristinare: chi aveva un tema lo ritrova, e una scelta fatta nel frattempo esiste anche nella versione precedente. Le email già mandate restano leggibili, perché i loghi non cambiano nome.

## Rilascio di FEAT-2026-030 (pagina Inviti e Manda una prova)

Nessuna migrazione, nessuna variabile nuova, nessun interruttore, nessuna dipendenza nuova: il link di prova usa `RSVP_LINK_SECRET`, già impostato (ADR-0015). Un solo rilascio, con l'etichetta `e2e-full`: il merge va in produzione, e si fa solo dopo il sì esplicito dello sviluppatore per quella PR.

- [ ] **Prima del merge**: CI verde con `e2e-full`, controlli visivi e axe di `design.md` §8, OK dello sviluppatore al Gate C.
- [ ] **Subito dopo**, senza scrivere dati: aprire Inviti da computer e telefono, le due linguette Matrimonio e Party, "A tutto schermo". Questi controlli non mandano nulla.
- [ ] **Prima prova vera**: la fa lo sviluppatore, verso di sé, in chat e per email. Il contatore delle prove per email è condiviso con Servizio email (5 in 10 minuti, 20 in 24 ore).
- [ ] **Tornare indietro** (mai SQL in produzione): Instant Rollback di Vercel alla versione precedente. I link di prova smettono di aprirsi; nessun dato da sistemare, perché la prova non scrive nulla. Il contatore resta com'è.

## Rilascio di FEAT-2026-034 (fornitori e pagamenti)

Due PR, ognuna con il suo merge e il suo sì dello sviluppatore. Il primo rilascio contiene tutto tranne i promemoria dei pagamenti. Una migrazione **additiva**, `20261227100000_suppliers.sql`: una tabella, una colonna in `budget_items`, tre funzioni. Nessun flag e nessuna variabile nuova. Senza la tabella la riga Fornitori, "Aggiungi come fornitore" e la pagina Fornitori si nascondono da sole.

- [ ] **Prima del merge**: CI verde, revisione di sicurezza chiusa, test pgTAP e di integrazione verdi, `db:types` aggiornato. L'anteprima della PR non ha la tabella: la prova si fa in locale, con dati finti.
- [ ] **Merge = produzione.** Migrazione e deploy partono insieme: `migrate` deve essere verde. Per circa un minuto la riga Fornitori può non esserci: non si perde nulla.
- [ ] **Subito dopo**, in sola lettura: Soldi si apre con gli stessi totali di prima; compare "Fornitori · Nessuno ancora"; Pagamenti mostra la cifra di Soldi; Home si apre; nessun errore nei log.
- [ ] **Il giorno dopo**: il battito del job giornaliero è `ok` e arriva la prima email del lunedì. Poi la coppia aggiunge il primo fornitore.
- [ ] **Tornare indietro** (mai SQL in produzione): Instant Rollback di Vercel. La tabella e la colonna restano, inutilizzate; i collegamenti e i contatti riappaiono con il codice nuovo.
- [ ] **Secondo rilascio** (promemoria dei pagamenti, AC13): PR a sé, senza migrazione, stesso percorso. Il giorno dopo si controllano il battito e che sia arrivata una sola email.

## Rilascio di FEAT-2026-039 (pagina del matrimonio)

Un solo rilascio, con il suo sì dello sviluppatore. Una migrazione, `20270106100000_wedding_page.sql`. Nessuna variabile obbligatoria: la ricerca e il disegno della mappa sono attivi di base in produzione. La ricerca dell'indirizzo è stata accettata dallo sviluppatore il 2026-12-27, dopo aver letto le condizioni di Nominatim.

- [ ] **Prima del merge**: CI verde, revisione di sicurezza chiusa, test pgTAP e di integrazione verdi, `db:types` aggiornato.
- [ ] **Merge = produzione.** Prima la migrazione, poi il deploy. Per qualche minuto le due versioni convivono.
- [ ] **Subito dopo**, in sola lettura: un link mandato si apre come prima, le parti nuove sono spente, nessun errore nei log.
- [ ] **Spegnere le mappe**: `MAP_GEOCODER_URL=off` e/o `MAP_TILES_URL=off` su Vercel, poi un nuovo deploy.
- [ ] **Tornare indietro**: Instant Rollback di Vercel (mai SQL in produzione). Le scadenze restano quelle nuove del database: per riportare i link a 30 giorni serve una piccola migrazione che ripristini `private.rsvp_expires_on`.

**Seguito: la pagina di prova (ADR-0020).** Migrazione `20270107100000_test_page.sql`, senza variabili. Codice e migrazione possono uscire in qualunque ordine: senza le funzioni la pagina di prova è quella di prima. Dopo: con una prova nuova si vedono le parti accese, e un link vero si apre come prima.

## Rilascio di FEAT-2026-039 (avvisi sul telefono, ADR-0022)

Una migrazione, `20270108100000_push_alerts.sql`, additiva. Nessuna variabile nuova.

- [ ] **Prima del merge**: CI verde; su Vercel Production `NEXT_PUBLIC_SITE_URL` è l'indirizzo `https` del sito (firma gli avvisi e apre il tocco) e `RSVP_LINK_SECRET` è presente.
- [ ] **Merge = produzione.** Prima la migrazione, poi il deploy; codice e schema possono convivere in qualunque ordine (senza la migrazione la pagina dice "Non è ancora disponibile").
- [ ] **Subito dopo**: una conferma di prova si salva come prima; nessuna riga `[push]` inattesa nei log.
- [ ] **Su un telefono vero** (iPhone dalla schermata Home, poi Android): i punti 8-12 del §9 di `.adf/features/FEAT-2026-039/plan-giornata.md`.
- [ ] **Tornare indietro**: Instant Rollback; per il service worker vedi sotto.

## Rilascio di FEAT-2026-039 (giorno del matrimonio)

Nessuna migrazione, nessuna variabile. Porta il primo service worker (`public/sw.js`, ADR-0021).

- [ ] **Subito dopo il merge**, senza sessione: `/sw.js` risponde 200 con `Cache-Control: no-cache`; `/giorno` manda all'accesso.
- [ ] **Sul telefono** (iPhone, app dalla schermata Home): accendere la copia, modalità aereo, app chiusa, tocco sull'icona: si apre la pagina del giorno. Esci: in modalità aereo non si apre più.

### Ritirare il service worker

Con il file vuoto si fermano anche gli **avvisi sul telefono** (ADR-0022): va detto alla coppia.

Instant Rollback **non basta**: il service worker resta sui telefoni e la versione precedente non ha un `/sw.js` che lo sostituisca. Dopo il rollback (o al suo posto) si pubblica quello vuoto:

1. su un branch, copiare `docs/technical/sw-vuoto.js` su `public/sw.js`. Le prove restano verdi: con il file vuoto `src/features/day/sw.test.ts` controlla solo quello e le prove e2e della copia si saltano da sole;
2. **senza rollback**, nella stessa PR togliere anche l'interruttore (`<DeviceCopyCard />` in `PrepareScreen.tsx`) e il rinnovo (`<HomeDayCopy />` in `HomeScreen.tsx`): altrimenti l'interruttore registra il service worker vuoto e dopo 20 secondi dice che non è riuscito. Togliere anche la pagina `/altro/avvisi`, con la sua voce in Opzioni e la riga in Home, perché il suo interruttore lo registrerebbe di nuovo;
3. PR e merge;
4. **controllare quale deploy è in produzione** (dashboard di Vercel, Deployments). Dopo un Instant Rollback il merge su `main` può non andare da solo sul dominio di produzione: in quel caso **Undo Rollback**, o **Promote to Production** sul nuovo deploy;
5. controllo: `/sw.js` sul dominio di produzione mostra il testo del file vuoto. Solo allora ogni telefono, alla prima apertura con rete, cancella la copia e toglie il service worker.

Se si è tornati a una versione senza `public/sw.js`, anche il proxy è quello vecchio: il file vuoto va pubblicato insieme alla riga `sw\\.js$` nel `matcher` di `src/proxy.ts`, altrimenti senza sessione viene rimandato all'accesso.

## Rilascio di FEAT-2026-039 (più acconti nel foglio del fornitore)

Una migrazione, `20270109100000_supplier_deposits.sql`: sostituisce solo la funzione `save_supplier`. Nessun dato cambia, nessuna variabile.

- [ ] **Ordine**: qualunque. Il codice di prima manda un acconto solo e funziona con la funzione nuova. Il codice nuovo con la funzione vecchia rifiuta solo il salvataggio con due o più acconti, senza scrivere niente.
- [ ] **Subito dopo**, in sola lettura: `migrate` verde, nessun errore nei log, conteggi dei dati uguali.
- [ ] **Tornare indietro**: Instant Rollback di Vercel; la funzione nuova resta.

## Rollback

- **Codice**: Instant Rollback di Vercel alla deploy precedente. Le migrazioni sono additive, quindi il codice precedente gira sullo schema nuovo.
- **Email**: **Spegni le email** in Opzioni > Servizio email, oppure `EMAIL_TRANSPORT=none` su Vercel e un nuovo deploy, spegne tutte le email. Un rollback a prima di FEAT-2026-026 le spegne comunque (le variabili vecchie non ci sono più); i dati salvati restano e riprendono con il codice nuovo.
- **Dati**: dal rilascio R-18 non c'è più un export dell'app da chiedere prima di un cambio rischioso. Lo sviluppatore ha deciso di non tenere una copia (FEAT-2026-018, D1, 2026-12-20): prima di un cambio rischioso si controlla che la migrazione non tocchi dati. Il piano gratuito non offre backup scaricabili.
- **Migrazione sbagliata**: si corregge con una migrazione additiva nuova. Non si cancella quella vecchia.

## Rotazione dei segreti

| Segreto                                         | Cosa succede                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Dove aggiornare                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `SUPABASE_SECRET_KEY`                           | Si azzerano i contatori del limitatore di login                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Vercel, GitHub (environment), `.env.local` locale |
| `EMAIL_LINK_SECRET`                             | Non valgono più i link di disattivazione già inviati. Gli utenti possono disattivare da Opzioni > Promemoria                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Vercel                                            |
| `CRON_SECRET`                                   | Vercel Cron usa il nuovo valore dal run successivo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Vercel                                            |
| `R2Y_BOOTSTRAP_ACCESS_CODE`                     | Nessun effetto sugli account esistenti (il bootstrap è create-only)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Togliere da Vercel dopo il primo accesso          |
| Chiave di Resend o password per le app di Gmail | Stanno nel database, non su Vercel. Per una fuga di dati: revocarla dal servizio (Resend o Google) e scriverne una nuova in Opzioni > Servizio email                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Resend o account Google, poi l'app                |
| `RSVP_LINK_SECRET`                              | Cifra anche la password o la chiave del servizio email (ADR-0010): ruotandolo **non si legge più** e le email si fermano, recupero del codice compreso. Pagina e Home chiedono di riscriverla (**Scrivine una nuova**). Per i link RSVP: ruotarlo **non** invalida i link già condivisi: il database confronta lo sha256 del token, che non cambia. **Avvisi sul telefono** (ADR-0022): non arrivano più finché uno dei due non apre Opzioni > Avvisi sul telefono (chiavi nuove) e poi ogni telefono tocca **Riaccendi**. Fallisce solo la copia dei link, e il foglio chiede "Nuovo link". Per invalidare i link serve la revoca (sotto) | Vercel, Production e Preview separati             |

## Link RSVP: segreto e revoca totale

Il segreto `RSVP_LINK_SECRET` firma i token dei link personali (ADR-0003). Il database conserva solo lo sha256 dei token.

- **Se manca o è sbagliato**, il foglio dei link mostra un errore leggibile e non crea né copia link. La pagina pubblica degli invitati continua a funzionare sui link esistenti.
- **Ruotare il segreto** non ferma i link già mandati. Serve per impedire di ricopiare i link, non per revocarli.
- **Fuga del segreto, runbook:**
  1. Generare il nuovo valore sul proprio computer (`openssl rand -base64 48`), senza incollarlo in chat o nei file. Impostarlo in Vercel per Production e per Preview, con valori diversi, marcato _Sensitive_. Vercel applica la variabile dai deploy successivi: serve un nuovo deploy. Aggiornare `.env.local` in locale.
  2. Revocare i link attivi, uno per destinatario: nel foglio "Link di {nome}" tocca **Revoca link**. I destinatari già avvisati risultano "Il link non funziona più".
  3. Creare i link nuovi con **Altro > Crea link per tutti (N)**. Non funziona con la scadenza passata.
  4. Rimandare i link nuovi agli invitati e segnare "Condiviso il" al tocco.
- Le risposte già date restano in tutti i casi: la revoca tocca solo i link.

## Foto degli ospiti: cron e rilascio (FEAT-2026-035)

**Cron.** In `vercel.json` ci sono due job giornalieri: `/api/cron/daily` alle `0 5 * * *` e `/api/cron/foto` alle `30 5 * * *` (UTC). Il secondo è quello delle foto; se non gira, le foto non vengono tolte dagli spazi dopo la cancellazione, ma l'ospite e la coppia non vedono differenze.

**Checklist di rilascio (release 1).**

1. Migrazioni `20261231100000_guest_photos.sql` e `20261231200000_guest_photos_public.sql` applicate in ordine, senza errori, su staging e poi su produzione.
2. Ruoli: `anon` e `service_role` senza privilegi sulle tabelle foto; `authenticated` con le sole colonne previste.
3. `CRON_SECRET` presente in Vercel, in ogni ambiente; `/api/cron/foto` risponde 401 senza di esso.
4. Chiave `SUPABASE_SECRET_KEY` presente e uguale all'ambito (nove ambiti, ADR-0017); il test `photos-scope` verde.
5. Due prove a mano, una per spazio: collegare, la prova in sette passi, cancellare il file di prova.
6. Guida dal sito: `/altro/foto-ospiti/drive` e `/altro/foto-ospiti/backblaze` si aprono; il pulsante **Aiuto** della pagina Opzioni porta alla guida delle foto.
7. Una foto e un video dal telefono di un ospite (tramite la prova), con la raccolta prima accesa e poi spenta.
8. Il job `/api/cron/foto` eseguito a mano una volta, con il segreto: risposta 200 e solo contatori nel log.
9. Nessun nome dello spazio nei testi visibili agli ospiti (BR16).

**Codici della prova (cause e rimedio).** La tabella è la stessa della guida ([Foto degli ospiti](../functional/foto-degli-ospiti.md#i-codici-della-prova)).

| Codice                                 | Causa                                               | Rimedio                                                               |
| -------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------- |
| `D1-NEGATO`, `D1-RICOLLEGA`            | Consenso Google negato o non più valido             | Ripetere il collegamento con lo stesso account e progetto             |
| `D2-API-SPENTA`                        | Google Drive API non attiva nel progetto            | Attivare la API, attendere, riprovare                                 |
| `D3-PERMESSO`, `B3-PERMESSO`           | Il servizio rifiuta la cartella o lo spazio         | Accettare il permesso (Drive); usare la chiave principale (Backblaze) |
| `D1-ALTRO-ACCOUNT`, `B1-ALTRO-ACCOUNT` | Account diverso con file già presenti               | Ricollegare il primo account, oppure scollegare prima                 |
| `D4-PIENO`, `B4-PIENO`                 | Spazio pieno (con margine)                          | Liberare spazio, cancellare file                                      |
| `D5-LIMITE`, `B5-LIMITE`               | Limite di richieste per ora                         | Riprovare tra ore                                                     |
| `D5-429`, `B5-429`                     | Troppe richieste, o tetto del relay                 | Riprovare tra minuti                                                  |
| `B1-REGIONE`                           | Account Backblaze fuori dalla regione UE            | Nuovo account in `EU Central`                                         |
| `D5-SESSIONE`, `B5-SESSIONE`           | Sessione o invio scaduto                            | Ripartire dalla guida nello stesso browser                            |
| `D5-CORS`, `B5-CORS`                   | Il browser non manda il file (estensioni, browser)  | Browser senza blocchi; su Backblaze attendere un minuto               |
| `D5-CSP`                               | Politica del browser della nostra pagina            | Ricaricare; segnalare se si ripete                                    |
| `D5-RETE`, `D5-TEMPO`                  | Nessuna risposta, o troppo lenta                    | Controllare la rete, riprovare                                        |
| `D5-INCOMPLETO`                        | File di prova non arrivato tutto                    | Riprovare tenendo aperta la pagina                                    |
| `D6-DIMENSIONE`, `D6-HASH`             | Il file riletto non è identico                      | Riprovare                                                             |
| `D7-RIMASTO`                           | File di prova ancora presente dopo la cancellazione | Riprovare; il file `roadmap2yes-prova.bin` si può togliere a mano     |
| `D7-NON-TROVATO`, `D7-404`             | Cartella o bucket non più trovati                   | Rifare il collegamento                                                |
| `D5-INDIRIZZO`, `D5-RISPOSTA`          | Risposta inattesa del servizio                      | Riprovare più tardi                                                   |
| altre `*-*`                            | Errore del servizio non riconosciuto                | Riprovare più tardi; se si ripete, segnalare il codice                |

Il prefisso `D` è Google Drive, `B` è Backblaze; il numero è il passo della prova (1-7).

**Codici di Cloudflare (uscita 3, prefisso `R`).** Il passo 1 è il collegamento: gli errori di chiave, bucket e indirizzo hanno il passo 1. `R4-PIENO` è il passo di spazio; `R5-CORS` il passo di invio; `R6-CORS` la rilettura dal browser. Le parole sono quelle della funzione `explain` in `src/features/photos/settings/codes.ts`.

| Codice                     | Causa                                                       | Rimedio                                                                           |
| -------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `R1-CHIAVE`, `R1-401`      | Cloudflare non riconosce Access Key ID o Secret Access Key  | Copiare interi, nei campi giusti; se la seconda chiave è persa, crearne una nuova |
| `R1-PERMESSO`, `R1-403`    | La chiave non ha il permesso su questo bucket               | Controllare il nome del bucket; nuova chiave Object Read & Write sul bucket       |
| `R1-NON-TROVATO`, `R1-404` | Bucket non trovato                                          | Nome come su Cloudflare; bucket creato in European Union                          |
| `R1-INDIRIZZO`             | Indirizzo o nome del bucket non nella forma attesa          | Indirizzo con `https://` e `.eu.r2.cloudflarestorage.com`; bucket in minuscolo    |
| `R1-REGIONE`               | Bucket fuori dalla giurisdizione europea (manca `.eu`)      | Nuovo bucket in European Union: la scelta non si cambia                           |
| `R4-PIENO`                 | Spazio al limite di 9,5 GB (il nostro margine)              | Cancellare file dal bucket                                                        |
| `R<passo>-LIMITE`          | Limite di richieste o traffico per ora                      | Riprovare tra qualche ora                                                         |
| `R5-CORS`                  | Il browser non manda il file: testo CORS mancante o diverso | Incollare di nuovo il testo CORS intero, Save, attendere un minuto, Riprova       |
| `R6-CORS`                  | Il browser non rilegge il file da Cloudflare                | Stesso rimedio; senza, "Scarica tutto" non scarica insieme                        |

Le parole non elencate ricadono nel testo generico della funzione, con il codice da riportare.

## Foto degli ospiti: uscita 3 (Cloudflare, Scarica tutto, cartoncino)

**Ordine.** Migrazione `20270102100000_guest_photos_cloudflare.sql` con il prefisso più alto dopo l'uscita 2. Il merge fa il deploy e `migrate.yml` applica la migrazione nello stesso momento. Non c'è interruttore: Cloudflare non fa nulla finché non viene collegato, e la pagina "Scarica tutto" e il cartoncino compaiono con il codice.

**Dopo il merge, solo lettura.** `migrate` verde; in Opzioni, Foto degli ospiti, tre righe (Google Drive, Cloudflare, Backblaze); `/invitati/foto` come prima; nessuna richiesta a Cloudflare finché non c'è un collegamento.

**Rollback.** Vercel Instant Rollback, solo codice. Con file già su Cloudflare, il codice vecchio li mostra ma non riesce a cancellarli, e il suo job giornaliero segna lo spazio come guasto: in quel caso conviene una correzione, non tornare indietro.

**Prove a mano della coppia** (da un computer, non da CI):

1. Stampare un A4 e un foglio da quattro dal cartoncino, da Safari; leggerli con due telefoni. È la prova della carta, mai fatta.
2. "Scarica tutto" con file veri: da Chrome, fermare a metà e riprendere con la stessa cartella; da Safari, due parti zip.
3. Cloudflare solo se volete lasciare la card: collegarlo, premere "Fai una prova", e leggere i menu di Cloudflare che nella guida sono ancora da verificare.

**Senza le altre parti.** "Scarica tutto" funziona senza Cloudflare; Cloudflare funziona senza "Scarica tutto"; il cartoncino non chiede nulla a nessun servizio.

## Punti da confermare

- **Invitati in preview (decisione D-A, opzione c)**: lo staging non riceve le migrazioni `guests` prima del merge. La preview quindi non prova le funzioni del modulo. La verifica è in locale (Gate C) e poi sui controlli post-deploy in produzione, con dati finti.
- **Migrazioni delle PR su staging**: oggi `migrate.yml` le applica allo staging solo da `main` e a mano. Va deciso se servono una procedura per le PR o un avvio manuale da branch (con la regola dei branch già rispettata).
- **Stato remoto del database**: non risulta che la migrazione `core` sia stata applicata a un progetto remoto. Da verificare prima del primo rilascio.
- **Percorso del menu** per impostare una password e `app_metadata` dal pannello Supabase: da verificare nella versione in uso.
- **Pulsante di ripristino** di un progetto in pausa: il nome esatto nel pannello va verificato.
- **Ripristinabilità** di un progetto fermo da più di 90 giorni: da verificare.
- **Staging con le email**: decidere se accenderle anche sul progetto di staging, con dati finti.
- **Revoca di massa dei link RSVP**: oggi la revoca è un link alla volta dal foglio. Con molti destinatari il runbook sopra è lento. Da confermare se serve un'azione di massa, e in quale feature.

## Storico delle modifiche

| Data       | Feature       | Modifica                                                                                                                                                                                                                                                      |
| ---------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-24 | FEAT-2026-001 | Prima stesura del runbook: setup locale, primo utente, variabili, segreti GitHub con regola dei branch, checklist Auth, migrazioni, keep-alive, pausa, reset dal pannello, Resend, rilascio, rollback (F4, T18)                                               |
| 2026-11-25 | FEAT-2026-002 | "Altro" diventa "Opzioni" nei percorsi del runbook; controllo della Guida in Preview e post-deploy                                                                                                                                                            |
| 2026-11-25 | FEAT-2026-003 | Controlli post-deploy di Invitati (13-19); decisione D-A sulla preview                                                                                                                                                                                        |
| 2026-11-28 | FEAT-2026-004 | `RSVP_LINK_SECRET` tra le variabili e i segreti da ruotare; ruotare non revoca; runbook di revoca totale                                                                                                                                                      |
| 2026-11-28 | FEAT-2026-004 | Checklist di rilascio R-04 (controlli 20-26), prova QA-17 che il seed non gira in remoto, rollback                                                                                                                                                            |
| 2026-11-28 | FEAT-2026-005 | Checklist di rilascio R-07 PR1 (controlli 27-33): `e2e-full`, nessuna migrazione, rollback (T8)                                                                                                                                                               |
| 2026-11-28 | FEAT-2026-005 | Checklist di rilascio R-07 PR2 (controlli 34-41): migrazione, approvazione di `migrate`, rollback con stato degradato (P13) (T19)                                                                                                                             |
| 2026-11-29 | FEAT-2026-006 | Checklist di rilascio R-08 (controlli 42-51); corretto "con approvazione" di `migrate` (l'environment `production` non ha reviewer) (T13)                                                                                                                     |
| 2026-12-20 | FEAT-2026-018 | Sezione Rilascio R-18: eccezione una tantum alla regola additiva (P1), conteggi prima del merge, controlli e rollback; regola sulle migrazioni e rimandi all'esportazione aggiornati                                                                          |
| 2026-12-20 | FEAT-2026-019 | Sezione Rilascio FEAT-2026-019: seconda eccezione una tantum alla regola additiva (colonne `import_batch_id` e `last_export_at`, con indici), conteggi prima del merge, controlli e rollback solo verso R-18 o successivi                                     |     | 2026-12-21 | FEAT-2026-020 | Checklist Auth: via il template di recupero, SMTP sempre spento, durata del link 3600 s; "Attivare Resend" senza il passo SMTP e con la prova end-to-end del recupero; log `[recovery]` e `[email-texts]`; rollback con Resend acceso; regola per le migrazioni di proprietario su `email_texts`; sezione Rilascio R-16 con controlli in sola lettura |
| 2026-12-22 | FEAT-2026-022 | Controllo settimanale solo sulla produzione; staging in pausa; permessi di lettura della chiave segreta                                                                                                                                                       |
| 2026-12-22 | FEAT-2026-024 | CI senza test doppi; l'etichetta `e2e-full` si può mettere anche alla creazione della PR                                                                                                                                                                      |
| 2026-12-22 | FEAT-2026-025 | "Attivare Gmail (senza dominio)": tre variabili, prova, codici di errore                                                                                                                                                                                      |
| 2026-12-23 | FEAT-2026-026 | Checklist dell'uscita 4 (email agli invitati, M4 additiva, prove a mano, che cosa non si vede tornando indietro)                                                                                                                                              |
| 2026-12-23 | FEAT-2026-026 | Checklist dell'uscita 3 (video in chat, M3 additiva, prove sul telefono, rollback)                                                                                                                                                                            |
| 2026-12-23 | FEAT-2026-026 | Checklist dell'uscita 2 (inviti animati, M1 e M2, nessun interruttore, prova con un invitato finto, rollback)                                                                                                                                                 |
| 2026-12-22 | FEAT-2026-026 | Servizio email nell'app: variabili `GMAIL_*`, `RESEND_*`, `EMAIL_FROM_NAME` tolte; `EMAIL_TRANSPORT` solo `smtp` o `none`; "Attivare Gmail" e "Attivare Resend" rimandano alla Guida; rotazione di `RSVP_LINK_SECRET` e fuga di dati; checklist dell'uscita 1 |
| 2026-12-24 | FEAT-2026-028 | Checklist di rilascio del save the date (M5 additiva, nessun flag, codice nuovo su schema vecchio, prova a vista, rollback)                                                                                                                                   |
| 2026-12-24 | FEAT-2026-029 | Rilascio della nuova grafica, uscita 1: nessuna migrazione, nessun interruttore; controlli in sola lettura dopo il merge; rollback di Vercel; punto 14 della Guida aggiornato al menu nuovo                                                                   |
| 2026-12-26 | FEAT-2026-035 | Foto degli ospiti (release 1): cron `/api/cron/foto` alle 05:30 UTC, checklist di rilascio in nove punti, tabella dei codici della prova con causa e rimedio                                                                                                  |
| 2026-12-24 | FEAT-2026-030 | Controlli 633 e 654 con "Manda una prova" al posto dell'invitato finto; sezione Rilascio di FEAT-2026-030: nessuna migrazione, controlli senza scrivere dati, prima prova della coppia, rollback                                                              |
| 2026-12-26 | FEAT-2026-035 | Uscita 3: codici `R` di Cloudflare (causa e rimedio); sezione di rilascio con l'ordine, la lettura dopo il merge e le prove a mano della coppia                                                                                                               |
| 2026-12-27 | FEAT-2026-039 | `MAP_GEOCODER_URL` e `MAP_TILES_URL`; rilascio della pagina del matrimonio                                                                                                                                                                                    |
| 2026-12-27 | FEAT-2026-039 | Rilascio del giorno del matrimonio e come ritirare il service worker                                                                                                                                                                                          |
