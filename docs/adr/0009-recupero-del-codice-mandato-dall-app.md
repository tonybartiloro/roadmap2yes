# ADR-0009 — Recupero del codice mandato dall'app: link da `generateLink`, invio dopo la risposta, sesto ambito della chiave segreta

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-12-21 | architect (proposta); sviluppatore (Gate B, 2026-12-21) | FEAT-2026-020 (`.adf/features/FEAT-2026-020/plan.md`) | — (estende ADR-0001 e ADR-0003 sugli ambiti di `admin.ts`) |

## Context
- L'email "Hai dimenticato il codice?" è l'unica che non compone l'app: la manda Supabase Auth, con un modello copiato a mano nella dashboard e, a email accese, un SMTP configurato lì. Non ha il logo e non può usare i testi della coppia.
- L'azione attuale aspetta Supabase, che per un indirizzo esistente spedisce e per uno sconosciuto risponde subito: il tempo di risposta può rivelare se l'account esiste.
- Chi chiede il recupero non è collegato: la RLS non può autorizzare la lettura di nomi, tema e testi.
- La chiave segreta si usa solo in cinque ambiti (`src/lib/supabase/admin.ts`). Un ambito nuovo richiede un ADR e un giro di sicurezza.
- Vincoli: tutto gratuito, nessun servizio nuovo, repo pubblico. Resend gratuito concede 100 email al giorno.

## Decision
1. **Il link lo crea Supabase Auth, l'email la manda l'app.** Il server chiama `auth.admin.generateLink({ type: 'recovery', email })`, prende `hashed_token` e manda il link `/auth/conferma?token_hash=…&type=recovery` con `EmailSender`. La verifica resta `verifyOtp`: durata, uso singolo e annullamento del link precedente restano di Supabase.
2. **Tutto il lavoro parte dopo la risposta**, con `after()` di Next.js: limiti, ricerca, link e invio. La risposta è una sola e non dipende dall'esito.
3. **Sesto ambito di `admin.ts`: `src/features/auth/recovery.ts`.** Può fare solo quattro cose: chiamare `recovery_take`, chiamare `generateLink` con tipo `recovery`, leggere la riga `wedding_partners` dell'utente restituito da Auth, leggere tema e testi di **quel** matrimonio. Non scrive su nessuna tabella e non accetta id dal chiamante.
4. **Limiti dell'app**, perché `generateLink` non passa da quelli di Supabase. `recovery_take(email_key, ip_key)`, solo `service_role`, conta e decide in un'unica operazione: 5 per indirizzo e 20 per rete in 15 minuti, 10 per indirizzo in 24 ore, finestre mobili. Conta anche gli indirizzi sconosciuti. Non è un tetto a tutte le email: promemoria e riepilogo hanno il loro (50 al giorno), inviti e avvisi di sicurezza nessuno. Riceve solo impronte HMAC, che contano per 24 ore e si cancellano alla prima richiesta successiva (senza nuove richieste restano, inutilizzate). **Se non risponde, non parte nulla.**
5. **Log con soli codici.** Mai indirizzo, link, token o la risposta di `generateLink`, che contiene anche `action_link` ed `email_otp`.
6. **L'SMTP personalizzato di Supabase resta spento, anche con Resend acceso.** Il modello `recovery.html` non esiste più.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Send Email Hook di Supabase | copre anche le chiamate dirette a `/auth/v1/recover`; restano i limiti di Supabase | hook e segreto da impostare a mano su ogni progetto; in locale Auth deve raggiungere l'app; Supabase aspetta l'hook, quindi i tempi restano diversi |
| Lasciare l'invio a Supabase, con il modello aggiornato | nessun codice | copia a mano a ogni modifica; niente testi della coppia |
| Token di recupero propri | indipendenza da GoTrue | un'altra tabella di segreti e un'altra verifica da proteggere |
| Aspettare l'invio e pareggiare i tempi con un'attesa fissa | nessun lavoro in sospeso | attesa inutile per tutti; un invio lento supera l'attesa e torna a rivelare |

## Consequences
- **Positive:**
  - nessuna impostazione a mano per l'email di recupero;
  - stesso aspetto e stessi testi delle altre email;
  - il tempo di risposta dell'app non dipende dall'esistenza dell'account.
- **Negative:**
  - un percorso senza login raggiunge la chiave segreta. Il potere non cambia (la chiave può già impostare i codici), la superficie sì;
  - un invio fallito non si vede e non si ripete da solo: si richiede un nuovo link;
  - chi conosce un indirizzo può esaurirne il limite e bloccare il recupero per 24 ore (accettato, brief B8): resta il codice temporaneo dell'altro partner;
  - l'endpoint pubblico `/auth/v1/recover` resta raggiungibile e può rivelare se un account esiste, come già oggi (accettato, brief B9). Con l'SMTP spento non scrive agli utenti, salvo indirizzi del team del progetto Supabase.
- **Più difficile:**
  - tornare al codice precedente con Resend acceso spegne il recupero;
  - la durata del link è un'impostazione di Auth (3600 secondi), mentre l'email scrive "un'ora": vanno cambiate insieme;
  - un aggiornamento di Supabase Auth può cambiare il comportamento di `generateLink`: lo segnala il test di integrazione, ma solo per la versione locale.

## Da confermare
Il comportamento di `generateLink` è stato letto nel sorgente pubblico di Supabase Auth (`internal/api/{mail,recover,verify}.go`, `internal/models/one_time_token.go`, ramo `master`, 2026-12-21), non ancora provato. Le ipotesi H1-H6 del piano si provano per prime, con `tests/integration/auth.recovery-link.test.ts`. Se H1-H4 non reggono ci si ferma, questo ADR si riapre con lo sviluppatore e la riserva è il Send Email Hook. In produzione le email sono spente: sul servizio ospitato il recupero si può provare solo all'attivazione di Resend.

## Nota (2026-12-22, FEAT-2026-026, ADR-0010)
Il servizio che manda il recupero non è più fisso da variabili: `sendRecovery` chiede `loadEmailService()`. Con `off` non parte nulla. Con `unknown` (database lento o fermo) non parte nulla, il codice resta nei log e la risposta all'utente è la stessa per ogni indirizzo. Se si ruota `RSVP_LINK_SECRET` il segreto salvato non si legge più e il recupero si ferma con le altre email: resta il codice temporaneo dell'altro partner. Un servizio che rifiuta la password o la chiave spegne di fatto il recupero. Il recupero non cambia l'ambito `recovery.ts`: il servizio email è un ambito a parte (`service-store.ts`).

## Compliance
- `tests/integration/auth.recovery-link.test.ts`: ipotesi H1-H6.
- Unit: la risposta arriva con ricerca e invio bloccati, uguale in tutti i casi; con le email spente non parte nulla.
- Integration: indirizzo, link e token assenti da tutto l'output, anche quando l'invio fallisce.
- pgTAP e acceptance: `recovery_take` solo `service_role`, finestre mobili, 20 richieste in parallelo → 5 accettate.
- ESLint (`ADMIN_ALLOWED_SCOPES`) e `tests/lint-fixtures/guards.test.ts`: solo `recovery.ts`, non il resto di `features/auth`.
- Review: ogni modifica a `recovery.ts` o `recovery_take` si controlla contro questo ADR, con un giro di sicurezza.
