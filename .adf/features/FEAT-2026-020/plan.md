# FEAT-2026-020 — Email gestite dall'app, con testi modificabili dagli sposi: piano di implementazione

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (Gate A 2026-12-21, AC1-AC15, B1-B11, Q1-Q6) | design.md (finale F2; fonte di testi e stati) | L | in discussione (risposte F2 date, in attesa del Gate B) |

## Critical points
| Area | Cosa cambia | Costo / rischio | Reversibile? |
|---|---|---|---|
| Servizi, infrastruttura, dipendenze | nessun servizio, libreria o variabile d'ambiente nuova | nessuna spesa. Resend gratuito concede 100 email al giorno: al massimo 50 di promemoria e riepilogo (tetto già esistente) e 20 di recupero (2 account × 10), **più** i pochi inviti e avvisi di sicurezza che partono da un'azione vostra e non hanno un tetto | — |
| Dati e migrazione | una migrazione **solo additiva**: tabella `email_texts` (una riga per matrimonio ed email modificata), tabella privata `recovery_attempts` e funzione `recovery_take`, area di permesso `email_texts` per i partner | basso: nessun dato esistente toccato | il codice sì (`vercel promote`); lo schema resta, inutilizzato e innocuo |
| **Nuovo uso della chiave segreta** | un sesto file, `src/features/auth/recovery.ts`, può usarla: crea il link di recupero e legge nomi, tema e testi di chi lo chiede, che non è collegato (ADR-0009) | la chiave può già cambiare i codici: nessun potere nuovo, ma un percorso in più raggiungibile senza login. Limiti propri, giro di sicurezza dedicato | sì |
| Sicurezza e dati personali | il token del link passa dal server dell'app invece che da Supabase; mai in log, audit o risposte. Il limitatore salva solo impronte HMAC: contano 24 ore e si cancellano alla prima richiesta successiva. I testi della coppia restano fuori dall'audit | un testo non può togliere parti fisse, link o avvisi | — |
| **Cosa non è ancora provato** | il recupero poggia sul comportamento di Supabase Auth letto nel suo codice (ipotesi H1-H6), non ancora provato: è la prima cosa che si prova, in locale. In produzione il recupero **non si potrà provare prima di attivare Resend** | se H1-H4 falliscono ci si ferma e si torna da te, con il Send Email Hook come riserva | — |
| Comportamento da conoscere | il recupero parte **dopo** la risposta: se l'invio fallisce chi l'ha chiesto non lo sa, e deve richiederlo. Nessun nuovo tentativo automatico, per non mandare due email | accettato con AC13; vedi la domanda qui sotto | — |
| Impatto sul resto | invito, promemoria e riepilogo leggono i testi salvati; senza modifiche restano identici byte per byte (test catturato prima di toccarli) | medio, coperto da AC14 | sì |
| Operazioni irreversibili | nessuna | — | — |
| **Tornare indietro** | oggi senza effetti sulle email, che sono spente | con Resend acceso, il codice di prima **spegne il recupero via email** (vuole modello e SMTP di Supabase): resta il codice temporaneo impostato dall'altro partner | sì, con questo limite |
| Rilascio | **una sola PR**, un solo Gate C (motivo in "Release plan") | in produzione le email sono spente: cambia solo la pagina nuova | sì |

**Domanda per lo sviluppatore (unica, D-1).** Ora l'email parte dopo la risposta, quindi "ti abbiamo mandato un link" non è più esatto. Proposta: *"Se questo indirizzo può entrare, ti scriviamo a breve un link per scegliere un nuovo codice. Può metterci qualche minuto: guarda anche tra la posta indesiderata."* Uguale in tutti i casi (AC13). **Approvata dallo sviluppatore il 2026-12-21.**

B8 e B9 (rischi residui) sono già accettati al Gate A.

## Stato attuale
- **Recupero:** `requestRecoveryAction` chiama `resetPasswordForEmail` e ne aspetta l'esito (`src/features/auth/actions.ts:124-138`); l'email è di Supabase (`supabase/templates/recovery.html`, `supabase/config.toml:99-101`). La conferma con `verifyOtp` (`actions.ts:145-183`) e la pagina `/auth/conferma` non cambiano.
- **Modelli:** testi scritti nei renderer puri `src/lib/email/templates/{invite,reminders,security-notices}.ts` su `renderLayout` (`layout.ts:50`). Ripieghi dei nomi nei chiamanti (`run-daily-job.ts:32-33`, `invitations/service.ts:150`).
- **Chi invia:** `deliverInvite` (`invitations/service.ts:162`) con il client dell'utente; il job con la chiave segreta (`supabase-job-db.ts:180-322`), dove una lettura fallita del tema non lo ferma (`:307-310`).
- **Limitatori:** login (`20261201100000_core.sql:1247-1348`) e RSVP (`20261203200000_rsvp_public.sql:20-112`) sono contatori a finestra fissa. Q6 chiede 24 ore **mobili**.
- **Conflitti:** `versionedUpdate` (solo UPDATE) e `conflictResult` (`features/guests/data.ts:644`), dialogo tramite `features/budget/use-conflict.tsx`.
- **Chiave segreta:** ambiti in `eslint.config.mjs:104-111` e `src/lib/supabase/admin.ts:6-15`, provati da `tests/lint-fixtures/guards.test.ts`.

## Soluzione

### 1. Dati (T3)
Migrazione `20261221100000_email_texts_and_recovery.sql`.
- **`public.email_texts`**: `id`, `wedding_id`, `kind` (`invite`|`reminder`|`digest`|`recovery`), `subject`, `greeting`, `body` (null = predefinito), `version` e colonne di audit; unico `(wedding_id, kind)`. Trigger `set_audit_cols`, `bump_version`, `guard_row('kind')`, `audit_row('subject','greeting','body')`: l'audit dice chi, quando e quale email (B6).
- **Permessi:** area nuova `email_texts`, `read` e `write` solo per `partner`. RLS con `has_permission` in lettura e scrittura. Grant per colonna: INSERT `(wedding_id, kind, subject, greeting, body)`, UPDATE `(subject, greeting, body)`. **Nessun DELETE**: il ripristino svuota i campi.
- **Regole (B10):** un trigger BEFORE `private.email_texts_check()`, SECURITY DEFINER, controlla prima il permesso (42501), poi per ogni campo normalizza e valida. Errore `P0001 invalid_text`, dettaglio `{campo}:{motivo}`. Vale per ogni scrittura, anche diretta. Nessun CHECK con funzioni, quindi nessun grant di EXECUTE in più.
- **`private.recovery_attempts`**: `email_key`, `ip_key` (nullo se l'IP non c'è), `at`; una riga per richiesta **accettata**; ogni chiamata, anche rifiutata, elimina prima le righe più vecchie di 24 ore. RLS attiva, nessun grant.
- **`public.recovery_take(p_email_key bytea, p_ip_key bytea default null) → { allowed: boolean }`**, solo `service_role`: conta e decide in un colpo solo. Lock advisory sulla chiave dell'indirizzo, poi su quella della rete (sempre in quest'ordine, quindi niente deadlock); `clock_timestamp()`, non `now()`, perché può aspettare un lock. Accetta se sono meno di 5 per indirizzo e 20 per rete in 15 minuti, e meno di 10 per indirizzo in 24 ore. Un rifiuto non scrive nulla, quindi non allunga il blocco.
- Tutte le funzioni: `search_path = pg_catalog, pg_temp`, plpgsql, `revoke` da tutti e `grant` espliciti. Nessuna `language sql immutable` esposta. Nessuna funzione sonda: lo schema vecchio si riconosce dalla tabella mancante.

### 2. Regole dei testi (T5)
Modulo puro `src/domain/email-texts/`, usato da server, modulo e renderer: definizioni (predefiniti esatti del brief, limiti, segnaposto per email) e
- `normalizeText(raw) → string | null`: `\r\n`, `\r`, U+2028, U+2029 e U+0085 diventano `\n`; il tab diventa uno spazio; bordi tolti con **un elenco esplicito**, uguale in SQL (`trim()` e `\s` differiscono tra JavaScript e Postgres): spazio, `\n`, U+00A0, U+1680, U+2000-U+200B, U+202F, U+205F, U+2060, U+3000, U+FEFF; vuoto = `null`.
- `checkText(kind, field, value) → null | { reason, token? }`, primo motivo in quest'ordine: `not_editable`, `too_long`, `control_char`, `multi_line`, `web_address`, `unknown_placeholder`. Si contano i code point (`[...s].length` = `char_length`). `control_char` comprende i caratteri che invertono la direzione del testo e i surrogati spaiati, non quello che unisce le emoji composte (U+200D). Segnaposto = `\{[^{}\n]*\}`.
- `resolveTexts(kind, stored) → { subject, greeting, body }`: ogni campo nullo **o non valido** diventa il predefinito. Mai un'eccezione.
- `fillPlaceholders(template, values)`: un solo passaggio, i valori non si rileggono (B2); un valore vuoto toglie anche lo spazio prima (B1). Se il risultato è vuoto (per esempio Oggetto `{nome}` senza nome) si usa il predefinito.
- **Una tabella di casi**, `tests/fixtures/email-text-cases.ts` (`kind`, `field`, `input`, atteso = valore salvato o motivo, **scritto a mano**; `transport: true` per NUL e surrogati, che PostgREST respinge prima del trigger con un altro errore): la usano il test unit delle funzioni e un test di integrazione che scrive gli stessi input via PostgREST come partner, e confronta valore o `{campo}:{motivo}`.
- **Lettura** `src/features/email-texts/read.ts` → `readStoredTexts(client, weddingId | null, kinds)`: riceve il client, non lancia mai; tabella mancante, errore o campo non valido → `null` e un log con il solo codice (`[email-texts] read:PGRST205`, `[email-texts] invalid:digest.subject:too_long`).

### 3. Modelli (T2, T6)
- **Prima** di toccare i renderer, T2 cattura `subject`, `html`, `text` e `headers` delle 5 email attuali in file salvati nel repo, in un commit a parte. Cattura anche il messaggio che `resendInvite` e `runDailyJob` passano al mittente (finto), perché i ripieghi di B1 stanno lì. Confronto con `readFileSync` e `toBe`: niente snapshot, niente `-u`. Nessuno li rigenera dopo: `git diff` dal commit di cattura vuoto a fine S2 e S3.
- I renderer di invito, promemoria e riepilogo ricevono `texts?` (righe salvate) e chiamano `resolveTexts`: il ripiego di AC11 vale per costruzione, per ogni chiamante. Senza `texts`, o con tutti i campi `null`, usano i predefiniti. I nomi passano da `singleLine` prima di entrare nel testo, come oggi; i ripieghi di B1 restano nei chiamanti.
- HTML: `escapeHtml` sul testo già composto, poi `\n` → `<br>`, un solo paragrafo. Solo testo: `\n` com'è.
- Nuovo `recovery.ts`: `renderRecoveryEmail({ recipientName, url, texts?, themeId? })`, pulsante "Entra", riga nascosta, frase fissa e piè di pagina di `recovery.html`. Le due notifiche di sicurezza non cambiano.

### 4. Recupero del codice (T1, T7) — ADR-0009
**Scelta: `auth.admin.generateLink({ type: 'recovery' })` più `EmailSender`.** Il Send Email Hook è il piano di riserva, se T1 smentisce le ipotesi.

- **Azione** (`actions.ts`): `emailEnabled()` falso → come oggi. Indirizzo scritto male → stessa risposta, nulla parte. Altrimenti legge l'IP, registra `after(() => sendRecovery({ email, ip }))` e risponde subito. Nessun `await` prima della risposta oltre alle intestazioni.
- **`sendRecovery`** (nuovo, sesto ambito): `recovery_take` → `generateLink` → nomi, tema e testi del membro (`wedding_partners` per `user_id` restituito da Auth; se manca o fallisce: predefiniti e Giardino, B3) → `{sito}/auth/conferma?token_hash=…&type=recovery` → un solo invio. Client, mittente e orologio si passano come dipendenze (come `LoginDeps`, `login.ts:38`), così errori e tempo massimo si provano senza lo stack. Non lancia mai, ha un tempo massimo totale di 20 secondi. Chiavi HMAC con prefisso `r2y-recovery:` e IPv6 ridotto al /64 con `ipBucket` (`features/rsvp/limiter.ts:43`).
- **Log:** solo `[recovery] {codice}` (`limiter:<sqlstate>`, `link:<codice>`, `send:<codice del mittente>`, `timeout`). Indirizzo sconosciuto e limite raggiunto non lasciano log. Mai registrare l'oggetto di `generateLink`: contiene link e codice.
- **`after()`** (`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md:8, 50, 54, 252`): ammesso nelle server action, gira dopo la risposta anche se la risposta fallisce, dentro la durata massima della funzione. Su Vercel usa `waitUntil`; con `next start` gira nel processo, quindi gli e2e lo provano davvero. In Vitest va simulato.
- **Email spente** (produzione, preview, server `email-off`): il modulo non c'è, l'azione risponde come oggi e non registra `after`.
- **Via il modello:** `supabase/templates/recovery.html`, la sua voce in `config.toml` e `recovery-template.test.ts`. Dopo aver cambiato `config.toml` lo stack locale va riavviato (`db:stop`, `db:start`).

**Ipotesi lette nel sorgente di Supabase Auth (ramo `master`, 2026-12-21), da confermare con il test di T1 sullo stack locale, prima di tutto il resto:**
| # | Ipotesi | Prova in T1 |
|---|---|---|
| H1 | `generateLink` recovery restituisce `hashed_token` e l'utente, e non manda email | risposta; nessun messaggio nei due catcher (54424, 54426) |
| H2 | indirizzo sconosciuto → `user_not_found`, nessun utente creato | codice; ricerca dell'utente |
| H3 | `verifyOtp({ token_hash, type: 'recovery' })` funziona una volta sola | seconda chiamata rifiutata |
| H4 | un nuovo link annulla il precedente | il primo token è rifiutato |
| H5 | il link scade dopo `otp_expiry` | due link: uno intatto → accettato; uno con `auth.users.recovery_sent_at` e la riga di `auth.one_time_tokens` spostate di 61 minuti → rifiutato |
| H6 | nessun limite di Supabase su `generateLink` | 6 chiamate di fila per lo stesso utente, due entro un secondo |

Il servizio ospitato può essere una versione diversa: la conferma in produzione è nel runbook di attivazione di Resend. **Se H1-H4 falliscono ci si ferma**, si riapre l'ADR e si torna dallo sviluppatore; H5 e H6 cambiano solo limiti e documentazione.

### 5. Pagina, salvataggio e conflitti (T9-T11)
- **Dati** (`features/email-texts/data.ts`), client dell'utente. `loadEmailTexts(db, userId)` → `{ ready, allowed, items, partnerJoined, partnerName }`; ogni voce ha `version | null`, testi risolti, `modified` (almeno un campo **salvato** diverso dal predefinito: decide anche se c'è il ripristino), `updatedBy: "me" | "partner" | null`, `updatedAt`. Tabella mancante → `ready: false`; poi `has_permission` → `allowed`, come `/regali` (pannello "su invito", design §1.7).
- **`saveEmailText({ kind, version, subject, greeting, body })`**: normalizza e valida; un campo uguale al predefinito si salva `null`. Risponde `{ version, written }`.
  - **Nessuna differenza, nessuna scrittura:** se la riga salvata adesso ha già quei testi (o manca e sono tutti predefiniti) risponde "salvato" con `written: false`; versione, data e autore non cambiano.
  - `version: null` → INSERT; `23505` → rilegge la riga e risponde **conflitto**. Non si ripiega su un UPDATE, come fa invece `features/notifications/data.ts:104`.
  - `version: n` → `versionedUpdate`; zero righe alla stessa versione = 42501.
  - Il conflitto porta i testi **risolti**: il dialogo mostra il predefinito, mai "—".
- **Ripristino** = salvare tre `null` con la versione corrente. **Annulla** = salvare i testi di prima con la versione ottenuta dal ripristino: se l'altro ha scritto nel frattempo, conflitto. Annulla si offre solo se il ripristino ha scritto (`written`), altrimenti cancellerebbe un ripristino dell'altro. Dopo "Salva comunque" su un ripristino, Annulla rimette i testi che erano dell'altro.
- **Novità:** nessuna modifica, le letture usano elenchi chiusi (`supabase-job-db.ts:26`, `domain/news/build.ts:90`). Un test lo fissa.
- **Anteprima:** server action `previewEmailText(kind, draft?)`, solo con sessione, non legge né scrive testi; `kind` comprende `temp_code` ed `email_changed`, senza bozza. Usa **gli stessi renderer** con dati finti e tema del matrimonio → `PreviewResult = { ok: true, subject, html, invalid: { field, reason, token? }[] } | { ok: false, reason: "session" | "error" }`. Gli `href` si tolgono dall'HTML già composto: resta tutto il testo, nessun link. `<iframe srcdoc sandbox="allow-same-origin">`, senza script, alto quanto il contenuto (`ResizeObserver`, minimo 320 px). T10 prova per prima cosa che la CSP attuale (`next.config.ts:23-42`) lo ammetta; se no, la modifica della CSP torna all'architetto.
- **Sessione scaduta:** il proxy manda a `/accesso` ogni richiesta senza sessione, anche il POST di un'azione (`features/auth/guards.ts:120-124`): di solito l'azione non risponde `session`, **la chiamata fallisce nel browser**. T9 fornisce `callEmailTextAction`, che cattura l'errore, tiene la bozza e distingue la sessione dalla rete; se in e2e risultano indistinguibili, si mostra il messaggio della sessione, che vale per entrambi. Il proxy non cambia.
- **Conflitto a 320 px:** `ConflictDialog` riceve `layout?: "table" | "stacked"` (predefinito `table`, gli altri usi non cambiano). Dopo "Annulla" del dialogo la bozza resta leggibile e copiabile sotto il modulo (design §1.10), solo nel client.
- **Contratti fissati da T9 prima di T10 e T11:** i tipi sopra; `EmailPreview` = `{ kind, getDraft?, onResult?, onGoToFields? }`; tutti i testi in `copy.ts`, mai riscritti nei componenti.

### 6. Compatibilità durante il rilascio
| Codice | Schema | Comportamento |
|---|---|---|
| nuovo | vecchio (anche la preview) | email con i predefiniti; pagina con elenco e anteprima, salvataggio non disponibile e spiegato; recupero: `recovery_take` manca → nessuna email, stessa risposta |
| vecchio | nuovo | ignora tabelle, funzione e permessi nuovi; nulla cambia |

## Alternative considerate
| Opzione | Pro | Contro | Perché no |
|---|---|---|---|
| Send Email Hook di Supabase | copre anche le chiamate dirette a `/recover`; restano i limiti di Supabase | hook e segreto a mano su ogni progetto; Auth in Docker deve raggiungere l'app; Supabase aspetta l'invio | contro l'obiettivo "niente da copiare nella dashboard" |
| Token di recupero propri, senza Supabase | nessuna dipendenza da GoTrue | nuova tabella di segreti e nuova verifica da mettere in sicurezza | più rischio senza vantaggi |
| Riusare il limitatore di login o RSVP | nessuna tabella nuova | finestra fissa, non 24 ore mobili; quello del login cancella le finestre più lunghe e separa controllo e conteggio | Q6 |
| Tre colonne per email su `weddings`, o un JSON | nessuna tabella | la versione unica farebbe confliggere email diverse e le impostazioni | AC10 |
| Quattro righe create in anticipo | niente INSERT al primo salvataggio | riempimento dei dati e modifica di `create_wedding` | `23505` basta |
| Regole SQL generate dal TypeScript | una fonte sola | un generatore da mantenere per poche regole | i casi condivisi provano l'equivalenza |

## Impatti
- **Contratti:** `recovery_take` ('service') ed `email_texts` in `qa_catalog_matrix`, `qa_cross_wedding` (con il nuovo conteggio di `plan`), `core_schema`, `tests/acceptance/support/matrix.ts` e nei dati di `rls-api.test.ts`; `database.types.ts` rigenerato; `WeddingJobData.texts`.
- **Prestazioni:** una lettura in più per invito e per matrimonio nel job (in parallelo alle altre); la risposta del recupero diventa più veloce.
- **Configurazione:** nessuna variabile. `config.toml` vale solo in locale e CI.

## Rischi
| Rischio | Prob. | Impatto | Mitigazione |
|---|---|---|---|
| Un'ipotesi su Supabase Auth è sbagliata | bassa | alto | T1 per primo; piano di riserva nell'ADR; verifica nel runbook di attivazione |
| Token o indirizzo nei log | bassa | alto | solo codici; test che cerca indirizzo, token e link nell'output; giro di sicurezza |
| Un'email esistente cambia di un carattere | media | medio | file catturati prima (T2), renderer e chiamanti; nessuna asserzione esistente modificata |
| Server e database applicano regole diverse | media | medio | casi condivisi; al momento dell'invio si rivalida comunque |
| Sovrascrittura silenziosa al primo salvataggio | media | medio | test in sequenza e in parallelo |
| `after()` interrotto su Vercel | bassa | medio | tempo massimo di 20 s; codice nei log; prova reale all'attivazione |
| Due suite sullo stesso stack locale si disturbano | alta | basso | una sola alla volta, vedi "In parallelo" |
| Il rosso arriva solo in CI | media | basso | `adf verify` non esegue `npm run test:integration` né `npm run db:test`: si lanciano a mano alla fine di ogni step |

## Steps
| Step | Tasks | Cosa può vedere o verificare lo sviluppatore |
|---|---|---|
| S1 — Prove e basi | T1, T2, T3, T4 | il link di recupero di Supabase si comporta come previsto; email attuali "fotografate"; migrazione applicata e test del database verdi |
| S2 — Recupero e invii | T5, T6, T7, T8 | in locale: "Hai dimenticato il codice?" manda l'email con il logo nella casella di prova (porta 54426) e il link funziona. **Giro di sicurezza 1**: recupero, limiti, log, chiave segreta |
| S3 — Pagina | T9, T10, T11 | Opzioni → Testi delle email: modifica, anteprima, ripristino e Annulla, conflitto tra due browser; `altro.spec` e `guida.spec` verdi. **Giro di sicurezza 2**: testi, HTML, permessi |
| S4 — Chiusura | T12, T13 | e2e, accessibilità, Guida e runbook aggiornati |

## Tasks
| # | Task | Owner | File (posseduti) | Dipende da | AC |
|---|---|---|---|---|---|
| T1 | Prova delle ipotesi H1-H6 sullo stack locale, senza codice dell'app | developer | `tests/integration/auth.recovery-link.test.ts` (nuovo) | — | AC12, AC13 |
| T2 | Cattura delle 5 email attuali, renderer e chiamanti, commit a parte | developer | `tests/unit/email-golden/{templates,callers}.test.ts`, `tests/unit/email-golden/files/*` (nuovi) | — | AC14 |
| T3 | Migrazione, pgTAP, tipi | developer | `supabase/migrations/20261221100000_email_texts_and_recovery.sql`, `supabase/tests/email_texts.test.sql`, `recovery_limits.test.sql` (nuovi), `core_schema.test.sql`; `src/lib/supabase/database.types.ts`. Non tocca i file di QA | T1 (stesso stack) | AC6, AC10, AC13, AC15, B6, B7 |
| T4 | Oracolo indipendente dei permessi, scritto da brief e ADR, non dalla migrazione | qa-engineer | `supabase/tests/qa_catalog_matrix.test.sql`, `qa_cross_wedding.test.sql`, `qa_email_texts_security.test.sql` (nuovo); `tests/acceptance/support/matrix.ts`, `tests/acceptance/{grants,rls-api}.test.ts` | T3 | AC15 |
| T5 | Regole, predefiniti, casi condivisi, lettura con ripiego | developer | `src/domain/email-texts/*` (nuovi); `src/features/email-texts/read.ts`, `read.test.ts` (nuovi); `tests/fixtures/email-text-cases.ts`, `tests/integration/email-texts.rules.test.ts` (nuovi) | T3 | AC5-AC8, AC11, B1, B2, B10 |
| T6 | Renderer con testi modificabili; nuova email di recupero | developer | `src/lib/email/templates/{invite,reminders,recovery,index}.ts`, `templates.test.ts`, `texts.test.ts` (nuovo) | T2, T5 | AC7, AC11, AC12, AC14 |
| T7 | Recupero mandato dall'app: azione, `sendRecovery`, chiavi, sesto ambito, via il modello; frase D-1 se approvata | developer | `src/features/auth/{actions,recovery,limiter-keys,messages}.ts` con i loro test; `tests/unit/no-supabase-template.test.ts` (nuovo); `tests/integration/auth.recovery.test.ts` (nuovo); `eslint.config.mjs`, `src/lib/supabase/admin.ts`, `tests/lint-fixtures/guards.test.ts`; `supabase/config.toml`, `supabase/templates/recovery.html` e `src/lib/email/templates/recovery-template.test.ts` (eliminati); `e2e/partner.spec.ts`, `e2e/support/mailbox.ts` | T1, T3, T6 | AC12, AC13, B3, B7 |
| T8 | Invito, promemoria e riepilogo leggono i testi salvati. Si aggiungono casi, nessuna asserzione esistente cambia | developer | `src/features/invitations/service.ts`; `src/features/jobs/{types,supabase-job-db,run-daily-job}.ts`, `run-daily-job.test.ts`; `tests/integration/{cron.job,accounts.invite-flow}.test.ts` | T6 | AC3, AC11, AC14 |
| T9 | Dati, salvataggio, conflitti, anteprima, contratti e testi per T10 e T11 | developer | `src/features/email-texts/{data,actions,client,preview,types,copy,field-labels}.ts` con i loro test (nuovi); `tests/integration/email-texts.data.test.ts` (nuovo) | T5, T6 | AC1-AC4, AC8-AC10 |
| T10 | Elenco, voce in Opzioni, componente anteprima, email di sicurezza | developer | `src/app/(app)/altro/page.tsx`, `src/app/(app)/altro/testi-email/{page,loading,error}.tsx`; `e2e/altro.spec.ts` (voce nuova); `src/features/email-texts/{EmailTextsList,EmailPreview,SecurityEmailView}.tsx`, `list.test.tsx`, `preview-view.test.tsx` (nuovi) | T9 | AC1, AC2, AC4, AC15, B11 |
| T11 | Modulo, contatori, segnaposto, ripristino, conflitto impilato, bozza copiabile, avviso dell'invito già usato | developer | `src/app/(app)/altro/testi-email/[email]/{page,loading}.tsx`; `src/features/email-texts/{EmailTextForm,FieldWithCounter}.tsx`, `form.test.tsx` (nuovi); `src/components/ConflictDialog.tsx`, `src/components/interactive.test.tsx` | T9 (`SecurityEmailView` da T10) | AC2, AC3, AC5, AC6, AC8-AC10, AC15, B4 |
| T12 | E2e, gare, accessibilità, Novità, parità dell'anteprima | qa-engineer | `e2e/testi-email.mobile.spec.ts` (nuovo), `email-off.spec.ts`, `a11y.spec.ts`, `cross-browser.spec.ts`; `tests/acceptance/email-texts.test.ts`, `tests/unit/email-preview-parity.test.ts` (nuovi) | T7, T8, T10, T11 | AC1-AC15 |
| T13 | Documentazione e Guida | technical-writer (ADR: architect) | `docs/functional/*`, `docs/technical/*` del piano documentazione | T11 | testi |

**In parallelo (massimo 3 developer).** Lo stack locale e la casella di prova sono **uno solo**: codice e test unit si scrivono in parallelo, ma `db:reset`, `db:test`, `test:integration` ed e2e li usa un task alla volta, e la verifica di fine step la lancia una volta sola il coordinatore.
- **S1:** T1 → T3 → T4 → un solo `db:test` e un solo `test:integration`; T2 in parallelo a tutti (solo unit). Il rosso dei test di catalogo tra T3 e T4 è atteso: T3 non lo corregge.
- **S2** (solo con T1 verde): T5 → T6 → T7 ∥ T8; integrazione prima T7, poi T8.
- **S3:** T9 → T10 ∥ T11. **S4:** T12 ∥ T13.

## Test plan
| Livello | Cosa | Casi (anche limite) | AC | Owner |
|---|---|---|---|---|
| Integration (S1) | ipotesi di Supabase | H1-H6 | AC12, AC13 | developer |
| Unit | email attuali identiche | 5 email dai renderer: nome presente e mancante, caratteri speciali, "data provvisoria", più di 5 righe, tutte le sezioni del riepilogo, tema diverso. Messaggi dei chiamanti: nome presente e mancante, partner senza nome. T6 ripete il confronto con tutti i campi `null`; anche `test:tz` | AC14, B1 | developer |
| Unit + Integration | casi condivisi | limiti esatti e +1 (100/101, 80/81, 1000/1001); emoji semplice; emoji composta (famiglia) accettata; `\r\n`, U+0085, U+2028; tab; ogni spazio dell'elenco ai bordi e uno fuori elenco (U+180E); soli spazi; `{Nome}`, `{link}`, `{}`, graffa sola, `{partner}` dove non è ammesso; `WWW.`, `HTTPS://`; "esempio.test" accettato (B5); carattere di controllo e di inversione rifiutati; NUL e surrogato (trasporto); `{` e `}` su righe diverse; più errori insieme, per fissare l'ordine; a capo in Oggetto e Saluto; Oggetto del promemoria | AC5, AC6, AC8, B10 | developer |
| Unit | segnaposto e ripiego | valore che contiene `{partner}`; nome vuoto; risultato vuoto → predefinito; campo salvato non valido → solo quel campo predefinito, per ognuna delle 4 email; HTML nei testi e nei nomi; `\n` in HTML e in solo testo | AC7, AC11, B1, B2 | developer |
| pgTAP | tabella e trigger | ruoli e matrimoni, grant per colonna, nessun DELETE, unicità, immutabilità di `kind`, versione, 42501 prima delle regole; un testo sentinella non compare in nessuna riga di `audit_log` | AC6, AC10, AC15, B6 | developer, QA |
| pgTAP | `recovery_take` | 5 sì e 6° no; 20 e 21° per rete; 10 e 11° in 24 ore; finestre **mobili** (righe spostate di 14'30" → contano, di 15'30" → libere); login e RSVP non si influenzano; rifiuto che non scrive; IP nullo; chiave malformata; pulizia; solo `service_role` | AC13, B7 | developer |
| Unit | azione di recupero | `after` simulato conserva il lavoro senza eseguirlo: registrato una volta, `sendRecovery` non ancora chiamato quando l'azione risponde, risposta arrivata anche con un lavoro che non finisce mai; risposte identiche per esistente, sconosciuto, scritto male, limite, errore; email spente → `after` non registrato | AC13 | developer |
| Unit | `sendRecovery` con dipendenze finte | funzione mancante (`PGRST202`), errore di `generateLink`, mittente che fallisce, 20 secondi (orologio finto): nessuna eccezione, un solo codice nel log | AC13 | developer |
| Integration | `sendRecovery` con Mailpit, chiamata e attesa | un solo messaggio con testi e tema della coppia, casella di Auth vuota; link valido una volta; sconosciuto → nulla e nessun utente; non membro → predefiniti; 6ª richiesta → nulla. Ogni "nulla" accanto a un caso positivo con la stessa ricerca. Un nome con `\r\nBcc:` e testo ostile → oggetto, destinatario e intestazioni intatti. Indirizzo, token e link assenti dall'output, con un segno di controllo che prova la cattura | AC7, AC12, AC13, B3 | developer |
| Integration | invito e job | testo salvato usato; un campo salvato non valido per ognuna delle 4 email (il recupero in T7), inserito via `psql` in una transazione che spegne e riaccende il trigger → predefinito e testo assente dai log; lettura che fallisce o tabella mancante (client finto) → predefinito, `summary.ok` vero ed `errors` 0; frequenza e tetti invariati | AC3, AC11, AC14 | developer |
| Integration | dati della pagina | secondo primo salvataggio in sequenza e in parallelo → conflitto; ripristino, scrittura dell'altro, Annulla → conflitto; salvataggio identico → versione, data e autore fermi; ripristino già fatto dall'altro → `written: false`; email diverse senza conflitto; campo uguale al predefinito → `null`; schema vecchio (client finto) → `ready: false` | AC1, AC3, AC8-AC10 | developer |
| Unit | anteprima | nessun `href` né `<script`; campo non valido segnalato; nessuna sessione → rifiuto; `alt` del logo. Parità: le 4 email modificabili passano dai chiamanti veri con un mittente finto e gli stessi dati dell'anteprima → oggetto e HTML uguali, tolti gli `href` | AC4, B11 | developer, QA |
| Component | elenco e modulo | stati, `ready: false`, non permesso; contatore; errori collegati, focus sul primo; segnaposto inserito; ripristino: assente sui predefiniti anche con una bozza diversa, avviso letto prima, Annulla rimette i testi salvati e non la bozza, ancora presente dopo 7,9 secondi (orologio finto, toaster vero); invito con partner entrato e non entrato; dialogo impilato e bozza copiabile; `aria-describedby`, `aria-invalid`, `role=status`/`alert` | AC1, AC3, AC5, AC6, AC8, AC9 | developer |
| Acceptance | API e gare | ogni altro ruolo negato via PostgREST; 20 `recovery_take` in parallelo → 5 accettate; una modifica ai testi non compare in Novità | AC13, AC15, B6, B7 | qa-engineer |
| E2E mobile (320 e 360 px) | percorso principale | modifica → anteprima della bozza → salva → l'altro partner vede il testo → conflitto → ripristino → Annulla; solo tastiera fino a Salva e Ripristina; cookie tolti → messaggio e bozza intatta; recupero dal modulo all'accesso, poi nessun indirizzo, `token_hash` o link in `E2E_SERVER_LOG`; nessuno scorrimento orizzontale, neanche nell'anteprima; axe | AC1-AC5, AC9, AC10, AC12, AC15 | QA (recupero: T7) |
| E2E | `email-off`, WebKit | pagina completa con avviso, recupero assente; anteprima in WebKit | AC2, AC4 | qa-engineer |

Regole per i test: indirizzi `@example.test`, IP e chiavi del limitatore sempre nuovi; pulizie con `psql` in una sola chiamata; mai `clearMailbox`; `npm run build` prima di ogni e2e locale; attesa di 20 secondi per l'email di recupero; date con `setNow`. L'e2e prova la consegna, non l'ordine: quello lo prova il test unit. **Non coperto in automatico:** lettore di schermo vero (controllo a mano, design V16) e `max_frequency` del servizio ospitato. Matrice dei 12 temi: solo quella notturna già esistente.

## Documentation plan
| Tipo | Destinazione | Cosa cambia |
|---|---|---|
| Funzionale | `docs/functional/promemoria-email.md` | testi modificabili; chi riceve le due notifiche di sicurezza; via la frase sul recupero senza logo |
| Funzionale | `docs/functional/opzioni.md` | la pagina con i nomi dei due gruppi, i segnaposto, i limiti, "Aggiorna anteprima" e "Salva" separati, il ripristino |
| Funzionale | `docs/functional/accesso-e-codici.md` | recupero: durata, un solo link valido, limiti (Q6), cosa fare se è bloccato (B8) |
| Tecnico | `docs/technical/email-e-job.md` | tutte le email dell'app, lettura dei testi e ripiego, codici nei log; via le frasi sul modello di Supabase |
| Tecnico | `docs/technical/ambienti-e-rilascio.md` | checklist Auth: via il modello, SMTP personalizzato **sempre spento**, durata del link 3600; "Attivare Resend" senza il passo 4 e con la prova del recupero; rilascio e rollback di R-16 |
| Tecnico | `docs/technical/{sicurezza,modello-dati,architettura,sviluppo-locale-e-test}.md` | sesto ambito, limitatore, residui B8 e B9, tabelle e funzione, casella di prova del recupero (54426) |
| ADR | `docs/adr/0009-recupero-del-codice-mandato-dall-app.md` | **sì**, bozza "proposed"; "accepted" dopo il Gate B |

## Release plan
- **Una sola PR, un solo rilascio** (ritiro la proposta di due PR, ARC-10). In produzione le email sono spente, quindi rilasciare prima il recupero non lo proverebbe né ridurrebbe il rischio; costerebbe un secondo Gate C, una seconda migrazione e una documentazione a metà. Il recupero usa poi gli stessi testi e renderer. L'isolamento lo danno gli step e i due giri di sicurezza.
- **Percorso:** PR → CI verde, con etichetta `e2e-full` → Gate C → merge → produzione. **Il merge pubblica**: serve il sì dello sviluppatore.
- **Migrazione:** `migrate.yml` al push su `main`, in parallelo a Vercel; entrambi gli ordini sono sicuri (sezione 6). Se la migrazione fallisce, la pagina resta senza salvataggio e si corregge con una nuova.
- **Feature flag:** nessuno; per gli invii vale `emailEnabled()`.
- **Dopo il deploy, sola lettura:** job `migrate` verde; deploy pronto; `/accesso` si apre e non mostra il modulo di recupero; log di Vercel senza `[recovery]` né `[email-texts]`; il giorno dopo, heartbeat del job regolare.
- **Prova dello sviluppatore:** elenco con 4 "Predefinito" → modifica e salva un testo → anteprima → ripristino. Nessuna email parte.
- **Rollback:** `vercel promote` del deploy precedente, dallo sviluppatore. Tabelle e testi restano. Dopo l'attivazione di Resend, tornare a una versione precedente spegne il recupero (richiede modello e SMTP di Supabase): resta il codice temporaneo dell'altro partner. Nessun intervento a mano sul database.
- **All'attivazione di Resend** (fuori da questa feature): durata del link a 3600 nel pannello, SMTP di Supabase spento, un recupero vero dall'inizio alla fine.

## Decisions
| # | Decisione | Da | Data |
|---|---|---|---|
| P1 | Recupero con `generateLink` ed `EmailSender`, dopo la risposta con `after()`; hook come riserva | architect | 2026-12-21 |
| P2 | Sesto ambito della chiave segreta, limitato a `features/auth/recovery.ts` | architect (da approvare al Gate B) | 2026-12-21 |
| P3 | Limitatore proprio con una riga per richiesta accettata: finestre davvero mobili | architect | 2026-12-21 |
| P4 | Regole in TypeScript e in un trigger, equivalenza provata da casi condivisi; il renderer applica sempre il ripiego | architect | 2026-12-21 |
| P5 | Il tab diventa uno spazio; un risultato vuoto dopo i segnaposto usa il predefinito (chiarimenti ora in B10). Rifiutati anche i caratteri che invertono la direzione del testo; accettate le emoji composte | architect, confermato dal product-owner (PO-4) | 2026-12-21 |
| P6 | Ripristino = campi vuoti, nessun DELETE; `23505` = conflitto | architect | 2026-12-21 |
| P7 | Nessun nuovo tentativo automatico del recupero | architect | 2026-12-21 |
| P8 | Una sola PR | architect | 2026-12-21 |
| P9 | Un salvataggio senza differenze non scrive; Annulla solo se il ripristino ha scritto | architect (PO-6) | 2026-12-21 |
| D-1 | Frase del recupero: approvata la proposta | sviluppatore (Gate B) | 2026-12-21 |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|
| 2026-12-21 | `recovery_take` elimina le righe scadute a ogni chiamata, non solo se accettata; testo di ADR-0009 allineato | CR-1 (review S1): con poche richieste le impronte restavano per settimane | coordinatore |
| 2026-12-21 | Risposte F2 (QA-1..24, PD-1..10, PO-1..7) nelle rispettive review: punti critici completati, D-1 al Gate B, salvataggio senza differenze, contratti di T9, sessione scaduta, dialogo impilato, ordine T1 → T3 → T4 e uno stack alla volta, prove riviste | challenge F2 | in attesa del Gate B |

## Outcome
- **In produzione il 2026-12-22**: PR #30 (squash 1a8b03a), deploy dpl_2zhKus2WVmkyFFyFyjTShLzRqyY8 READY, migrazione `20261221100000` applicata. Conteggi di tutte le tabelle identici prima e dopo; `email_texts` e `private.recovery_attempts` con RLS, `recovery_take` eseguibile solo da `service_role`. Smoke: `/accesso` 200 senza modulo di recupero (email spente), `/altro/testi-email` rimanda all'accesso, link RSVP finto 404, nessun errore a runtime.
- **Fuori piano**: il testo scritto prima dell'idratazione si perdeva nel modulo dei testi (QA-3, corretto in 1907ff5); eccezione in `.gitleaks.toml` per un token finto dei test.
- **Non verificato**: recupero del codice in produzione e Supabase Auth ospitato (serve Resend), lettore di schermo vero, controlli da utente collegato.
- **Seguito**: stesso difetto di idratazione da controllare negli altri moduli (`RsvpForm` per primo); `keepalive.yml` fallisce dal 2026-11-30 (in produzione `service_role` non può leggere `heartbeats`, codice 42501; staging non raggiungibile); `rsvp.lista.spec.ts:531` e `themes.spec.ts:699` instabili.
