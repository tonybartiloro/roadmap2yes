# Revisione codice 1 — FEAT-2026-022 (permessi di lettura della chiave segreta)

Giro di sicurezza sulle modifiche non committate. Solo lettura: ho letto codice e migrazioni, ho lanciato il test unit (4 su 4 verdi), nessun comando su database o produzione.

**Verdetto: approvato con 3 punti "should" (tutti sulla guardia, nessuno sulla migrazione) e alcune note. Nessun bloccante.**

## Cosa ho verificato e regge

1. **Letture dirette con la chiave segreta.** Ho enumerato ogni `.from(` nei file che importano `admin.ts` (anche con import dinamico) e in quelli che ricevono il client. Tabelle lette: `heartbeats` (keepalive), `memberships`, `notification_log`, `tasks`, `payments`, `decisions`, `wedding_partners`, `audit_log`, `decision_events`, `weddings`, `budget_items`, `decision_options` (job), `email_texts` (`readStoredTexts`, da job e recupero), `wedding_partners` e `weddings` (recupero), `invitations` e `wedding_partners` (`peekInviteToken`). Sono tutte nei 14 grant. `invitations`: `select("wedding_id, email")` con `.eq("id", ...)` sta dentro `(id, wedding_id, email)`. Nessun `select("*")`, nessuna select incorporata (`a:b(...)`) nel codice letto con la chiave segreta. `scripts/bootstrap.ts` e `admin.ts` non leggono tabelle. Le chiamate `auth.admin.*` passano da GoTrue e non dipendono da questi grant.
2. **Niente di troppo.** Ogni tabella granted ha un lettore. Nessuna scrittura, nessun privilegio predefinito. `token_hash` non è leggibile. `audit_log` è granted intero, ma `private.audit_row` oscura già `token_hash`, testi, note e telefoni (`core.sql:349`, `rsvp.sql:157`, `guests.sql:199`), quindi non apre nulla di nuovo.
3. **Scritture dirette.** Non ne ho trovate con la chiave segreta: solo RPC e `auth.admin`. Il job scrive solo tramite `job_*`.
4. **RPC chiamate con la chiave segreta**, tutte con grant esplicito a `service_role`: `record_heartbeat`, `login_gate`, `login_record`, `auth_user_id_by_email`, `invitation_by_token` (core.sql:1403), `sync_timeline`, `job_recipients`, `job_claim_notification`, `job_mark_notification_sent`, `job_fail_notification`, `job_quota_status`, `job_unsubscribe` (budget_notifications.sql:659), `rsvp_gate`, `rsvp_page`, `rsvp_submit` (rsvp_public.sql:365; i `create or replace` successivi mantengono la firma e quindi i grant), `rsvp_gift_choose`, `recovery_take`.
6. **Test di integrazione e parallelismo.** `vitest.config.ts` ha `fileParallelism: false` per il progetto integration: nessun altro file gira insieme. I `revoke` sono in `begin ... rollback`, e l'ACL modificata non è visibile alle altre sessioni (MVCC). Se `psql` esce con errore (`ON_ERROR_STOP`), la transazione non committa mai. Rischio residuo: solo processi esterni a vitest che fanno DDL sulle stesse tabelle nello stesso istante (attesa breve sul tuple di `pg_class`).
7. **Workflow.** `keepalive.yml` coerente: un solo job, `if` su `main`, environment `production-keepalive`, segreti a livello di step, nessuna variabile `KEEPALIVE_MODE` rimasta. `migrate.yml` non ha controlli sul contenuto delle migrazioni: parte per `supabase/migrations/**`, fa il dry-run e poi `db push` (solo additivo e idempotente: un `grant` ripetuto non fa danni). L'ordine con il deploy Vercel è innocuo: il codice del PR non cambia le letture.

## Findings

### S1 (should) La guardia unit ha un perimetro fisso e non guarda le colonne
`tests/unit/service-role-grants.test.ts:21-29`. L'elenco dei file è: quelli che importano `@/lib/supabase/admin"` + tre file scritti a mano.
- Scenario: domani qualcuno aggiunge `src/features/jobs/new-read.ts` che riceve il client e legge `guests`: il file non è né importatore né nella lista, il test resta verde, in produzione `42501` (lo stesso difetto di oggi).
- Stesso effetto con un import relativo (`./admin`) o un nuovo file in `scripts/` con la chiave segreta.
- Le colonne di `invitations` non sono confrontate con il codice: se `peekInviteToken` passasse a `select("*")` o aggiungesse `created_at`, il test resta verde e la pagina d'invito rompe in produzione. Le select incorporate (`.select("id, weddings(theme_id)")`) non sono viste.
- Fix: includere per glob tutto `src/features/jobs/**` e `scripts/*.ts` oltre ai file che importano `admin`; accettare anche `from "...admin"` con apice singolo o percorso relativo; per `invitations` verificare che le colonne della select e dei filtri siano un sottoinsieme del grant (oppure vietare `select("*")` e le select incorporate nei file scansionati).

### S2 (should) Le guardie "niente scritture, niente token_hash" non coprono le forme più probabili di regressione
`tests/unit/service-role-grants.test.ts:70-77`.
- La regex di scrittura richiede `on (table )?public.`: non vede `grant all on all tables in schema public to service_role`, né `alter default privileges in schema public grant ... to service_role` (cioè proprio il "ripristino di tutti i privilegi", la strada scartata nel log che un giorno qualcuno può riprendere).
- `grant select on all tables in schema public to service_role` renderebbe leggibile `invitations.token_hash` e nessun test lo segnala (il controllo di `token_hash` guarda solo i grant che nominano `public.invitations`).
- Fix: aggiungere un controllo che nessuna migrazione contenga `to ... service_role` insieme a `all tables` o `default privileges`. Un test sul database sarebbe ancora più forte: dopo le migrazioni, `has_table_privilege('service_role', t, 'insert|update|delete')` falso per ogni tabella di `public` e `has_column_privilege('service_role','public.invitations','token_hash','select')` falso (può stare nel test di integrazione esistente).

### S3 (should) Un grant per colonne su una tabella diversa da `invitations` conta come tabella intera
`tests/unit/service-role-grants.test.ts:44-48`. `grantedTables` ignora `match[1]` (la lista colonne). Se un giorno si concede `select (a, b) on public.guests` e il codice fa `select *`, il test confronta solo i nomi e passa.
- Fix: tenere traccia per tabella di "intera" o "colonne X" e confrontare con le colonne lette, oppure far fallire il test su qualunque grant per colonne diverso da `invitations`.

### N1 (nota) Filtro `Buffer` inerte
`tests/unit/service-role-grants.test.ts:63`. Il match è `.from(` più un carattere, non contiene mai "Buffer": il `filter` non fa nulla. Oggi non causa problemi; domani un `Array.from(x)` o `Buffer.from(x)` in un file scansionato farebbe fallire il test (falso positivo), e la risposta naturale sarebbe indebolire la regex. Togliere il filtro o scrivere la regex in modo che escluda `\w\.from`.

### N2 (nota) Falsi negativi/positivi minori della scansione
- Il codice non è ripulito dai commenti: un `.from("x")` o `.insert(` in un commento dà un falso allarme. I `.update(payload)` (variabile, non `{`) non sono visti (il regex vuole `{`).
- `grantedTables` richiede `on public.` subito dopo `on`: `on table public.x` o `to authenticated, service_role` non sono riconosciuti (fallisce in modo prudente). Un `revoke select ... from service_role` successivo non è considerato.
- `email_texts/read.ts` è nella lista a mano e lo usa anche il client utente (`invitations/service.ts`): se job e recupero smettessero di leggere `email_texts`, il test non segnalerebbe il grant orfano.

### N3 (nota) Test di integrazione
`tests/integration/service-role-grants.test.ts:28-35`. L'elenco di tabelle è duplicato a mano rispetto alla migrazione e al test unit: si può derivare dal file SQL (stessa regex) per non farli divergere. Verifica a livello di tabella, non delle colonne usate dal codice (vedi S1). Il test non esercita PostgREST: va bene, ma `42501` da PostgREST con colonne diverse resta coperto solo dal ragionamento.

### N4 (nota) Docs e workflow
- `docs/technical/modello-dati.md:57` descrive ancora `heartbeats` come "Battiti dei job e del keep-alive": la fonte `keepalive` non si scrive più.
- `docs/technical/email-e-job.md:101-103`: elenco con una sola voce, meglio una frase.
- `keepalive.yml:11` dice "The `if` on each job", ora c'è un solo job.
- Il segreto `SUPABASE_SECRET_KEY` (e la variabile `NEXT_PUBLIC_SUPABASE_URL`) nell'environment GitHub `staging` ora non serve a nessun workflow: la doc dice "non serve più", ma conviene cancellarlo davvero dall'environment (meno chiavi in giro in un repository pubblico). Azione manuale per lo sviluppatore, da mettere nella checklist di rilascio.

### N5 (nota) Il conteggio "14 tabelle"
Corretto (13 intere più `invitations` per colonne), ma lo si legge solo sommando; la doc elenca bene entrambe le parti.

## Domande
- Q1: la migrazione `20261221100000_email_texts_and_recovery.sql` (R-16, PR #30) è già applicata in produzione? `db push` applica tutte le migrazioni pendenti nell'ordine; se non lo fosse, il merge la porterebbe in produzione insieme a questa e il `grant` su `email_texts` fallirebbe se l'ordine fosse diverso. Mi aspetto di sì (il job `migrate` gira a ogni merge), ma lo chiedo perché la checklist R-16 nel runbook è ancora da spuntare e la memoria di progetto dice che R-16 aspetta un via libera.
- Q2: confermato che in produzione `service_role` ha `BYPASSRLS` (default Supabase) e che `postgres` esegue la migrazione? Se la migrazione fosse eseguita da un ruolo senza i diritti sulle tabelle, il `grant` fallirebbe (job `migrate` rosso, senza effetti). Lo do per scontato dalla storia delle migrazioni precedenti.

## Copertura
Obiettivo della fix (keepalive rosso, `peekInviteToken`, job e recupero) coperto dalla migrazione. Regressione coperta dal test unit (tabelle) e di integrazione (permessi nelle condizioni di produzione); colonne e scritture solo in parte (S1, S2).

## Risposte (2026-12-22)
- S1, S2, S3: corretti. La guardia legge anche tutto `features/jobs`, gli script con la chiave segreta, le colonne di `invitations`, i select annidati, e rifiuta `on all tables`, i privilegi predefiniti e i grant per colonne su altre tabelle. Provata con quattro modifiche sbagliate della migrazione: rossa ogni volta.
- Note: filtro `Buffer`, commenti e residui nei documenti corretti. Il segreto `SUPABASE_SECRET_KEY` dell'environment `staging` lo toglie lo sviluppatore, se vuole.
- Q1: sì, `20261221100000` è in produzione dal 2026-12-22 (controllato). Q2: le tabelle sono di `postgres`, lo stesso ruolo delle migrazioni precedenti con grant.
