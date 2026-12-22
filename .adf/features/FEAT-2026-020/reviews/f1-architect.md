# FEAT-2026-020 — F1 challenge dell'architetto (2026-12-21)

Verdetto: **fattibile, senza servizi, dipendenze né segreti nuovi**. Due criteri vanno riscritti prima del Gate A (ARC-1, ARC-2). Il recupero passa bene da `generateLink`, ma l'app perde i limiti di Supabase e deve metterne di suoi (ARC-3).

| ID | Gravità | Tema |
|---|---|---|
| ARC-1 | **blocking** | B1 contraddice AC14 sui nomi mancanti |
| ARC-2 | **blocking** | AC13: "tempi di risposta" non verificabile così com'è scritto |
| ARC-3 | should, `question-for-developer` | Q6 non basta: serve un tetto giornaliero; il limitatore del login non è riusabile |
| ARC-4 | should | Meccanismo del recupero: `generateLink`; ADR e giro di sicurezza |
| ARC-5 | should | L'endpoint pubblico `/auth/v1/recover` resta: SMTP di Supabase sempre spento |
| ARC-6 | should | AC10: ripristino e primo salvataggio non coperti dal dialogo di conflitto |
| ARC-7 | should | AC6: regole da definire con precisione, o server e database divergono |
| ARC-8 | should | La preview non avrà la tabella: "Dove si verifica" è sbagliato |
| ARC-9 | should | AC11: il ripiego non deve far fallire il job |
| ARC-10 | should, `question-for-developer` | Due PR in sequenza |
| ARC-11 | nit | Anteprima testo, nomi, logo |

Fonti esterne, lette il 2026-12-21: sorgente di Supabase Auth, ramo `master` (`github.com/supabase/auth`, `internal/api/{mail,recover,verify}.go`, `internal/models/one_time_token.go`); `supabase.com/docs/guides/auth/{rate-limits,auth-smtp,auth-hooks/send-email-hook}`; `resend.com/docs/knowledge-base/account-quotas-and-limits`. **Assunzione**: il servizio ospitato e la CLI locale si comportano come `master`; lo provano i test di integrazione in locale.

## ARC-1 — Nome mancante (blocking)
- **Evidenza.** B1: `{nome}` senza valore sparisce. Vale oggi solo per l'invito (`src/lib/email/templates/invite.ts:22`). Promemoria e riepilogo scrivono "Ciao a te," (`src/features/jobs/run-daily-job.ts:32`, `:210`, `:270`), e il partner senza nome lì è "chi organizza con te" (`:33`, `:271`), non "Il tuo partner". AC14 vuole le email identiche a oggi: non possono valere entrambi.
- **Proposta.** B1: "ogni email tiene i ripieghi di oggi: invito, il nome sparisce con lo spazio che lo precede; promemoria e riepilogo, 'a te' e 'chi organizza con te'; recupero, come l'invito."

## ARC-2 — Nessun indizio dai tempi (blocking)
- **Evidenza.** Oggi l'azione aspetta Supabase, che per un indirizzo esistente spedisce e per uno sconosciuto risponde subito (`src/features/auth/actions.ts:133`; `recover.go`). Una misura statistica dei tempi in CI sarebbe instabile e non prova nulla.
- **Soluzione.** `after()` di `next/server`, stabile nella 16.4.6 installata e supportato nelle server action (`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md:8`, `:252`; su Vercel usa `waitUntil`). Limite, ricerca, link e invio partono tutti dopo la risposta. Costo: un invio fallito non ha nuovi tentativi e nessuno lo vede.
- **Proposta, AC13.** Al posto di "nemmeno i tempi di risposta lo rivelano": "la risposta parte prima di controllare limiti e indirizzo e non aspetta né la ricerca né l'invio (test: con ricerca e invio bloccati, la risposta arriva lo stesso). Un invio fallito lascia nei log solo un codice d'errore, senza indirizzo, link né token." Il criterio vale per l'app, non per l'endpoint di Supabase (ARC-5).

## ARC-3 — Limiti del recupero (should, `question-for-developer`)
- **Perché serve un tetto giornaliero.** `generateLink` non passa dai limiti di Supabase: né i 60 secondi per utente né il tetto di email per progetto (`mail.go`: `adminGenerateLink` non chiama `validateSentWithinFrequencyLimit` né `sendEmail`). Con il solo Q6, chi conosce un indirizzo può far partire fino a 480 email al giorno (5 × 96 finestre). Resend gratuito ne concede 100 al giorno: finirebbero anche quelle di promemoria e inviti. B8 toglie il recupero dai tetti dell'app (50 al giorno, `src/lib/app-config.ts:97-101`).
- **Perché non riusare il limitatore del login.**
  - `login_record` cancella da `private.login_attempts` ogni riga più vecchia della **propria** finestra (`supabase/migrations/20261201100000_core.sql:1324-1329`): un conteggio giornaliero sparirebbe dopo 15 minuti. Stessa conclusione per RSVP (FEAT-2026-004, ARC-2), che ha una tabella propria (`20261203200000_rsvp_public.sql:20`).
  - Controllo e registrazione sono due chiamate (`src/features/auth/login.ts:82`, `:96`): richieste in parallelo passano tutte. Qui ogni richiesta è un'email, quindi serve "conta e decidi" in un colpo solo.
- **Proposta.** Tabella privata e funzione proprie, solo per la chiave segreta, nella stessa migrazione additiva; chiavi HMAC come oggi, con prefisso `r2y-recovery:`. Q6: "5 per indirizzo e 20 per rete ogni 15 minuti, **e 10 per indirizzo al giorno**". Due account × 10 + 50 dell'app = 70, sotto 100. Si contano anche gli indirizzi sconosciuti. Se il limitatore non risponde, non parte nulla e la risposta è la stessa.
- **Rischio accettato.** Chi conosce l'indirizzo può esaurire il tetto e bloccare il recupero fino al giorno dopo: resta il codice temporaneo dato dall'altro partner.

## ARC-4 — Come l'app manda il recupero (should; scelta finale in F2)
| | A. `auth.admin.generateLink` (favorito) | B. Send Email Hook |
|---|---|---|
| Da impostare nella dashboard | niente (si toglie modello e SMTP) | hook HTTPS e segreto, su ogni progetto, più il segreto in Vercel |
| "Nessun modello salvato a mano" | sì | sì, ma lo sostituisce con un'altra impostazione a mano |
| Locale e CI | funziona così com'è | Auth in Docker deve raggiungere l'app |
| Limiti di Supabase | non si applicano: li mette l'app (ARC-3) | restano |
| Chiamata diretta a `/recover` | non passa dall'app (ARC-5) | passa dall'app: unico vantaggio vero |
| Risposta | l'app decide quando rispondere | Supabase aspetta l'hook: i tempi restano diversi |

- **Token.** `@supabase/auth-js` 2.119.2 espone `properties.hashed_token` (`src/lib/types.ts:1039`). È lo stesso token di oggi: `verifyOtp` (`actions.ts:158`) e la pagina `/auth/conferma` non cambiano. Una volta sola; una nuova richiesta annulla il link precedente (`CreateOneTimeToken` cancella quello prima). Indirizzo sconosciuto: 404, nessun utente creato.
- **Durata.** Viene dall'impostazione di Auth: `otp_expiry = 3600` in locale (`supabase/config.toml:96`), in remoto dal pannello. La "Checklist Auth remota" non la elenca, ma l'email scrive "un'ora" come parte fissa. **Proposta**: aggiungerla alla checklist (3600).
- **Vincolo.** La chiave segreta si usa solo in cinque ambiti, e uno nuovo richiede ADR e giro di sicurezza (`src/lib/supabase/admin.ts:6-15`, `eslint.config.mjs:104`). Serve anche per leggere testi e tema di chi non è collegato. **Proposta**: aggiungere allo Scope un ADR (sesto ambito, limitato al recupero). `action_link` ed `email_otp` non escono mai dalla funzione.

## ARC-5 — Endpoint pubblico di Supabase (should)
- **Evidenza.** `/auth/v1/recover` non si spegne da solo: dipende dal provider email, che serve per entrare. Chi ha URL e chiave pubblicabile può chiamarlo. In `src/` la chiave è usata solo dal server, ma è pubblica per natura e non conta come difesa.
- **Cosa succede.** Senza SMTP personalizzato Supabase scrive solo ai membri del team del progetto, al massimo 2 email l'ora; per gli altri account dà errore, per uno sconosciuto risponde 200. Quindi rivela se un account esiste, **già oggi**: questa feature non lo peggiora e non lo può chiudere. Con l'SMTP di Resend acceso, come prevede oggi il runbook (`docs/technical/ambienti-e-rilascio.md:171`, `:241`), manderebbe anche email fuori dai limiti dell'app.
- **Proposta.** Nuova regola B9: "L'SMTP personalizzato di Supabase resta spento anche dopo l'attivazione di Resend. Una chiamata diretta all'endpoint di Supabase è fuori da AC13: rischio residuo accettato e scritto nella documentazione." Nessun altro flusso usa le email di Auth: gli account si creano e cambiano con `email_confirm: true` (`src/features/accounts/admin-ops.ts:157`, `:290`, `:366`).
- **Rollback.** Il codice precedente ha bisogno di modello e SMTP: dopo l'attivazione di Resend, tornare indietro spegne il recupero. Va nel runbook; oggi le email sono spente e non ha effetto.

## ARC-6 — Conflitti (should)
- **Evidenza.** `versionedUpdate` copre solo l'UPDATE di una riga esistente; se la riga non c'è restituisce `current: null`, senza chi né quando (`src/lib/supabase/versioned-update.ts:92-102`), e il dialogo li richiede (`src/components/ConflictDialog.tsx:54-61`). Al primo salvataggio la riga manca: due partner insieme danno `23505`, e il modello già in uso ripiega su un update senza versione (`src/features/notifications/data.ts:104-109`), cioè la sovrascrittura silenziosa che AC10 vieta.
- **Proposta.** Aggiungere ad AC10: "vale anche se nessuno dei due aveva ancora modificato quell'email". Ad AC9: "il ripristino svuota i campi e non cancella la riga; anche Annulla controlla il conflitto." Una riga per matrimonio ed email, nessun permesso di DELETE. "Modificato da" compare solo se almeno un campo è diverso dal predefinito.
- **Già a posto.** Audit senza testo con `private.audit_row('subject', …)`, come per i regali (`20261207100000_gifts.sql:176`). Novità usa un elenco chiuso (`src/domain/news/build.ts:90-113`): una tabella nuova non compare. `private.touch_state` non serve.

## ARC-7 — Regole uguali su server e database (should)
- **Evidenza.** Un partner collegato può scrivere anche dall'API: il controllo nel database serve. Le due implementazioni contano però in modo diverso: JavaScript in unità UTF-16, Postgres in caratteri (un'emoji vale 2 o 1), e i moduli mandano gli a capo come `\r\n`.
- **Proposta, da aggiungere ad AC6.** "Prima dei controlli gli a capo diventano `\n` e gli spazi ai bordi si tolgono. Si contano i caratteri Unicode, segnaposto compresi, prima della sostituzione. Segnaposto = qualunque testo tra `{` e `}` sulla stessa riga, maiuscole comprese (`{Nome}` non è valido); una graffa sola è testo. `://` e `www.` valgono anche in maiuscolo. I caratteri di controllo sono rifiutati." Una sola tabella di casi di prova per i test del server e del database.

## ARC-8 — Migrazione, schema vecchio e preview (should)
- **Confermato.** La migrazione è solo additiva: tabella dei testi, tabella e funzione del limitatore, permessi. Il codice vecchio la ignora. Il codice nuovo sullo schema vecchio riconosce la tabella o la funzione mancante, come altrove (`src/features/gifts/data.ts:48`).
- **Da precisare in "Compatibilità".** Testi mancanti: predefiniti. Pagina: elenco e anteprima dei predefiniti, salvataggio non disponibile con un messaggio. Limitatore mancante: nessuna email, risposta uguale.
- **Errore nel brief.** "Produzione e preview: AC1-AC10" non è vero: lo staging riceve le migrazioni solo da `main` e a mano (`docs/technical/ambienti-e-rilascio.md:182`, `:478`). **Proposta**: preview = solo pagina con i predefiniti e salvataggio non disponibile; AC1-AC10 completi in locale e CI prima del merge, poi in produzione, ripristinando il testo dopo la prova.

## ARC-9 — Ripiego nel job (should)
- **Evidenza.** Le letture del job lanciano un errore e fanno saltare tutto il matrimonio (`src/features/jobs/run-daily-job.ts:159-163`); il tema invece ha già un ripiego (`supabase-job-db.ts:307-310`). Un errore contato fa diventare rosso il controllo settimanale.
- **Proposta.** Aggiungere ad AC11: "il ripiego lascia nei log un codice, senza il testo, e non conta come errore del job."

## ARC-10 — Due PR (should, `question-for-developer`)
- **Evidenza.** Recupero (accesso, chiave segreta, limitatore, ADR) e testi (tabella, regole, pagina, anteprima) hanno rischi diversi; il recupero funziona anche con i testi predefiniti. R-07 è già uscita in due PR.
- **Proposta.** Un solo brief, due rilasci: PR1 recupero mandato dall'app (AC12, AC13, in parte AC11 e AC14), PR2 testi e pagina (il resto). In produzione PR1 non si vede finché le email sono spente.

## ARC-11 — Precisazioni (nit)
- **Anteprima nella casella di posta.** Ogni email ha una riga nascosta (`preheader`: `invite.ts:34`, `reminders.ts:107`, `:204`) che il brief non nomina. Aggiungerla alle parti fisse.
- **Nomi.** B6 accetta i domini nudi nei testi, ma AC7 parla anche dei nomi, che non hanno il controllo sugli indirizzi web. Estendere B6 ai nomi: alcuni programmi di posta li rendono cliccabili da soli.
- **Logo nell'anteprima.** L'immagine usa l'indirizzo configurato del sito (`layout.ts:41`) e la CSP ammette solo immagini della stessa origine (`next.config.ts:30`): aprendo l'app da un altro indirizzo si vede il testo alternativo. Accettabile, da scrivere in AC4.

## Risposte F1 (product-owner, 2026-12-21)
| ID | Esito | Motivo / dove |
|---|---|---|
| ARC-1 | accettata | B1 riscritta con i ripieghi di oggi, email per email. |
| ARC-2 | accettata | AC13: la risposta non aspetta ricerca né invio, con il test a chiamate bloccate; log con il solo codice. |
| ARC-3 | accettata | Q6 con 10 per indirizzo, inteso come 24 ore mobili; B7, B8, AC13 (conteggio non disponibile: nessun invio). Il limitatore proprio va nel piano. |
| ARC-4 | accettata | ADR e durata del link nello Scope; "una nuova richiesta annulla il link precedente" in AC12. La scelta tra A e B resta al piano. |
| ARC-5 | accettata | B9, in parole semplici; rollback e SMTP spento nello Scope (runbook). |
| ARC-6 | accettata | AC1 ("Modificato" solo se diverso dal predefinito), AC9, AC10 (primo salvataggio, ripristino, Annulla). Riga svuotata e nessun DELETE vanno nel piano. |
| ARC-7 | accettata | B10; AC6 chiede gli stessi casi di prova per server e database. |
| ARC-8 | accettata | "Compatibilità" e "Dove si verifica" corretti. |
| ARC-9 | accettata | AC11. |
| ARC-10 | rimandata al piano (F2) | È una scelta di rilascio, non di requisiti: non diventa una domanda per lo sviluppatore. I criteri reggono con una o due PR. |
| ARC-11 | accettata | Riga di anteprima tra le parti fisse; B5 estesa ai nomi; logo in B11 invece che in AC4. |
