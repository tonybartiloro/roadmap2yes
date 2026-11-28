# ADR-0004 — Risposte RSVP scritte dalla coppia, Annulla con ripristino dell'origine, scadenza delle risposte

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-11-28 | architect (proposta); tonybartiloro (D7, D8 del brief, 2026-11-28; Gate B approvato in anticipo) | FEAT-2026-005 (`.adf/features/FEAT-2026-005/plan.md`) | — (precisa ADR-0003, follow-up "R-07 usa `version`") |

## Context
- **R-07** permette alla coppia di:
  - scrivere le risposte degli invitati (a mano, anche per molte persone insieme);
  - annullare queste scritture ripristinando *esattamente* lo stato precedente, origine "dall'invitato" e data comprese (D7);
  - fissare una scadenza oltre la quale la pagina pubblica è in sola lettura.
- **Oggi**:
  - `authenticated` può solo leggere `rsvp_responses`; ogni scrittura passa da RPC `SECURITY DEFINER` (`supabase/migrations/20261203100000_rsvp.sql:11-12`);
  - il trigger `rsvp_responses_stamp` decide l'origine da `auth.uid()` e la data da `now()` (`:115-136`): l'origine non si può mai prendere dal client (REV-7/103, `:515-520`).
- **"In attesa" = nessuna riga.** Ricreando la riga, `version` riparte da 1: il gettone di ADR-0003 (follow-up) è soggetto ad ABA.
- **Dati sanitari.** Le preferenze sono dati sanitari di terzi (ADR-0002): niente audit, log o "Novità".
- **Vincoli.** Nessuna dipendenza o servizio nuovo; una migrazione additiva; `migrate.yml` gira in parallelo al deploy.

## Decision
1. **Scritture della coppia solo da RPC.**
   - `rsvp_set_response`, `rsvp_mark_presence` e `rsvp_restore_responses` sono `SECURITY DEFINER`, concesse ad `authenticated`, e controllano `guests/write` sul matrimonio del chiamante (mai un parametro) e che la persona sia viva.
   - Nessuna policy o grant di scrittura sulle tabelle. Codici P0001 stabili, 42501 per i dinieghi.
2. **Gettone di concorrenza = `updated_at`** (null = nessuna riga), confrontato sotto `for update`. Sostituisce `version` per le risposte. Viaggia come stringa opaca dal DB al client e ritorno, mai come `Date` JS, che perderebbe i microsecondi.
3. **Eccezione motivata a REV-7: ripristino dell'origine.**
   - Il trigger tiene `source` e `answered_at` così come scritti **solo** se il flag di transazione `r2y.rsvp_restore` vale `on`.
   - Il flag lo accende soltanto `rsvp_restore_responses`, che:
     - valida `source ∈ {guest, couple}` e `answered_at ≤ now()` del DB (non `p_now`: gli istanti timbrati vengono sempre da `now()`);
     - ripristina solo le persone la cui riga ha ancora il gettone lasciato dall'azione da annullare (BR7);
     - spegne il flag prima di uscire.
   - Le altre RPC che scrivono (`rsvp_set_response`, `rsvp_mark_presence`, `rsvp_submit`) lo forzano a `off` all'inizio.
   - **Rischio accettato (D7):** un partner con `guests/write` può far risultare "dall'invitato" una risposta del proprio matrimonio. I partner sono alla pari e potrebbero comunque scrivere la risposta; con l'alternativa l'avviso di AC14 conterebbe male.
4. **Scadenza delle risposte.**
   - Tabella `rsvp_settings` (una riga per matrimonio, con versione), scritta solo da `rsvp_set_deadline`/`rsvp_dismiss_date_notice` con `guests/write`. È in audit: non è un dato personale.
   - "Chiuso" = il giorno Europe/Rome di `p_now` è dopo la data. Lo calcola una sola funzione SQL (`private.rsvp_deadline_closed`), usata dalla lista e dalle RPC pubbliche.
   - Il server rifiuta le date passate; oggi = fino alle 23:59.
   - Orologio: ciò che *decide* in base al tempo (`rsvp_status`, `rsvp_set_deadline`, `rsvp_page`, `rsvp_submit`) riceve `p_now` solo dal server (`resolveNow()`). Gli istanti *timbrati* (`answered_at`, `chosen_at`, `updated_at`) restano `now()` del DB; i test li fissano con fixture.
5. **Superficie pubblica.**
   - `rsvp_page` aggiunge una sola chiave, `deadline: {on, closed} | null`.
   - `rsvp_submit`, se le risposte sono chiuse, risponde `{ok:false, closed:true, deadline, people}` subito dopo la risoluzione del link, prima di validazione, limitatore e scritture.
   - Restano solo `service_role` e un insieme di chiavi chiuso (ADR-0003 §3).
6. **Dati sanitari fuori dal DB solo verso la coppia.** CSV generato con avviso; riepilogo chiuso di default; stato dell'Annulla in memoria nel browser, mai salvato né scritto nei log.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Annulla con origine "da voi, adesso" (opzione B) | Nessuna eccezione a REV-7 | Chi è stato ripristinato risulta aver risposto dopo la data (AC14 sbagliato); DES-7 cambia |
| Policy RLS di scrittura per `authenticated` | Meno SQL | Conflitto, "In attesa", lotti e ripristino finirebbero nel client; contro ADR-0002 |
| Origine e data ripristinabili da qualsiasi RPC della coppia | Più semplice | Ogni scrittura potrebbe falsificare l'origine, non solo l'Annulla |
| Scadenza su `weddings` | Niente tabella nuova | Serve `wedding/write`; la regola "da oggi" non sta in un CHECK |
| Gettone `version` | Uniforme con R-03 | ABA dopo "In attesa" + nuova risposta |

## Consequences
- **Positive**:
  - la coppia corregge e annulla senza perdere l'informazione su chi aveva risposto e quando;
  - i conflitti si vedono anche dopo "tolta e rimessa";
  - la regola della scadenza sta in un posto solo;
  - nessun servizio né dipendenza.
- **Negative**:
  - un'eccezione a REV-7, circoscritta a una funzione e a un flag, da tenere sotto test;
  - l'origine "dall'invitato" non è una prova verso l'esterno;
  - un rollback del codice con una scadenza passata mostra il modulo, ma il DB continua a rifiutare gli invii, che diventano la vista neutra: le risposte non si riaprono. Si fa solo per un guasto vero, e lo si comunica subito allo sviluppatore.
- **Follow-up**:
  - se arriveranno ruoli family/planner con scrittura sugli invitati, rivalutare il rischio del punto 3, che oggi vale tra partner alla pari;
  - revoca di tutti i link in un colpo (D1, fuori).

## Compliance
- **pgTAP**, con la matrice indipendente del QA (`supabase/tests/qa_rsvp_couple_security.test.sql`: 5 RPC × 7 ruoli):
  - EXECUTE delle 5 RPC solo ad `authenticated`, 42501 senza `guests/write`;
  - nessuna scrittura diretta su `rsvp_responses`/`rsvp_settings`;
  - il ripristino rimette origine e data e salta chi è cambiato;
  - flag spento dopo il ripristino; `rsvp_submit` e `rsvp_set_response` con il flag preimpostato firmano comunque `guest`/`couple` e `now()`;
  - insiemi esatti delle chiavi di `rsvp_page` e `rsvp_submit`;
  - chiusura alle 23:59:59/00:00 Europe/Rome nei giorni del cambio d'ora;
  - audit senza `status/diet/diet_note`.
- **Integrazione**: spia `console` sulle azioni nuove, senza dati sanitari.
- **Revisione**: round di sicurezza in F3 su migrazione, funzioni pubbliche e azioni che scrivono preferenze.
