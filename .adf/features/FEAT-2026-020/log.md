# FEAT-2026-020 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-21
- Request: roadmap R-16 (sviluppatore 2026-12-12: "i template delle mail dovrebbe gestirli l'app e non supabase (possono modificarli gli sposi che sono come degli admin)"); all'avvio: "Parti con r-16".
- Contesto: l'app compone già 5 email in codice (`src/lib/email/templates/`: invito, codice temporaneo, email cambiata, promemoria, riepilogo del lunedì). Solo il recupero del codice è di Supabase Auth (`supabase/templates/recovery.html`, `resetPasswordForEmail` in `src/features/auth/actions.ts:133`, conferma con `verifyOtp` a riga 158). Mittenti: `src/lib/email/{index,resend,smtp}.ts`. Interruttore unico `emailEnabled()`.
- Produzione: nomi delle variabili Vercel letti il 2026-12-21, senza `EMAIL_TRANSPORT`, `RESEND_API_KEY` né `EMAIL_FROM`: le email sono spente finché non c'è un dominio con Resend. L'attivazione è un passo a parte (`docs/technical/ambienti-e-rilascio.md` → Attivare Resend).
- Size: L — accesso (recupero del codice), testi scritti dagli utenti dentro email, nuova tabella con RLS, nuova pagina in Opzioni.
- Team: product-owner, architect, designer, developer, qa-engineer, reviewer (più un giro di sicurezza), technical-writer.

## F1 definizione — 2026-12-21
- Brief del product-owner; challenge di architect (ARC-1..11, 2 bloccanti) e designer (DES-1..14, 2 bloccanti). Nessuna rifiutata; in parte DES-1, DES-2, DES-11; ARC-10 (una o due PR) rinviata a F2. Risposte in `reviews/f1-*.md`.
- Meccanismo preferito per il recupero (scelta finale in F2): `auth.admin.generateLink` più `EmailSender`, senza hook, modello né SMTP in Supabase.
- Tolto il campo "Chiusura" (DES-12). 15 AC. Q1-Q6 con risposta proposta, in attesa dello sviluppatore (stop requisiti, voce di roadmap).
- Per F2 in design.md: campi precompilati con il testo in uso (AC3), testi corretti sulle due notifiche di sicurezza, via Chiusura.
- Gate A (voce di roadmap) 2026-12-21: lo sviluppatore conferma Q1-Q6 e i requisiti ("Confermo").

## F2 piano — 2026-12-21
- Piano e ADR-0009 (architect); challenge di QA (QA-1..24, 5 bloccanti sui test), designer (PD-1..10, design.md finale) e product owner (PO-1..7). Nessun bloccante rifiutato; in parte QA-1, QA-3, QA-6, QA-7, QA-13, QA-21. Risposte in `reviews/f2-*.md`.
- Scelte: `generateLink` + `EmailSender` dopo la risposta con `after()`, sesto ambito della chiave segreta; tabella `email_texts`, limitatore proprio; una sola PR (ARC-10 ritirata).
- In attesa del Gate B, con la domanda D-1 (frase dopo la richiesta di recupero).
- Gate B 2026-12-21: lo sviluppatore approva architettura, ADR-0009 e la frase D-1 ("Si approvo"). Copre commit, push del branch e PR; il merge (produzione) resta al Gate C.

## F3 build — 2026-12-21
- S1 (T1 67044a5, T2 ca89501, T3 3125c25, T4 c2e55a3): H1-H6 confermate su GoTrue v2.198.0 locale. db:test 4619, test:integration 1720 pass e 2 saltati. Review code-1 approvata (0 bloccanti): CR-1, CR-2, CR-5 corretti in 3865f94; CR-3, CR-4, CR-6 in e624960; CR-7 a T12 e T13.
- S2 (T5 584a0c2, T6 a16d1e2, T8 43195fe, T7 2048e32 e 81b5efb): dopo i fix db:test 4621, i 5 file di integrazione toccati 266/266, e2e del recupero 1/1. Giro di sicurezza 1 in corso (code-2-security.md).
- S2 chiuso: giro di sicurezza 1 approvato (code-2-security.md, 0 bloccanti); SR-1..SR-5 corretti in ff743ba e chiusi dal revisore. `maxDuration = 60` su `/accesso`, valore già in uso in produzione dal cron. Da scrivere nel runbook (T13).
- S3 (T9 7af3879, T10 d90bd45 3e258e5 9bcee1a, T11 e2bc614 f7871f2): review e giro di sicurezza 2 (code-3.md, 0 bloccanti, 5 should) e controllo visivo (design-1.md, nessun problema grave). Corretti in aa4b7fd e 0bccb06; review approvata. Non corretti con motivo: DV-2, DV-7, DV-9, DV-10, DV-11, R3-8. Residuo: una pagina 502/504 della piattaforma si legge come sessione scaduta, la bozza resta. CSP ok per l'anteprima (build di produzione, Chromium).
- S4: T13 docs 9e66afd (commento della migrazione corretto in 603ad31). T12 in corso.
- T12 (17f2b45, bb622c7): qa-1.md, nessun difetto. 20 `recovery_take` in parallelo → 5 accettate, e senza i lock ne passano di più (copia in schema temporaneo). E2e nuovi 6/6, ripetuti 3 volte 18/18; axe, email spente, WebKit, altro, guida e recupero verdi. Non automatizzati: lettore di schermo vero, `multi_line` dal browser, pannelli schema vecchio e permesso negato nel browser.

## F4 — 2026-12-21
- Documentazione in 9e66afd. Verifica completa in corso su database ricreato.
- Verifica su database ricreato: db:test 4621, test:integration 1763 pass e 2 saltati, `adf verify --with-e2e` pass (contenuto ee949977841f).

## F5 — 2026-12-21
- PR aperta con etichetta `e2e-full`: push e PR coperti dal Gate B. Merge solo con il sì dello sviluppatore (Gate C).
- PR #30. CI 1 (run 50915232045, solo e2e-full: l'etichetta aveva annullato la prima esecuzione): 698 pass, 1 fallito (locatore ambiguo in a11y, corretto in dd23744), 3 instabili. L'instabile di WebKit era un difetto vero (QA-3): il testo scritto prima dell'idratazione si perdeva. Corretto in 1907ff5, regressione e2e in cc4532f. `rsvp.lista.spec:531` e `themes.spec:699` instabili, non legati a questa feature.
- Seguito da valutare: stesso schema in altri moduli già in produzione (`RsvpForm` per primo, poi `SettingsForm`, `AccountForms`, `RecoveryConfirmForm`, `TaskForm`, `PersonForm`, `PartnerEmailForm`, `LinkSheet`), non ancora verificati.
- CI 2 (run 50923362932): tutto verde tranne il controllo dei segreti, falso allarme sul token finto `newToken` in due test. Eccezione limitata a quella riga in `.gitleaks.toml`; scansione locale di tutta la storia pulita, un token diverso resta segnalato.
- Gate C 2026-12-22: lo sviluppatore approva l'eccezione e il merge in produzione a CI verde ("Si è poi merge").
- CI 3 (run 50985824572) tutta verde. Merge 1a8b03a e deploy in produzione il 2026-12-22, controlli dopo il rilascio a posto. Feature chiusa.
