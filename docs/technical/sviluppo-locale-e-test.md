# Sviluppo locale e test

Come si lancia ciascuna suite, cosa richiede e quali limiti ha in locale. Il setup dell'ambiente locale (Docker, porte, `.env.local`) è nel [runbook](ambienti-e-rilascio.md#setup-locale-con-docker).

## Comandi principali

| Comando                    | Cosa fa                                                                                                                              | Richiede                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| `npm run dev`              | App in sviluppo su `http://127.0.0.1:3000`                                                                                           | `db:start`, `.env.local`                                   |
| `npm run lint`             | ESLint (guardie su `use cache`, `text-accent`, import di `admin.ts`) e controllo che ogni email nel repository sia `@example.test`   | Nulla                                                      |
| `npm run typecheck`        | `next typegen` e `tsc --noEmit`                                                                                                      | Nulla                                                      |
| `npm test`                 | Vitest, progetto `unit`: codice puro, nessun database                                                                                | Nulla                                                      |
| `npm run test:tz`          | Come `npm test`, ripetuto con `TZ=UTC` e `TZ=America/Los_Angeles`                                                                    | Nulla                                                      |
| `npm run build`            | Build di produzione di Next.js                                                                                                       | Variabili pubbliche di Supabase (in CI, valori segnaposto) |
| `npm run gen:themes`       | Rigenera `src/app/themes.css` dai token dei temi (quattro dal FEAT-2026-029)                                                         | Nulla                                                      |
| `npm run gen:roses`        | Rigenera le otto immagini di rose in `src/features/home/roses/` dalla scena. Si lancia solo sul computer dello sviluppatore, di rado | Il file della scena, fuori dal repository                  |
| `npm run gen:icons`        | Rigenera icone, favicon e PNG delle email dal logo (vedi sotto)                                                                      | Chromium di Playwright (`npm run e2e:install`)             |
| `npm run check:fonts`      | Controlla che ogni tema non superi il budget di font                                                                                 | Build fatta                                                |
| `npm run test:integration` | Vitest, progetto `integration`: `tests/integration` e `tests/acceptance`                                                             | `db:start`, variabili da `db:env`, Mailpit                 |
| `npm run db:test`          | pgTAP su `supabase/tests`                                                                                                            | `db:start` e `db:reset`                                    |
| `npm run db:types`         | Rigenera `src/lib/supabase/database.types.ts`                                                                                        | `db:start`                                                 |
| `npm run e2e`              | Playwright, tutti i progetti selezionati                                                                                             | Build, variabili da `db:env`, `npm run e2e:install`        |

Una PR passa la CI solo se tutte le suite sono verdi. Il controllo di `database.types.ts` e di `themes.css` fallisce se il file committato non è quello generato.

## Unit

`npm test` esegue i file `src/**/*.test.{ts,tsx}`, `scripts/**/*.test.ts`, `tests/unit/**` e `tests/lint-fixtures/**`. Non apre connessioni di rete né al database. Le date si testano con `today` e `now` passati come parametri: nessun test dipende dall'orologio reale.

Le suite di date girano anche con `TZ=UTC` e `TZ=America/Los_Angeles`, con gli stessi vettori usati da pgTAP (`tests/fixtures/date-offset-vectors.json`).

## Documenti della Guida

I test unitari leggono i file veri di `docs/functional` (non copie). Se una regola non è rispettata, `npm test` fallisce e la CI si ferma:

- `source.test.ts`: ogni `*.md` della cartella è nella tabella di `README.md`, ogni riga cita un file esistente, e nome e descrizione non sono vuoti (`checkIndex`).
- `guide-docs.test.tsx`: ogni pagina, senza "Storico delle modifiche", viene resa e non deve contenere link fuori dalla cartella (diventano testo semplice), il testo "docs/technical", né più di un H1 o salti di livello.
- `markdown.test.ts`: le regole dei link (`resolveGuideHref`, `parseIndexTable`, `stripChangelog`) con i casi limite.

Per aggiungere una pagina: create il file in `docs/functional`, aggiungete la sua riga alla tabella di `README.md`, e linkate solo altre pagine della cartella. Il titolo e la descrizione della riga diventano la scheda dell'indice.

Il comando mirato è `npm run test -- src/features/guide`.

## Integration e acceptance

`npm run test:integration` esegue i file in `tests/integration/**` e `tests/acceptance/**`. Richiedono lo stack locale avviato e le variabili esportate da `npm run -s db:env`.

- I file girano **uno alla volta** (`fileParallelism: false`), perché leggono e scrivono stato globale: contatori del limitatore, heartbeat.
- Il test `tests/acceptance/headers.test.ts` controlla le intestazioni dell'app **compilata**. Senza build viene saltato; con `HEADERS_REQUIRED=1` la mancanza della build fa fallire il test. In CI è obbligatorio.
- Per le email servono Mailpit e `SMTP_HOST`, `SMTP_PORT=54425`, `MAILPIT_API_URL`, `EMAIL_TRANSPORT=smtp`. Le variabili di bootstrap di test sono nella configurazione della CI.

## pgTAP

`npm run db:test` esegue `supabase/tests`. Copre:

- RLS attiva su tutte le tabelle del `public`;
- isolamento tra matrimoni;
- scritture vietate dalla matrice;
- allowlist delle funzioni eseguibili;
- immutabilità delle tabelle append-only;
- vincolo dei due partner;
- `authorize_account_op`, con solo l'altro partner dello stesso matrimonio;
- le corse tra accettazione e revoca di un invito (nessun errore `40P01`);
- i vettori delle date.

Il database va riportato allo stato delle migrazioni con `npm run db:reset` prima di lanciare i test, perché i test presuppongono i seed locali.

## E2E (Playwright)

Gli e2e girano su una build di produzione e sullo stack locale. Prima di lanciarli:

```
npm run e2e:install
npm run build
npm run -s db:env >> .env.local
```

Progetti (definiti in `playwright.config.ts`, con la convenzione dei nomi dei file):

| Progetto       | File                                      | Cosa copre                                                                                                    | Porta                       |
| -------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `mobile`       | `e2e/*.spec.ts` (esclusi i casi speciali) | Chromium con profilo Pixel 7 a 360 × 740                                                                      | `E2E_PORT` (3000)           |
| `desktop`      | `e2e/*.spec.ts` (esclusi i `.mobile`)     | Chromium a 1280 × 800                                                                                         | `E2E_PORT` (3000)           |
| `webkit-smoke` | `e2e/cross-browser.spec.ts`               | Login, onboarding e Percorso a 390 px, con il motore WebKit di Playwright                                     | `E2E_PORT` (3000)           |
| `time`         | `e2e/*.time.spec.ts`                      | Test sul tempo, seriali, con il cookie `r2y-test-now` (`E2E_CLOCK=1`)                                         | `E2E_PORT` (3000)           |
| `degraded`     | `e2e/degraded.spec.ts`                    | Secondo server, con un backend non raggiungibile (`E2E_DEGRADED_SUPABASE_URL`, predefinito `127.0.0.1:54499`) | `E2E_DEGRADED_PORT` (3201)  |
| `email-off`    | `e2e/email-off.spec.ts`                   | Terzo server senza `EMAIL_TRANSPORT`                                                                          | `E2E_EMAIL_OFF_PORT` (3202) |

Esempi:

```
npx playwright test --project=mobile
npx playwright test --project=time
E2E_PORT=3100 npx playwright test --project=mobile
```

Sulla macchina di sviluppo del progetto la porta 3000 è occupata da un'altra app Docker, e Playwright riusa il server che la occupa (test falliti in massa). Per gli e2e locali usate:

```
E2E_PORT=3300 npm run e2e
```

con `npm run db:start` attivo. `webkit-smoke` richiede `npm run e2e:install`; senza, resta alla CI.

I server `degraded` ed `email-off` si avviano solo quando il loro progetto è selezionato, oppure con `E2E_ALL_SERVERS=1`.

### Matrice dei temi (axe)

`e2e/themes.spec.ts` controlla i quattro temi in chiaro e in scuro con axe (contrasto e dimensione dei target).

- Senza flag: solo la Home.
- Con `E2E_AXE_MATRIX=1`: anche Percorso e Soldi, per tutti i temi in chiaro e in scuro.

In CI la matrice completa gira solo nel job notturno (`e2e-full` con `schedule`). Su una PR va lanciata a mano con il flag.

### Cosa gira in CI

Il job `plan` (`scripts/ci-plan.ts`) decide che cosa serve, così niente si prova due volte.

| Evento                        | Girano                                                                                    |
| ----------------------------- | ----------------------------------------------------------------------------------------- |
| Pull request                  | `checks`, `db`, `e2e-mobile`; con l'etichetta `e2e-full` anche `e2e-full`                 |
| Etichetta `e2e-full` aggiunta | Solo `e2e-full`, senza annullare la corsa già partita                                     |
| Merge su `main`               | Solo ciò che non era verde sulla PR **per gli stessi identici file** (stesso tree di git) |
| Notte                         | `e2e-full` con tutti i progetti e la matrice dei temi                                     |

- `e2e-mobile` ed `e2e-full` sono divisi ciascuno in due metà in parallelo. Fuori dalla notte `e2e-full` non ripete il progetto `mobile`, che gira in `e2e-mobile`.
- Se cambiano solo documenti (`.adf/`, `docs/technical/`, `docs/adr/`, i `.md` in radice) non girano database e browser. `docs/functional/` non è fra questi: è la Guida dell'app.
- La ricerca di segreti gira sempre. In caso di dubbio o di errore gira tutto.
- Se `main` è andato avanti dopo l'ultima corsa della PR, i file non coincidono e su `main` gira tutto.

### Retry e test instabili

In CI ogni test ha un tentativo in più (`retries: 1`). Un test che passa solo al secondo tentativo viene **segnalato come instabile**: è un bug da correggere, non un verde silenzioso.

Due attese da non scrivere a mano:

- **Colori prima di axe**: usate `animationsDone(page)` (`e2e/support/axe.ts`). Subito dopo `emulateMedia` le animazioni sono ancora zero e i colori ancora i vecchi: la funzione lascia passare due fotogrammi, poi aspetta la fine delle transizioni.
- **Posizioni in pixel**: prima di misurare aspettate `document.fonts.ready`. All'evento `load` la pagina può mostrare ancora il carattere di ripiego, che su Linux va a capo in modo diverso.

## Limiti noti in locale

- **WebKit non è Safari.** Il progetto `webkit-smoke` usa il motore WebKit di Playwright, con un profilo di dispositivo, e copre solo login, onboarding e Percorso. Non verifica Safari su iPhone, né il comportamento dei cookie e dei download di Safari reale. Il lancio di WebKit in locale dipende da Playwright e dal sistema: un fallimento locale non è una prova su Safari. In CI WebKit gira nel job `e2e-full`. Una verifica sul WebKit reale in CI è un punto aperto del rilascio.
- **Email.** Gli e2e che leggono le email usano Mailpit (`MAILPIT_API_URL`). Senza Mailpit avviato quei test falliscono, perché non trovano il messaggio.
- **Fuso orario.** Gli e2e girano con `timezoneId: "Europe/Rome"` e locale `it-IT`.
- **Porta occupata.** Playwright riusa un server già attivo sulla porta fuori da CI. Fermate il processo che occupa la porta prima di lanciare.
- **Stato condiviso.** I test creano utenti e matrimoni unici con email `@example.test` casuali. Non si puliscono i dati dopo ogni test, perché le tabelle di storico sono append-only. Il database locale si può sempre riportare allo stato iniziale con `npm run db:reset`.
- **Orologio.** `E2E_CLOCK=1` abilita il cookie `r2y-test-now`. Con `VERCEL` definita il cookie è ignorato. Il flag non deve mai essere impostato su Vercel.
- **Email reali.** Nessun test invia email vere: l'unico trasporto usato è Mailpit (o nessun trasporto).

## Invitati (FEAT-2026-003)

Dove stanno i test del modulo, per livello:

- **Seed**: `supabase/seeds/04_guests.sql` (applicato da `npm run db:reset`) con nomi inventati, telefoni finti ed email `@example.test`. Una guardia Vitest (`tests/unit/guests-seed.test.ts`) controlla che resti così.
- **pgTAP**: `guests_rls.test.sql` (dinieghi, `DELETE` solo su righe eliminate), `guests_model.test.sql` (vincoli, audit senza dati personali, trigger, operazioni di massa e relativo undo). Richiedono `npm run db:reset`.
- **Unit** (`npm test`): `src/domain/guests/*.test.ts` per occupazione dei tavoli, conteggi e filtri; `src/features/guests/*.test.tsx` per i componenti, incluso Annulla visibile a 7,9 secondi con timer finti. `src/components/HelpLink.test.tsx` controlla la mappa del pulsante Aiuto.
- **Integration** (`npm run test:integration`): `tests/integration/guests.data.test.ts`, `guests.actions.test.ts`, `guests.tables.test.ts`. Richiedono lo stack locale e girano uno alla volta.
- **E2E**: `e2e/invitati.mobile.spec.ts` (persone e azioni di massa), `invitati.desktop.spec.ts` (conflitto e scala), `invitati.tavoli.mobile.spec.ts` (tavoli) e `invitati.nav.spec.ts` (barra e Aiuto). I dati si preparano con gli helper `seedGuests`, `addFamilyMember` e quelli dei tavoli in `e2e/support/seed.ts`, mai dalla UI.
- Gli e2e girano sulla build: dopo ogni modifica lanciate `npm run build`, poi `E2E_PORT=3300 npm run e2e` come nel resto del documento.

## Conferme di presenza (FEAT-2026-004)

- **Seed**: `supabase/seeds/05_rsvp.sql` (applicato da `npm run db:reset`) riusa il matrimonio di prova: un gruppo "insieme", un gruppo "separato", una persona senza gruppo e un link di prova. Il segreto e il token del seed sono **finti e valgono solo in locale**: i valori stanno nel file, non in questo documento. Il seed non gira mai su staging o produzione (vedi [Ambienti e rilascio](ambienti-e-rilascio.md#link-rsvp-segreto-e-revoca-totale)).
- **pgTAP**: `rsvp_model.test.sql` (vincoli, audit senza `status`/`diet`/`token_hash`), `rsvp_rls.test.sql` (dinieghi per `anon`, altro matrimonio, family/planner), `rsvp_lifecycle.test.sql` (matrice del ciclo di vita dei link) e `rsvp_public.test.sql` (insieme esatto delle chiavi, neutre, scadenza, limiti, invii). Richiedono `npm run db:reset`.
- **Unit** (`npm test`): `token.ts` con vettori fissi e forme scartate senza database; `limiter.ts` (IPv6 /64, IP assente); `view.ts` (stati dei link, riepilogo, saluto WhatsApp); configurazione del segreto; orologio; pagine neutra e 429 (byte identici); componenti della pagina pubblica e del foglio link.
- **Integration** (`npm run test:integration`): `tests/integration/rsvp.actions.test.ts` (azioni della coppia), `tests/integration/rsvp.logs.test.ts` (nessun token, hash o nota nei log, con una spia su `console`) e il caso RSVP di `tests/integration/home.data.test.ts` (Novità senza righe `rsvp_*`). Richiedono lo stack locale.
- **Acceptance** (`npm run test:integration`): `tests/acceptance/rsvp.test.ts` (bordo HTTP contro `next start`: 404 neutra identica, 429, intestazioni, tema, nessun accesso PostgREST) e `tests/acceptance/rsvp.concurrency.test.ts` (invii paralleli: venti scritture al massimo). Il file HTTP richiede `npm run build`: senza `.next/BUILD_ID` il blocco è saltato e il report lo dice. Con `HEADERS_REQUIRED=1` l'assenza della build fa fallire il test invece di saltarlo. Usa la porta 3311 (`RSVP_QA_PORT`), che non deve essere occupata. In CI gira dopo la build.
- **Helper**: `tests/acceptance/support/rsvp.ts` genera token con il segreto di prova, IP sintetici (`x-forwarded-for`) e la pulizia di `rsvp_attempts`. **Solo i test di acceptance puliscono `rsvp_attempts`**, e solo le chiavi che hanno creato loro.
- **E2E** (`npm run e2e`, dopo `npm run build`; porta da `E2E_PORT`, per esempio `E2E_PORT=3300`): `e2e/rsvp.public.spec.ts` (pagina a 320 px e senza JavaScript, invio parziale, conferma, revoca durante la compilazione, offline), `e2e/rsvp.invitati.spec.ts` (lato coppia: crea, copia, WhatsApp, revoca), `e2e/rsvp.time.spec.ts` (scadenza con l'orologio di test, progetto `time`, seriale). `e2e/a11y.spec.ts` ha il blocco axe della pagina pubblica (modulo, riepilogo, neutra, 429) e `e2e/cross-browser.spec.ts` due test RSVP nel progetto `webkit-smoke`.
- **Server e output**: `playwright.config.ts` copia l'output del server principale in un file temporaneo (`E2E_SERVER_LOG`, con `tee`). `rsvp.public.spec.ts` verifica che il token di prova non compaia in quel file. Lo scrive solo un server avviato da Playwright, non uno riusato.
- **Link morti e IP**: i test dei link morti mandano un proprio `x-forwarded-for`. `next start` dà a tutte le richieste locali lo stesso indirizzo se nessuno lo indica, e il limite per IP si accumulerebbe tra un test e l'altro. Gli e2e non puliscono `rsvp_attempts`: le righe restano alla pulizia del limitatore.
- **WebKit smoke**: i due test RSVP di `cross-browser.spec.ts` girano in CI solo nel job `e2e-full` (notturno, PR con l'etichetta `e2e-full`, o `main` se la PR non l'aveva).
- **Limiti in locale**: `x-forwarded-for` non è affidabile fuori da Vercel, quindi i test che provano i limiti usano un IP sintetico. Solo i test di acceptance puliscono `rsvp_attempts`. Un link aperto da WhatsApp su iPhone e Android, e Condividi da iPhone, si provano solo su dispositivo vero (Gate C); WebKit in locale non lo sostituisce.

## Scritture della coppia (FEAT-2026-005, PR2)

- **Migrazione e pgTAP**: `npm run db:reset && npm run db:test`. Il file `supabase/tests/rsvp_couple.test.sql` copre il contratto delle RPC (conflitti, `invalid_response`, Segna presenza, Annulla, scadenza nei tre istanti UTC del giorno di Roma, audit). `rsvp_public.test.sql` controlla le chiavi esatte di `rsvp_page` e `rsvp_submit`, inclusa la sovrainsieme con le chiavi vecchie (P12). `qa_rsvp_couple_security.test.sql` è la matrice di sicurezza di QA: cinque RPC contro sette ruoli, permessi e `search_path`.
- **Integration**: `npm run test:integration` con lo stack locale. `tests/integration/rsvp.couple.test.ts` usa il DB vero (gettone, lotti da 1000 con rollback, Annulla con `left`). `tests/integration/rsvp.logs.test.ts` cerca la nota di prova in stdout e stderr del server.
- **Acceptance**: `tests/acceptance/rsvp.couple-api.test.ts` (HTTP con chiave pubblicabile e JWT senza `guests/write`), `rsvp.deadline.test.ts` (vista chiusa senza JavaScript, banner prima dell'`<h1>`, invio tardivo), `rsvp.concurrency.test.ts` (scritture parallele sullo stesso gettone). Richiedono `npm run build`.
- **E2E**: `E2E_PORT=3300 E2E_CLOCK=1 npm run e2e`. `e2e/rsvp.couple.spec.ts` (risposta a mano, conflitto tra due contesti, Segna presenza con Annulla, scadenza vista da due partner, avviso data). `e2e/rsvp.time.spec.ts` gira nel progetto `time` con l'orologio di test: serve `E2E_CLOCK=1` e nessuna `VERCEL`. `e2e/degraded.spec.ts` simula il codice nuovo sullo schema vecchio: scritture nascoste, nessun errore. Gli helper `setAnsweredAt` e `setDateChosenAt` in `e2e/support/seed.ts` fissano gli istanti, come `moveDate`.
- **Orologio nei test**: le date fisse sono del 2027 e vanno con un `p_now` esplicito. Mai `now()` reale contro date fisse (REV-41). `npm run test:tz` esegue le unit con `TZ=UTC` e `TZ=America/Los_Angeles`.
- **Compatibilità nei due sensi (P12)**: il codice nuovo su schema vecchio è coperto da `degraded`, il codice vecchio su schema nuovo dalle chiavi sovrainsieme in pgTAP. Su una PR non c'è staging remoto: la verifica è lo stack locale con la migrazione più `e2e-full`.

## Costi delle location (FEAT-2026-006)

- **Migrazione e pgTAP**: `npm run db:reset && npm run db:test`. `supabase/tests/location_costs.test.sql` copre il contratto: la validazione di `cost_items` con la copia dei casi di `cost-items.cases.ts`, prezzi e grant, eventi e guardie (compreso il ripristino), la conversione BR7 su righe vecchie inserite dal test e chiamando `private.convert_cost_cents()`, il collegamento con l'indice unico, i conteggi.
- **Parità da tenere a mano**: la tabella di casi in `location_costs.test.sql` è una **copia** di `src/domain/location-costs/cost-items.cases.ts` (QA-10). Non c'è un controllo automatico: se cambiate una regola di `items.ts` o del check, cambiate entrambe le tabelle e i casi.
- **Matrice di sicurezza**: `supabase/tests/qa_location_costs_security.test.sql` confronta sette ruoli (anonimo, altro matrimonio, family, planner, sola lettura su `decisions` e su `budget`, partner) con tabelle, colonne e RPC. `qa_catalog_matrix.test.sql` ha l'elenco delle funzioni eseguibili e include `location_estimate_counts`, mentre `qa_cross_wedding.test.sql` controlla il confine tra matrimoni.
- **Unit** (`npm test`): `src/domain/location-costs/location-costs.test.ts` (stati, limiti 0 e 1e11, somma delle righe, valori oltre 2^53 con un riferimento scritto nel test, ordine del confronto, `canBring` ed `estimateChanged`), `src/lib/money.test.ts` per `formatEuroBig`, e i test dei componenti in `src/features/location-costs/` (`views.test.tsx`, `costs-section.test.tsx`, `budget-link.test.tsx`).
- **Integration** (`npm run test:integration`, con lo stack locale): `tests/integration/location-costs.data.test.ts` (parità di `location_estimate_counts` con `countGuests` e `presenceCounts` sugli stessi dati, anche oltre 1000 righe), `location-costs.actions.test.ts`, `budget.data.test.ts` (collegamento).
- **Acceptance** (`npm run test:integration`, dopo `npm run build`): `tests/acceptance/location-costs.test.ts` con dieci "Porta nel Budget" concorrenti (QA-5), il payload letterale del codice vecchio (QA-7) e le regole RLS via API.
- **E2E** (`E2E_PORT=3300 npm run e2e`): `e2e/location-costs.spec.ts` (il flusso completo gira sia su `mobile` a 360 px sia su `desktop`; 320 px solo per il layout). `e2e/degraded.spec.ts` ha la modalità `location` di `startOldSchemaProxy`: `location_estimates` risponde `PGRST205`, la RPC `PGRST202`, e le nuove colonne di `decision_options` mancano. Una sonda con errore diverso (`probeError`) non deve essere presa per "schema vecchio" (QA-1). `e2e/a11y.spec.ts` e `e2e/themes.spec.ts` fanno axe e la prova dei temi, e `e2e/cross-browser.spec.ts` un totale oltre 2^53 in WebKit. I casi del piano di QA (QA-11) sono in `.adf/features/FEAT-2026-006/reviews/f2-qa.md`.
- **Dati**: solo dati finti. Il seed di prova è in `e2e/support/seed.ts`; nessuna cifra reale.

## Lista nozze (FEAT-2026-009)

- **pgTAP**: `supabase/tests/gifts_model.test.sql` (vincoli, guardie con i quattro codici, ripristino e cambio di voce, audit con le colonne escluse, grant) e `supabase/tests/qa_gifts_security.test.sql` (matrice di sicurezza: `anon`, altro matrimonio, family, planner, sola lettura, partner contro tabelle, colonne e `delete`). Richiedono `npm run db:reset`. Le liste di `core_schema.test.sql` e della matrice in `qa_catalog_matrix.test.sql` includono le due tabelle.
- **Unit** (`npm test`): `src/domain/gifts/gifts.test.ts` (stati, quota a 0, 99,6 % che resta 99, riepilogo ai limiti, eliminati esclusi, date con orologio iniettato). Componenti in `src/features/gifts/` (`items.test.tsx`, `received.test.tsx`, `screen.test.tsx`), con Annulla visibile a 7,9 secondi con timer finti. `src/components/HelpLink.test.tsx` controlla la mappa del pulsante Aiuto: dopo l'aggiunta di `/regali` va rieseguito.
- **Integration** (`npm run test:integration`, con lo stack locale): `tests/integration/gifts.data.test.ts` (paginazione con oltre 1.000 righe, conflitti, guardie mappate) e `gifts.actions.test.ts` (azioni, limiti, data futura rifiutata con orologio iniettato).
- **Acceptance** (dopo `npm run build`): `tests/acceptance/gifts.test.ts`, in preparazione con il QA. Copre le scritture concorrenti via HTTP e le regole RLS via API con `anon` rifiutato. To be confirmed: il file non è ancora nel repository.
- **E2E** (`E2E_PORT=3300 npm run e2e`): `e2e/regali.mobile.spec.ts` (flusso completo a 360 px), `e2e/regali.desktop.spec.ts` (due colonne, conflitto, quota) e `e2e/regali.time.spec.ts` (data predefinita e futura). Il file `*.time.spec.ts` gira nel progetto `time`, con `E2E_CLOCK=1`. `e2e/invitati.nav.spec.ts` dovrà controllare la barra a 320, 360 e 375 px con sette voci. To be confirmed: i file e2e sono in preparazione con il QA.
- **Server degradato**: `e2e/degraded.spec.ts` riusa `startOldSchemaProxy` in modalità gifts, con le tabelle nuove assenti: la voce "Regali" non compare, la pagina dà il messaggio `not_migrated`. To be confirmed: la modalità gifts non è ancora in `e2e/support/stub-supabase.ts`.
- **Dati**: solo dati finti. Nomi di prova come "Anna" o "Luca", nessun nome reale, nessun link di negozi reali. Il seed di prova dei regali è da definire con il QA, in `e2e/support/seed.ts`.
- **Guida**: `docs/functional/lista-nozze.md` è letta dai test dei documenti. Il testo della pagina non contiene riferimenti a `docs/technical` né link fuori dalla cartella.

## Sala e sposi (FEAT-2026-010)

Ogni matrimonio nuovo ha ora due sposi e un Tavolo degli sposi, quindi i conteggi dei test vecchi includono gli sposi. Non scrivere mai il numero `2` a mano: usa le costanti e gli helper.

- **`SPOUSES`** (`tests/acceptance/support/sql.ts`, valore `2`) e **`tests.spouses()`** (`supabase/tests/00_helpers.sql`, stesso valore) sono il numero di sposi di un matrimonio nuovo. Nei file SQL con `tests.login` leggi il valore prima con `\gset` (`:spouses`): lo schema `tests` non è accessibile ai ruoli dell'app.
- **`existingWedding(weddingId)`** (TS) e **`tests.existing_wedding(prefix)`** (SQL) portano un matrimonio di test allo stato di un matrimonio esistente: tolgono gli sposi e le loro risposte con il flag `r2y.spouse_admin` e lasciano il solo Tavolo degli sposi, senza sposi (AC28). Usali per ogni test che parte da un matrimonio già esistente, e non per la creazione normale.
- **`romeToday()`** (`tests/acceptance/support/dates.ts`) dà la data di oggi a Roma. Usala per i giorni delle scadenze, come gli altri test di date. Il tempo resta iniettato: nessuna attesa reale.
- **Test per livello.**
  - Dominio: `src/domain/guests/*.test.ts`, con le griglie, i posti, i neonati e BR13 (`isEmptyList`).
  - Componenti: `room.test.tsx` e `seats.test.tsx` in `src/features/guests/`, con i casi di Sala, pannello, Cambia posto e testimoni.
  - pgTAP: `supabase/tests/sala_posti.test.sql` (M1), `sposi.test.sql` (M2), `qa_sala_sposi_security.test.sql` (matrice di sicurezza).
  - Integrazione: `tests/integration/guests.seats.test.ts` e i file `guests.*`.
  - Acceptance: `tests/acceptance/seats.concurrency.test.ts` e `room.concurrency.test.ts`, con 50 giri che controllano gli invarianti (un solo posto per persona, nessun posto oltre la capienza, nessun `40P01` né `23505` che arrivi all'utente dopo il nuovo tentativo).
- **Proxy dello schema vecchio** (`e2e/support/stub-supabase.ts`): oggi ha i modi `location` e `gifts`. I modi `sala` e `sposi` (Sala "non ancora pronta" sullo schema vecchio, `newColumnWrites = 0`) sono previsti dal piano e saranno nel proxy con i test e2e di QA. To be confirmed: non ancora presenti nel repository.
- **E2E della Sala** (`e2e/invitati.sala.desktop.spec.ts`, `e2e/invitati.sala.mobile.spec.ts`): previsti dal piano, da confermare alla chiusura di S5.

## Testi delle email e recupero del codice (FEAT-2026-020)

- **Unit**: `src/domain/email-texts/*.test.ts` (regole e ripiego), `src/features/email-texts/*.test.*`, `src/features/auth/recovery.test.ts`, `src/lib/email/templates/texts.test.ts`, `tests/unit/email-golden/` (le cinque email di prima, confrontate byte per byte con i file salvati: non si rigenerano), `tests/unit/recovery-scope.test.ts` e `tests/unit/no-supabase-template.test.ts`.
- **Casi condivisi**: `tests/fixtures/email-text-cases.ts` è usato dal test unit e da `tests/integration/email-texts.rules.test.ts`, che scrive gli stessi input via PostgREST come partner. Così il server e il database applicano le stesse regole.
- **Integration**: `tests/integration/auth.recovery-link.test.ts` prova le ipotesi di Supabase Auth (H1-H6). Va eseguito per primo: se H1-H4 falliscono, il piano di recupero si ferma. `tests/integration/auth.recovery.test.ts` prova `sendRecovery` con Mailpit, e `email-texts.data.test.ts` la pagina dei testi.
- **pgTAP**: `supabase/tests/email_texts.test.sql`, `recovery_limits.test.sql` (finestre mobili, rifiuto che non scrive, 20 richieste in parallelo) e `qa_email_texts_security.test.sql`.
- **Dove arriva il recupero in locale**: l'email di recupero la manda l'app, quindi finisce nella casella dell'app, su `http://127.0.0.1:54426`, non in quella di Auth (`54424`). Il link si apre da lì.
- **Configurazione**: `supabase/config.toml` non ha più template né SMTP per il recupero, e `otp_expiry = 3600`. Dopo una modifica al file lo stack locale va riavviato (`npm run db:stop`, poi `npm run db:start`).
- **E2E**: il recupero dal modulo all'accesso è provato in `e2e/partner.spec.ts`, con un'attesa di 20 secondi per l'email. Prima di ogni e2e locale, `npm run build`. Su questa macchina usate `E2E_PORT=3300`.

## Campi compilati prima del caricamento (FEAT-2026-021)

Su un telefono lento si può scrivere prima che React prenda il controllo della pagina. In un campo controllato (`value` + `onChange`) quel testo esiste solo nel DOM e il primo render lo cancella.

- Un campo controllato presente nell'HTML del server usa `useEarlyInput(id, value, onChange)` (`src/lib/hooks/use-early-input.ts`). `AccessCodeField`, il `TextField` degli inviti e `FieldWithCounter` lo fanno già.
- Non serve ai campi che si montano dopo: fogli, dialoghi e moduli con `useFormDraft`.
- La pagina RSVP adotta in blocco scelte, preferenze e nota (`PeopleForm`).
- Nelle prove, `beforeHydration` (`e2e/support/hydration.ts`) trattiene gli script finché il test non ha scritto. Casi in `e2e/early-typing.mobile.spec.ts`.

## Icone e logo (FEAT-2026-014)

- **Fonte unica**: il disegno sta in `src/components/brand/geometry.ts` (`LOGO` 206×48, `MARK` 64×64, solo `currentColor`). `Logo`/`Mark` lo rendono in React; `svgString()` in `src/components/brand/svg.ts` lo rende come stringa per le pagine HTML statiche e per lo script.
- **Script**: `scripts/gen-icons.ts` (`npm run gen:icons`) usa `svgString()`, i colori di `getTheme(DEFAULT_THEME_ID)` e Chromium. Le funzioni pure stanno in `scripts/icons.ts`, con i test in `scripts/icons.test.ts`.
- **File generati, da committare**:
  - `src/app/icon.svg`, `src/app/favicon.ico` (16, 32 e 48 px) e `src/app/apple-icon.png` (180 px): Next.js li usa come icone della scheda e del telefono;
  - `public/icons/icon-192.png`, `icon-512.png` e `icon-maskable-512.png`, citati da `src/app/manifest.ts`;
  - `public/brand/logo.svg` e `mark.svg`;
  - `public/brand/email/logo-{themeId}.png`: 12 file 280×66. Quattro sono i temi attuali; gli altri otto sono dei temi tolti e restano, perché le email già mandate li caricano ancora (circa 94 KB in tutto).
- **Quando rigenerare**: dopo ogni modifica alla geometria del logo; quando si aggiunge un tema o cambia il colore primario di un tema (c'è un PNG per tema); quando cambiano i colori di Giardino, da cui dipendono le icone. Poi committare i file generati.
- **Per rigenerare serve Chromium**: installarlo una volta con `npm run e2e:install`. Chi lavora solo sul codice non deve rigenerare nulla.
- **Test**: `scripts/icons.test.ts` (IHDR di PNG e ICO, `tileLayout` nel cerchio di sicurezza, `icon.svg` uguale a `buildIconSvg()`, un PNG per tema), `src/components/brand/brand.test.tsx`, `src/app/manifest.test.ts`, `src/components/AppHeader.test.tsx`. E2E in `e2e/brand.spec.ts`. Non c'è un controllo in CI che confronti i file generati: i PNG non sono riproducibili byte per byte tra versioni di Chromium. Le unit test controllano che gli SVG committati siano uguali ai rispettivi generatori e che i PNG abbiano dimensioni e RGBA corretti. Quando cambiano la geometria del logo o l'elenco dei temi, rigenerate a mano con `npm run gen:icons` e committate i file.

## Inviti animati (FEAT-2026-026)

**Comandi** (dettagli del modulo in [Architettura](architettura.md#inviti-animati-feat-2026-026-uscita-2-adr-0012)):

| Comando                           | Quando                              | Cosa controlla                                                                                                                                                        |
| --------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check:invite`            | dopo `npm run build`; in CI         | motore e una scena ≤ 230 KB gzip; nulla del motore nel primo caricamento di `/rsvp/[token]`, `/invito/[token]`, `/invitati`; nessun carattere dell'invito precaricato |
| `npm run check:fonts`             | dopo la build; in CI                | budget dei caratteri: invito ≤ 130 KB latin, temi solo con i pesi dichiarati                                                                                          |
| `npm run check:flashes [stile…]`  | sul proprio computer, serve una GPU | al massimo 2,5 lampeggi al secondo in ogni colore e per due schermi (4:5 e alto)                                                                                      |
| `npm run invite:sheet [file.png]` | sul proprio computer, serve una GPU | l'ultimo fotogramma dei 24 inviti su un'immagine, con nomi finti, per il giudizio del designer                                                                        |

In CI girano solo i primi due; di `check:flashes` si prova solo il misuratore.

**Test.**

- _Unit_: dominio (`src/domain/invites`: testi con casi condivisi in `tests/fixtures/invite-text-cases.ts`, nomi, `layoutNames`, contrasto sulle 24 combinazioni, stili), funzioni pure di divisione e anteprima (`division.ts`, `invite-send.ts`), scene e qualità, strato dell'invitato (`state.ts`, `player.ts`, `InviteStage`, ripiego), scheda Inviti.
- _Acceptance_: `rsvp.golden.test.ts` confronta le risposte di `main` (fixture in `tests/fixtures/rsvp-golden`) con quelle di ora per i link non mandati; `rsvp.invitation*.test.ts`, `rsvp-splits.concurrency.test.ts`, `invite-settings.concurrency.test.ts` (due partner insieme, senza tempi fissi), `old-client*.contract.test.ts` (client vecchio su schema nuovo).
- _pgTAP_: `rsvp_splits`, `invite_settings`, `rsvp_model`, `qa_gifts_security` e `qa_catalog_matrix` (privilegi letti dal catalogo, funzioni negate anche alla chiave segreta, insieme esatto delle chiavi di `rsvp_page`).
- _E2E_: oggi c'è solo quello dello schema vecchio (sotto). Gli e2e della pagina animata, della divisione e delle scene (tre istanti fissi per stile, senza confronto di pixel, da fare sul desktop) non sono ancora nel repository: **da confermare** con QA prima del Gate C.
- **Ganci di prova.** `window.r2yInvite` (`freeze`, `stats`) c'è solo se `isTestClockAllowed()`, cioè con `E2E_CLOCK=1` e senza `VERCEL`. Li usano `e2e/inviti.public.mobile.spec.ts`, `inviti.couple.mobile.spec.ts` e `inviti.scene.desktop.spec.ts`, che aspettano `data-invite="ready"`, `data-phase` e l'idratazione, mai un tempo fisso.
- **Schema vecchio.** `e2e/inviti.old-schema.spec.ts` gira nel solo progetto `old-schema`: la CI porta il database a prima di M1 (`npx supabase db reset --version 20261222200000`) e apre pagina RSVP e Invitati con il codice nuovo. In locale, sullo schema attuale, fallisce alla prima asserzione (la guardia): non si lancia senza aver portato indietro il database. Il progetto `old-schema-2` (`e2e/inviti.old-schema-2.spec.ts`) fa lo stesso sullo schema dell'uscita 2, senza le tabelle degli inviti mandati (`--version 20261223200000`): gli invii funzionano come prima e il video non è offerto.
- **Guida.** `src/features/guide/guide-docs.test.tsx` controlla che `inviti.md` e le altre pagine abbiano un solo H1, nessun salto di livello e link solo verso pagine della cartella, e che ogni pagina sia nella tabella di `README.md`.
- **Dati.** Solo nomi finti (gli sposi Jolanda e Tito, invitati Anna, Luca, Marta, Paolo, Sofia, Leo, Nina) e indirizzi `@example.test`.

### Video in chat e archivio (uscita 3)

- **Provare a mano.** `npm run db:reset`, `npm run dev`, poi Invitati: crea il link di un invitato del seed e apri **Manda l'invito**. Servono i nomi degli sposi e una data scelta, altrimenti il video non parte.
- **Browser.** Serve un browser con WebCodecs e H.264: Chrome e Safari su Mac vanno bene. **Il Chromium di Playwright non ha H.264**: lì il foglio dice che il browser non crea video, ed è il modo più semplice per provare quel caso.
- **Condivisione.** Dove `navigator.canShare` non accetta file compare **Scarica il video**, con **L'ho mandato**. Il foglio di condivisione vero si prova solo con un telefono: vedi `.adf/features/FEAT-2026-026/manual-checks.md`.
- **Caricamento.** `mp4-muxer` sta in `src/features/invites/files/video.ts`, che il runner importa solo quando prepara un video. Non importarlo altrove in modo statico: entrerebbe nel primo caricamento.
- **Tempi.** Oltre 60 secondi di lavoro a pagina visibile il foglio propone il solo messaggio; a 5 minuti il runner si ferma (`VIDEO_SLOW_MS`, `VIDEO_STOP_MS`).
- _Unit_: `src/domain/invites/sent.test.ts` (copia, motivi di "Da rimandare", segno unico), `src/features/invites/files/*.test.ts` (encoder, runner, video, condivisione), `SendInviteSheet.test.tsx`, `SentInvites.test.tsx`, `marks.test.ts`.
- _Integration_: `tests/integration/invites.send.test.ts`. _pgTAP_: `supabase/tests/invites_sent.test.sql` (copia, annullamenti in ogni ordine, cancellazione definitiva, pagine, tetto, privilegi).
- **Da confermare** con QA (T23): concorrenza vera a due sessioni, e2e del foglio e della coda, controllo dei file video.

### Email agli invitati (uscita 4)

- **Provare a mano, con Mailpit.** `npm run db:start` avvia anche il raccoglitore; in `.env.local` servono `EMAIL_TRANSPORT=smtp`, `SMTP_HOST=127.0.0.1` e `SMTP_PORT=54425`, come in `.env.example`. Poi `npm run dev`: scegli una data, dai a un invitato finto un indirizzo `@example.test`, tocca **Manda per email**. L'email si legge su `http://127.0.0.1:54426`; nessuna esce dal computer. **Manda a tutti** è in Invitati > Inviti.
- **Che cosa non si vede qui.** Con `smtp` il servizio registrato è `smtp` e il limite è 300. Mailpit accetta tutto: "Non partita" e "Non sappiamo se è partita" si provano con i server finti dei test. L'aspetto nei programmi di posta veri si controlla con le [prove a mano](../../.adf/features/FEAT-2026-026/manual-checks.md).
- _Unit_: `src/lib/email/deliver.test.ts` (esiti e secondo tentativo), `guest-cap.test.ts`, `templates/guest-invite.test.ts`; `src/features/invites/email/*.test.ts` (richiesta, GIF, ciò che era sullo schermo); `couple/email-plan.test.ts`, `email-run.test.ts`, `email-ui.test.tsx`.
- _Integration_: `tests/integration/invite-email.route.test.ts` prova la route con Mailpit, una connessione che cade, un indirizzo rifiutato, due partner insieme e l'esito falsificato. _Acceptance_: `invite-emails.concurrency.test.ts`. _pgTAP_: `supabase/tests/invite_emails.test.sql`.
- **Da confermare** con QA (T30): e2e dei due percorsi e di "Riprendi", codice dell'uscita 3 sullo schema con email.

## Prima di una prova completa

- Prima di un `npm run test:integration` completo lanciate `npm run db:reset`. Su un database locale sporco, `jobs.test.ts` esegue il job giornaliero su tutti i matrimoni rimasti e rallenta. La CI parte sempre da zero.
- La prova e2e locale completa richiede `E2E_PORT=3300 E2E_ALL_SERVERS=1 npm run e2e`. Senza `E2E_ALL_SERVERS=1` i progetti `degraded` ed `email-off` non hanno il loro server.
- WebKit richiede `npm run e2e:install` una volta sola.

## Stato al termine di F3

Riferimento dal log della feature, non un contratto: unit circa 850, integration circa 740, pgTAP circa 950, e2e 209 su 210 con un test di avvio a freddo poi reso deterministico. I numeri cambiano con il codice.

## Regola sui test e sui dati

- Nessun dato reale, nemmeno come esempio, nei test.
- `npm run check:test-emails` (anche in CI) fallisce se nel repository compare un'email che non sia `@example.test`.
- I segreti dei test sono finti e marcati come tali. Non si usano mai segreti di produzione in locale.

## Manda una prova (FEAT-2026-030)

- **Unit.** `src/features/invites/test/` (biglietto, composizione, azioni, route dell'email, client), `src/features/invites/couple/` (`TestInviteSheet.test.tsx`, `use-invites-draft.test.ts`, `SendMenu.test.tsx`, `InvitePreview.test.tsx`), la pagina `src/app/(public)/rsvp/prova/[ticket]/page.test.tsx` e `src/proxy.test.ts`. Comando: `npm run test`.
- **Guida.** `src/features/guide/guide-docs.test.tsx` legge questa Guida come la rende l'app: niente link fuori dalla cartella o verso pagine che non esistono, niente "docs/technical", un solo H1, nessun salto di livello. I link interni alla stessa pagina (`#ancora`) non sono ammessi: la Guida li mostra come testo.
- **Prova a mano, in locale.** Come per le email degli invitati (vedi sopra, "Email agli invitati"): `npm run db:start`, `.env.local` con `EMAIL_TRANSPORT=smtp`, `SMTP_HOST=127.0.0.1` e `SMTP_PORT=54425`, poi `npm run dev`. Scegliete una data e i nomi degli sposi, aprite **Inviti**, **Manda una prova**, **Email**, e mandatela al vostro indirizzo `@example.test`. Il messaggio si legge su `http://127.0.0.1:54426`. Il link di prova si apre dallo stesso browser.
- **Video.** Il Chromium di Playwright non ha H.264: lì il foglio propone **Scarica il video**, ed è il modo più semplice per provare quel caso.
- **E2e.** Il file e2e dedicato a Manda una prova è in lavorazione e non è ancora nel repository (To be confirmed: il nome e i casi li decide il lavoro di QA).

## Foto degli ospiti: spazio finto e progetto `foto` (FEAT-2026-035)

- **Spazio finto.** `tests/support/storage-stand-in/main.ts` imita Google Drive, Backblaze e, dall'uscita 3, Cloudflare R2 in locale. Il bucket `r2` e la sua chiave sono già nel finto, come se la coppia li avesse creati; il finto simula anche le letture dirette del browser e le regole CORS (metodi e intestazioni del testo incollato, `r2Methods`), con interruttori per i casi da provare.
- **Test di "Scarica tutto", zip, PDF e cartoncino.** Unit: `src/domain/photos/download.test.ts`, `src/features/photos/download/*.test.ts` (motore con rete, clock e disco dati dall'esterno), `src/lib/zip/zip.test.ts`, `src/lib/pdf/pdf.test.ts`, `src/features/photos/card/card.test.ts`, `src/lib/storage/r2.test.ts`. Integrazione: `tests/integration/photos.download.test.ts`. Database: `supabase/tests/guest_photos_cloudflare.test.sql`. E2e su computer e telefono: To be confirmed (lavoro di QA, non ancora nel repository). Si avvia con `npx tsx tests/support/storage-stand-in/main.ts`, con la variabile `STORAGE_STAND_IN_PORT`; la salute si legge su `/__health`.
- **Porte.** Il server delle foto usa `E2E_PHOTO_PORT` (predefinita 3206). Lo spazio finto usa `E2E_STAND_IN_PORT` (predefinita 3207).
- **Avvio.** I server delle foto partono solo con `E2E_ALL_SERVERS=1` oppure quando il comando contiene `foto`.
- **Progetto `foto`.** In `playwright.config.ts` è il progetto che esegue i file `foto*.spec.ts` (regola `SPECIAL.photos`), con un solo worker. Il browser risolve i domini di Google, Backblaze e Cloudflare verso `127.0.0.1:9`, così nessuna prova tocca i servizi veri.
- **Deviazione.** `e2e/support/photo-divert.cjs` devia le richieste verso lo spazio finto. È caricato in anteprima solo dal progetto `foto`.
- **Dati.** I file di prova sono generati nella prova; nessun file reale entra nel repository.

Comando: `npx playwright test --project=foto`. Per la sola prova di unità: `npx vitest run` sui file `photos`.

## Storico delle modifiche

| Data       | Feature       | Modifica                                                                                                                                                                                                                   |
| ---------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-28 | FEAT-2026-005 | PR2: pgTAP della coppia e matrice QA, acceptance, integration, e2e `time` e `degraded`, clock rule                                                                                                                         |
| 2026-11-29 | FEAT-2026-006 | Costi delle location: pgTAP di contratto e sicurezza (copia dei casi di `cost_items`, da tenere a mano), unit, integration, acceptance e e2e con la modalità `location` del proxy                                          |
| 2026-11-28 | FEAT-2026-004 | Conferme di presenza: seed `05_rsvp.sql`, pgTAP, unit, integration ed e2e del modulo, limiti locali (IP sintetico)                                                                                                         |
| 2026-11-24 | FEAT-2026-001 | Prima stesura: suite, progetti e2e, matrice dei temi, limiti noti (F4, T18)                                                                                                                                                |
| 2026-11-25 | FEAT-2026-002 | Test dei documenti della Guida; porta e2e locale (`E2E_PORT=3300`)                                                                                                                                                         |
| 2026-11-25 | FEAT-2026-003 | Test del modulo invitati per livello, seed finto e helper e2e                                                                                                                                                              |
| 2026-12-08 | FEAT-2026-009 | Lista nozze: pgTAP di contratto e sicurezza, unit, integration, acceptance ed e2e previsti; modalità gifts del server degradato; `HelpLink` da aggiornare per `/regali`                                                    |
| 2026-12-12 | FEAT-2026-014 | Logo e icone: `npm run gen:icons`, file generati da committare, test di `scripts/icons.test.ts` e `brand`                                                                                                                  |
| 2026-12-09 | FEAT-2026-010 | Sala e sposi: `SPOUSES`, `existingWedding()`, `romeToday()`, test per livello, concorrenza della sala e dei posti; modi `sala` e `sposi` del proxy previsti (to be confirmed)                                              |
| 2026-12-20 | FEAT-2026-018 | Suite di importazione ed esportazione tolte (R-18): `guests_import.test.sql`, `export.data.test.ts`, `csv-import`, `csv-export`, `ExportPanel` e `import.test.tsx`; il resto dei test resta                                |
| 2026-12-20 | FEAT-2026-019 | Test aggiornati alle colonne tolte: asserzioni di catalogo (3 colonne e 2 indici assenti), trigger di guardia senza argomenti, caso e2e dell'ultimo export in Home tolto                                                   |
| 2026-12-21 | FEAT-2026-020 | Test dei testi delle email (casi condivisi), del recupero (H1-H6, `sendRecovery` con Mailpit), pgTAP di `email_texts` e `recovery_take`; recupero locale su 54426; `config.toml` senza template né SMTP                    |
| 2026-12-22 | FEAT-2026-021 | Campi compilati prima del caricamento: `useEarlyInput`, `beforeHydration`, `early-typing.mobile.spec.ts`                                                                                                                   |
| 2026-12-23 | FEAT-2026-026 | Uscita 4: provare le email agli invitati con Mailpit, test per livello                                                                                                                                                     |
| 2026-12-23 | FEAT-2026-026 | Uscita 3: provare il video e l'archivio in locale, browser con H.264, test per livello                                                                                                                                     |
| 2026-12-23 | FEAT-2026-026 | Inviti animati: `check:invite`, `check:fonts`, `check:flashes`, `invite:sheet`; ganci di prova solo con `E2E_CLOCK`; progetto e2e `old-schema` su database di prima di M1; golden dell'RSVP e contratti del client vecchio |
| 2026-12-22 | FEAT-2026-024 | Job `plan`: niente test doppi fra PR e `main`, `e2e-full` in due metà senza `mobile`                                                                                                                                       |
| 2026-12-24 | FEAT-2026-029 | `gen:roses`; matrice dei temi con quattro temi, Percorso e Soldi; logo email: dodici file, quattro attuali e otto per i temi tolti                                                                                         |
| 2026-12-26 | FEAT-2026-035 | Spazio finto (`tests/support/storage-stand-in/`), porte 3206 e 3207, progetto Playwright `foto`, deviazione `photo-divert.cjs` (release 1)                                                                                 |
| 2026-12-24 | FEAT-2026-030 | Sezione "Manda una prova": unit, controllo della Guida, prova a mano con Mailpit, video su Chromium, e2e in lavorazione                                                                                                    |
| 2026-12-26 | FEAT-2026-035 | Uscita 3: spazio finto con Cloudflare R2 (bucket, chiavi e CORS di partenza, letture dal browser), test di "Scarica tutto" e del cartoncino                                                                                |
