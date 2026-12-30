# Modello dati

Il modello è costruito da migrazioni additive in `supabase/migrations/`, in ordine di data (ventitré al 2026-12-21; l'elenco aggiornato è nella cartella stessa):

| File                                            | Contenuto                                                                                                                                                                                                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `20261201100000_core.sql`                       | Identità, spazio, account, inviti, eventi di account, limitatore, stato per utente, audit, heartbeat                                                                                                                                                                                 |
| `20261201200000_decisions_timeline.sql`         | Decisioni, opzioni, scenari di data, reazioni, compiti, soppressioni dei suggerimenti, Percorso                                                                                                                                                                                      |
| `20261201300000_budget_notifications.sql`       | Budget, pagamenti, preferenze e log delle notifiche, funzioni dei job                                                                                                                                                                                                                |
| `20261202100000_guests.sql`                     | Invitati, gruppi e tavoli; area di permessi `guests` con l'azione `delete`; RPC di famiglia e di massa (FEAT-2026-003, ADR-0002)                                                                                                                                                     |
| `20261202200000_guests_import.sql`              | Importazione in blocco (`import_guests`) e annullamento del lotto (`undo_guest_import`)                                                                                                                                                                                              |
| `20261203100000_rsvp.sql`                       | Conferme di presenza con link personale: schema, regole in SQL, RPC della coppia (FEAT-2026-004, R-04, ADR-0003)                                                                                                                                                                     |
| `20261203200000_rsvp_public.sql`                | Superficie pubblica dell'RSVP: limitatore e le tre RPC pubbliche, solo per `service_role` (FEAT-2026-004, R-04, ADR-0003)                                                                                                                                                            |
| `20261204100000_rsvp_couple.sql`                | Risposte della coppia, annulla con ripristino d'origine, scadenza delle risposte, chiusura della pagina pubblica (FEAT-2026-005, R-07)                                                                                                                                               |
| `20261205100000_location_costs.sql`             | Prezzi a persona, altri costi su `decision_options`, numero per le stime, collegamento al Budget (FEAT-2026-006, R-08)                                                                                                                                                               |
| `20261206100000_location_costs_per_unit.sql`    | Tipo "A quantità" (`per_unit`) con `quantity`, `cost_items_writer` e guardia BR2 (FEAT-2026-007, R-09)                                                                                                                                                                               |
| `20261207100000_gifts.sql`                      | Lista nozze: tabelle `gift_items` e `gifts_received`, area `gifts`, guardie e audit senza dati di terzi (FEAT-2026-009, R-05)                                                                                                                                                        |
| `20261210300000_other_costs.sql`                | Costi stimati: tabella `other_costs`, guardia (limite 100, categoria eliminata, `budget/write`), RLS e audit (FEAT-2026-013, R-11)                                                                                                                                                   |
| `20261210400000_other_costs_budget_link.sql`    | `budget_items.other_cost_id` con indice unico parziale, guardia `budget_item_guard_cost` e check "una sola fonte" (FEAT-2026-013, R-11)                                                                                                                                              |
| `20261220100000_location_costs_also_party.sql`  | Chiave `alsoParty` nei costi "a persona", guardia di livello 3 (`cost_items_outdated`) e sonda `location_cost_items_level()` (FEAT-2026-017, R-17)                                                                                                                                   |
| `20261220200000_drop_export_import.sql`         | Tolte `import_guests`, `undo_guest_import` e `record_export` (FEAT-2026-018, R-18): eccezione una tantum alla regola additiva, vedi [Ambienti e rilascio](ambienti-e-rilascio.md)                                                                                                    |
| `20261220300000_drop_export_import_columns.sql` | Tolte le colonne `import_batch_id` (`guests`, `guest_groups`) e `last_export_at` (`user_wedding_state`) con i loro indici; `touch_state` senza il ramo export (FEAT-2026-019): seconda eccezione una tantum alla regola additiva, vedi [Ambienti e rilascio](ambienti-e-rilascio.md) |
| `20261221100000_email_texts_and_recovery.sql`   | Testi delle email della coppia (`email_texts`, area `email_texts`), limitatore del recupero (`private.recovery_attempts`, `public.recovery_take`): solo additiva (FEAT-2026-020, R-16, ADR-0009)                                                                                     |
| `20261222100000_service_role_reads.sql`         | Sola lettura di `service_role` sulle tabelle che il server legge direttamente (FEAT-2026-022)                                                                                                                                                                                        |
| `20261222200000_email_service.sql`              | Servizio email scelto nell'app: tabella `email_services` con password cifrata (FEAT-2026-026, uscita 1, ADR-0010)                                                                                                                                                                    |
| `20261223100000_rsvp_splits.sql`                | Gruppo diviso in più inviti ("Scegli tu"), ordine dei nomi, terzo bersaglio di link e regali (FEAT-2026-026, uscita 2, ADR-0011)                                                                                                                                                     |
| `20261223200000_invite_settings.sql`            | Scelte e testi dell'invito, segno "mandato" sul link, chiave `invitation` di `rsvp_page` (FEAT-2026-026, uscita 2)                                                                                                                                                                   |
| `20261224100000_invites_sent.sql`               | Copia degli inviti mandati in chat: `sent_invites`, `sent_invite_people` e le loro funzioni (FEAT-2026-026, uscita 3, ADR-0013)                                                                                                                                                      |
| `20261225100000_invite_emails.sql`              | Email agli invitati: cinque colonne su `sent_invites`, `private.invite_email_slots`, prenotazione, esito e conto (FEAT-2026-026, uscita 4, ADR-0013)                                                                                                                                 |
| `20261226100000_save_the_date.sql`              | Save the date: tabella `sent_save_the_dates` (una riga per invio), `private.save_the_date_card` e due funzioni pubbliche; additiva (FEAT-2026-028)                                                                                                                                   |

`database.types.ts` si rigenera con `npm run db:types` e non si modifica a mano: la CI confronta il file generato con quello committato.

Stato sugli ambienti remoti: da confermare. Non risulta che la migrazione `core` sia stata applicata a un progetto remoto; vedi [runbook](ambienti-e-rilascio.md#migrazioni).

## Schemi

- **`public`**: esposto all'API con RLS su tutte le tabelle.
- **`private`**: non esposto. Contiene `role_permissions`, `login_attempts` e le funzioni di supporto (per esempio `account_reusable`, `add_date_offset`, `resolve_reference`, `rome_today`).

## Convenzioni

- `wedding_id` su ogni tabella di dominio.
- Chiavi composte `(parent_id, wedding_id)`: un figlio non può puntare a un padre di un altro matrimonio.
- Colonne `version`, `created_*`, `updated_*`. I trigger `bump_version`, `set_audit_cols` e `guard_row` rendono immutabili `id`, `wedding_id` e `created_*`.
- Importi in `bigint`, in centesimi, con `check (>= 0)` e un tetto massimo.
- Date come `date`, mai come timestamp con fuso. Enum come `text` con `check`.
- Cancellazioni logiche con `deleted_at` dove il dato deve restare per lo storico o per "Eliminati di recente".

## Tabelle

### Identità, spazio e account

| Tabella              | Scopo                                                | Note                                                                                                                                                                                                                                                                             |
| -------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `weddings`           | Lo spazio del matrimonio                             | Rito, fascia invitati, stile, luogo, tema (`theme_id`, default `giardino`; dal FEAT-2026-029 i nomi dei temi tolti restano validi e si leggono tradotti, senza migrazione: [ADR-0014](../adr/0014-temi-tradotti-in-lettura.md)), risposte dell'onboarding, riferimento applicato |
| `wedding_partners`   | Partner A e B                                        | `slot` `A`/`B`, etichetta, nome, cognome, `email` (citext), `user_id`. B è facoltativo                                                                                                                                                                                           |
| `memberships`        | Chi appartiene a quale spazio                        | PK `(wedding_id, user_id)` e `unique(wedding_id, partner_slot)`: al massimo due partner                                                                                                                                                                                          |
| `invitations`        | L'invito del partner B                               | `method` `code` o `email`; `token_hash` solo per `email`, non leggibile; `expires_at`, `revoked_at`, `accepted_at`, `send_count`. Un solo invito in sospeso                                                                                                                      |
| `account_events`     | Eventi visibili all'altro partner                    | Solo inserimenti, `forbid_mutation`. Tipi: creazione del partner, codice temporaneo, cambio codice, cambio email, invito revocato. Mai il codice                                                                                                                                 |
| `user_wedding_state` | Ultimo accesso, accesso precedente, benvenuto chiuso | Serve alle Novità                                                                                                                                                                                                                                                                |
| `audit_log`          | Storico generale di tabelle di dominio               | Trigger `audit_row`; solo inserimenti                                                                                                                                                                                                                                            |
| `heartbeats`         | Battiti dei job e del keep-alive                     | `source`, `ran_at`, `details`                                                                                                                                                                                                                                                    |

### Accesso

| Tabella                    | Scopo                                                                                                                                                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `private.login_attempts`   | Limitatore: `key_hash bytea` (HMAC-SHA256 dell'email normalizzata oppure dell'IP, con chiave `SUPABASE_SECRET_KEY`), `failed_count`, `window_start`, `locked_until`. Vedi [Sicurezza](sicurezza.md#limitatore-di-accesso) |
| `private.role_permissions` | Mappa ruolo → area → azione. Solo `partner` in R1                                                                                                                                                                         |

Il fondatore non è una tabella: è `app_metadata.r2y_founder = true`, impostato solo dal bootstrap con la chiave segreta e non modificabile dall'utente.

### Decisioni, scenari e Percorso

| Tabella                      | Scopo                       | Note                                                                                                                                                                                                                               |
| ---------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `decisions`                  | Le domande (data, location) | Stato e opzione scelta                                                                                                                                                                                                             |
| `decision_options`           | Le opzioni candidate        | Campi leggeri in R1; `deleted_at`; dal FEAT-2026-006 prezzi a persona e `cost_items` (solo `location`, vedi sotto)                                                                                                                 |
| `date_scenarios`             | Date o periodi candidati    | `kind`, `date_from`, `date_to`, `location_option_id` (facoltativo). Chiave composta verso `decision_options(id, wedding_id)`; un trigger verifica che l'opzione appartenga a una decisione di tipo `location` e non sia cancellata |
| `decision_events`            | Storico delle decisioni     | Solo inserimenti, scritto da trigger e RPC                                                                                                                                                                                         |
| `option_reactions`           | "Preferisco" / "Dubbioso"   | Solo le proprie righe                                                                                                                                                                                                              |
| `tasks`                      | Compiti del Percorso        | `template_key`, `template_version`, offset, `due_overridden`, `needs_review`, assegnatario, promemoria, `deleted_at`. Limite di 2000 compiti per matrimonio                                                                        |
| `task_suggestion_dismissals` | Suggerimenti ignorati       | `template_key`, `kind`, `dismissed_at`                                                                                                                                                                                             |

Il riferimento della timeline non è memorizzato a parte: si calcola con `private.resolve_reference`, a partire dagli scenari, dalla decisione e da `today`. La regola è descritta in [Percorso](../functional/percorso.md#scenario-di-riferimento).

### Budget, pagamenti e notifiche

| Tabella                    | Scopo                                 | Note                                                                  |
| -------------------------- | ------------------------------------- | --------------------------------------------------------------------- |
| `budget_versions`          | Storico del totale                    | Append-only, con `forbid_mutation` e `forbid_truncate`                |
| `budget_categories`        | Categorie e assegnato                 | Con `guard_delete`: una categoria con voci non si elimina             |
| `budget_items`             | Voci: previsto, concordato, annullata | Chiave composta verso la categoria; trigger sulla categoria collegata |
| `payments`                 | Acconti, saldi, pagato                | `check >= 0`                                                          |
| `notification_preferences` | Interruttori per utente               | Solo le proprie righe                                                 |
| `notification_log`         | Un log per elemento inviato           | `batch_key`, `claimed_at`, usato per l'idempotenza                    |

### Invitati (ADR-0002)

Dati personali di terzi. Le regole sono in [Sicurezza](sicurezza.md#dati-personali-degli-invitati). Tutte le tabelle hanno `wedding_id`, `version`, colonne di audit, `deleted_at`/`deleted_by` e la chiave composta `(id, wedding_id)`.

| Tabella        | Scopo                             | Note                                                                                                                                                                                                                                                                                                                                |
| -------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `guests`       | Una riga per persona              | `first_name` 1-80 non vuoto dopo il trim, `last_name` fino a 80, `category` `adult`/`child`/`infant` (default `adult`, `check` estendibile), `side` `A`/`B`/`both`/null, `phone` con regex `^[0-9+()./ -]{6,20}$`, `email` citext, `notes` fino a 500. `group_id` e `table_id` sono FK composte con `on delete set null` (PG ≥ 15). |
| `guest_groups` | Famiglie e gruppi, solo etichetta | `name` 1-80. Nessun capofamiglia. Eliminare un gruppo non tocca i suoi membri: il puntatore resta                                                                                                                                                                                                                                   |
| `guest_tables` | Tavoli facoltativi                | `name` 1-60, `capacity` 1-50 o null, `shape` `round`/`rect` (default `round`), `pos_x`/`pos_y` null. Forma e posizione sono riservate a R-06 e non usate dalla UI                                                                                                                                                                   |

Regole di dato:

- "Senza gruppo" e "Senza tavolo" si calcolano nell'app: `id` null **oppure** elemento eliminato. Così il ripristino rimette dentro i membri senza memorizzare nulla (P2).
- Il trigger `guests_guard_refs` rifiuta l'assegnazione a un gruppo o a un tavolo eliminato (`group_deleted`, `table_deleted`). La riga di destinazione è bloccata `FOR SHARE`.
- `deleted_by` lo stampa il trigger `*_soft_delete`, come per `tasks`.
- `audit_row` esclude le colonne personali (`first_name`, `last_name`, `phone`, `email`, `notes` per `guests`; `name` per gruppi e tavoli). L'audit conserva chi, quando, l'operazione e i campi strutturali.
- Le tabelle non entrano in "Novità" (`AUDIT_TABLES`).

Permessi: area `guests` in `private.role_permissions`, solo per `partner`, con `read`, `write` e `delete` (il `check` di `action` si allarga). Famiglia e planner non hanno righe.

### RPC del modulo invitati

| Funzione                                                                    | Sicurezza          | Cosa fa                                                                                                                                                                                         |
| --------------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create_guest_family(p_name, p_side, p_rows jsonb) → {group_id, guest_ids}` | `SECURITY DEFINER` | Gruppo e persone in una transazione. Una riga errata annulla tutto con `invalid_row`                                                                                                            |
| `guests_bulk(p_ids uuid[], p_op, p_target) → {previous, changed}`           | `SECURITY INVOKER` | `assign_group`, `assign_table`, `delete`, `restore`. Vale RLS e grant di colonna. Restituisce i valori precedenti letti sotto lock, solo per le righe cambiate. Al massimo 1000 id per chiamata |
| `guests_bulk_undo(p_previous jsonb) → {restored}`                           | `SECURITY INVOKER` | Rimette i valori salvati. Salta gli id spariti, le persone eliminate nel frattempo e le assegnazioni a gruppi o tavoli eliminati. L'ultimo salvataggio vince                                    |

Nelle `SECURITY DEFINER` il matrimonio viene dall'appartenenza di chi chiama, mai da un parametro, e il permesso si controlla per primo. Gli errori sono `P0001` con codice stabile (`invalid_row`, `too_many_rows`, `payload_too_large`, `group_deleted`, `table_deleted`) e `42501` per i dinieghi. Il messaggio non contiene mai valori.

### Conferme di presenza (ADR-0003)

Risposte e link sono dati di terzi, anche sanitari (preferenze alimentari). Valgono le regole degli invitati (ADR-0002) e, per la pagina pubblica, quelle dell'[ADR-0003](../adr/0003-link-rsvp-token-derivato-accesso-pubblico.md). Le tabelle hanno `wedding_id`, `created_*`/`updated_*` e FK composte `(…, wedding_id)`.

| Tabella                  | Scopo                                         | Note                                                                                                                                                                                                                                                                                           |
| ------------------------ | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `guest_groups.rsvp_mode` | Modalità del gruppo                           | `text not null default 'together'`, `check` su `together` (insieme) e `separate` (ognuno per sé). Versionata; grant di colonna dal menu del gruppo                                                                                                                                             |
| `rsvp_links`             | Un link per gruppo o per persona              | Esattamente uno tra `group_id` e `guest_id`. `token_hash bytea` unico, 32 byte. `revoked_*`, `shared_*`, `version`. Un solo link non revocato per bersaglio (indice unico parziale). Cascata con il bersaglio. Nessun grant di lettura su `token_hash`                                         |
| `rsvp_link_people`       | Persone coperte al momento del "Condiviso il" | `(link_id, guest_id)`, cascata su entrambi. Serve a "Da rimandare". Nessun dato personale, senza audit                                                                                                                                                                                         |
| `rsvp_responses`         | Presenza, preferenze, origine, data           | Una riga per persona, con `id` uguale a quello dell'invitato. `status` `yes`/`no`; `diet` ⊆ quattro valori; `diet_note` fino a 200; `source` `guest`/`couple` (da `auth.uid()`); `answered_at`; `version`. Senza "Sì" niente preferenze. Nessuna riga = "In attesa". Nessuna scrittura diretta |
| `private.rsvp_attempts`  | Limiti del BR9                                | Stessa forma di `login_attempts`, con pulizia propria                                                                                                                                                                                                                                          |

Audit: `rsvp_links` esclude `token_hash`; `rsvp_responses` esclude `status`, `diet` e `diet_note`; `rsvp_link_people` non ha audit.

### Risposte della coppia (ADR-0004)

Le scritture della coppia passano solo da RPC `SECURITY DEFINER` con `guests/write` del matrimonio del chiamante (mai un parametro). Nessun grant di scrittura sulle tabelle. Migrazione `20261204100000_rsvp_couple.sql`, additiva: niente tolto o riscritto.

| Tabella         | Scopo                                 | Note                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rsvp_settings` | Scadenza delle risposte e avviso data | Una riga per matrimonio, creata al primo salvataggio. `responses_until date` (null = nessuna scadenza), `date_notice_dismissed_for timestamptz` (il `chosen_at` per cui è stato premuto "Ho capito"), `deadline_version integer` (gettone della sola scadenza: lo muove solo `rsvp_set_deadline`, quindi "Ho capito" non causa falsi conflitti), `version` (guard della riga). Solo `select` per `authenticated` con `guests/read`. È in audit per intero: la scadenza non è un dato personale. `row_id` nel `audit_log` è null, perché la chiave è `wedding_id` (REV-52) |

| Funzione                                                 | Sicurezza                               | Cosa fa                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `private.rsvp_deadline_closed(wedding, p_now)`           | Privata                                 | Il giorno di Roma di `p_now` è dopo `responses_until`. È l'unica regola di chiusura, usata da `rsvp_status`, `rsvp_page` e `rsvp_submit`                                                                                                                                                                                                                    |
| `rsvp_set_response(guest, status, diet, note, expected)` | `SECURITY DEFINER`, `guests/write`      | Scrive una risposta con il gettone `updated_at` letto (null = nessuna riga). Conflitto: `{ok:false, conflict:true, current}`. `status` null cancella la riga. Non controlla la scadenza (AC4). Errori: `guest_not_found`, `guest_deleted`, `invalid_response`                                                                                               |
| `rsvp_mark_presence(ids, status)`                        | `SECURITY DEFINER`, `guests/write`      | Fino a 1000 id (`too_many_items`), righe bloccate in ordine di id. Chi ha già il valore resta com'è (BR8). Id di altri matrimoni o di persone eliminate finiscono in `skipped`, senza distinguerli. Restituisce `changed` con il valore precedente e il gettone scritto, per Annulla                                                                        |
| `rsvp_restore_responses(items)`                          | `SECURITY DEFINER`, `guests/write`      | Annulla: fino a 1000 voci. Ripristina solo se il gettone attuale è ancora quello lasciato dall'azione (BR7); il resto è `left`. Accende il flag di transazione `r2y.rsvp_restore` solo attorno alle proprie scritture e lo spegne. Valida `source` in `{guest, couple}` e `answered_at <= now()` del DB; un errore di CHECK rifiuta tutto (`invalid_items`) |
| `rsvp_set_deadline(until, expected_version, p_now)`      | `SECURITY DEFINER`, `guests/write`      | `until` null la toglie. Data prima di oggi (giorno di Roma di `p_now`): `deadline_past`. Versione diversa: `deadline_changed`. Più di tre anni in avanti o data non finita: `deadline_invalid`                                                                                                                                                              |
| `rsvp_dismiss_date_notice(chosen_at)`                    | `SECURITY DEFINER`, `guests/write`      | Salva "Ho capito" solo se `chosen_at` è il `chosen_at` attuale della data; altrimenti `date_changed`                                                                                                                                                                                                                                                        |
| `rsvp_status(p_now)`                                     | `SECURITY DEFINER`, `guests/read`       | Vecchie chiavi invariate, più `responses_until`, `deadline_closed`, `deadline_version`, `wedding_date`, `date_chosen_at`, `date_notice_dismissed_for`. Il codice vecchio le ignora (P12)                                                                                                                                                                    |
| `rsvp_page(token_hash, ip, p_now)`                       | `SECURITY DEFINER`, solo `service_role` | Aggiunge solo `deadline: {on, closed} \| null`. Chiavi esatte nel test pgTAP                                                                                                                                                                                                                                                                                |
| `rsvp_submit(...)`                                       | `SECURITY DEFINER`, solo `service_role` | Dopo la risoluzione del link e prima della validazione: se le risposte sono chiuse risponde `{ok:false, closed:true, deadline, people}` e non scrive né consuma il limite (P4). Forza il flag di ripristino a `off`                                                                                                                                         |

Regola di tempo (P11): `p_now` dal server (`resolveNow()`) dove il tempo decide (`rsvp_status`, `rsvp_set_deadline`, `rsvp_page`, `rsvp_submit`). Gli istanti timbrati (`answered_at`, `chosen_at`, `updated_at`) restano `now()` del DB, e i test li fissano con fixture. `rsvp_restore_responses` confronta `answered_at` con il `now()` del DB, mai con `p_now`.

| Funzione                                                                                                                   | Sicurezza                               | Cosa fa                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `private.rsvp_expires_on(wedding)`                                                                                         | Privata                                 | Data scelta + 1 anno (era + 30 giorni fino a FEAT-2026-039), `null` se la data non è scelta                                                                                                     |
| `private.rsvp_link_people(link, now)`                                                                                      | Privata                                 | Le persone vive che il link copre ora. Vuoto se è revocato, scaduto o il bersaglio non è un destinatario. Un link funziona se l'insieme non è vuoto                                             |
| `rsvp_status(p_now)`                                                                                                       | `SECURITY DEFINER`, `guests/read`       | Stato per la lista: scadenza, link, persone "Da rimandare"                                                                                                                                      |
| `rsvp_create_links`, `rsvp_rotate_link`, `rsvp_revoke_link`, `rsvp_mark_shared`, `rsvp_unmark_shared`, `rsvp_link_matches` | `SECURITY DEFINER`, `guests/write`      | Scritture dei link. Create e rotate rifiutano dopo la scadenza. `rsvp_link_matches` confronta l'hash senza leggerlo. `rsvp_mark_shared` restituisce il valore precedente per Annulla            |
| `rsvp_gate`, `rsvp_page`, `rsvp_submit`                                                                                    | `SECURITY DEFINER`, solo `service_role` | Pagina pubblica. Insiemi di chiavi chiusi; `p_now` solo dal server. `rsvp_submit` salva una riga per persona (vince l'ultimo), ignora gli id fuori dal destinatario e rispetta i limiti del BR9 |

## Costi delle location (FEAT-2026-006)

Migrazione `supabase/migrations/20261205100000_location_costs.sql`. È **additiva**: nuove colonne, una tabella, nuove funzioni, un indice unico e `create or replace` dei trigger di `decision_options` e della guardia di `budget_items`. Non si toglie nulla: `decision_options.cost_cents` mantiene colonna, grant e valori, perché il codice vecchio lo scrive ancora. Si va solo in avanti: una correzione è una nuova migrazione. Il codice e il calcolo sono descritti in [Architettura](architettura.md#costi-delle-location-location-costs).

### Colonne di `decision_options`

| Colonna                                                        | Tipo                          | Regola                                                                                  |
| -------------------------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------- |
| `price_adult_cents`, `price_child_cents`, `price_infant_cents` | `bigint`                      | `null` oppure 0..100000000000 (1e11, check di colonna). `null` è "vuoto", 0 è un prezzo |
| `cost_items`                                                   | `jsonb not null default '[]'` | Check `decision_options_cost_items_ok`: `private.cost_items_ok(cost_items)`             |

Grant di colonna: `insert` e `update` sulle quattro colonne per `authenticated`.

`cost_items` è un array di al massimo 30 elementi con `id` distinti. Ogni elemento ha **sei** chiavi, e **sette** se è `per_unit` (FEAT-2026-007, sotto):

| Chiave             | Regola                                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`               | Testo uuid in minuscolo (8-4-4-4-12)                                                                                                       |
| `name`             | Da 1 a 80 code point, già senza spazi ai bordi (l'insieme di `String.trim` di JavaScript)                                                  |
| `kind`             | `per_person`, `one_off` oppure `per_unit`                                                                                                  |
| `amountCents`      | Intero JSON 0..1e11; per `per_unit` è il prezzo unitario                                                                                   |
| `childAmountCents` | Intero 0..1e11 solo per `per_person`; `null` per `one_off`, per `per_unit` e per "come gli adulti"                                         |
| `included`         | Booleano. `false` = extra a scelta, fuori dal totale                                                                                       |
| `quantity`         | Solo per `per_unit`: intero JSON 0..9999 (testo `^[0-9]{1,4}$`). Per gli altri tipi assente o `null`; un valore diverso è rifiutato        |
| `alsoParty`        | Solo per `per_person`, solo il valore JSON `true` (FEAT-2026-017, sotto). Assente = spento; `false`, `null`, `"true"` e `1` sono rifiutati |

Gli importi sono numeri JSON interi. `100` è accettato, `100.0` e `"100"` sono rifiutati, `1e2` è accettato e salvato come `100`. Le stesse regole stanno in `src/domain/location-costs/items.ts`. La copia pgTAP dei casi è descritta in [Sviluppo locale e test](sviluppo-locale-e-test.md#costi-delle-location-feat-2026-006).

### Costi a quantità (FEAT-2026-007)

Migrazione `supabase/migrations/20261206100000_location_costs_per_unit.sql`, **additiva**: `create or replace` di `private.cost_item_ok` (stessa firma, proprietario e grant) e di `private.options_before_write` (stesso nome), più una colonna con il suo grant di `update`. Non legge né riscrive righe. Richiede `20261205100000`.

- **Elemento `per_unit`**: sette chiavi, le sei di sopra più `quantity`; `childAmountCents` è `null`. `per_person` e `one_off` accettano anche `quantity: null`, ma il codice nuovo scrive per quei tipi sempre sei chiavi. Rifiutati: `per_unit` senza `quantity` o con `null`, `quantity` non nulla sugli altri tipi. Le regole nuove contengono le vecchie: ogni lista valida prima è valida ora.
- **`decision_options.cost_items_writer`**: `smallint not null default 1`, grant `update` per `authenticated`, nessun grant di `insert` (una riga nuova è sempre 1). `2` vuol dire "lo scrittore ha visto un costo `per_unit`". Il trigger lo riporta sempre a 1: il segnale vale per una sola scrittura. Non dà poteri oltre a `cost_items`.
- **Guardia BR2** in `options_before_write`, solo su `UPDATE`. Un elemento `per_unit` di `old.cost_items` è "tolto" se in `new.cost_items` non c'è un elemento con lo stesso `id` **e** `kind = per_unit`. Un cambio `per_unit` → `one_off` conta come tolto; l'ordine non conta; se `old` non ha `per_unit`, non c'è controllo. Se c'è un elemento tolto e `new.cost_items_writer < 2`, l'istruzione fallisce con `cost_items_outdated` (`P0001`): nessuna scrittura parziale, versione invariata.
- La guardia vale per **ogni** scrittore, anche `service_role` e SQL a mano: un seed o un helper che toglie un `per_unit` deve mandare `cost_items_writer = 2`. Un elemento di `per_person` o `one_off` con `quantity: null` è valido ma non protetto: lo scrive solo il codice nuovo, a sei chiavi.
- **Client nuovo**: manda `cost_items_writer = 2` solo se il foglio, o la riga mostrata nel conflitto, ha un `per_unit` (`unitCostsSeen` in `updateOption`). Su uno schema senza la colonna (R-08) non lo manda mai, e un `per_unit` nuovo dà `23514` con il messaggio di oggi.
- **Codice di oggi**: il lettore R-08 nasconde i `per_unit` e non salva la location (`cost_items_outdated`); i dati restano intatti. Il rollback è solo di codice. La migrazione va solo in avanti: tornare indietro richiede una migrazione nuova e nessuna riga `per_unit`.

### Trigger di `decision_options`

- **`options_before_write`**:
  - prezzi o `cost_items` non vuoti su una decisione che non è `location` → `costs_location_only`;
  - una riga eliminata che resta eliminata non cambia più i campi di business (titolo, comune, link, note, pro, contro, `cost_cents`, i tre prezzi, `cost_items`) → `option_deleted`. `status` è escluso di proposito, perché `reopen_decision` lo scrive anche sulle righe eliminate. Solo il ripristino può cambiare la riga, più la conversione sotto.
- **`options_after_write`**: `option_updated` elenca i campi con i nomi `per_person_prices` (uno dei tre prezzi cambiato) e `cost_items`. Il payload contiene solo nomi: nessun importo e nessun nome di costo, così resta sotto i 4000 byte con qualunque numero di costi.

### Conversione di `cost_cents` (BR7)

`private.convert_cost_cents()` è `SECURITY DEFINER` e non ha `EXECUTE` per i ruoli API. Per le opzioni `location`, eliminate comprese, con `cost_cents` valorizzato e `cost_items = '[]'`, scrive un costo `"Costo indicativo"` di tipo `one_off`, con `amountCents = cost_cents`, `childAmountCents = null` e `included = true`.

- Accende il flag di transazione `r2y.cost_convert` (`set_config(…, true)`): mentre è acceso, lo storico non scrive e la guardia delle eliminate lascia passare la riga.
- È idempotente e lascia `cost_cents` intatto. La versione sale apposta, così un foglio aperto riceve il conflitto.
- La migrazione la chiama come ultimo statement, dopo tutti i trigger. In produzione ci si aspetta 0 righe.
- Il test pgTAP la richiama su righe vecchie che inserisce lui stesso, con gli stessi trigger.

### `location_estimates`

Una riga per matrimonio, con `wedding_id` come chiave primaria. Il modello è quello di `rsvp_settings`.

| Colonna                                              | Regola                                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------ |
| `source`                                             | `guest_list`, `rsvp_yes` oppure `manual`                                       |
| `manual_adults`, `manual_children`, `manual_infants` | `integer` null, 0..9999. Restano quando la fonte cambia (BR5)                  |
| `version`, `created_*`, `updated_*`                  | Versione con `bump_version`, guardia `guard_row`, audit completo (solo numeri) |

RLS: lettura con `decisions/read`, insert e update con `decisions/write`, nessun `DELETE`. La tabella non contiene totali né stime. Il cambio di fonte non entra in `decision_events`.

### `location_estimate_counts()`

Funzione `public`, `SECURITY DEFINER`, `stable`, con `search_path` fissato. È eseguibile solo da `authenticated`. Lavora sul matrimonio del chiamante (`private.current_wedding_id()`):

- senza `guests/read` restituisce `null` (nell'app: "Numero non disponibile");
- altrimenti restituisce `{"guestList": {"adult", "child", "infant"}, "yes": {"adult", "child", "infant"}}`. `guestList` conta gli invitati vivi per categoria; `yes` conta quelli con risposta `yes`. Ci sono anche `spouses`, `guestListParty` e `yesParty`, e dalla migrazione `20270105100000` `no` e `noParty`, chi ha risposto `no`: l'app li toglie da `guestList` per la fonte "La lista invitati". Senza le chiavi nuove l'app conta come prima.

È un solo scan con una sola riga in uscita: nessuna riga di invitato, nessun nome, nessuna preferenza alimentare.

### `budget_items.location_option_id`

- Colonna `uuid` con chiave composta `(location_option_id, wedding_id)` verso `decision_options(id, wedding_id)`.
- Indice unico parziale `budget_items_one_per_location` sulle voci vive: al massimo una voce viva per location. Due "Aggiungi come fornitore" quasi simultanei ne danno una sola, e il secondo riceve `23505`, che l'app mostra come "È già nel Budget". Una voce eliminata libera la location.
- Grant solo di `insert`. `budget_items_guard` usa `guard_row('location_option_id')`: il collegamento non cambia più. Nessun trigger della migrazione scrive in `budget_items` (BR6).
- **`budget_item_guard_location`** (`BEFORE INSERT`, `SECURITY DEFINER`, solo con collegamento): serve `decisions/read` sul matrimonio e un'opzione viva, `chosen`, di una decisione `location` dello stesso matrimonio. La riga dell'opzione è bloccata con `FOR SHARE`, così una riapertura o un'eliminazione concorrente aspetta. Ogni rifiuto dà lo **stesso** errore `location_not_chosen`: opzione inesistente, altro matrimonio, senza `decisions/read`, non location, non scelta, eliminata.
- Il ripristino di una voce non ha controlli extra, salvo l'indice unico (`23505`).

### Codici di errore

| Codice                                     | Quando                                                                                 | Dove                         |
| ------------------------------------------ | -------------------------------------------------------------------------------------- | ---------------------------- |
| `costs_location_only`                      | Prezzi o costi su una decisione diversa da `location`                                  | `options_before_write`       |
| `option_deleted`                           | Modifica di un'opzione eliminata, salvo ripristino e conversione                       | `options_before_write`       |
| `cost_items_outdated`                      | Scrittura senza `cost_items_writer = 2` che toglie un costo `per_unit` (solo `UPDATE`) | `options_before_write`       |
| `location_not_chosen`                      | Collegamento non possibile, sempre uguale                                              | `budget_item_guard_location` |
| `23505` su `budget_items_one_per_location` | Seconda voce viva per la stessa location                                               | Indice unico parziale        |

### Chi viene solo al party (FEAT-2026-017)

Migrazione `supabase/migrations/20261220100000_location_costs_also_party.sql`, **additiva**: `create or replace` di `private.cost_item_ok` e `private.options_before_write` (stessa firma, proprietario e grant), più una funzione nuova `public.location_cost_items_level()`. Nessuna colonna, nessuna tabella, nessuna riga letta o riscritta. Richiede `20261206100000` e `20261212100000`.

- **Elemento `per_person` con `alsoParty`**: sette chiavi, le sei di sopra più `alsoParty: true`. Il codice scrive la chiave solo quando l'interruttore è acceso; spento, l'elemento ha sei chiavi come prima. `alsoParty` su `per_unit` o `one_off`, o con un valore diverso da `true`, è rifiutato. Ogni lista valida prima è valida ora.
- **Guardia di livello 3** in `options_before_write`, solo su `UPDATE`, accanto a quella BR2. Un costo acceso di `old.cost_items` è "tolto" se in `new.cost_items` non c'è un elemento con lo stesso `id` e `alsoParty = true` (l'ordine non conta). Se c'è un costo tolto e `new.cost_items_writer < 3`, l'istruzione fallisce con `cost_items_outdated` (`P0001`): nessuna scrittura parziale, versione invariata. Creare un costo acceso con writer 1 è permesso, perché un client vecchio non può crearlo.
- **`cost_items_writer = 3`**: il codice nuovo lo manda quando il foglio, o la riga mostrata nel conflitto, mostra un costo acceso. Se mostra solo un `per_unit`, manda 2; altrimenti non manda nulla. Il trigger lo riporta sempre a 1, come per il 2: il segnale vale per una sola scrittura.
- **Sonda `public.location_cost_items_level()`**: restituisce `3` su questo schema. Su uno schema più vecchio la funzione non c'è (`PGRST202` o `42883`) e l'interruttore resta nascosto. Non ha parametri e non legge righe.
- **Le regole precedenti restano**: la guardia BR2 (`per_unit`) e il controllo `cost_items_writer < 2` non cambiano. La guardia vale per ogni scrittore, anche `service_role` e SQL a mano: un seed che toglie un costo acceso deve mandare `cost_items_writer = 3`.
- **Migrazione solo in avanti**: tornare indietro da R-17 non richiede una migrazione nuova. La versione precedente del codice non conosce `alsoParty` e mostra il suo testo di `cost_items_outdated` (effetto noto, vedi il piano di rilascio in `.adf/features/FEAT-2026-017/plan.md`); i costi accesi restano nel database e il salvataggio si ferma finché il client non li conosce.

## Lista nozze (FEAT-2026-009)

Migrazione `supabase/migrations/20261207100000_gifts.sql`, **additiva**: due tabelle nuove, l'area `gifts` e le funzioni guardia. Nessuna tabella esistente viene toccata. Le regole di dato e di sicurezza sono in [Sicurezza](sicurezza.md#lista-nozze-feat-2026-009).

### `gift_items` (voci)

| Colonna                   | Regola                                                                                                            |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `kind`                    | `item` (regalo) o `fund` (quota). `check`                                                                         |
| `name`                    | 1-80 caratteri dopo il trim                                                                                       |
| `url`                     | null oppure fino a 2000 caratteri con `~* '^https?://\S+$'`: senza distinzione di maiuscole come da RFC 3986 (P9) |
| `amount_cents`            | `bigint` null, 0..1e11: prezzo per `item`, obiettivo per `fund`                                                   |
| `notes`                   | fino a 500 caratteri                                                                                              |
| `promised`, `promised_by` | `promised` default `false`; `promised_by` null oppure 1-120 caratteri                                             |

Check di tabella: `kind = 'item' or not promised` (una quota non si promette) e `promised or promised_by is null`. Colonne standard: `deleted_at`/`deleted_by`, `version`, `created_*`, `updated_*`; `unique (id, wedding_id)`.

### `gifts_received` (regali ricevuti)

| Colonna        | Regola                                                                                                    |
| -------------- | --------------------------------------------------------------------------------------------------------- |
| `item_id`      | null oppure chiave composta `(item_id, wedding_id)` verso `gift_items`: un altro matrimonio è impossibile |
| `giver`        | 1-120 caratteri dopo il trim                                                                              |
| `what`         | null oppure 1-80 caratteri                                                                                |
| `amount_cents` | `bigint` null, 1..1e11                                                                                    |
| `received_on`  | `date` obbligatoria                                                                                       |
| `thanked_on`   | `date` null, con check `thanked_on >= received_on`                                                        |
| `notes`        | fino a 500 caratteri                                                                                      |

Check di tabella: `(item_id is null) = (what is not null)`: un fuori lista ha "Cosa", un regalo dalla lista no. Colonne standard come sopra; indici su `wedding_id` e `item_id`.

### Trigger e audit

- Su entrambe: impostazione delle colonne di audit, `bump_version`, `guard_row`, soft delete (riuso di `guests_stamp_soft_delete`, il cui corpo è generico).
- `audit_row` esclude i campi personali: `name`, `url`, `notes`, `promised_by` per `gift_items`; `giver`, `what`, `notes` per `gifts_received`. Vedi [Sicurezza](sicurezza.md#lista-nozze-feat-2026-009).

### Guardie tra tabelle

Le regole che coinvolgono due righe sono in due funzioni `SECURITY DEFINER`, con `search_path` fissato. Bloccano la voce con `FOR UPDATE`, così due scritture concorrenti si mettono in fila invece di creare due ricevuti vivi.

| Codice                  | Quando                                                                           | Dove                                   |
| ----------------------- | -------------------------------------------------------------------------------- | -------------------------------------- |
| `item_deleted`          | Collegamento a una voce eliminata, nuovo o cambiato                              | `gifts_received` (insert/update)       |
| `amount_required`       | Quota senza importo su un ricevuto vivo                                          | `gifts_received`                       |
| `item_already_received` | Un secondo ricevuto vivo su un regalo (inserimento, cambio di voce o ripristino) | `gifts_received`                       |
| `kind_locked`           | Cambio di `kind` con ricevuti vivi collegati                                     | `gift_items` (`BEFORE UPDATE OF kind`) |

Tutti sono `P0001` con codice stabile nel messaggio; il messaggio non contiene valori. I check di colonna rispondono `23514`. Un ricevuto di una voce eliminata resta modificabile e ripristinabile (BR4). Il ripristino passa dalle stesse regole: un ricevuto senza importo, su una voce diventata quota, non si ripristina (`amount_required`).

Le funzioni guardia non sono eseguibili da `public`, `anon` né `authenticated` (`revoke all`).

### Area `gifts` e permessi

- `private.role_permissions`: `('partner', 'gifts', 'read')` e `('partner', 'gifts', 'write')`. Nessuna riga `delete` (D11).
- RLS: `select` con `gifts/read`, `insert` e `update` con `gifts/write`. **Nessuna** policy e **nessun** grant di `delete`, nessun grant per `anon`.
- Grant di colonna: `insert` su `wedding_id`, `kind`, `name`, `url`, `amount_cents`, `notes`, `promised`, `promised_by` per le voci; `item_id`, `giver`, `what`, `amount_cents`, `received_on`, `thanked_on`, `notes` per i ricevuti. `update` sulle stesse colonne senza `wedding_id`, più `deleted_at`.
- Scritture dirette dall'app con il JWT dell'utente, senza RPC (P1).

## Lista nozze: scelte e interruttore (FEAT-2026-016)

Migrazione `supabase/migrations/20261219100000_gift_reservations.sql`, **additiva**: due tabelle nuove, una chiave unica su `gift_items`, due guardie, funzioni nuove e tre `create or replace` (`rsvp_page`, `gift_items_guard_kind`, `undo_guest_import`) che partono dal corpo attuale. Nessun backfill: senza riga in `gift_settings` la lista è accesa per tutti (decisione del 2026-12-20: l'app non è ancora distribuita agli invitati). Le regole di privacy e di concorrenza sono in [Sicurezza](sicurezza.md#lista-nozze-sulla-pagina-pubblica-feat-2026-016) e nell'[ADR-0008](../adr/0008-lista-nozze-pagina-pubblica-scritture-col-token.md).

### `gift_settings` (interruttore)

- Una riga per matrimonio: `wedding_id` (chiave primaria), `visible` (default `true`; nessuna riga = visibile), `version`, colonne di audit (`created_at`, `created_by`, `updated_at`, `updated_by`).
- Si scrive solo con `gifts_set_visible(p_visible)`, con `gifts/write`. Audit completo, perché non contiene dati personali.

### `gift_reservations` (scelte degli invitati)

- Colonne: `id`, `wedding_id`, `item_id`, `kind` (`item` per un regalo, `fund` per una quota), `group_id` oppure `guest_id` (check: esattamente uno dei due, la stessa forma di `rsvp_links`), `created_at`, `created_by` (null quando la scelta arriva dalla pagina pubblica).
- Il tipo viaggia con il riferimento: la FK composta `(item_id, wedding_id, kind)` punta alla nuova chiave unica `gift_items (id, wedding_id, kind)`. Un altro matrimonio o un altro tipo sono impossibili.
- Nessun `cascade` sulla voce: le voci non si cancellano fisicamente. `on delete cascade` su `guest_groups` e `guests` (con `wedding_id`): "Elimina definitivamente" del gruppo o della persona cancella le sue scelte.
- Indici unici parziali: `(item_id) where kind = 'item'` (un regalo, una prenotazione), `(item_id, group_id)` e `(item_id, guest_id)` dove non nullo (una partecipazione per destinatario). Indici di supporto su `wedding_id`, `item_id`, `group_id`, `guest_id`.
- Nessuna colonna `version`: le righe non hanno storico, solo insert e delete, e una scelta non cambia la `version` della voce.
- Grant: solo `select` per `authenticated`, con RLS su `gifts/read`. Nessun grant di scrittura: le scritture passano solo dalle RPC qui sotto.
- Audit completo solo con id (`actor_id` nullo = invitato).

### Funzioni

| Funzione                                                                                                                                                      | Chi la esegue                             | Cosa fa                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public.rsvp_page` (blocco `gifts`)                                                                                                                           | `service_role`                            | Legge la lista per il destinatario del link. Chiave `gifts`: `null` se spenta (riga con `visible = false`) o senza voci vive                                                                                                                                         |
| `public.rsvp_gift_choose(p_token_hash bytea, p_ip_key bytea, p_item_id uuid, p_op text, p_kind text, p_now timestamptz default null)`                         | `service_role`                            | `p_op` `reserve` o `cancel`, esplicita e idempotente. `p_kind` è il tipo mostrato in pagina (`item` o `fund`): tipo non valido → `invalid_choice`; tipo diverso da quello attuale della voce → non scrive nulla, esito `gone`. Risposta con lo stesso blocco `gifts` |
| `private.rsvp_gifts_json`, `private.gift_limit`, `private.gift_item_taken`, `private.gift_live_choices`, `private.rsvp_link_target`, `private.rsvp_hit_gifts` | Solo le funzioni `definer`                | Regole condivise: stato `taken`, limite di 5 regali, chiavi del blocco, risoluzione del destinatario, contatore separato per link                                                                                                                                    |
| `public.gifts_set_visible(p_visible)`                                                                                                                         | `authenticated`, `gifts/write`            | Accende o spegne l'interruttore                                                                                                                                                                                                                                      |
| `public.gift_reservations_list()`                                                                                                                             | `authenticated`, `guests/read` per i nomi | `stable`, `definer`. Nomi dei destinatari e "link attivo"; senza `guests/read` non dà nomi                                                                                                                                                                           |
| `public.gift_reservation_remove(p_id)`                                                                                                                        | `authenticated`, `gifts/write`            | Toglie una prenotazione o una partecipazione. Se è già tolta: `already_removed`                                                                                                                                                                                      |
| `public.gift_reservation_restore(p_item_id, p_group_id, p_guest_id)`                                                                                          | `authenticated`, `gifts/write`            | Annulla. Non sovrascrive: se la voce è presa, `item_taken`                                                                                                                                                                                                           |

Tutte le funzioni `definer` hanno `search_path` fissato. `public.rsvp_gift_choose` è eseguibile solo da `service_role` (revoca a tutti prima, grant esplicito dopo).

### Guardie e codici

- `private.gift_items_guard_promised()`: un regalo con una prenotazione non si può segnare promesso (`item_reserved`).
- `private.gift_items_guard_kind()` (ridefinita): il cambio di tipo è bloccato anche con scelte (`kind_locked`).
- Errori delle RPC della coppia: `P0001` con codice stabile nel messaggio, senza valori: `item_deleted`, `item_taken`, `target_gone`, `already_removed`, `invalid_target`, `invalid_value`, `item_reserved`, `kind_locked`. Il negato dà `42501`.
- Errori della pagina pubblica: codici di esito (`reserved`, `cancelled`, `already_mine`, `already_free`, `joined`, `already_joined`, `left`, `taken`, `limit`, `gone`, `list_off`, `blocked`, `retry`, `invalid`), mai messaggi di Postgres.

### Concorrenza

- L'invitato prende un lock advisory di transazione sul destinatario, poi `for update` sulla voce; poi controlla voce eliminata, promesso, ricevuto vivo, prenotazione esistente e limite.
- La coppia blocca solo la voce, mai il destinatario: non c'è un ciclo di lock. Una richiesta tocca una sola voce.

## Sala, posti e sposi (FEAT-2026-010)

Decisione: [ADR-0005](../adr/0005-righe-di-sistema-posti-e-versione-per-colonna.md). Due migrazioni additive, in quest'ordine, solo in avanti. Ognuna è atomica: il file e la sua riga di storico sono una transazione implicita della CLI, senza `begin`/`commit` espliciti. Il blocco `lock table` sta in un `do` con `lock_timeout` di 5 s.

### M1 — `20261208100000_sala_posti.sql`

- **`guest_tables.shape`**: `round`, `rect` o `rect_v`.
- **`guest_tables.pos_x`, `pos_y`** (numeric, interi): o entrambi valorizzati o entrambi `null`. Un tavolo senza posizione è "Da posizionare". Il check fissa la griglia **48 × 30** (0..47, 0..29): cambiarla richiede una migrazione.
- **`guests.seat`**: intero da 1 a 999, unico per tavolo tra le persone vive (indice parziale su `table_id, seat`). Ha senso solo con un tavolo.
- **Versione per colonna.** `private.bump_version_except(cols…)` non alza `version` né `updated_*` quando cambiano solo le colonne elencate. Sostituisce `bump_version` su `guests` (`seat`) e su `guest_tables` (`pos_x`, `pos_y`). Vince l'ultimo spostamento (BR9).
- **Trigger `guests_a_seat`** (BEFORE INSERT/UPDATE OF `table_id, seat, deleted_at`, DEFINER). Assegna, libera e ripristina il posto su ogni scrittura: insert, massa, famiglia, ripristino, codice vecchio e cascata della FK. Prende il lock `FOR NO KEY UPDATE` sul tavolo prima di `guests_guard_refs`. Un posto già preso dà `23505`, che l'app mostra come `seat_taken`.
- **Trigger sulla capienza**: abbassando la capienza, i posti oltre il nuovo limite diventano `null` ("Senza posto"), senza alzare la versione.
- **RPC INVOKER**:
  - `guests_set_seat(p_guest, p_table, p_seat, p_expected)`: scambio o posto scelto, con i tavoli bloccati in ordine di id.
  - `guests_restore_seats(p_previous)`: l'Annulla di un cambio di posto.
  - Spostare una persona a un posto scelto passa da `guests_set_seat`. Un `UPDATE` diretto che cambia `table_id` e manda lo stesso numero di posto di prima viene letto come "posto non toccato": riceve il primo libero del nuovo tavolo (REV-8).
- **Riempimento (BR14)**: alle persone già sedute viene dato un posto in ordine di cognome e nome, fino alla capienza. Chi resta fuori è "Senza posto".

### M2 — `20261208200000_sposi_testimoni.sql`

- **`guest_tables.spouses`** (boolean, uno per matrimonio, senza capienza) e **`seat_witnesses`** (vero solo se c'è il Tavolo degli sposi). Non concesse agli utenti: `spouses`. `seat_witnesses` si aggiorna con `set_seat_witnesses`.
- **`guests.spouse`** (`A` o `B`, uno per slot per matrimonio, non concesso agli utenti) e **`guests.witness`** (insert e update concessi). Il check di `spouse` vuole un adulto senza gruppo e non testimone.
- **Guardie (`P0001`)**, con codici stabili:
  - `spouses_table_locked`: il Tavolo degli sposi non si elimina, e `spouses` non cambia;
  - `spouse_locked`: su uno sposo non si cambiano `deleted_at`, `table_id`, nome, `spouse`, gruppo, categoria o testimone;
  - `spouse_presence_locked`: la risposta di uno sposo non si elimina e non cambia da `yes`. Le preferenze restano modificabili.
  - I flag di transazione `r2y.spouse_admin` (tutto, senza muovere `version`) e `r2y.spouse_sync` (solo i nomi) sono locali alla transazione e valgono solo fuori da `anon` e `authenticated`.
- **Matrimoni esistenti**: `private.ensure_spouses_table(w)`, idempotente, crea il Tavolo degli sposi ("rect", senza capienza né posizione). Nessuno sposo (AC28).
- **Matrimoni nuovi**: trigger AFTER INSERT su `weddings` che crea il tavolo e i due sposi, "Partner 1" e "Partner 2" (cognome vuoto), con la risposta `yes` salvata. Lo fa con il flag `r2y.rsvp_restore`.
- **Nomi**: trigger su `wedding_partners` che copia nello sposo dello slot le parti non vuote. Un nome cancellato in Opzioni torna al nome provvisorio.
- **Posti (BR16)**: il Tavolo degli sposi ha sempre almeno 2 posti. Chi non è sposo, seduto in automatico, parte dal posto 3. Uno sposo prende il posto 1 (A) o 2 (B) se è libero, altrimenti il primo libero.
- **RPC rifatte con la stessa firma**, con chiavi solo aggiunte: `guests_bulk`, `guests_bulk_undo`, `rsvp_create_links`, `rsvp_mark_presence`, `rsvp_restore_responses`, `rsvp_cover`, `location_estimate_counts`. Saltano gli sposi e li contano (`skipped`, `skipped_spouses`, `left_spouses`, `spouses`). `guests_bulk_undo` rimette il posto se è libero.
- **`set_seat_witnesses(p_table, p_on, p_move)`** (INVOKER): accende o spegne l'interruttore dei testimoni, con `previous` per l'Annulla.
- **Funzioni admin** (una tantum, fuori dall'app, senza grant):
  - `private.admin_mark_spouse(p_guest, p_slot, p_wedding)`: idempotente. Rifiuta una persona eliminata o di un altro matrimonio, e uno slot già occupato. Restituisce `previous` con soli id e valori strutturali (mai preferenze).
  - `private.admin_unmark_spouse(p_previous, p_wedding)`: idempotente. Ripristina ciò che è ancora possibile, senza sovrascrivere i cambi successivi.

### Codici nuovi

| Codice                                                                                    | Dove         | Significato                                                                    |
| ----------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------ |
| `seat_taken`                                                                              | DB (`23505`) | Il posto è già occupato                                                        |
| `seat_out_of_range`                                                                       | DB           | Il posto non c'è più: la capienza è cambiata                                   |
| `spouse_locked`, `spouses_table_locked`, `spouse_presence_locked`                         | DB (`P0001`) | Regole degli sposi                                                             |
| `not_spouses_table`                                                                       | DB           | I testimoni si fanno sedere solo al Tavolo degli sposi                         |
| `spouse_slot_taken`, `already_spouse`, `guest_not_found`, `guest_deleted`, `invalid_slot` | DB (admin)   | Solo per l'operazione una tantum                                               |
| `spot_taken`                                                                              | solo app     | Il punto è occupato da un altro tavolo; controllo sul server, non nel database |

## Costi stimati (FEAT-2026-013)

Due migrazioni **additive**, in quest'ordine: `20261210300000_other_costs.sql` (tabella, guardia, RLS) e `20261210400000_other_costs_budget_link.sql` (collegamento a una voce del Budget). La seconda richiede la prima; la prima funziona da sola, perché il codice verifica la tabella. Nessuna tabella esistente cambia: in `budget_items` si aggiunge solo la colonna e la sua guardia. `migrate.yml` le applica al push su `main`, nell'ordine, in parallelo al deploy. Tipi e calcolo stanno in `src/domain/other-costs/`, le letture in `src/features/other-costs/`.

### `other_costs` (M1)

| Colonna                                   | Regola                                                                                                        |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `wedding_id`, `category_id`               | Chiave composta `(category_id, wedding_id)` verso `budget_categories`: la categoria è dello stesso matrimonio |
| `name`                                    | 1-80 caratteri dopo il trim                                                                                   |
| `kind`                                    | `per_person`, `one_off` o `per_unit`. `check`                                                                 |
| `amount_cents`                            | `bigint` 0-1e11 (BR1, un miliardo di euro)                                                                    |
| `child_amount_cents`                      | Solo con `per_person`; `null` vuol dire come gli adulti                                                       |
| `quantity`                                | Solo con `per_unit`, da 0 a 9999. `check` sul tipo e sul valore                                               |
| `included`                                | Default `true`. `false` = "Solo se lo vuoi"                                                                   |
| `deleted_at`, `version`, colonne di audit | Eliminazione logica; `version` cresce a ogni update                                                           |

Vincoli: `unique (id, wedding_id)` e indice parziale sulle righe vive per `(wedding_id, created_at, id)`.

- **`other_costs_guard`** (`BEFORE INSERT OR UPDATE`, `SECURITY DEFINER`, solo rifiuti). In quest'ordine: (a) senza `budget/write` dà `42501` prima di leggere la riga (il `service_role`, senza `auth.uid()`, è fidato); (b) al massimo **100 costi vivi** per matrimonio, sotto un lucchetto consultivo per matrimonio, anche al ripristino: `too_many_costs`; (c) un costo non può essere scritto in una categoria eliminata (`category_deleted`), né in inserimento né cambiando un campo, `included` compreso. Passa solo il cambio di `deleted_at`, così eliminare e ripristinare restano possibili. La categoria è letta `FOR SHARE`, per attendere l'eliminazione concorrente.
- **Trigger**: `other_costs_set_audit_cols` (insert), `other_costs_bump_version` e `other_costs_row_guard` (update, con `private.guard_row()`), `other_costs_guard`, e `other_costs_audit` su insert, update e delete. L'audit scrive il nome del costo, come `budget_items.description` (P7); gli importi non sono dati personali.
- **Eliminare una categoria non tocca i costi**: restano, e l'app li mostra in "Senza categoria".
- **Nessun trigger scrive in `budget_items`** (BR6). Una voce **Previsto** collegata vale la stima di adesso, calcolata a ogni lettura (`followedCents`): `planned_cents` resta l'ultimo importo scritto, e per una voce **Concordato** è la stima su cui ci si è accordati.

**RLS e grant** (area `budget`): `select` con `budget/read`, `insert` e `update` con `budget/write`. Nessuna policy e nessun grant di `delete`. Nessun accesso per `anon`. `insert` dà solo le colonne di business; `update` le stesse più `deleted_at`.

### `budget_items.other_cost_id` (M2)

- Colonna `uuid` con chiave composta `(other_cost_id, wedding_id)` verso `other_costs(id, wedding_id)`.
- Check `budget_items_one_link`: `num_nonnulls(location_option_id, other_cost_id) <= 1`. Una voce collegata a una location o a un costo, mai a tutti e due. Le voci esistenti passano, perché la colonna nuova è `null`.
- Indice unico parziale `budget_items_one_per_cost` sulle voci vive: al massimo una voce viva per costo. Due "Porta nel Budget" quasi simultanei ne danno una sola, e il secondo riceve `23505`, che l'app mostra come "È già nel Budget". Una voce eliminata libera il costo.
- Grant solo di `insert`. `budget_items_guard` (sostituita con `create or replace`, stesso nome) usa `guard_row('other_cost_id')`: il collegamento non cambia più.
- **`budget_item_guard_cost`** (`BEFORE INSERT`, `SECURITY DEFINER`, solo con collegamento): il costo deve essere vivo e contato (`included`), letto `FOR SHARE`, così un'eliminazione o un "Solo se lo vuoi" concorrente aspetta. Ogni rifiuto dà lo **stesso** errore `cost_not_countable`: costo inesistente, altro matrimonio, senza `budget/read`, eliminato, non contato.
- La categoria del costo non conta: un costo in una categoria eliminata può essere portato in una categoria viva. La categoria della voce segue le regole già esistenti del Budget.

### Codici di errore

| Codice                                 | Quando                                                   | Dove                     |
| -------------------------------------- | -------------------------------------------------------- | ------------------------ |
| `42501`                                | Scrittura senza `budget/write`                           | `other_costs_guard`      |
| `too_many_costs`                       | Il 101° costo vivo, anche in concorrenza o al ripristino | `other_costs_guard`      |
| `category_deleted`                     | Costo scritto in una categoria eliminata                 | `other_costs_guard`      |
| `cost_not_countable`                   | Collegamento a un costo non possibile, sempre uguale     | `budget_item_guard_cost` |
| `23505` su `budget_items_one_per_cost` | Seconda voce viva per lo stesso costo                    | Indice unico parziale    |

### Test

pgTAP in `supabase/tests/other_costs.test.sql` e `supabase/tests/other_costs_budget_link.test.sql`. Anche `qa_catalog_matrix.test.sql` e `qa_cross_wedding.test.sql` toccano la tabella.

## Operatori dei costi (FEAT-2026-015)

Migrazione **additiva** `20261212100000_operators.sql`: una tabella nuova, una colonna nullable su `decision_options`, una funzione di conteggio, un'RPC e la `create or replace` di due funzioni trigger esistenti (stessa firma, modalità di sicurezza, proprietario e `search_path`). Nessuna riga viene riscritta: ogni prezzo operatori è `null` e ogni fornitore ha zero operatori, quindi le stime restano quelle di oggi. Il codice nel dominio sta in `src/domain/other-costs/operators.ts`, le letture in `src/features/other-costs/`.

### `other_cost_operators` (tabella)

| Colonna                                   | Regola                                                                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`, `wedding_id`                        | Chiave primaria e matrimonio, `not null`                                                                                                                                 |
| `other_cost_id`                           | Obbligatorio e immutabile. Chiave composta `(other_cost_id, wedding_id)` verso `other_costs`: un operatore ha sempre un solo fornitore dello stesso matrimonio (D9, D13) |
| `role`                                    | Testo da 1 a 60 caratteri dopo il trim, `check`. Solo il ruolo, mai un nome di persona (D10)                                                                             |
| `seq`                                     | `bigint` generato come identità: ordine tipizzato, perché l'RPC crea più ruoli nella stessa transazione. Non è mai concesso né esportato                                 |
| `deleted_at`, `version`, colonne di audit | Eliminazione logica; `version` cresce a ogni update                                                                                                                      |

Indice `other_cost_operators_cost_idx` su `(wedding_id, other_cost_id, seq)` con `where deleted_at is null`.

- **`other_cost_operators_guard`** (`BEFORE INSERT OR UPDATE`, `SECURITY DEFINER`, solo rifiuti). In quest'ordine: (a) senza `budget/write` dà `42501` prima di leggere la riga (il `service_role`, senza `auth.uid()`, è fidato); (b) su un fornitore eliminato passa solo l'eliminazione di un operatore: inserimento, cambio di ruolo e ripristino danno `supplier_deleted`. Il fornitore è letto `FOR SHARE`, per attendere l'eliminazione concorrente; un fornitore mancante o di un altro matrimonio lo lascia alla chiave composta. Il ripristino di un fornitore non riscrive nessun operatore; (c) solo in **INSERT**: il limite di 99, sotto un lucchetto consultivo per matrimonio (`pg_advisory_xact_lock`), così due inserimenti a 98 non passano insieme. Il limite dà `too_many_operators`.
- **Limite (D11-D12)**: contano gli operatori non eliminati di costi non eliminati, anche "Solo se lo vuoi". Il limite non blocca mai modifica, eliminazione o ripristino di un operatore, né il ripristino di un costo, anche oltre 99. È un tetto di coerenza, non una quota di spazio (vedi [ADR-0007](../adr/0007-operatori-conteggio-fra-aree.md)).
- **Trigger**: `other_cost_operators_set_audit_cols` (insert), `other_cost_operators_bump_version` e `other_cost_operators_row_guard` (update, con `private.guard_row()`), `other_cost_operators_guard`, e `other_cost_operators_audit` su insert, update e delete. L'audit scrive il ruolo, come i nomi dei costi (P7); non entra mai nello storico delle decisioni.
- **Nessun trigger scrive in `other_costs` o in `budget_items`**: il conteggio è calcolato, mai salvato, e non ci sono cascate (D7).

**RLS e grant** (area `budget`): `select` con `budget/read`, `insert` e `update` con `budget/write`. Nessuna policy e nessun grant di `delete`. Nessun accesso per `anon`.

### `location_operator_count()`

Funzione `SECURITY DEFINER`, `stable`, con `search_path = pg_catalog, pg_temp`, senza argomenti. `execute` è concesso solo ad `authenticated`.

- Legge il matrimonio del chiamante e richiede `decisions/read`; senza il permesso restituisce `null`.
- Restituisce **un solo intero**: gli operatori non eliminati di costi vivi con `included = true`. Mai nomi, importi, ruoli o righe.
- Serve alla stima nell'area `decisions`: chi ha `decisions/read` ma non `budget/read` legge lo stesso numero di chi ha entrambe le aree (AC13). Vedi [ADR-0007](../adr/0007-operatori-conteggio-fra-aree.md).

### `create_other_cost_with_operators(p_cost jsonb, p_roles text[])`

RPC `INVOKER` atomica: crea il costo e i suoi operatori in una sola transazione, per il primo "Salva" di un costo nuovo (P5, D14). Senza ruoli resta il percorso di oggi. Ogni errore fa tornare indietro l'intera transazione.

### `decision_options.operator_price_cents`

Colonna `bigint`, nullable, `check` tra 0 e 1e11 (BR1). `null` vuol dire campo vuoto; zero è un prezzo vero. Le funzioni `options_before_write` e `options_after_write` sono ridefinite con `create or replace`, stessa firma: la colonna entra nel controllo delle modifiche della location.

### Codici di errore

| Codice               | Quando                                                              | Dove                         |
| -------------------- | ------------------------------------------------------------------- | ---------------------------- |
| `42501`              | Scrittura senza `budget/write`                                      | `other_cost_operators_guard` |
| `supplier_deleted`   | Inserimento, cambio di ruolo o ripristino su un fornitore eliminato | `other_cost_operators_guard` |
| `too_many_operators` | Il 100° operatore vivo in inserimento, anche in concorrenza         | `other_cost_operators_guard` |

### Test

pgTAP `supabase/tests/operators.test.sql` (limite, `supplier_deleted`, nessuna riscrittura al ripristino, audit) e `supabase/tests/qa_operators_security.test.sql` (matrice ruolo × operazione, `execute` revocato a `public` e `anon`, altro matrimonio, numero intero e `null`). Anche `qa_catalog_matrix.test.sql` e `qa_cross_wedding.test.sql` toccano le tabelle nuove.

## Testi delle email e recupero del codice (FEAT-2026-020)

Migrazione **additiva** `20261221100000_email_texts_and_recovery.sql`: due tabelle, una funzione pubblica per `service_role`, tre funzioni private, un'area di permesso. Nessuna colonna esistente cambia.

### `email_texts` (tabella)

Una riga per matrimonio ed email modificata. Un campo `null` vuol dire "testo predefinito": il predefinito sta nel codice (`src/domain/email-texts`), mai nel database.

| Colonna                       | Regola                                                                        |
| ----------------------------- | ----------------------------------------------------------------------------- |
| `id`, `wedding_id`            | Chiave e matrimonio. Unico `(wedding_id, kind)`                               |
| `kind`                        | `invite`, `reminder`, `digest` o `recovery`. Immutabile (`guard_row('kind')`) |
| `subject`, `greeting`, `body` | Testo o `null`. Oggetto e Saluto su una riga; Testo fino a 1000 caratteri     |
| `version`, colonne di audit   | `version` cresce a ogni update (`bump_version`)                               |

- **Permessi**: area `email_texts`, `read` e `write` solo per `partner`. RLS con `has_permission` in lettura e scrittura.
- **Grant**: `select`; `insert (wedding_id, kind, subject, greeting, body)`; `update (subject, greeting, body)`. **Nessun `DELETE`**: il ripristino svuota i campi.
- **`email_texts_0_check`** (`BEFORE INSERT OR UPDATE`, `SECURITY DEFINER`): prima controlla `has_permission(…, 'email_texts', 'write')` (`42501`), poi normalizza e valida ogni campo con le regole B10 (le stesse del TypeScript). Errore `P0001 invalid_text`, dettaglio `{campo}:{motivo}`. Vale per ogni scrittura, anche diretta. Il nome inizia con `0` perché Postgres esegue i trigger BEFORE in ordine di nome.
  - **Attenzione**: il trigger rifiuta ogni scrittura senza un partner collegato, anche quella del proprietario o di `service_role`. Una migrazione futura di proprietario su `email_texts` deve disattivarlo e riattivarlo **nella stessa transazione** (regola nel [runbook](ambienti-e-rilascio.md#migrazioni)).
- **Audit**: `email_texts_audit` registra chi, quando e quale email; mai `subject`, `greeting` o `body` (B6).
- Altri trigger: `email_texts_set_audit_cols` (insert), `email_texts_bump_version` e `email_texts_guard` (update).

### `private.recovery_attempts` (tabella)

Una riga per ogni richiesta di recupero **accettata**: `email_key`, `ip_key` (nullo se l'IP non c'è), `at`. Chiavi HMAC-SHA256 di 32 byte fatte dal server; in chiaro non c'è né l'indirizzo né l'IP. RLS attiva, nessun grant.

**Conservazione**: ogni chiamata di `recovery_take`, accettata o rifiutata, cancella per prima le righe più vecchie di 24 ore (`for update skip locked`). Quindi le righe restano fino alla chiamata successiva. Non c'è nessuna pulizia periodica.

### `public.recovery_take(p_email_key bytea, p_ip_key bytea default null) → jsonb { allowed }`

- Solo `service_role`. `SECURITY DEFINER`, `search_path = pg_catalog, pg_temp`.
- Lock consultivi di transazione: prima la chiave dell'indirizzo, poi quella della rete, sempre in questo ordine (niente deadlock). Il tempo è `clock_timestamp()`, preso dopo i lock.
- Accetta se: meno di 5 richieste per indirizzo in 15 minuti, meno di 10 in 24 ore, e (se c'è l'IP) meno di 20 per rete in 15 minuti. Finestre mobili.
- Un rifiuto **non scrive nulla**, quindi non allunga il blocco. Un'accettazione scrive una riga.
- Errore `P0001 invalid_key` se una chiave non è di 32 byte o l'indirizzo manca. Indipendente dai limitatori di login e RSVP.

## Inviti animati (FEAT-2026-026, uscita 2)

Due migrazioni **additive**, `20261223100000_rsvp_splits.sql` (M1) e `20261223200000_invite_settings.sql` (M2). Nessuna riga esistente viene riscritta: ogni link già mandato resta senza segno e apre la pagina di prima. Regole comuni: `wedding_id` in ogni tabella nuova, RLS attiva; `authenticated` ha solo `select` con `guests/read`; ogni scrittura passa da una RPC `SECURITY DEFINER` con `guests/write`; `anon` e `service_role` **non ricevono nulla di nuovo** (con `revoke` esplicito, perché in locale `service_role` riceve tutto). I privilegi si leggono dal catalogo nei pgTAP.

### Divisione dei gruppi (M1, ADR-0011)

- `guest_groups.rsvp_mode` accetta anche `custom` ("Scegli tu").
- `rsvp_splits (id, wedding_id, group_id, origin_guest_id, removed_at, removed_people, version, audit)`: un invito di un gruppo, con **identità stabile**: spostare le persone non cambia id né link. Togliere un invito scrive `removed_at` e conserva gli id di chi c'era (mai i nomi); il suo link si spegne perché nessuno lo ha più come bersaglio.
- `rsvp_split_people (guest_id PK, split_id, wedding_id)`: una persona in un solo invito, per costruzione.
- `rsvp_name_order (guest_id PK, wedding_id, position)`: solo per chi è stato spostato su o giù. `private.rsvp_people_order` è l'unica regola dell'ordine: posizione scelta, poi adulti, bambini, neonati, poi `created_at`, nome, id. `create_guest_family` dà alle righe un `created_at` crescente, così una famiglia nuova conserva l'ordine di scrittura.
- `rsvp_links.split_id` e `gift_reservations.split_id`: i due `check` diventano "esattamente uno fra gruppo, persona e invito", con indici unici parziali.
- **`private.rsvp_targets` è l'unica regola** su chi copre un link: dà a ogni persona viva **un solo** bersaglio (gruppo, persona o invito). `rsvp_cover`, `rsvp_create_links` e `rsvp_status` ne derivano; nessuno può essere coperto da due link. Con `together`, `separate` e senza gruppo le risposte sono identiche a prima (`tests/fixtures/rsvp-golden`).
- **Origine e link personale.** `origin_guest_id` dice che l'invito è nato attorno a una persona che era "a sé" e ne usa il link e i regali, così chi la raggiunge non glielo spegne. **Il link personale segue sempre la persona** (ADR-0011): l'origine conta solo finché quella persona è nell'invito e nel gruppo. Se la si sposta fuori, `origin_guest_id` torna `null` per sempre, il suo link apre solo lei (se resta a sé) o nessuno (se sta in un altro invito), l'invito rimasto indietro ha bisogno di un link nuovo e i regali restano all'invito (`private.gift_choices_to_split`). Se cambia gruppo, link e regali sono suoi.
- **Eliminazione definitiva** (trigger `guests_rsvp_delete`): se restano altre persone, link e regali passano all'invito; con l'ultima persona spariscono invito, link e regali. "Resta" = ancora in `guests` e nel gruppo, perché con un solo `DELETE` per tutto il cestino le righe di `rsvp_split_people` cadono solo alla fine dell'istruzione (SEC2-1).
- `rsvp_set_split(p_group_id, p_expected_version, p_mode, p_splits)` → `{ version, splits }`, sulla versione del gruppo, che cresce a ogni chiamata. Errori `group_changed` e `invalid_split`. Cambiare modo non cancella la divisione. `rsvp_set_name_order(p_expected, p_order)` confronta l'ordine visto e rifiuta con `order_changed`.
- Riscritte con lo stesso contratto più `split_id`: `rsvp_status` (con `splits` e `people_order`), `rsvp_create_links`, `rsvp_rotate_link`, `rsvp_link_target`, `gift_live_choices`, `rsvp_gifts_json`, `rsvp_gift_choose`, `gift_reservations_list`, `gift_reservation_restore`. Il codice vecchio sullo schema nuovo mostra un gruppo `custom` come "ognuno per sé"; link, risposte e regali funzionano.
- Audit con soli id: nessun nome.

### Scelte, testi e segno (M2)

- `invite_settings (wedding_id PK, wedding_style, wedding_palette, party_style, party_palette, ceremony_time, party_time, first_partner, version, audit)`. Nessuna riga = predefiniti, scritti **una volta** in `private.invite_settings_json` (gli stessi di `DEFAULT_STYLE` e `DEFAULT_PALETTE`). I colori sono un numero da 1 a 5 (Fioritura ne ha 4: con 5 l'app usa il primo). Un id di stile pubblicato non si toglie e non cambia significato. Audit completo: non sono dati personali.
- `invite_texts (wedding_id, event, field, value, version)`, unico per `(wedding_id, event, field)`; `field` = `phrase | subject | email | chat`; `value` `null` = testo predefinito, che sta nell'app. Le regole (normalizzazione, limiti 90, 100, 500 e 500, una riga per frase e oggetto, segnaposto noti) stanno nel trigger `invite_texts_check` e in `src/domain/invites/texts.ts`, con casi condivisi (`tests/fixtures/invite-text-cases.ts`). Errore `P0001 invalid_text`, dettaglio `{campo}:{motivo}`. Audit senza `value`.
- **Musica** (`20270104100000_invite_music.sql`): `invite_settings.wedding_music`, `party_music`, `save_the_date_music`, `text` facoltativi con un controllo sugli id di `MUSIC` (`src/domain/invites/music.ts`; i file sono `public/musica/{id}.m4a`, un test tiene insieme id, file e migrazione). `null` = nessuna musica. `rsvp_page` porta `music` in un invito solo quando c'è, quindi il codice di prima e gli inviti senza musica vedono la stessa risposta. Un id sconosciuto all'app vale "nessuna". La musica non entra nelle copie degli inviti mandati e non li rende "Da rimandare".
- `invite_settings_save(p_expected_version, p_fields)` e `invite_text_save(p_event, p_field, p_expected_version, p_value)`: versione vista, altrimenti `changed_elsewhere` (due partner insieme, nessuna sovrascrittura silenziosa).
- **Il segno "mandato".** `rsvp_links.invite_at` è **l'unica cosa che mostra un invito a un invitato**. È del link: un link nuovo o ruotato parte senza. `invite_marks timestamptz[]` ha un istante per ogni invio non annullato (al massimo 10, vincolo); `invite_at` è sempre l'ultimo (check). Un annullamento toglie solo il **proprio** segno, quindi l'invito resta aperto finché ne resta uno. L'audit tiene `invite_at` e non l'elenco (`audit_row('token_hash', 'invite_marks')`, SEC2-5).
- `rsvp_mark_shared(…, p_invite boolean default false)`: con `true` scrive anche il segno, se c'è il nome di almeno uno sposo (BR4); il codice vecchio non lo passa e non segna nulla. `rsvp_open_invite(p_link_id)` scrive solo il segno, per "Scarica il video" delle uscite seguenti. `rsvp_unmark_shared` riporta lo stato di prima e risponde con `invite_at` in vigore.
- `rsvp_status`: ogni link ha `invite_at`; con `shared_at` e senza `invite_at` è "Condiviso il {data}, senza invito".
- **`rsvp_page` + chiave `invitation`**, sempre presente: `null` se il link non ha il segno o manca il nome di entrambi gli sposi, altrimenti `{ first, people, wedding, party }`. Vedi [Sicurezza](sicurezza.md#invito-animato-sulla-pagina-pubblica-feat-2026-026).

### Inviti mandati (M3, uscita 3, ADR-0013)

Migrazione additiva `20261224100000_invites_sent.sql`. Il perché è nell'[ADR-0013](../adr/0013-inviti-mandati-ed-email-agli-invitati.md); accessi, cancellazione, audit e tetto sono in [Sicurezza](sicurezza.md#inviti-mandati-e-video-feat-2026-026-uscita-3).

- `sent_invites`: una riga per invio, con i dati disegnati e i testi con i segnaposto. `message` (modello) e `message_text` (ritoccato a mano) si escludono; entrambi nulli = testo tolto con una persona eliminata. `mark` è l'elemento di `rsvp_links.invite_marks` scritto da quell'invio e dà l'ordine; `prev_*` conserva lo stato di prima, per l'annullamento. `link_id` diventa nullo se il link sparisce.
- `sent_invite_people`: una riga per persona, nell'ordine dei nomi (`position`), con `part` (`wedding` o `party`). `guest_id` e `first_name` nulli = eliminata per sempre (trigger `guests_sent_delete`).

| Funzione                                             | Cosa fa                                                                                                          |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `invite_prepare(p_link_id)`                          | I dati di oggi da disegnare, per matrimonio e party, con un'impronta                                             |
| `invite_mark_sent(p_link_id, p_channel, p_drawn, …)` | Segno, "Condiviso" e copia insieme, o niente. `p_opened` assorbe il segno di `rsvp_open_invite` ("L'ho mandato") |
| `invite_unmark_sent(p_sent_id)`                      | Toglie quella copia e il suo segno, in qualunque ordine                                                          |
| `invite_sent_list(p_guest_ids, p_before, p_limit)`   | Gli invii di queste persone, dal più recente, a pagine (20, massimo 50)                                          |
| `invite_sent_latest()`                               | L'ultimo invio con copia di ogni persona viva, per "Da rimandare"                                                |

### Email agli invitati (M4, uscita 4, ADR-0013)

Migrazione additiva `20261225100000_invite_emails.sql`. Regole di accesso in [Sicurezza](sicurezza.md#email-agli-invitati-feat-2026-026-uscita-4).

- **Un'email è una riga di `sent_invites`** con `channel = 'email'`. Colonne nuove: `service` (`gmail | resend | smtp`), `status` (`claimed | sent | failed | uncertain`, predefinito `sent`), `reason` (codice, solo con `failed` e `uncertain`), `claimed_at`, `subject` (modello, con "Aggiornato: " davanti se è partita così). Due vincoli: gli invii in chat non hanno questi dati e sono sempre `sent`.
- **`sent_invite_people`** ha tutte le persone del link, come in chat; `address` è scritto **solo** per chi riceve quell'email (stesso evento e stesso indirizzo, maiuscole ignorate).
- **Stati.** Si nasce `claimed` e si chiude una volta. Un `claimed` di più di 2 minuti si **legge** come `uncertain` (`private.invite_email_status`, motivo `interrupted`); l'esito vero, se arriva dopo, vince. Nessun job lo tocca.
- **Segno.** L'invito si apre anche con un'email `claimed` o `uncertain`. `sent` scrive `invite_marks`, `invite_at` e "Condiviso" al posto giusto fra gli altri invii; `failed` lascia il link com'era.
- **`private.invite_email_slots`** `(send_id PK, wedding_id, service, at, key_hash)`: il conto delle 24 ore e lo sha256 della chiave monouso (`null` = chiusa). Nessuna chiave esterna verso la copia: deve sopravviverle. Nessun grant.

| Funzione                                                                                                             | Cosa fa                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invite_email_claim(p_link_id, p_event, p_guest_id, p_hash, p_texts, p_service, p_after, p_confirmed, p_cap, p_now)` | Una prenotazione alla volta per matrimonio. Risponde `claimed` (con `send_id`, `key`, `to`, `updated`, `used`, `cap`), oppure `changed`, `no_date`, `no_address`, `invalid_address`, `limit`, `busy`, `already`, `uncertain` |
| `invite_email_settle(p_send_id, p_key, p_status, p_reason)`                                                          | Scrive l'esito: solo da `claimed`, solo chi ha prenotato, solo con la chiave                                                                                                                                                 |
| `invite_email_usage(p_service, p_cap)`                                                                               | `{ used, cap, resume_at }`: il conto che troverebbe la prossima prenotazione                                                                                                                                                 |

Riscritte con lo stesso contratto: `invite_unmark_sent` rifiuta un'email (`email_not_undoable`); `invite_sent_list` aggiunge `emails`; `invite_sent_latest` aggiunge `emails`, `email_latest` (l'ultima a ogni persona, qualunque esito) ed `email_received` (l'ultima non fallita). Le chiavi nuove ci sono solo se c'è un'email: il codice dell'uscita 3 continua a leggere l'archivio della chat.

## Save the date (M5, FEAT-2026-028)

Migrazione additiva `20261226100000_save_the_date.sql`. Nessuna tabella, colonna, funzione o riga esistente cambia; la tabella non ha legami con `guests`, `rsvp_links` né `sent_invites`. Accessi, cancellazione e residui sono in [Sicurezza](sicurezza.md#save-the-date-feat-2026-028).

- **`sent_save_the_dates`**: una riga per invio, solo dati, mai un file. Colonne: `id` (uuid, nato sul telefono, chiave primaria), `wedding_id`, `channel` (`video | message`), `event` (`wedding | party`), `style`, `palette` (1-5), `couple text[]` (uno o due nomi, massimo 160 caratteri in tutto), `date` (non nulla), `town` (nullo oppure 1-80 caratteri), `phrase` (1-90), `message` (1-500), `sent_at` (predefinito `now()`), `sent_by`. Il check di `style` segue `event`: stili del matrimonio con `wedding`, del party con `party`.
- I testi sono salvati **come sono partiti**, con i segnaposto (`{sposi}`, `{data}`, `{luogo}`), e non con i valori.
- Nessun `update`: una riga non cambia mai. Un annullamento cancella una riga.

| Funzione                                                             | Cosa fa                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `private.save_the_date_card(p_card jsonb)`                           | Controlla e pulisce la cartolina: canale, versione, stile, colori, sposi, data, comune e i due testi, con `private.invite_text_clean`. Rifiuta `{nomi}`, `{vi}`, `{ora}` e un link `/rsvp/…`. Errore `invalid_card`, con nel `detail` la chiave sbagliata |
| `save_the_date_mark_sent(p_id uuid, p_card jsonb) → { id, sent_at }` | Scrive un invio. `guests/write`, matrimonio del chiamante. `on conflict (id) do nothing`: riprovare con lo stesso `id` non scrive due volte. Lock consultivo per matrimonio e tetto di 500 righe (`too_many_sent`)                                        |
| `save_the_date_unmark_sent(p_id uuid) → { removed }`                 | Cancella quella riga, solo del proprio matrimonio. `removed = false` se non c'è                                                                                                                                                                           |

- **Errori.** `forbidden` (`42501`, senza permesso o senza matrimonio), `invalid_card` (`P0001`, `detail` = la chiave), `too_many_sent` (`P0001`).
- **"Stessa cartolina" (AC9) è una regola di lettura.** L'app raggruppa le righe uguali su canale, versione, stile, colori, sposi, data, comune, frase e messaggio, e mostra il periodo ("dal 3 al 5 marzo"). Nel database non c'è nulla da aggiornare.
- **"Annulla" toglie l'ultima riga del gruppo**, cioè la più recente, e basta. Il messaggio già partito non si ritira (BR6).
- **Confronto con i dati di oggi (AC10)** è solo nell'app: per ogni versione conta l'ultimo invio, di qualunque canale, e lo confronta con data e comune. Non c'è un trigger.
- Nessun trigger di audit e nessuna riga in Novità: lo dicono i commenti della migrazione.

## Fornitori (M6, FEAT-2026-034)

Migrazione additiva `20261227100000_suppliers.sql`: una tabella, una colonna in `budget_items`, una guardia, tre funzioni. Nessuna riga o colonna esistente cambia. Senza la tabella, il codice nasconde i fornitori e Pagamenti funziona senza nomi. Accessi e residui in [Sicurezza](sicurezza.md#fornitori-feat-2026-034). Le cifre non si salvano: sono somme di `budget_items` e `payments` (`src/domain/budget/payment-groups.ts`, `src/domain/suppliers/`).

### `suppliers` (tabella)

| Colonna                     | Regola                                                                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                        | uuid, chiave primaria, fatto dal database                                                                                                         |
| `wedding_id`                | Matrimonio; `unique (id, wedding_id)`                                                                                                             |
| `request_key`               | uuid, predefinito casuale, scritto dalla pagina all'apertura del foglio; `unique (wedding_id, request_key)`. Riconosce solo i salvataggi ripetuti |
| `name`                      | 1-120 caratteri dopo il trim                                                                                                                      |
| `contact_name`              | 1-80 caratteri, facoltativo                                                                                                                       |
| `phone`                     | `^[0-9+()./ -]{6,20}$`, facoltativo                                                                                                               |
| `email`                     | Fino a 254 caratteri, stessa espressione degli invitati, facoltativo                                                                              |
| `site`                      | Fino a 2000 caratteri, `^https?://`, facoltativo                                                                                                  |
| `notes`                     | 1-1000 caratteri, facoltativo                                                                                                                     |
| `version`, colonne di audit | Come le altre tabelle; **nessun `deleted_at`**                                                                                                    |

Campi vuoti = `null`, mai stringhe vuote. Indice `(wedding_id, created_at, id)`.

- **`suppliers_guard`** (`BEFORE INSERT`, `SECURITY DEFINER`, solo rifiuti): (a) senza `budget/write` dà `42501` prima di leggere; (b) sotto un lucchetto consultivo per matrimonio, al massimo **100 fornitori**: `too_many_suppliers`.
- **Trigger**: `suppliers_set_audit_cols` (insert), `suppliers_bump_version` e `suppliers_row_guard` (update), `suppliers_audit` (insert, update, delete). L'audit esclude `name`, `contact_name`, `phone`, `email`, `site` e `notes` (argomenti di `audit_row`): il registro dice che il fornitore è cambiato, non cosa contiene.
- **RLS** (area `budget`): `select` con `budget/read`; `insert` e `update` con `budget/write`. Nessuna policy di `delete`.
- **Grant**: `revoke all` da `public`, `anon`, `authenticated`, `service_role`. Poi ad `authenticated`: `select`, e `insert` e `update` solo sulle colonne di contatto. A `service_role`: solo `select (id, wedding_id, name)`.

### `budget_items.supplier_id`

`uuid` nullo. Chiave `(supplier_id, wedding_id)` verso `suppliers`, `on delete set null (supplier_id)`, indice parziale. Non unica e cambiabile: una voce ha al massimo un fornitore, un fornitore più voci. `authenticated` ha `insert` e `update` solo su questa colonna. Un cambio di fornitore alza la versione della voce e nel registro compare solo l'identificativo.

### Funzioni

Tutte `search_path = pg_catalog, pg_temp`, eseguibili solo da `authenticated`. Ciascuna chiede `budget/write` e annulla tutto al primo errore.

| Funzione                                                          | Ritorna                            | Cosa fa                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `save_supplier(p_supplier jsonb, p_item jsonb, p_payments jsonb)` | `{supplier_id, item_id, repeated}` | `SECURITY INVOKER`. Fornitore nuovo: se `request_key` esiste, `repeated: true` senza scritture; altrimenti insert. Fornitore esistente (`id` e `version`): `supplier_gone` o `supplier_changed`. Poi la voce, i pagamenti `deposit` (anche più di uno) e al massimo un `balance` |
| `delete_supplier(p_id uuid, p_version integer)`                   | `{supplier, item_ids}`             | `SECURITY DEFINER`. Blocca la riga e la cancella davvero; la chiave esterna libera tutte le voci collegate, anche annullate. Restituisce gli id per "Annulla"                                                                                                                    |
| `restore_supplier(p_supplier jsonb, p_item_ids uuid[])`           | `{supplier_id, relinked}`          | `SECURITY INVOKER`. Reinserisce con lo stesso `request_key` e un **id nuovo**; ricollega solo le voci il cui `supplier_id` è ancora nullo                                                                                                                                        |

`p_item` ha un `mode`:

- `new`: voce nuova. Con prezzo è `agreed`. Senza prezzo è `planned`, solo da una stima completa e senza pagamenti; il database sceglie `planned_cents` (stima, o prezzo se la stima manca). Altrimenti `invalid_item`.
- `agree`: una voce `planned` o annullata diventa `agreed`, con `id` e `version`. Categoria e descrizione non cambiano.
- `link`: solo `supplier_id`, con `id` e `version`.

Con `agree` e `link`, una voce di un altro fornitore è rifiutata (`item_changed`), salvo che `from_supplier_id` indichi proprio quel fornitore (nell'azione: `fromSupplierId`): così il foglio sostituisce il fornitore.

I pagamenti sono accettati solo con `new` o `agree` (altrimenti `invalid_payments`). Se la voce ha già pagamenti vivi, i nuovi sono rifiutati (`item_has_payments`).

**Ripetizioni.** Fornitore nuovo: la `request_key` resta fino alla chiusura del foglio. Fornitore esistente: il primo salvataggio alza la versione, il secondo riceve `supplier_changed` e non scrive.

### Codici di errore

| Codice                                               | Quando                                                         | Dove                                                       |
| ---------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------- |
| `42501` / `forbidden`                                | Senza `budget/write`                                           | `save_supplier`, `delete_supplier`, `restore_supplier`     |
| `42501` / `insufficient_privilege`                   | Insert senza `budget/write`                                    | `suppliers_guard`                                          |
| `supplier_gone`                                      | Fornitore inesistente o non leggibile                          | `save_supplier`, `delete_supplier`                         |
| `supplier_changed`                                   | Versione diversa, o salvataggio ripetuto                       | `save_supplier`, `delete_supplier`                         |
| `invalid_item`, `invalid_payments`                   | Forma non valida                                               | `save_supplier`                                            |
| `item_changed`                                       | Voce cancellata, altra versione, altro stato o altro fornitore | `save_supplier` (`agree`, `link`)                          |
| `item_has_payments`                                  | Pagamenti vivi già presenti                                    | `save_supplier`                                            |
| `too_many_suppliers` (`P0001`)                       | Già 100 fornitori vivi                                         | `suppliers_guard`, `restore_supplier`                      |
| `23505` sull'indice unico della location o del costo | Voce già in Soldi per quella fonte                             | `save_supplier` (`new`): la pagina mostra "È già in Soldi" |

## Compiti che si chiudono da soli (FEAT-2026-036)

Migrazione `20261228100000_auto_done_tasks` (additiva, ADR-0018). L'app non scrive mai "fatto" su un compito: lo stato si calcola quando si legge.

- `tasks.keep_open boolean not null default false`: la coppia ha riaperto il compito, che non si chiude più da solo. Lo scrive la stessa azione che riapre; "Annulla" subito dopo "Fatto" non lo scrive.
- `private.tasks_reopened_before (task_id)`: i compiti riaperti a mano prima del rilascio, letti da `audit_log`. La riempie una volta `private.record_reopened_tasks()` durante la migrazione, solo con inserimenti: nessuna riga di `tasks` cambia.
- `private.task_facts(p_wedding uuid) → setof text`: le chiavi dei compiti il cui fatto è vero. Nessun permesso di esecuzione.
- `public.auto_done_tasks(p_wedding_id uuid default null) → setof uuid`: gli id dei compiti generati, aperti, non riaperti a mano, con il fatto vero. Con un utente vale il suo matrimonio, il parametro è ignorato e serve `tasks/read` (`42501`); senza utente (`service_role`, per il job) vale il parametro. Restituisce solo id: nessun nome, importo o data.
- I lettori (`src/features/timeline/auto-done-read.ts`) trattano questi compiti come `done`. Se la funzione non esiste ancora, l'insieme è vuoto e l'app funziona come prima. Le frasi sono in `src/domain/timeline/auto-done.ts`: una chiave senza frase resta aperta.
- **Aggiungere un compito**: una condizione in `task_facts`, una frase in `AUTO_DONE`, la riga nella Guida. Solo fatti certi: un compito chiuso troppo presto perde il suo promemoria.

## Programma della giornata (FEAT-2026-037)

Migrazione `20261229100000_programme` (additiva). Area di permesso `guests`, nessuna area nuova.

- `programme_moments`: un momento per riga. `starts_at` (senza secondi), `title` 1-80, `audience` in `all`, `wedding`, `party` (di base `wedding`: una scelta dimenticata nasconde, non rivela), `place` fino a 120, `note` fino a 300, `deleted_at`, versione e colonne di audit. La coppia scrive direttamente sotto RLS, senza `DELETE`; al massimo 40 momenti vivi (`too_many_moments`). L'audit segna quali campi cambiano, non i testi.
- `programme_settings`: una riga per matrimonio con `visible`, di base falso. **Nessuna riga = nascosto.** La scrive solo `programme_set_visible(p_visible)`.
- `rsvp_programme(p_token_hash, p_now) → {ok, programme}`: solo `service_role`. Il filtro per link, sì e tipo di invitato è in SQL (`private.rsvp_programme_json`): `programme` è `null` se è nascosto, se nessuno del link ha detto sì o se non resta nessun momento. Le chiavi sono `starts, title, place, note, for`; `for` c'è solo sui link con tutti e due i tipi di invitati.
- Ordine: prima i momenti dalle 06:00, poi quelli dopo mezzanotte.
- La stessa regola è in `src/domain/programme` per l'anteprima; una lista di casi comune prova che le due coincidono.

## Proposta dei posti (FEAT-2026-038)

Migrazione `20261230100000_seat_proposal` (additiva: due funzioni, nessuna tabella). La proposta la calcola l'app, nel browser, con `proposeSeats` (`src/domain/guests/proposal.ts`): funzione pura, stessi dati, stessa proposta. Il database scrive solo quello che la coppia accetta. Applica ADR-0005 e ADR-0006.

- `guests_accept_seats(p_items) → {seated}` (INVOKER, solo `authenticated`): tutto o niente. Blocca le persone e poi i tavoli in ordine di id, poi controlla che ogni condizione valga ancora: persona viva, senza tavolo, non sposo, non solo al party, non "no"; tavolo vivo, con capienza, non degli sposi, con posto per tutti. Un bambino solo dove c'è, o arriva, un adulto del suo gruppo che non ha detto no; un testimone solo se "Fai sedere i testimoni qui" è spento. Se una non vale: `seats_changed`, e non scrive niente. Controlla condizioni e non versioni, perché la versione cambia anche per un numero di telefono e non cambia per un posto. Il numero di posto lo dà il trigger `guests_a_seat`.
- `guests_undo_accept_seats(p_items) → {removed, kept}`: toglie dal tavolo solo chi è ancora a quello dato dall'accettazione.
- `invalid_items` (`P0001`): elenco vuoto, oltre 1000 voci, malformato o con una persona ripetuta.
- Senza le due funzioni (schema vecchio) la proposta si vede, ma accettarla risponde che non è ancora pronta e non scrive niente.

## Pagina del matrimonio (FEAT-2026-039)

Migrazione `20270106100000_wedding_page` (additiva nelle tabelle; ridefinisce alcune funzioni). Area di permesso `guests`, nessuna area nuova. Decisione: [ADR-0019](../adr/0019-pagina-del-matrimonio-mappa-e-foto.md).

- `wedding_page_parts`: una riga per parte (`cover`, `place`, `story`, `dress`): `visible` (di base falso), `body`, `note`, `lat`, `lon`, `map` (il disegno), `place_option_id` (il luogo per cui è stato confermato), `colours`, `version`, audit. La colonna calcolata `place_confirmed` dice se il luogo è ancora quello scelto.
- `wedding_page_images`: per posto (`cover`, `story`) due JPEG in `bytea` (`large` fino a 600000 byte, `small` fino a 250000), misure fino a 2000 px, `stamp` di 8 caratteri per l'indirizzo, `version`.
- `private.map_lookups`: le richieste ai servizi di mappe (quando, matrimonio, tipo), tolte dopo 2 giorni.
- Scritture solo da funzioni: `wedding_page_save` (versione vista, `changed_elsewhere`; per `place` la chiave `location`, il luogo scelto che il modulo mostrava: se non è più quello, stesso errore), `wedding_page_show` (non muove la versione; `nothing_to_show`), `wedding_page_image_save` e `_remove`. `wedding_page_image_read` per la coppia. `map_take(search|draw)`: ricerca una ogni 1,1 s per tutta l'app, 30 al giorno per matrimonio e 100 in tutto; disegni 20 al giorno per matrimonio.
- Pubbliche, solo `service_role`: `rsvp_info(token_hash, now)` (solo parti accese e compilate) e `rsvp_info_image`. Senza queste funzioni (schema vecchio) la pagina è quella senza le parti nuove.
- **Scadenze**: `private.rsvp_expires_on` è ora data + 1 anno; `private.rsvp_answers_end` è data + 30 e chiude risposte, scelte dalla lista (`rsvp_page` dà `gifts: null`) e finestra delle foto (`private.photo_window`).

## Avvisi sul telefono (FEAT-2026-039, ADR-0022)

Migrazione `20270108100000_push_alerts.sql`, additiva. `push_keys` (una per matrimonio, nessun grant), `push_devices` (un dispositivo di una persona; si toglie con l'uscita dal matrimonio; leggibili solo poche colonne dal proprietario), `private.push_answers` (la versione di ogni risposta già contata). Nessun nome salvato. Si scrive solo con le funzioni `push_*`; un codice temporaneo toglie i dispositivi.

## Matrice delle scritture

Sintesi di ciò che `authenticated` può fare direttamente con una `UPDATE` o `INSERT` e di ciò che passa da funzioni. Le protezioni sono privilegi di colonna, trigger e chiavi composte.

| Tabella                                                    | Scrittura diretta                                                                                                                                    | Solo via funzione                                                                                                                                                |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `weddings`                                                 | Campi di profilo, stile, luogo, tema, risposte                                                                                                       | `create_wedding`, `complete_onboarding`, `set_reference_scenario`, `sync_timeline`                                                                               |
| `wedding_partners`                                         | Etichetta, nome, cognome                                                                                                                             | Email: `update_partner_email`, `sync_my_email`. Inserimenti: `create_wedding`, `complete_onboarding`, `upsert_partner_b`. `user_id`: `accept_pending_invitation` |
| `memberships`, `user_wedding_state`, `account_events`      | Nessuna                                                                                                                                              | RPC (per esempio `record_seen`, `dismiss_welcome`)                                                                                                               |
| `invitations`                                              | Nessuna (lettura senza `token_hash`)                                                                                                                 | `create_invitation`, `rotate_invitation`, `revoke_invitation`                                                                                                    |
| `decisions`                                                | Domanda                                                                                                                                              | `choose_option`, `reopen_decision`, `add_decision_note`                                                                                                          |
| `decision_options`, `date_scenarios`                       | Campi di business e `deleted_at`; per `decision_options` anche prezzi a persona e `cost_items` (solo location); `cost_items_writer` solo in `UPDATE` | Stato tramite trigger                                                                                                                                            |
| `location_estimates`                                       | `source` e numeri manuali (grant di colonna), nessun `DELETE`                                                                                        | —                                                                                                                                                                |
| `decision_events`                                          | Nessuna                                                                                                                                              | Trigger e RPC                                                                                                                                                    |
| `tasks`                                                    | Inserimento di compiti dell'utente; modifica di titolo, note, categoria, scadenza, assegnatario, promemoria, stato, cancellazione logica             | `insert_template_tasks`, `acknowledge_task_review`, `sync_timeline`. Trigger su `due_overridden`, completamento e campi di modello                               |
| `option_reactions`, `notification_preferences`             | Solo le proprie righe (`user_id = auth.uid()`)                                                                                                       | —                                                                                                                                                                |
| `budget_versions`                                          | Nessuna                                                                                                                                              | Append-only                                                                                                                                                      |
| `budget_categories`, `budget_items`, `payments`            | Colonne di business e `deleted_at`; `budget_items.location_option_id` solo in `INSERT`; `budget_items.supplier_id` in `INSERT` e `UPDATE`            | `move_budget_items` per spostare le voci                                                                                                                         |
| `guests`, `guest_groups`, `guest_tables`                   | Colonne di business, `deleted_at` (eliminazione e ripristino). `DELETE` fisico solo su righe già eliminate e con `guests/delete`                     | `create_guest_family`, `guests_bulk`, `guests_bulk_undo`                                                                                                         |
| `gift_items`, `gifts_received`                             | Colonne di business e `deleted_at`, con grant di colonna; nessun `DELETE`. Solo con `gifts/write`                                                    | Guardie `gifts_received_guard` e `gift_items_guard_kind` (trigger)                                                                                               |
| `gift_settings`, `gift_reservations`                       | Nessuna (sola lettura con `gifts/read` per `gift_reservations`)                                                                                      | `gifts_set_visible`, `gift_reservation_remove`, `gift_reservation_restore`, `rsvp_gift_choose` (solo `service_role`)                                             |
| `guest_groups.rsvp_mode`                                   | Solo questa colonna, dal menu del gruppo, con versione e grant di colonna                                                                            | —                                                                                                                                                                |
| `rsvp_links`, `rsvp_link_people`, `rsvp_responses`         | Nessuna (`rsvp_links` senza `token_hash`). Cancellazione solo a cascata                                                                              | `rsvp_create_links`, `rsvp_rotate_link`, `rsvp_revoke_link`, `rsvp_mark_shared`, `rsvp_unmark_shared`, `rsvp_submit` (solo `service_role`)                       |
| `rsvp_splits`, `rsvp_split_people`, `rsvp_name_order`      | Nessuna (sola lettura con `guests/read`)                                                                                                             | `rsvp_set_split`, `rsvp_set_name_order` (`guests/write`)                                                                                                         |
| `invite_settings`, `invite_texts`                          | Nessuna (sola lettura con `guests/read`)                                                                                                             | `invite_settings_save`, `invite_text_save` (`guests/write`, versione vista)                                                                                      |
| `rsvp_links.invite_at`, `invite_marks`                     | Nessuna (lettura di colonna)                                                                                                                         | `rsvp_mark_shared(p_invite)`, `rsvp_open_invite`, `rsvp_unmark_shared`                                                                                           |
| `sent_invites`, `sent_invite_people`                       | Nessuna (sola lettura con `guests/read`)                                                                                                             | `invite_mark_sent`, `invite_unmark_sent`, `invite_email_claim`, `invite_email_settle` (`guests/write`); trigger `guests_sent_delete`                             |
| `sent_save_the_dates`                                      | Nessuna (sola lettura con `guests/read`)                                                                                                             | `save_the_date_mark_sent`, `save_the_date_unmark_sent` (`guests/write`)                                                                                          |
| `suppliers`                                                | Solo colonne di contatto, con `insert` e `update` e `budget/write`; nessun `DELETE`                                                                  | `save_supplier`, `restore_supplier` (`budget/write`); `delete_supplier` per cancellare                                                                           |
| `email_texts`                                              | `subject`, `greeting`, `body` con grant di colonna, solo con `email_texts/write`; `kind` e `wedding_id` solo in `INSERT`; nessun `DELETE`            | Trigger `email_texts_0_check` (regole dei testi)                                                                                                                 |
| `wedding_page_parts`, `wedding_page_images`                | Nessuna (lettura con `guests/read`, le immagini senza i byte)                                                                                        | `wedding_page_save`, `wedding_page_show`, `wedding_page_image_save`, `wedding_page_image_remove` (`guests/write`)                                                |
| `audit_log`, `heartbeats`, `notification_log`, `private.*` | Nessuna                                                                                                                                              | Trigger e job                                                                                                                                                    |

Le funzioni eseguibili da `authenticated` includono, tra le altre: `create_wedding`, `complete_onboarding`, `accept_pending_invitation`, `create_invitation`, `rotate_invitation`, `revoke_invitation`, `upsert_partner_b`, `update_partner_email`, `sync_my_email`, `authorize_account_op`, `choose_option`, `reopen_decision`, `set_reference_scenario`, `insert_template_tasks`, `record_seen`, `dismiss_welcome`, `last_heartbeat`, `location_estimate_counts`. Solo con la chiave segreta: `record_heartbeat`, `login_gate`, `login_record`, `auth_user_id_by_email` (solo bootstrap), `invitation_by_token`, `recovery_take` (FEAT-2026-020), e le funzioni `job_*`.

## Letture della chiave segreta (FEAT-2026-022)

Bypassare la RLS non basta: serve anche il permesso sulla tabella. Il progetto di **produzione** non dà a `service_role` lettura né scrittura sulle tabelle nuove; lo stack **locale** le dà tutte. Un permesso mancante quindi non si vede in locale: in produzione dà `42501`.

La migrazione additiva `20261222100000_service_role_reads.sql` concede solo `SELECT`:

- tabelle intere: `audit_log`, `budget_items`, `decision_events`, `decision_options`, `decisions`, `email_texts`, `heartbeats`, `memberships`, `notification_log`, `payments`, `tasks`, `wedding_partners`, `weddings`;
- `invitations`: solo `id`, `wedding_id`, `email`, mai `token_hash`.

Le scritture restano nelle funzioni `SECURITY DEFINER`. Una nuova lettura diretta richiede il suo `grant select` in una nuova migrazione: `tests/unit/service-role-grants.test.ts` confronta il codice con le migrazioni, e `tests/integration/service-role-grants.test.ts` prova i permessi nelle condizioni della produzione.

Dal FEAT-2026-034 `suppliers` ha un `grant select (id, wedding_id, name)` per `service_role`: il job legge solo il nome del fornitore, mai i contatti.

## Regole non negoziabili

- Una migrazione è **additiva**. Una modifica distruttiva richiede un piano separato e revisionato (vedi [runbook](ambienti-e-rilascio.md#migrazioni)).
- Un trigger o una funzione `SECURITY DEFINER` non deve mai essere più permissiva di quanto dichiarato nel nome e nel commento della funzione.
- Le viste SQL devono avere `security_invoker = true`, altrimenti bypassano la RLS.
- Il `DELETE` fisico è ammesso solo per le tabelle degli invitati, e solo su righe già eliminate logicamente (ADR-0002). Le tabelle `rsvp_*` non si cancellano direttamente: vanno a cascata quando la persona o il gruppo sono eliminati definitivamente. Le altre tabelle di dominio non hanno `DELETE`; l'unica eccezione precedente è `option_reactions`, con le proprie righe. Dal FEAT-2026-034 `suppliers` ha il `DELETE` fisico solo tramite `delete_supplier` (ADR-0002).

## Foto degli ospiti (FEAT-2026-035)

Migrazioni: `20261231100000_guest_photos.sql` (tabelle e regole) e `20261231200000_guest_photos_public.sql` (RPC pubbliche e di coppia). Le tabelle nuove sono otto: cinque in `public`, tre in `private`.

| Tabella           | Schema  | Cosa contiene                                                                                                                                                                                                                                                                                                                                                             |
| ----------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `photo_settings`  | public  | Interruttore, limiti, versione, identificativo del QR e della prova (solo hash).                                                                                                                                                                                                                                                                                          |
| `photo_services`  | public  | Uno per spazio: `kind` (`drive`, `b2`, `r2`), `state` (`on`, `paused`, `off`), `way` (`direct`, `relay`), tetto e uso dello spazio, codice di controllo. Le chiavi non sono qui.                                                                                                                                                                                          |
| `photo_uploaders` | public  | Un ospite per telefono: nome scelto, blocco, contatori. Niente IP in chiaro.                                                                                                                                                                                                                                                                                              |
| `photos`          | public  | Un file: `state` (`uploading`, `ready`, `hidden`, `reported`, `deleting`), riferimento allo spazio, `fingerprint`, `trial`. Unico per `(uploader_id, fingerprint)` quando lo stato non è `deleting` (BR14).                                                                                                                                                               |
| `photo_events`    | public  | Storico della coppia con tipo chiuso: `switched_on`, `switched_off`, `stopped`, `reopened`, `limits_changed`, `qr_created`, `qr_changed`, `trial_started`, `service_connected`, `service_paused`, `service_disconnected`, `photos_deleted`, `all_deleted`, `trial_deleted`, `uploader_renamed`, `uploader_blocked`, `uploader_unblocked`. Solo nomi di campo, mai valori. |
| `photo_trash`     | private | File da togliere dallo spazio, in attesa del job.                                                                                                                                                                                                                                                                                                                         |
| `photo_traffic`   | private | Byte per giorno e per tipo (relay, anteprima, originale).                                                                                                                                                                                                                                                                                                                 |
| `photo_hits`      | private | Conteggi per telefono delle richieste pubbliche.                                                                                                                                                                                                                                                                                                                          |

Regole:

- **Finestra.** `private.photo_window`: da `e - 31` a `e`, dove `e` è `private.rsvp_expires_on`. Cioè dal giorno prima del matrimonio fino a 30 giorni dopo.
- **Ordine dei servizi.** `private.photo_service_order`: Google Drive = 1, R2 = 2, Backblaze = 3. Un file va al primo che ha posto.
- **Traffico.** `private.photo_traffic_fits`: 8 GB in tutto, 5 GB per il relay di Google, 6 GB per il totale degli ospiti; 30 giorni mobili, ora di Roma.
- **Prenotazioni.** Un posto tenuto da un file in arrivo: 15 minuti senza byte, 2 ore dopo i byte, mai oltre 24 ore.
- **Permessi di tabella.** `anon` e `service_role` non hanno privilegi sulle tabelle foto. `authenticated` legge solo alcune colonne, senza hash, riferimenti agli spazi, `upload_ref`, `device_hash` e `ip_key`.
- **Scritture.** Tutte passano da RPC `SECURITY DEFINER` con controllo del permesso (`guests/write` per la coppia, nessun permesso per l'ospite che usa il proprio token).
- **Eliminazione.** Un file cancellato passa a `deleting`, poi il job lo toglie dallo spazio. Non c'è `DELETE` diretto.

### Uscita 2: galleria, segnalazioni, link personale (FEAT-2026-035)

Migrazioni: `20270101100000_guest_photos_gallery.sql` (galleria, segnalazioni, traffico) e `20270101200000_guest_photos_link.sql` (link personale e tetto di Backblaze). Additive e ripetibili. Le funzioni dell'uscita 1 usate dai caricamenti sono riscritte con la stessa firma; il link personale estende `private.photo_resolve` e `private.photo_mine`.

| Oggetto                 | Cosa cambia                                                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `photo_settings`        | `gallery` e `drive_videos` (false di default). `review_first` e `guests_until` sono già dell'uscita 1.                                                        |
| `photos`                | `hidden_why` (`couple` o `review`), `reported_at`, `reports` (0 di default), `shown_at` (la coppia l'ha rimessa: le segnalazioni non la nascondono più).      |
| `photo_uploaders`       | Unica per `(wedding_id, guest_id)`. La riga di una persona del link non ha né nome né telefono (`photo_uploaders_person_unnamed`): il nome viene da `guests`. |
| `private.photo_reports` | Una riga per foto e telefono: `phone_key` (o IP, senza nome), `ip_key`, `at`. Vive 2 giorni, poi `photo_tidy`.                                                |
| `private.photo_phones`  | Telefono e persona di un link: `device_hash`, `link_id`, `uploader`, `notice_at`. Muore con il link o con la persona.                                         |
| `photo_traffic.purpose` | Aggiunge `gallery`, `pieces`, `shown`, `watch_far`, `watch`.                                                                                                  |
| `photo_events.kind`     | Aggiunge `gallery_on`, `gallery_off`, `files_hidden`, `files_shown`.                                                                                          |

**Trigger `photos_review`.** Passando da `uploading` a `ready`, se `review_first` è acceso (anche in prova) la foto va in `hidden` con `hidden_why = 'review'`.

**Visibilità agli ospiti** (`private.photo_visible`, unica regola per lista, anteprime, video e segnalazioni): stato `ready`; uploader non bloccato; servizio collegato e non guasto (pieno va bene); e, salvo in prova, funzione e galleria accese e oggi entro l'ultimo giorno. `private.photo_last_day`: fine dei caricamenti (matrimonio + 30 giorni), o `guests_until` se più tardi, mai oltre un anno dal matrimonio.

**Funzioni**

| Funzione                                                                                            | Per               | Fa                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public.photo_gallery(token_hash, ip_key, device_hash, mine, after_at, after_id, limit ≤ 120, now)` | ospiti            | Una pagina, dal più recente: id, tipo, data, nome, `mine`, `seen` (`all`, `you`, `review`), dimensioni, durata, `play`. Mai uploader, servizio o segnalazioni. |
| `public.photo_gallery_take(id, what s/m/piece, n, now)`                                             | ospiti            | Visibile? Al massimo 8 per indirizzo nel giorno (il giorno parte alle 04:00 UTC); tetti. Conta i byte prima che escano.                                        |
| `public.photo_play(token_hash, id, now)`                                                            | ospiti            | `far` (Backblaze e, dall'uscita 3, Cloudflare; indirizzo firmato), `pieces` (Drive, pezzi da 4 MiB) o `none`. Conta il file intero come visto.                 |
| `public.photo_report(token_hash, ip_key, device_hash, id, now)`                                     | ospiti            | Segnala. Nasconde solo entro i limiti (sotto); altrimenti lascia la foto e la coppia lo sa.                                                                    |
| `public.photos_hide(ids)`, `public.photos_show(ids)`                                                | coppia, scrittura | Al massimo 5.000 id. Ripetere non è un errore. `show` imposta `shown_at`.                                                                                      |
| `public.photo_traffic_month()`                                                                      | coppia, lettura   | Byte per scopo negli ultimi 30 giorni, con `limit` 8 GB.                                                                                                       |
| `public.photo_tidy(now)`                                                                            | job               | Segnalazioni oltre 2 giorni; telefoni delle persone eliminate per sempre.                                                                                      |
| `public.photo_identify`, `public.photo_identify_guest`, `public.photo_card`                         | link personale    | Lega questo telefono a una persona con un sì; dati per la card (stato, date, quanti file).                                                                     |
| `public.photo_hit`                                                                                  | ospiti            | Conta le chiamate per operazione (`start`, `next`, `finish`, `cancel`) per telefono all'ora e al giorno, e per IP all'ora.                                     |

**Limiti di segnalazione** (in `photo_report`): oltre 5 segnalazioni in 24 ore dallo stesso telefono, oltre 20 dallo stesso IP, o 30 foto già in attesa per il matrimonio: la foto resta visibile e la coppia riceve l'avviso. Una foto che la coppia ha mostrato non si nasconde più.

**Link personale** (`/foto/{token}`, stessa pagina del QR): funziona solo se la funzione è accesa, il link è valido (`rsvp_resolve`) e una delle sue persone ha detto sì. Oltre il trentesimo giorno resta solo il QR. Il tetto di 200 MB e 300 file vale per la persona, su ogni telefono.

**Tetti di traffico** (`private.photo_traffic_fits`, 30 giorni mobili, giorno di Roma; firma invariata):

| Scopo                                                                             | Tetto                                                     | Se superato                                        |
| --------------------------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------- |
| Tutto ciò che passa dalle nostre funzioni (esclusi `watch`, `shown`, `watch_far`) | 8 GB                                                      | I file non passano da noi                          |
| `relay` (Google Drive in relay)                                                   | 5 GB                                                      | Il relay si ferma                                  |
| Ospiti (`relay`, `guest`, `gallery`, `pieces`)                                    | 6 GB                                                      | Gli ospiti non caricano più da noi                 |
| `gallery` (foto della galleria)                                                   | 1,2 GB per giorno                                         | Quadrato grigio "Per ora non si vede"              |
| `pieces` (video di Drive a pezzi, file fino a 150 MB)                             | 2,5 GB; nessun pezzo se Drive è in relay                  | Immagine ferma                                     |
| `gallery` + `pieces` insieme                                                      | 4,5 GB; 2 GB se Drive è in relay                          | Galleria in pausa per le foto                      |
| `watch` (video di Drive a pezzi, `photo_play_how`)                                | 40 GB, 20 GB al giorno                                    | Immagine ferma                                     |
| `shown` (anteprime dalla lista, stima dal CDN)                                    | 30 GB, 15 GB al giorno                                    | Galleria in pausa: "Per ora le foto non si vedono" |
| `watch_far` (video di Backblaze)                                                  | `max(stored, min(2 × stored, 1 GB))`, due terzi al giorno | Immagine ferma                                     |

`stored` sono i byte dei file di Backblaze (`kind = 'b2'`, dall'uscita 3; prima erano tutti i file non Drive) in stato `ready`, `hidden` o `reported`. Con poco spazio usato si può guardare fino a 2 volte; da 1 GB in su, una volta sola. I video di Backblaze non contano nei tetti dell'app. I video di Cloudflare non hanno tetto (vedi [Uscita 3](#uscita-3-cloudflare-r2-feat-2026-035)).

### Uscita 3: Cloudflare R2 (FEAT-2026-035)

Migrazione: `20270102100000_guest_photos_cloudflare.sql`. Additiva e ripetibile: nessuna tabella e nessuna colonna nuova. Tre funzioni sono riscritte con la stessa firma. Il codice vecchio lavora sullo schema nuovo; il codice nuovo sullo schema vecchio conserva solo il tetto vecchio.

| Oggetto                       | Cosa cambia                                                                                                                                                                  |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `private.photo_far_ceiling()` | Conta solo i file di Backblaze (`kind = 'b2'`), non più "tutto ciò che non è Drive". Con Cloudflare pieno il tetto dei video di Backblaze resta quello giusto (scelta R3-3). |
| `private.photo_play_how(…)`   | Il servizio `r2` dà `far` senza tetto mensile. Per Backblaze resta il tetto di `watch_far`.                                                                                  |
| `public.photo_play(…)`        | Per `r2` non aggiunge nulla a `watch_far`. Restano i limiti per telefono e per indirizzo.                                                                                    |

- Lo schema dell'uscita 1 conosceva già `r2`: ordine Drive = 1, R2 = 2, Backblaze = 3 (`private.photo_service_order`), spazio di `photo_room` a 10 GB meno 0,5.
- I file di Cloudflare si leggono dal browser con un indirizzo firmato di un'ora; nessun byte passa dalle funzioni. Il database non conserva né indirizzi né chiavi.
- Test pgTAP: `supabase/tests/guest_photos_cloudflare.test.sql` (ordine con tre servizi, uno pieno, uno fallito, uno in pausa; tetto di Backblaze con Cloudflare pieno; video di Cloudflare oltre il tetto; file delle uscite 1 e 2 invariati).

**Cache condivisa.** Indirizzi `ps` (griglia) e `pm` (grande) per `GET /foto/dati/g/{ticket}.jpg`, più `pv` (video, pezzi via `dati/v/{ticket}/{n}`): scadono alle 04:00 UTC del giorno dopo, più 2 ore (`SHARED_TURN`, `SHARED_GRACE` in `src/features/photos/tickets.ts`). Gli altri indirizzi privati durano 12 ore (`s`, `m`, `gs`, `gm`, `o`), 24 ore (`u`). Solo `g` e `v` hanno `s-maxage`, pari ai secondi che restano. Il resto è `private` o `no-store`.

**Pezzi e anteprime.** Pezzo di 4 MiB (`PIECE_MAX_BYTES`), tre in parallelo, fino a 150 MB (`VIDEO_PIECES_MAX_BYTES`). Anteprime: 400 px e 1600 px, massimo 600 KB (`contract.ts`).

**Scope e privilegi.** Le funzioni nuove sono del `private` revocate da tutti, più una concessione esplicita per ciascuna pubblica. Ogni decisione prende il lock `photos:<matrimonio>`.

## Storico delle modifiche

| Data       | Feature       | Modifica                                                                                                                                                                                                                                                                                                                                                      |
| ---------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-24 | FEAT-2026-001 | Prima stesura (F4, T18)                                                                                                                                                                                                                                                                                                                                       |
| 2026-11-25 | FEAT-2026-003 | Tabelle `guests`, `guest_groups`, `guest_tables`; permesso `guests` con `delete`; RPC di famiglia, di massa e di importazione                                                                                                                                                                                                                                 |
| 2026-11-28 | FEAT-2026-004 | Tabelle `rsvp_links`, `rsvp_link_people`, `rsvp_responses`, `rsvp_mode` su `guest_groups`; RPC dei link e pubbliche; `undo_guest_import` salta chi ha risposto o un link                                                                                                                                                                                      |
| 2026-11-28 | FEAT-2026-005 | PR2: tabella `rsvp_settings`; RPC della coppia (risposta, Segna presenza, Annulla, scadenza, avviso data); `rsvp_status`, `rsvp_page`, `rsvp_submit` con le nuove chiavi; flag di ripristino (ADR-0004)                                                                                                                                                       |
| 2026-11-29 | FEAT-2026-006 | Migrazione `20261205100000_location_costs`: prezzi a persona e `cost_items` su `decision_options` (check), `location_estimates`, `location_estimate_counts()`, `budget_items.location_option_id` con indice unico parziale e guardia, `convert_cost_cents()` con flag `r2y.cost_convert` (T12)                                                                |
| 2026-11-29 | FEAT-2026-007 | Migrazione `20261206100000_location_costs_per_unit`: tipo `per_unit` con `quantity` (sette chiavi), `decision_options.cost_items_writer`, guardia BR2 in `options_before_write` e errore `cost_items_outdated`                                                                                                                                                |
| 2026-12-08 | FEAT-2026-009 | Migrazione `20261207100000_gifts`: tabelle `gift_items` e `gifts_received`, check, guardie `P0001` con codici stabili, area `gifts` (read, write), nessun `DELETE` (T12)                                                                                                                                                                                      |
| 2026-12-19 | FEAT-2026-016 | Migrazione `20261219100000_gift_reservations`: tabelle `gift_settings` e `gift_reservations`, chiave unica `gift_items (id, wedding_id, kind)`, guardie `item_reserved` e `kind_locked` estesa, RPC di lista e scelte; `rsvp_page`, `gift_items_guard_kind`, `undo_guest_import` ridefinite; ADR-0008                                                         |
| 2026-12-09 | FEAT-2026-010 | Migrazioni `20261208100000_sala_posti` (forme, posizioni sulla griglia 48 × 30, `guests.seat`, versione per colonna, trigger `guests_a_seat`, `guests_set_seat`) e `20261208200000_sposi_testimoni` (sposi, testimoni, guardie, RPC rifatte, funzioni admin); ADR-0005                                                                                        |
| 2026-12-10 | FEAT-2026-013 | Migrazioni `20261210300000_other_costs` (tabella `other_costs`, guardia con limite 100 e categoria eliminata, RLS in area `budget`) e `20261210400000_other_costs_budget_link` (`budget_items.other_cost_id`, indice unico parziale, guardia `budget_item_guard_cost`); additive, nessun `DELETE`                                                             |
| 2026-12-12 | FEAT-2026-015 | Migrazione `20261212100000_operators` (tabella `other_cost_operators` in area `budget`, guardia con `supplier_deleted` e limite 99, `location_operator_count()`, RPC `create_other_cost_with_operators`, colonna `decision_options.operator_price_cents`); additiva, nessun `DELETE`; ADR-0007                                                                |
| 2026-12-20 | FEAT-2026-017 | Migrazione `20261220100000_location_costs_also_party`: chiave `alsoParty` nei costi "a persona", guardia di livello 3 (`cost_items_outdated`), `cost_items_writer = 3`, funzione `location_cost_items_level()`; additiva                                                                                                                                      |
| 2026-12-20 | FEAT-2026-018 | Migrazione `20261220200000_drop_export_import`: tolte `import_guests`, `undo_guest_import` e `record_export` (eccezione una tantum alla regola additiva); colonne `guests.import_batch_id` e `user_wedding_state.last_export_at` restano, non più scritte; `touch_state` non riceve più l'export                                                              |
| 2026-12-20 | FEAT-2026-019 | Migrazione `20261220300000_drop_export_import_columns`: tolte le colonne `guests.import_batch_id`, `guest_groups.import_batch_id` e `user_wedding_state.last_export_at` con i loro 2 indici parziali (seconda eccezione una tantum alla regola additiva); `touch_state` senza il ramo `export`; trigger `guests_guard` e `guest_groups_guard` senza argomenti |
| 2026-12-21 | FEAT-2026-020 | Migrazione `20261221100000_email_texts_and_recovery`: tabella `email_texts` con trigger `email_texts_0_check` (permessi, regole dei testi), tabella privata `recovery_attempts` e funzione `recovery_take` (solo `service_role`, 24 ore mobili); additiva                                                                                                     |
| 2026-12-22 | FEAT-2026-022 | Migrazione `20261222100000_service_role_reads`: sola lettura di `service_role` su 14 tabelle, `invitations` senza `token_hash`                                                                                                                                                                                                                                |
| 2026-12-23 | FEAT-2026-026 | Uscita 4: migrazione `20261225100000_invite_emails` (email in `sent_invites`, `private.invite_email_slots`, `invite_email_claim`, `_settle`, `_usage`); additiva; ADR-0013                                                                                                                                                                                    |
| 2026-12-23 | FEAT-2026-026 | Uscita 3: migrazione `20261224100000_invites_sent` (`sent_invites`, `sent_invite_people`, cinque funzioni pubbliche, trigger `guests_sent_delete`); additiva; ADR-0013                                                                                                                                                                                        |
| 2026-12-23 | FEAT-2026-026 | Uscita 2: migrazioni `20261223100000_rsvp_splits` (inviti di un gruppo, ordine dei nomi, `rsvp_targets`, link personale che segue la persona) e `20261223200000_invite_settings` (scelte, testi, segno `invite_at`, chiave `invitation`); additive; ADR-0011. Aggiunta in tabella anche `20261222200000_email_service` dell'uscita 1                          |
| 2026-12-24 | FEAT-2026-029 | Nessuna migrazione: `weddings.theme_id` resta com'è; i nomi dei temi tolti restano validi e si leggono tradotti (ADR-0014)                                                                                                                                                                                                                                    |
| 2026-12-24 | FEAT-2026-028 | Migrazione `20261226100000_save_the_date`: tabella `sent_save_the_dates` (una riga per invio, nessun `update`), `private.save_the_date_card`, `save_the_date_mark_sent`, `save_the_date_unmark_sent`; additiva                                                                                                                                                |
| 2026-12-26 | FEAT-2026-035 | Otto tabelle foto (cinque in `public`, tre in `private`), finestra, ordine dei servizi, tetti di traffico e prenotazioni (release 1)                                                                                                                                                                                                                          |
| 2026-12-26 | FEAT-2026-035 | Uscita 2: colonne e due tabelle private, galleria, segnalazioni, link personale, tetti di traffico e cache condivisa (migrazioni `20270101100000` e `20270101200000`)                                                                                                                                                                                         |
| 2026-12-26 | FEAT-2026-035 | Uscita 3: migrazione `20270102100000_guest_photos_cloudflare.sql`, tre funzioni riscritte (tetto di Backblaze solo sui suoi file, video di Cloudflare senza tetto); nessuna tabella nuova                                                                                                                                                                     |
| 2026-12-25 | FEAT-2026-034 | Migrazione `20261227100000_suppliers`: tabella `suppliers` (contatti, nessun `deleted_at`, `DELETE` solo via `delete_supplier`), `budget_items.supplier_id`, guardia con limite 100, `save_supplier`, `delete_supplier`, `restore_supplier`; additiva; ADR-0002                                                                                               |
| 2026-12-25 | FEAT-2026-036 | Migrazione `20261228100000_auto_done_tasks`: `tasks.keep_open`, `private.tasks_reopened_before`, `private.task_facts`, `auto_done_tasks`; additiva; ADR-0018                                                                                                                                                                                                  |
| 2026-12-25 | FEAT-2026-037 | Migrazione `20261229100000_programme`: `programme_moments`, `programme_settings`, `programme_set_visible`, `rsvp_programme`; additiva                                                                                                                                                                                                                         |
| 2026-12-25 | FEAT-2026-038 | Migrazione `20261230100000_seat_proposal`: `guests_accept_seats`, `guests_undo_accept_seats`; additiva, nessuna tabella                                                                                                                                                                                                                                       |
| 2026-12-26 | FEAT-2026-039 | Migrazione `20270104100000_invite_music`: tre colonne facoltative su `invite_settings` (`wedding_music`, `party_music`, `save_the_date_music`), `invite_settings_save` e `private.invite_settings_json` con le stesse chiavi, chiave `music` in ogni invito di `rsvp_page` solo se scelta; additiva, nessuna riga toccata                                     |
| 2026-12-26 | FEAT-2026-039 | Migrazione `20270103100000_invite_palettes`: i controlli sui colori degli inviti accettano 1-5 invece di 1-4 (`invite_settings`, `sent_invites`, `sent_save_the_dates`, `invite_settings_save`, `save_the_date_card`); additiva, nessuna riga toccata                                                                                                         |
| 2026-12-26 | FEAT-2026-031 | Migrazione `20270105100000_estimate_counts_no`: `location_estimate_counts()` con le chiavi `no` e `noParty`; additiva, nessuna tabella                                                                                                                                                                                                                        |
| 2026-12-27 | FEAT-2026-039 | Migrazione `20270106100000_wedding_page`: parti e foto della pagina, limiti dei servizi di mappe, letture pubbliche, link a un anno e risposte a 30 giorni                                                                                                                                                                                                    |
| 2026-12-27 | FEAT-2026-039 | Migrazione `20270107100000_test_page`: `test_page` e `test_page_image`, in sola lettura e solo per `service_role`, per la pagina di prova; le letture pubbliche passano da funzioni private condivise, con gli stessi risultati (ADR-0020)                                                                                                                    |
| 2026-12-30 | FEAT-2026-039 | Migrazione `20270109100000_supplier_deposits`: `save_supplier` accetta più pagamenti `deposit` nello stesso salvataggio; resta al massimo un `balance`. Nessuna tabella, riga o permesso cambia                                                                                                                                                               |
