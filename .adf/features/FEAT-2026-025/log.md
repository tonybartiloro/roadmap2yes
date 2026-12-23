# FEAT-2026-025 — decision log

## F0 intake — 2026-12-22
- Richiesta: usare le email senza comprare un dominio. Alla proposta di una casella Gmail dedicata lo sviluppatore risponde "si intanto si". Taglia S: nessuna dipendenza nuova (`nodemailer` c'era già), nessuna migrazione.
- Scartati: Resend senza dominio (scrive solo al titolare dell'account) e Brevo (sostituisce il mittente Gmail con un suo indirizzo).

## Scelte
- Trasporto `gmail` su TLS 465. Solo `@gmail.com` e solo una password per le app: la password dell'account è rifiutata prima di connettersi.
- Senza chiave di idempotenza: un invio dall'esito incerto (`uncertain`) non si ripete, nemmeno nel job giornaliero, che lo chiude come inviato. Residuo accettato: processo morto fra invio e registrazione.
- Con le variabili assenti non cambia niente: le email restano spente finché lo sviluppatore non le imposta su Vercel.
- Controllato dal computer locale: `smtp.gmail.com:465` risponde con certificato valido. Da Vercel si verifica all'attivazione.
- Review code-1: 2 bloccanti e 4 should, corretti. B1 (nodemailer segnala ogni caduta come `CONN`: la guardia non scattava) e B2 (il job ripeteva comunque) ora provati con nodemailer vero contro un server finto e con un test del job. S1 non è un errore: "Mandami una prova" arriva con FEAT-2026-023.

## F5 — 2026-12-22
- Gate C: lo sviluppatore approva il merge a CI verde ("si vai").
- PR #37 unita con la CI tutta verde. Email ancora spente: si accendono con le variabili su Vercel.
