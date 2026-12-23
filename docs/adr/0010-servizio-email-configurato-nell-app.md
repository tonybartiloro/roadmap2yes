# ADR-0010 — Servizio email configurato nell'app: segreto cifrato nel database, chiave derivata, settimo ambito della chiave segreta

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-12-22 | architect (proposta); sviluppatore (Gate B, 2026-12-22) | FEAT-2026-026 (`.adf/features/FEAT-2026-026/plan.md`, §0) | — (estende ADR-0009 e ADR-0003 sugli ambiti di `admin.ts`) |

## Context
- Oggi le email dipendono da variabili d'ambiente su Vercel (`EMAIL_TRANSPORT` e le credenziali). Cambiare strada, Gmail o Resend, vuol dire entrare nel pannello di Vercel e ripubblicare.
- Lo sviluppatore vuole scegliere il servizio dall'app, in Opzioni, e poter cambiare in seguito: "non su Vercel ma con una config nell'app" (Gate B, 2026-12-22). L'email è la stessa con Gmail e con Resend con dominio proprio.
- La password o la chiave API del servizio deve quindi stare nel database, dove la leggono le azioni del server, il recupero del codice (ADR-0009) e i job.
- La chiave segreta si usa solo in sei ambiti (`src/lib/supabase/admin.ts`). Un ambito nuovo richiede un ADR e un giro di sicurezza.
- Vincoli: tutto gratuito, nessun servizio nuovo, repo pubblico, una coppia per installazione. Resend gratuito concede 100 email al giorno.

## Decision
1. **Il segreto si salva cifrato.** `src/lib/email/secret-box.ts` (`node:crypto`) usa AES-256-GCM con IV casuale e dati associati = matrimonio + servizio: un testo copiato in un'altra riga o in un altro matrimonio non si apre. La colonna `email_services.secret_box` non ha grant per nessun ruolo.
2. **Chiave derivata da `RSVP_LINK_SECRET`.** HKDF-SHA256, contesto `r2y-email-service:v1`. Il segreto è in produzione da R-04 e non sta né nel database né su GitHub. Scartati `SUPABASE_SECRET_KEY`, che apre anche il database ed è su GitHub, e `CRON_SECRET`, che viaggia in rete.
3. **Chi può leggerlo.** Solo `service_role`, con `email_service_read` e `email_service_report` (nessun grant sulla tabella). Il segreto entra da una server action e non torna mai: né nello stato del modulo, né negli errori, né in `use-form-draft`; `next dev` non scrive gli argomenti delle action (`logging.serverFunctions: false`). `authenticated` legge le altre colonne, mai `secret_box`.
4. **Settimo ambito di `admin.ts`: `src/lib/email/service-store.ts`.** Può chiamare solo le due RPC di lettura e di segnalazione guasto. Regola ESLint e test sul sorgente, come `recovery.ts`.
5. **Si salva solo dopo una prova accettata.** I dati nuovi si scrivono dopo che il servizio ha accettato un invio di prova: con una password sbagliata resta in uso quella di prima. `email_service_activate` vuole una prova di meno di 24 ore. Per una password o chiave nuova serve anche il codice d'accesso (`verifyCurrentCode`): con una sessione rubata non si può mettere il proprio Resend e leggere il link di recupero dell'altro partner.
6. **Un solo servizio acceso per installazione**, con indice unico su `is_active`. Una riga per servizio: cambiando strada i dati dell'altra restano.
7. **Precedenza.** `EMAIL_TRANSPORT=smtp` (locale e CI) o `none` (tutto spento) vincono e la pagina è in sola lettura; senza variabile vale l'app. `loadEmailService()` sostituisce `emailEnabled()` e `getEmailSender()`, che spariscono.
8. **Stato `unknown`.** Se il database è lento (oltre 1,5 s) o fermo, `loadEmailService()` non lancia e risponde `state: "unknown"`, distinto da `off`. Accesso: il recupero resta visibile e riprova, con la stessa risposta per ogni indirizzo. Recupero dopo la risposta: non parte nulla, codice nei log. Pagine: mai "le email sono spente". Job: nessuna prenotazione, esecuzione fallita.
9. **Guasti.** Un accesso rifiutato in un invio qualunque (`gmail_auth_failed`, Resend 401 e 403) segna il guasto e avvisa in Home. Restano il codice temporaneo e il pannello di Supabase.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Variabili d'ambiente su Vercel | nessun segreto nel database; nessun codice | cambiare servizio vuol dire ripubblicare dal pannello; contro la richiesta dello sviluppatore |
| Supabase Vault | cifratura e chiave gestite da Supabase | chi entra nel database con diritti pieni la vede in chiaro; un'estensione in più in locale e CI; con la chiave su Vercel servono due furti |
| Testo in chiaro nel database | semplice | una copia del database o una lettura sbagliata espone la password; repo e backup pubblici per errore |
| Chiave da `SUPABASE_SECRET_KEY` o `CRON_SECRET` | nessun segreto nuovo | la prima apre anche il database ed è su GitHub; la seconda viaggia in rete |

## Consequences
- **Positive:**
  - il servizio si cambia dall'app, senza Vercel né ripubblicazioni;
  - per leggere la password servono sia il database sia `RSVP_LINK_SECRET`: due furti;
  - una copia del database in un altro ambiente non può mandare nulla.
- **Negative:**
  - un percorso in più raggiunge la chiave segreta (settimo ambito): il potere non cambia, la superficie sì;
  - se si ruota `RSVP_LINK_SECRET` il segreto salvato non si legge più: le email si fermano, pagina e Home chiedono di riscriverlo (il recupero del codice si ferma insieme alle altre email);
  - una sola coppia per installazione: un secondo matrimonio non può accendere un servizio suo (`other_wedding`) e le sue email partirebbero da quello acceso, come con le variabili.
- **Più difficile:**
  - cambiare `RSVP_LINK_SECRET` richiede di riscrivere la password; il contesto `:v1` permette una versione nuova della cifratura, ma non una migrazione automatica;
  - chi lavora in locale o in CI usa `EMAIL_TRANSPORT=smtp` e non vede la pagina in scrittura;
  - con il database fermo (`unknown`) le email non partono, per scelta, piuttosto che partire dal servizio sbagliato.

## Note (2026-12-22, revisione 1 di FEAT-2026-026)
- **Il salvataggio passa solo dal server, con l'id di chi agisce.** La server action controlla il permesso (`email_service` in scrittura) prima di ogni lettura della cassetta, poi il codice d'accesso, poi la prova accettata dal servizio, e scrive con `service_role` passando l'id dell'attore. Non c'è una scrittura diretta della sessione sull'insieme dei dati col segreto. Questo precisa il punto 3 (resta il solo `service_role` a leggere) e il punto 5.
- **Il codice d'accesso vale anche per gli indirizzi.** Oltre a una password o chiave nuova, lo chiede ogni indirizzo di invio o di risposta diverso da quello salvato: le risposte degli invitati vanno a `reply_to` e un indirizzo dirottato le leggerebbe (SEC-4).
- **Credenziali rifiutate = email spente.** Un accesso rifiutato (punto 9) segna il guasto e le email si considerano ferme finché non si scrive una password o chiave nuova.
- **Residuo R28 (SEC-3).** Il codice d'accesso ferma il dirottamento del recupero solo dopo 24 ore dal login di una sessione rubata (R26): il punto 5 non lo esclude prima. Si mitiga con l'avviso a entrambi i partner per ogni cambio e con l'evento in Novità. Vedi [Sicurezza](../technical/sicurezza.md#r28--dirottamento-del-recupero-entro-24-ore-da-una-sessione-rubata-sec-3).
- **Rilascio.** Migrazione e deploy partono insieme: per circa un minuto lo stato è `unknown`.

## Note (2026-12-23, uscita 4 di FEAT-2026-026)
Precisa il punto 9: segna il guasto solo un vero rifiuto del servizio.
- **Resend (SEC4-2).** Contano solo i 401 e 403 che portano il nome di un errore di Resend (chiave mancante, non valida, limitata o sospesa, permesso, dominio non verificato). Un altro 401 o 403, per esempio di un firewall o di un proxy, fa fallire quell'invio e non segna nulla.
- **Gmail (SEC4-6).** 534 5.7.14 ("entra dal browser") ferma l'invio ma non segna il guasto: la password può essere ancora giusta. Home quindi non avvisa; i passi sono nella Guida, in [Servizio email](../functional/servizio-email.md#con-gmail). 535 e gli altri 534 segnano come prima.

## Compliance
- Unit: cifra e riapre; altra chiave, matrimonio o servizio, testo alterato = illeggibile, senza valori negli errori; precedenza di `EMAIL_TRANSPORT`; `unknown` in ogni chiamante.
- pgTAP e acceptance: `secret_box` negata a ogni ruolo; `email_service_read` e `email_service_report` solo `service_role`; un solo servizio acceso; `test_needed` senza prova.
- Integration: password e chiave assenti da stato del modulo, errori, log e output di `next dev`.
- ESLint (`ADMIN_ALLOWED_SCOPES`) e `tests/lint-fixtures/guards.test.ts`: solo `service-store.ts`.
- Review: ogni modifica a `secret-box.ts`, `service-store.ts` o alle RPC `email_service_*` si controlla contro questo ADR, con un giro di sicurezza.
