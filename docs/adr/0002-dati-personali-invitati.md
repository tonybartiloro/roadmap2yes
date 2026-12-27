# ADR-0002 — Dati personali degli invitati

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-11-25 | architect (proposta); tonybartiloro (approvata al Gate B, 2026-11-25) | FEAT-2026-003 (`.adf/features/FEAT-2026-003/plan.md`) | — |

## Context
- **Dati di terzi**: con R-03 l'app conserva per la prima volta dati di persone che non sono utenti: nome, cognome, telefono, email, note (anche allergie, cioè dati sulla salute), gruppo familiare, lato, tavolo.
- **Precedenti da non copiare** (ADR-0001, FEAT-2026-001):
  - `audit_log` è append-only: nessun UPDATE, DELETE o TRUNCATE, nemmeno con la chiave segreta (`supabase/migrations/20261201100000_core.sql:300-303`);
  - `private.audit_row` copia tutta la riga in `old_data`/`new_data` (`core.sql:311-340`);
  - le tabelle di dominio usano solo l'eliminazione logica (`deleted_at`) e nessun job le svuota.
  - Applicato agli invitati, questo schema conserverebbe per sempre i loro dati personali, senza alcun modo di cancellarli.
- **Repository pubblico**: niente dati reali in codice, seed, fixture, log CI.
- **Roadmap**:
  - R-04 (RSVP) darà accesso **senza login** a una pagina con i dati del proprio invitato o gruppo;
  - R-06 (sala visuale) userà forma e posizione dei tavoli.
- **Decisioni dello sviluppatore** (brief FEAT-2026-003, 2026-11-25):
  - nessun tetto al numero di invitati;
  - nessuna scadenza automatica degli eliminati;
  - "Elimina definitivamente" e "Svuota" cancellano davvero.

## Decision
1. **Audit senza dati personali.**
   - Le tabelle `guests`, `guest_groups` e `guest_tables` hanno il trigger `audit_row`, ma con le colonne personali escluse tramite l'argomento del trigger, che esiste già:
     - `guests`: `first_name`, `last_name`, `phone`, `email`, `notes`;
     - `guest_groups` e `guest_tables`: `name`.
   - L'audit conserva chi, quando e l'operazione, più gli identificativi e i campi strutturali (categoria, lato, gruppo, tavolo, `deleted_at`).
   - Le tabelle degli invitati non entrano in "Novità" né nel job (whitelist `AUDIT_TABLES`).
2. **Cancellazione vera.**
   - L'eliminazione normale resta logica (Annulla, "Eliminati di recente").
   - "Elimina definitivamente" e "Svuota" sono un `DELETE` fisico, permesso dalla RLS solo su righe già eliminate logicamente e solo con il permesso `guests/delete`.
   - Le chiavi esterne verso gruppi e tavoli si azzerano (`on delete set null (col)`).
   - Dopo la cancellazione il dato non esiste più né nel database né nell'audit, e non compare in nessuna esportazione futura.
   - Restano due eccezioni:
     - i backup gestiti da Supabase, che ruotano da soli;
     - i file già scaricati dalla coppia.
3. **Mai `anon` sulle tabelle degli invitati.**
   - Nessun grant né policy per `anon`, ora e in R-04.
   - La pagina pubblica di R-04 leggerà e scriverà solo tramite RPC `SECURITY DEFINER` chiamate con la chiave segreta, con questo schema:
     - il link contiene un token casuale;
     - il DB conserva solo il suo sha256;
     - la risposta è neutra per token sconosciuto, revocato o scaduto;
     - si espongono i dati minimi dell'invitato o del gruppo collegato.
   - È lo stesso schema di `invitation_by_token` (`core.sql:1012-1042`).
   - Le tabelle di R-04 si chiameranno `rsvp_*`, mai `invitations` (che già indica gli inviti del partner).
4. **Modello estendibile senza migrazioni distruttive.**
   - Identificativi uuid stabili per invitato, gruppo e tavolo, con FK composte `(id, wedding_id)`.
   - Il lato si salva come `A`/`B`/`both` (mai il nome del partner).
   - Categoria e forma sono `text` con `check`, che si allarga quando serve.
   - Il tavolo ha forma e posizione facoltative per R-06.
5. **Permessi.**
   - Nuova area `guests` in `private.role_permissions`: `read`, `write` e la nuova azione `delete` (il `check` si allarga), solo per `partner`.
   - Famiglia e planner non hanno righe: per loro la RLS nega tutto.
6. **Nessun dato reale fuori dal database.**
   - Seed, fixture ed e2e usano solo nomi inventati ed email `@example.test`.
   - I log del server registrano solo codici d'errore, mai valori dei campi.
   - Nessun invitato finisce in analytics.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Audit completo come le altre tabelle | Storico completo | Dati personali (anche sanitari) non cancellabili per sempre |
| Nessun audit sulle tabelle degli invitati | Più semplice | Si perde chi ha cambiato cosa anche per i dati non personali; eccezione alla regola "ogni dato di dominio è tracciato" |
| Purga automatica dopo N giorni (job giornaliero) | Pulizia senza azioni | Respinta dallo sviluppatore: i dati spariscono senza una scelta esplicita |
| Cifratura delle colonne (pgsodium/Vault) | Difesa in profondità | Complessità e chiavi da gestire; con RLS come unico confine non cambia chi può leggere |
| Lettura pubblica R-04 via policy `anon` con token nel JWT | Niente RPC | La superficie `anon` su dati personali diventa permanente; un errore di policy espone tutti gli invitati |

## Consequences
- **Positive**:
  - la coppia può cancellare davvero i dati di un invitato;
  - l'audit resta utile senza diventare un archivio di dati personali;
  - R-04 e R-06 si aggiungono con sole migrazioni additive;
  - nessuna nuova dipendenza né servizio.
- **Negative**:
  - l'audit degli invitati non permette di ricostruire un nome o un telefono cambiato per errore;
  - la cancellazione definitiva è irreversibile, quindi serve una conferma esplicita;
  - i backup del fornitore conservano i dati fino alla loro rotazione;
  - residuo noto (REV-8): se una scrittura diretta sulla tabella viola un vincolo, Postgres scrive nei propri log il dettaglio "Failing row contains (...)" con i valori della riga. L'app non lo restituisce né lo registra (le server action mappano solo il codice), ma i log del database del fornitore lo conservano fino alla loro rotazione.
- **Follow-up**:
  - R-04: vedi ADR-0003 (token derivato, accesso pubblico);
  - eventuale informativa privacy per la pagina pubblica.

## Compliance
- **pgTAP**:
  - RLS nega lettura e scrittura a `anon`, a un altro matrimonio e a un utente `family`/`planner`;
  - dopo insert, update e delete su invitati, gruppi e tavoli, `audit_log.old_data`/`new_data` non contengono le chiavi escluse;
  - `DELETE` rifiutato su righe non eliminate logicamente e senza `guests/delete`;
  - allowlist delle funzioni e oracolo del catalogo aggiornati.
- **Test d'accettazione via PostgREST** con JWT reali: stessi dinieghi.
- **Revisione**:
  - round di sicurezza sulla migrazione e sulle server action (nessun valore nei log);
  - gitleaks e controllo delle email `@example.test`, che già girano in CI.

## Follow-up FEAT-2026-005 (PR2)

Nota di follow-up, senza modificare le decisioni sopra:
- Le preferenze alimentari le scrive ora anche la coppia, dal foglio e da "Segna presenza", sempre tramite RPC con `guests/write` (ADR-0004). Restano minime e si danno solo con Sì.
- Restano fuori da audit, "Novità" e log. Il CSV degli invitati le contiene e il menu avvisa "custodiscilo con cura" (PR1).
- L'unica eccezione alla regola sull'origine è il ripristino di Annulla (ADR-0004, D7).

## Nota datata: 2026-12-20

Superata in parte da R-18 (2026-12-20): esportazione (JSON e CSV) e importazione sono tolte dall'app, quindi non ci sono più file con nomi e preferenze alimentari da custodire, e le funzioni `import_guests`, `undo_guest_import` e `record_export` non esistono più. Restano valide le altre regole di questo ADR (RLS, permessi, audit senza dati personali, nessun valore nei log). I file già scaricati prima del rilascio restano sul dispositivo di chi li ha scaricati.

## Nota datata: 2026-12-23

Con FEAT-2026-026, uscita 3 ([ADR-0013](0013-inviti-mandati-ed-email-agli-invitati.md)), i nomi di battesimo degli invitati stanno anche nelle copie degli inviti mandati (`sent_invites` e `sent_invite_people`).
- **Nessun audit sulle due tabelle: eccezione alla decisione 1.** Chi ha mandato e quando stanno già nella riga, e la copia non si modifica. Un audit ripeterebbe nomi e testi in un registro da cui non si cancella nulla. Il cambio del segno resta nell'audit del link (`rsvp_links`), senza nomi. Prezzo: di un invio annullato resta solo quel cambio.
- **La decisione 2 vale anche qui.** "Elimina definitivamente" svuota la riga della persona in ogni copia e toglie il testo ritoccato a mano di quelle copie; senza più persone la copia sparisce.
- **Limite noto.** Un nome scritto a mano nella frase o nel messaggio salvati, al posto del segnaposto, resta nelle copie: l'app non può riconoscerlo. La Guida lo dice.
- **La decisione 3 non cambia.** `anon` e `service_role` non ricevono nulla.

## Nota datata: 2026-12-25 (fornitori, FEAT-2026-034)

Le stesse regole valgono per i fornitori: nome, persona di riferimento, telefono, email, sito e note di terzi.
- **Cancellazione subito, senza cestino.** "Elimina" cancella i contatti per sempre. "Annulla" li riporta solo per circa 10 secondi, sulla stessa pagina: non è un cestino, e dopo non c'è nulla da recuperare. Voci e pagamenti restano in Soldi, senza fornitore.
- **Nessun contatto fuori dall'app.** Telefono, email, sito e note non entrano nel registro delle modifiche, nelle Novità, nelle email a terzi né nelle statistiche. Il nome del fornitore può comparire nelle email alla coppia, come è già per Soldi.
- **Limite noto.** Un nome scritto a mano in una voce di Soldi o in un'email resta nel registro e nelle copie: l'app non può riconoscerlo. La Guida lo dice.

## Nota datata: 2026-12-23 (email agli invitati)

Con l'uscita 4 di FEAT-2026-026 ([ADR-0013](0013-inviti-mandati-ed-email-agli-invitati.md)) l'app manda gli inviti anche per email.
- **Nelle copie c'è anche l'indirizzo usato** (`sent_invite_people.address`), solo per chi ha ricevuto quell'email. "Elimina definitivamente" lo svuota insieme al nome.
- **Terza eccezione alla decisione 2: le copie fuori dall'app.** Ogni email, con nomi, indirizzo e link personale, resta nella posta inviata di Gmail oppure per 30 giorni nell'archivio di Resend, oltre che nella casella di chi la riceve. L'app non può cancellarla; la coppia può farlo a mano nella propria casella. La Guida lo dice.
- **Il limite noto vale anche per oggetto e testo dell'email:** un nome scritto a mano resta nelle copie.
- **Il conto delle 24 ore** (`private.invite_email_slots`) sopravvive alla cancellazione, ma non contiene dati di persone. I log della route hanno solo codici.

## Nota datata: 2026-12-27 (pagina del matrimonio, FEAT-2026-039)

- **Conservazione più lunga dell'accesso.** Il link personale, e quindi la lettura delle proprie risposte e preferenze, dura ora un anno dopo il matrimonio invece di 30 giorni. Non si raccoglie nessun dato nuovo degli invitati, e dopo 30 giorni non si scrive più.
- **Dati della coppia.** Testi, indirizzo, punto e foto della pagina non entrano nel registro delle modifiche né nei log. La foto tolta si cancella subito.
- **Servizi di mappe.** Ricevono solo il testo cercato dalla coppia e la zona da disegnare, dal server ([ADR-0019](0019-pagina-del-matrimonio-mappa-e-foto.md)).
