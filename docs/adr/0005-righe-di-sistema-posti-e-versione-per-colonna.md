# ADR-0005 — Righe di sistema (sposi e tavolo degli sposi), posti assegnati dal database, versione per colonna

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-12-08 | architect (proposta); sviluppatore (Gate B, 2026-12-08) | FEAT-2026-010 (`.adf/features/FEAT-2026-010/plan.md`) | — (estende ADR-0001, ADR-0002, ADR-0004) |

## Context
- **R-06** porta in Invitati:
  - la sala con la posizione dei tavoli;
  - un posto numerato per ogni persona seduta;
  - il tavolo degli sposi, che c'è sempre e non si elimina;
  - i due sposi come invitati, perché pagano anche loro.
- **Concorrenza.** Ogni UPDATE alza `version` (`core.sql:60-71`) e le modifiche dai moduli sono versionate. Uno spostamento o un cambio di posto farebbe quindi comparire il dialogo di conflitto a chi sta modificando lo stesso tavolo o la stessa persona, anche a chi ha appena spostato.
- **Molti punti scrivono `table_id`.** Lo fanno l'assegnazione rapida, le RPC di massa e il loro Annulla, la famiglia, l'importazione, il ripristino, il codice vecchio durante il deploy e la cascata della FK.
- **Deploy in parallelo.** Vercel e `migrate.yml` partono insieme e un rollback del codice lascia lo schema nuovo. Il codice vecchio non conosce gli sposi: creerebbe loro un link RSVP e le sue azioni di massa fallirebbero.
- **Vincoli.** RLS è l'unico livello di autorizzazione (ADR-0001); nessuna dipendenza né servizio nuovo; nessun dato reale nel repo pubblico.

## Decision
1. **Versione per colonna.** `private.bump_version_except(cols…)` sostituisce `bump_version` su `guests` (`seat`) e su `guest_tables` (`pos_x`, `pos_y`, `seat_witnesses`).
   - Se cambiano solo quelle colonne, `version` e `updated_*` restano invariati e l'ultimo salvataggio vince.
   - Le modifiche di nome, capienza, forma e tavolo restano versionate, con il dialogo di conflitto di oggi.
   - Le modifiche non scrivono mai le colonne escluse.
2. **Posti assegnati dal database.** Il trigger BEFORE `guests_a_seat` (DEFINER) assegna, libera e ripristina il posto su ogni scrittura, qualunque sia il percorso.
   - Prende il lock `FOR NO KEY UPDATE` sul tavolo prima di `guests_guard_refs`, quindi nessuna promozione di lock.
   - L'unicità la garantisce un indice parziale `(table_id, seat)` sulle persone vive.
   - Scambi e Annulla passano da RPC INVOKER, in più istruzioni.
   - Spostare una persona a un altro tavolo **con un posto scelto** passa sempre da `guests_set_seat`. Un UPDATE diretto `{table_id, seat}` riceve il primo posto libero.
   - Uno scambio tra tavoli diversi che coinvolge uno sposo è rifiutato con `seat_spouse`.
   - Le corse danno codici stabili (`seat_taken`), mai errori generici.
   - **Ordine dei lock.** Le RPC bloccano i tavoli in ordine di id, prima delle persone. Resta però un caso raro di ordine incrociato: un UPDATE diretto blocca persona → tavolo, mentre il taglio dei posti alla riduzione della capienza blocca tavolo → persone. Un eventuale `40P01` si gestisce con un solo nuovo tentativo nelle server action.
   - **Migrazioni:** niente `begin`/`commit` espliciti; l'atomicità viene dalla transazione implicita per file della CLI. I lock e i riempimenti stanno in un blocco `do` con `lock_timeout` locale.
3. **Righe di sistema.** Il tavolo degli sposi (`spouses`, uno per matrimonio) e gli sposi (`spouse` A/B, uno per slot) sono righe vere, con la risposta `yes` salvata, così ogni conteggio esistente li include da solo.
   - Li proteggono guardie con codici `P0001`: non si eliminano, non cambiano tavolo, la presenza non cambia, i nomi arrivano solo da Opzioni.
   - Le guardie si aggirano solo con flag di transazione accesi da funzioni del database (`r2y.spouse_admin`, `r2y.spouse_sync`), come `r2y.rsvp_restore` di ADR-0004. I flag valgono solo fuori dai ruoli `anon` e `authenticated`: un utente che li imposta con `set_config` non ottiene nulla.
   - Le colonne `spouse` e `spouses` non sono concesse agli utenti.
4. **Regole nel database anche per il codice vecchio.** Le RPC di massa e quelle dei link (`guests_bulk`, `guests_bulk_undo`, `rsvp_create_links`, `rsvp_mark_presence`, `rsvp_restore_responses`, `rsvp_cover`, `location_estimate_counts`) si rifanno con la stessa firma:
   - saltano gli sposi e li contano (`skipped_spouses`, `left_spouses`);
   - aggiungono chiavi senza toglierne.
   - Il codice nuovo sullo schema vecchio ripiega su colonne `*_LEGACY`.
5. **Creazione.**
   - I matrimoni nuovi ricevono tavolo e sposi da un trigger su `weddings`.
   - I matrimoni esistenti ricevono solo il tavolo.
   - Segnare righe esistenti come sposi è un'operazione amministrativa una tantum: funzioni `private.admin_mark_spouse(p_guest, p_slot, p_wedding)` e `admin_unmark_spouse(p_previous, p_wedding)`, con `p_wedding` obbligatorio, idempotenti e senza grant per i ruoli dell'app. Uno script fuori dalle migrazioni, senza nomi né id reali, le esegue solo con l'OK dello sviluppatore. Nessun riconoscimento automatico per nome.
6. **Sovrapposizioni controllate dall'app, non dal database.**
   - L'impronta di un tavolo dipende dai gradini del design e, se il tavolo non ha capienza, dalle persone sedute.
   - Ogni azione di posizione (server action, non il database) rilegge i tavoli vivi e rifiuta un punto occupato con `spot_taken`. Anche un Annulla verso un punto ora occupato viene rifiutato. Un ripristino con la posizione presa finisce in "Da posizionare".
   - Le corse residue tra due partner e i tavoli che crescono si segnalano, ma non si impediscono.
7. **Lettura per livelli dello schema.** Il codice nuovo legge al livello che trova (`r03`, `m1`, `m2`) e scrive una colonna nuova solo quando il livello la prevede. La Sala richiede `m2`, perché le serve il tavolo degli sposi.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Tabella separata per posizioni e posti | `version` intatta, nessun trigger nuovo | Schema e RLS doppi; `pos_*` esiste già; ogni lettura fa un join |
| Posto calcolato nell'app | Logica in TypeScript | 6+ percorsi più il codice vecchio da tenere allineati; corse senza lock |
| Sposi virtuali da `wedding_partners` | Nessuna riga di sistema | Ogni conteggio, SQL compreso, va cambiato; manca una riga per le preferenze alimentari |
| Guardie che rifiutano senza rifare le RPC | Migrazione più piccola | Il codice vecchio crea link agli sposi e le sue azioni di massa falliscono per intero |
| Riconoscere gli sposi per nome | Automatico | Doppioni o collegamenti sbagliati; logica permanente per un caso solo (respinta dallo sviluppatore) |
| Guardia delle sovrapposizioni nel database (trigger con advisory lock per matrimonio) | Nessuna corsa | Gradini e persone sedute ripetuti in SQL; un tavolo che cresce la viola comunque |

## Consequences
- **Positive:**
  - spostamenti e posti senza conflitti spuri;
  - un solo punto per le regole dei posti, valido anche per il codice vecchio;
  - conteggi, stima ed esportazione corretti senza logica nuova;
  - le regole sugli sposi reggono a rollback e finestre di deploy.
- **Negative:**
  - trigger con lock e flag di transazione da conoscere prima di toccare `guests`;
  - righe di sistema che i test e il seed devono considerare (ogni matrimonio nuovo ha 2 invitati e 1 tavolo);
  - 7 funzioni esistenti ridefinite, il cui corpo va ricopiato con cura dall'ultima versione;
  - la griglia della sala è fissata in un check e cambiarla richiede una migrazione.
- **Più difficile:**
  - aggiungere un'altra colonna "a ultimo vince" richiede di aggiungerla agli argomenti di `bump_version_except`;
  - una colonna nuova su `guests` va classificata anche rispetto alle guardie degli sposi.
- **Follow-up:**
  - nuove RPC che toccano gli invitati devono saltare gli sposi;
  - le funzioni admin possono essere rimosse con una migrazione futura, quando non servono più.

## Compliance
- pgTAP:
  - versione non alzata dalle colonne escluse e alzata dalle altre;
  - posti unici, entro la capienza, liberati e ripristinati, anche con la FK;
  - guardie degli sposi e della presenza;
  - RPC rifatte con selezioni che contengono sposi;
  - funzioni admin non eseguibili da `anon`, `authenticated` e `service_role`;
  - allowlist dell'audit.
- Accettazione HTTP concorrente: posti contesi, inserimenti paralleli, RPC contro UPDATE diretto; nessun `40P01` arriva all'utente dopo il nuovo tentativo; corse di posizione con gli invarianti (`room.concurrency`).
- Contratto `old-client` con le chiamate esatte della versione precedente.
- e2e `degraded` con i modi `sala` e `sposi` (schema vecchio): nessuna colonna nuova scritta.
- Review: ogni migrazione che tocca `guests`, `guest_tables` o `rsvp_*` va controllata contro questo ADR.
