# FEAT-2026-025 — decision log

## F0 intake — 2026-12-22
- Richiesta: usare le email senza comprare un dominio. Alla proposta di una casella Gmail dedicata lo sviluppatore risponde "si intanto si". Taglia S: nessuna dipendenza nuova (`nodemailer` c'era già), nessuna migrazione.
- Scartati: Resend senza dominio (scrive solo al titolare dell'account) e Brevo (sostituisce il mittente Gmail con un suo indirizzo).

## Scelte
- Trasporto `gmail` su TLS 465. Solo `@gmail.com` e solo una password per le app: la password dell'account è rifiutata prima di connettersi.
- Senza chiave di idempotenza: se la connessione cade dopo l'invio del testo non si riprova, per non mandare due volte la stessa email.
- Con le variabili assenti non cambia niente: le email restano spente finché lo sviluppatore non le imposta su Vercel.
- Controllato dal computer locale: `smtp.gmail.com:465` risponde con certificato valido. Da Vercel si verifica all'attivazione.
