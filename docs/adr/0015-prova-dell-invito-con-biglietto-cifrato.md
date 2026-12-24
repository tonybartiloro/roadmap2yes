# ADR-0015 — Prova dell'invito con biglietto cifrato, senza database

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-12-24 | sviluppatore (design e proposte tecniche approvati, 2026-12-24) | FEAT-2026-030 (`.adf/features/FEAT-2026-030/plan.md`, sezione Soluzione) | — |

## Context
- "Manda una prova" deve mostrare l'invito vero, con i testi di quel momento, e mandarlo a un solo indirizzo scritto a mano, per email o in chat. Nessun invitato finto (BR1), e nessun testo salvato dalla prova (BR2).
- Il vecchio modo di provare era un invitato finto nel database: conteggi, presenze e posti lo vedevano, e restava da eliminare a mano.
- Un link di prova deve scadere e non deve portare nomi in chiaro. L'indirizzo di chi lo riceve è un dato personale.
- Vincoli: repository pubblico, nessun servizio nuovo, piani gratuiti, nessuna migrazione per la prova (il contatore delle email esiste già), nessun dato personale nei log.
- Il segreto `RSVP_LINK_SECRET` esiste già e firma i link RSVP (ADR-0003).

## Decision
1. **Biglietto cifrato.** Il link di prova contiene un biglietto: AES-256-GCM, chiave da HKDF-SHA256 su `RSVP_LINK_SECRET` con l'etichetta `r2y-invite-test:v1`. Due tipi, nel codice di `src/features/invites/test/ticket.ts`:
   - `page`: 72 ore, i dati della pagina dell'invito, al massimo 1200 byte di dati;
   - `mail`: 30 minuti, ciò che parte per email, legato all'utente che lo ha preparato (il suo identificativo sta nei dati associati, non nel biglietto).
2. **Nessun database.** La pagina `/rsvp/prova/{biglietto}` legge il biglietto e non importa Supabase né `public-rpc`. La risposta di prova non scrive nulla e lo dice.
3. **Nessuna revoca del singolo link.** Chi ha il link lo apre fino alla scadenza. Si spengono tutti insieme cambiando la versione dell'etichetta o il segreto.
4. **Email da una route propria.** `POST /api/inviti/prova` manda a un solo indirizzo, con la sessione, il permesso `guests/write`, il servizio acceso e il limite condiviso con Servizio email (5 in 10 minuti, 20 in 24 ore). Il posto nel contatore si prende per ultimo, appena prima dell'invio.
5. **Il server compone dallo schermo, il browser disegna.** Il server legge i dati con il client dell'utente e restituisce contenuto, messaggi, link e biglietti. Il browser prepara video e GIF da quella risposta.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Tabella per le prove, con link corto e revoca | Revoca di un link, link corto | Una tabella con dati personali da proteggere e cancellare; una migrazione, contro la regola "nessuna migrazione" della feature |
| Invitato finto nascosto (flag) | Riuso del flusso di oggi | Conteggi, presenze e posti da proteggere; una prova dimenticata resta; contro BR1 |
| Token nel frammento (`#`) | Niente log dei server | La pagina dipende da JavaScript; già respinta in ADR-0003 (D5) |
| Testo della prova in chiaro nel link | Semplice, nessun segreto | Nomi e indirizzo leggibili da chi vede la chat e nei log |
| Segreto dedicato per il biglietto | Rotazione separata | Un segreto in più da gestire; l'etichetta di HKDF separa già gli usi |

## Consequences
- **Positive.** Nessuna scrittura e nessuna migrazione per una prova. Nessun invitato finto da eliminare. Nessun dato personale nel database o nei log. Il rollback è quello di Vercel: i link di prova smettono di aprirsi e non c'è nulla da sistemare.
- **Negative.**
  - Un link non si revoca da solo. Chi lo ha lo apre per 72 ore.
  - Il biglietto cresce con i nomi: con troppi nomi il link non sta in una chat, e il foglio dice "Troppi nomi per una prova: scegliete un altro invito.".
  - Ruotare `RSVP_LINK_SECRET` ferma anche le prove in corso (a differenza dei link RSVP, che il database controlla con lo sha256 e restano validi).
  - Le prove per email contano nel limite giornaliero del servizio di posta.
- **Più difficile.** Se un giorno servirà revocare un singolo link di prova, servirà una tabella: un ADR nuovo, non una modifica di questo.

## Compliance
Prove previste dal piano di FEAT-2026-030 (`plan.md`, piano di test):
- Unit, presenti in `src/features/invites/test/`: biglietto (scaduto, alterato, tipo scambiato, altro utente, troppo lungo, nessun nome in chiaro); composizione della prova uguale a quella vera salvo le differenze volute; route dell'email (senza sessione, sola lettura, altra origine, due indirizzi, GIF falsa, limite, contatore muto: non parte nulla, email spente, esito incerto).
- Integrazione con database locale: impronta di invitati, gruppi, link, risposte, inviti mandati, posti e testi identica prima e dopo una prova; sesta prova rifiutata. File: `tests/integration/invite-test.route.test.ts`.
- E2e: la prova per email con Mailpit, il link aperto da ospite, la risposta e il modulo vuoto dopo il ricaricamento. File: `e2e/inviti.prova.mobile.spec.ts`.
- Revisione: nessuna scrittura nei percorsi della prova (ricerca di `insert`, `update`, `rpc` in `src/features/invites/test/` e `src/app/(public)/rsvp/prova/`).
