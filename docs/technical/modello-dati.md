# Modello dati

Il modello è in cinque migrazioni additive in `supabase/migrations/`:

| File | Contenuto |
|---|---|
| `20261201100000_core.sql` | Identità, spazio, account, inviti, eventi di account, limitatore, stato per utente, audit, heartbeat |
| `20261201200000_decisions_timeline.sql` | Decisioni, opzioni, scenari di data, reazioni, compiti, soppressioni dei suggerimenti, Percorso |
| `20261201300000_budget_notifications.sql` | Budget, pagamenti, preferenze e log delle notifiche, funzioni dei job |
| `20261202100000_guests.sql` | Invitati, gruppi e tavoli; area di permessi `guests` con l'azione `delete`; RPC di famiglia e di massa (FEAT-2026-003, ADR-0002) |
| `20261202200000_guests_import.sql` | Importazione in blocco (`import_guests`) e annullamento del lotto (`undo_guest_import`) |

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

| Tabella | Scopo | Note |
|---|---|---|
| `weddings` | Lo spazio del matrimonio | Rito, fascia invitati, stile, luogo, tema (`theme_id`, default `giardino`), risposte dell'onboarding, riferimento applicato |
| `wedding_partners` | Partner A e B | `slot` `A`/`B`, etichetta, nome, cognome, `email` (citext), `user_id`. B è facoltativo |
| `memberships` | Chi appartiene a quale spazio | PK `(wedding_id, user_id)` e `unique(wedding_id, partner_slot)`: al massimo due partner |
| `invitations` | L'invito del partner B | `method` `code` o `email`; `token_hash` solo per `email`, non leggibile; `expires_at`, `revoked_at`, `accepted_at`, `send_count`. Un solo invito in sospeso |
| `account_events` | Eventi visibili all'altro partner | Solo inserimenti, `forbid_mutation`. Tipi: creazione del partner, codice temporaneo, cambio codice, cambio email, invito revocato. Mai il codice |
| `user_wedding_state` | Ultimo accesso, accesso precedente, ultimo export, benvenuto chiuso | Serve alle Novità |
| `audit_log` | Storico generale di tabelle di dominio | Trigger `audit_row`; solo inserimenti |
| `heartbeats` | Battiti dei job e del keep-alive | `source`, `ran_at`, `details` |

### Accesso

| Tabella | Scopo |
|---|---|
| `private.login_attempts` | Limitatore: `key_hash bytea` (HMAC-SHA256 dell'email normalizzata oppure dell'IP, con chiave `SUPABASE_SECRET_KEY`), `failed_count`, `window_start`, `locked_until`. Vedi [Sicurezza](sicurezza.md#limitatore-di-accesso) |
| `private.role_permissions` | Mappa ruolo → area → azione. Solo `partner` in R1 |

Il fondatore non è una tabella: è `app_metadata.r2y_founder = true`, impostato solo dal bootstrap con la chiave segreta e non modificabile dall'utente.

### Decisioni, scenari e Percorso

| Tabella | Scopo | Note |
|---|---|---|
| `decisions` | Le domande (data, location) | Stato e opzione scelta |
| `decision_options` | Le opzioni candidate | Campi leggeri in R1; `deleted_at` |
| `date_scenarios` | Date o periodi candidati | `kind`, `date_from`, `date_to`, `location_option_id` (facoltativo). Chiave composta verso `decision_options(id, wedding_id)`; un trigger verifica che l'opzione appartenga a una decisione di tipo `location` e non sia cancellata |
| `decision_events` | Storico delle decisioni | Solo inserimenti, scritto da trigger e RPC |
| `option_reactions` | "Preferisco" / "Dubbioso" | Solo le proprie righe |
| `tasks` | Compiti del Percorso | `template_key`, `template_version`, offset, `due_overridden`, `needs_review`, assegnatario, promemoria, `deleted_at`. Limite di 2000 compiti per matrimonio |
| `task_suggestion_dismissals` | Suggerimenti ignorati | `template_key`, `kind`, `dismissed_at` |

Il riferimento della timeline non è memorizzato a parte: si calcola con `private.resolve_reference`, a partire dagli scenari, dalla decisione e da `today`. La regola è descritta in [Percorso](../functional/percorso.md#scenario-di-riferimento).

### Budget, pagamenti e notifiche

| Tabella | Scopo | Note |
|---|---|---|
| `budget_versions` | Storico del totale | Append-only, con `forbid_mutation` e `forbid_truncate` |
| `budget_categories` | Categorie e assegnato | Con `guard_delete`: una categoria con voci non si elimina |
| `budget_items` | Voci: previsto, concordato, annullata | Chiave composta verso la categoria; trigger sulla categoria collegata |
| `payments` | Acconti, saldi, pagato | `check >= 0` |
| `notification_preferences` | Interruttori per utente | Solo le proprie righe |
| `notification_log` | Un log per elemento inviato | `batch_key`, `claimed_at`, usato per l'idempotenza |

### Invitati (ADR-0002)

Dati personali di terzi. Le regole sono in [Sicurezza](sicurezza.md#dati-personali-degli-invitati). Tutte le tabelle hanno `wedding_id`, `version`, colonne di audit, `deleted_at`/`deleted_by` e la chiave composta `(id, wedding_id)`.

| Tabella | Scopo | Note |
|---|---|---|
| `guests` | Una riga per persona | `first_name` 1-80 non vuoto dopo il trim, `last_name` fino a 80, `category` `adult`/`child`/`infant` (default `adult`, `check` estendibile), `side` `A`/`B`/`both`/null, `phone` con regex `^[0-9+()./ -]{6,20}$`, `email` citext, `notes` fino a 500. `group_id` e `table_id` sono FK composte con `on delete set null` (PG ≥ 15). `import_batch_id` lega le righe di un'importazione |
| `guest_groups` | Famiglie e gruppi, solo etichetta | `name` 1-80. Nessun capofamiglia. Eliminare un gruppo non tocca i suoi membri: il puntatore resta |
| `guest_tables` | Tavoli facoltativi | `name` 1-60, `capacity` 1-50 o null, `shape` `round`/`rect` (default `round`), `pos_x`/`pos_y` null. Forma e posizione sono riservate a R-06 e non usate dalla UI |

Regole di dato:

- "Senza gruppo" e "Senza tavolo" si calcolano nell'app: `id` null **oppure** elemento eliminato. Così il ripristino rimette dentro i membri senza memorizzare nulla (P2).
- Il trigger `guests_guard_refs` rifiuta l'assegnazione a un gruppo o a un tavolo eliminato (`group_deleted`, `table_deleted`). La riga di destinazione è bloccata `FOR SHARE`.
- `deleted_by` lo stampa il trigger `*_soft_delete`, come per `tasks`.
- `audit_row` esclude le colonne personali (`first_name`, `last_name`, `phone`, `email`, `notes` per `guests`; `name` per gruppi e tavoli). L'audit conserva chi, quando, l'operazione e i campi strutturali.
- Le tabelle non entrano in "Novità" (`AUDIT_TABLES`).

Permessi: area `guests` in `private.role_permissions`, solo per `partner`, con `read`, `write` e `delete` (il `check` di `action` si allarga). Famiglia e planner non hanno righe.

### RPC del modulo invitati

| Funzione | Sicurezza | Cosa fa |
|---|---|---|
| `create_guest_family(p_name, p_side, p_rows jsonb) → {group_id, guest_ids}` | `SECURITY DEFINER` | Gruppo e persone in una transazione. Una riga errata annulla tutto con `invalid_row` |
| `guests_bulk(p_ids uuid[], p_op, p_target) → {previous, changed}` | `SECURITY INVOKER` | `assign_group`, `assign_table`, `delete`, `restore`. Vale RLS e grant di colonna. Restituisce i valori precedenti letti sotto lock, solo per le righe cambiate. Al massimo 1000 id per chiamata |
| `guests_bulk_undo(p_previous jsonb) → {restored}` | `SECURITY INVOKER` | Rimette i valori salvati. Salta gli id spariti, le persone eliminate nel frattempo e le assegnazioni a gruppi o tavoli eliminati. L'ultimo salvataggio vince |
| `import_guests(p_rows jsonb) → {batch_id, guests, groups}` | `SECURITY DEFINER` | Importazione atomica: gruppi nuovi e persone con lo stesso `import_batch_id`. Il gruppo esistente si riusa per chiave normalizzata calcolata in SQL (`private.guest_group_key`, come `groupKey` del TypeScript). Limiti ricontrollati: 500 righe, payload sopra ~940 KB rifiutato |
| `undo_guest_import(p_batch_id uuid) → {guests, groups, skipped}` | `SECURITY DEFINER` | Cancella **fisicamente** le persone del lotto ancora intatte (vive, `version = 1`, senza tavolo). Salta chi ha una risposta, un link personale non revocato o è nella fotografia di un link condiviso; `skipped` le conta per il messaggio. Cancella i gruppi creati dal lotto rimasti senza membri. Richiede `guests/delete`. Un lotto di un altro matrimonio non fa nulla |

Nelle `SECURITY DEFINER` il matrimonio viene dall'appartenenza di chi chiama, mai da un parametro, e il permesso si controlla per primo. Gli errori sono `P0001` con codice stabile (`invalid_row`, `too_many_rows`, `payload_too_large`, `group_deleted`, `table_deleted`) e `42501` per i dinieghi. Il messaggio non contiene mai valori.

### Conferme di presenza (ADR-0003)

Risposte e link sono dati di terzi, anche sanitari (preferenze alimentari). Valgono le regole degli invitati (ADR-0002) e, per la pagina pubblica, quelle dell'[ADR-0003](../adr/0003-link-rsvp-token-derivato-accesso-pubblico.md). Le tabelle hanno `wedding_id`, `created_*`/`updated_*` e FK composte `(…, wedding_id)`.

| Tabella | Scopo | Note |
|---|---|---|
| `guest_groups.rsvp_mode` | Modalità del gruppo | `text not null default 'together'`, `check` su `together` (insieme) e `separate` (ognuno per sé). Versionata; grant di colonna dal menu del gruppo |
| `rsvp_links` | Un link per gruppo o per persona | Esattamente uno tra `group_id` e `guest_id`. `token_hash bytea` unico, 32 byte. `revoked_*`, `shared_*`, `version`. Un solo link non revocato per bersaglio (indice unico parziale). Cascata con il bersaglio. Nessun grant di lettura su `token_hash` |
| `rsvp_link_people` | Persone coperte al momento del "Condiviso il" | `(link_id, guest_id)`, cascata su entrambi. Serve a "Da rimandare". Nessun dato personale, senza audit |
| `rsvp_responses` | Presenza, preferenze, origine, data | Una riga per persona, con `id` uguale a quello dell'invitato. `status` `yes`/`no`; `diet` ⊆ quattro valori; `diet_note` fino a 200; `source` `guest`/`couple` (da `auth.uid()`); `answered_at`; `version`. Senza "Sì" niente preferenze. Nessuna riga = "In attesa". Nessuna scrittura diretta |
| `private.rsvp_attempts` | Limiti del BR9 | Stessa forma di `login_attempts`, con pulizia propria |

Audit: `rsvp_links` esclude `token_hash`; `rsvp_responses` esclude `status`, `diet` e `diet_note`; `rsvp_link_people` non ha audit.

### Risposte della coppia (ADR-0004)

Le scritture della coppia passano solo da RPC `SECURITY DEFINER` con `guests/write` del matrimonio del chiamante (mai un parametro). Nessun grant di scrittura sulle tabelle. Migrazione `20261204100000_rsvp_couple.sql`, additiva: niente tolto o riscritto.

| Tabella | Scopo | Note |
|---|---|---|
| `rsvp_settings` | Scadenza delle risposte e avviso data | Una riga per matrimonio, creata al primo salvataggio. `responses_until date` (null = nessuna scadenza), `date_notice_dismissed_for timestamptz` (il `chosen_at` per cui è stato premuto "Ho capito"), `deadline_version integer` (gettone della sola scadenza: lo muove solo `rsvp_set_deadline`, quindi "Ho capito" non causa falsi conflitti), `version` (guard della riga). Solo `select` per `authenticated` con `guests/read`. È in audit per intero: la scadenza non è un dato personale. `row_id` nel `audit_log` è null, perché la chiave è `wedding_id` (REV-52) |

| Funzione | Sicurezza | Cosa fa |
|---|---|---|
| `private.rsvp_deadline_closed(wedding, p_now)` | Privata | Il giorno di Roma di `p_now` è dopo `responses_until`. È l'unica regola di chiusura, usata da `rsvp_status`, `rsvp_page` e `rsvp_submit` |
| `rsvp_set_response(guest, status, diet, note, expected)` | `SECURITY DEFINER`, `guests/write` | Scrive una risposta con il gettone `updated_at` letto (null = nessuna riga). Conflitto: `{ok:false, conflict:true, current}`. `status` null cancella la riga. Non controlla la scadenza (AC4). Errori: `guest_not_found`, `guest_deleted`, `invalid_response` |
| `rsvp_mark_presence(ids, status)` | `SECURITY DEFINER`, `guests/write` | Fino a 1000 id (`too_many_items`), righe bloccate in ordine di id. Chi ha già il valore resta com'è (BR8). Id di altri matrimoni o di persone eliminate finiscono in `skipped`, senza distinguerli. Restituisce `changed` con il valore precedente e il gettone scritto, per Annulla |
| `rsvp_restore_responses(items)` | `SECURITY DEFINER`, `guests/write` | Annulla: fino a 1000 voci. Ripristina solo se il gettone attuale è ancora quello lasciato dall'azione (BR7); il resto è `left`. Accende il flag di transazione `r2y.rsvp_restore` solo attorno alle proprie scritture e lo spegne. Valida `source` in `{guest, couple}` e `answered_at <= now()` del DB; un errore di CHECK rifiuta tutto (`invalid_items`) |
| `rsvp_set_deadline(until, expected_version, p_now)` | `SECURITY DEFINER`, `guests/write` | `until` null la toglie. Data prima di oggi (giorno di Roma di `p_now`): `deadline_past`. Versione diversa: `deadline_changed`. Più di tre anni in avanti o data non finita: `deadline_invalid` |
| `rsvp_dismiss_date_notice(chosen_at)` | `SECURITY DEFINER`, `guests/write` | Salva "Ho capito" solo se `chosen_at` è il `chosen_at` attuale della data; altrimenti `date_changed` |
| `rsvp_status(p_now)` | `SECURITY DEFINER`, `guests/read` | Vecchie chiavi invariate, più `responses_until`, `deadline_closed`, `deadline_version`, `wedding_date`, `date_chosen_at`, `date_notice_dismissed_for`. Il codice vecchio le ignora (P12) |
| `rsvp_page(token_hash, ip, p_now)` | `SECURITY DEFINER`, solo `service_role` | Aggiunge solo `deadline: {on, closed} \| null`. Chiavi esatte nel test pgTAP |
| `rsvp_submit(...)` | `SECURITY DEFINER`, solo `service_role` | Dopo la risoluzione del link e prima della validazione: se le risposte sono chiuse risponde `{ok:false, closed:true, deadline, people}` e non scrive né consuma il limite (P4). Forza il flag di ripristino a `off` |

Regola di tempo (P11): `p_now` dal server (`resolveNow()`) dove il tempo decide (`rsvp_status`, `rsvp_set_deadline`, `rsvp_page`, `rsvp_submit`). Gli istanti timbrati (`answered_at`, `chosen_at`, `updated_at`) restano `now()` del DB, e i test li fissano con fixture. `rsvp_restore_responses` confronta `answered_at` con il `now()` del DB, mai con `p_now`.

| Funzione | Sicurezza | Cosa fa |
|---|---|---|
| `private.rsvp_expires_on(wedding)` | Privata | Data scelta + 30 giorni, `null` se la data non è scelta |
| `private.rsvp_link_people(link, now)` | Privata | Le persone vive che il link copre ora. Vuoto se è revocato, scaduto o il bersaglio non è un destinatario. Un link funziona se l'insieme non è vuoto |
| `rsvp_status(p_now)` | `SECURITY DEFINER`, `guests/read` | Stato per la lista: scadenza, link, persone "Da rimandare" |
| `rsvp_create_links`, `rsvp_rotate_link`, `rsvp_revoke_link`, `rsvp_mark_shared`, `rsvp_unmark_shared`, `rsvp_link_matches` | `SECURITY DEFINER`, `guests/write` | Scritture dei link. Create e rotate rifiutano dopo la scadenza. `rsvp_link_matches` confronta l'hash senza leggerlo. `rsvp_mark_shared` restituisce il valore precedente per Annulla |
| `rsvp_gate`, `rsvp_page`, `rsvp_submit` | `SECURITY DEFINER`, solo `service_role` | Pagina pubblica. Insiemi di chiavi chiusi; `p_now` solo dal server. `rsvp_submit` salva una riga per persona (vince l'ultimo), ignora gli id fuori dal destinatario e rispetta i limiti del BR9 |

## Matrice delle scritture

Sintesi di ciò che `authenticated` può fare direttamente con una `UPDATE` o `INSERT` e di ciò che passa da funzioni. Le protezioni sono privilegi di colonna, trigger e chiavi composte.

| Tabella | Scrittura diretta | Solo via funzione |
|---|---|---|
| `weddings` | Campi di profilo, stile, luogo, tema, risposte | `create_wedding`, `complete_onboarding`, `set_reference_scenario`, `sync_timeline` |
| `wedding_partners` | Etichetta, nome, cognome | Email: `update_partner_email`, `sync_my_email`. Inserimenti: `create_wedding`, `complete_onboarding`, `upsert_partner_b`. `user_id`: `accept_pending_invitation` |
| `memberships`, `user_wedding_state`, `account_events` | Nessuna | RPC (per esempio `record_seen`, `dismiss_welcome`) |
| `invitations` | Nessuna (lettura senza `token_hash`) | `create_invitation`, `rotate_invitation`, `revoke_invitation` |
| `decisions` | Domanda | `choose_option`, `reopen_decision`, `add_decision_note` |
| `decision_options`, `date_scenarios` | Campi di business e `deleted_at` | Stato tramite trigger |
| `decision_events` | Nessuna | Trigger e RPC |
| `tasks` | Inserimento di compiti dell'utente; modifica di titolo, note, categoria, scadenza, assegnatario, promemoria, stato, cancellazione logica | `insert_template_tasks`, `acknowledge_task_review`, `sync_timeline`. Trigger su `due_overridden`, completamento e campi di modello |
| `option_reactions`, `notification_preferences` | Solo le proprie righe (`user_id = auth.uid()`) | — |
| `budget_versions` | Nessuna | Append-only |
| `budget_categories`, `budget_items`, `payments` | Colonne di business e `deleted_at` | `move_budget_items` per spostare le voci |
| `guests`, `guest_groups`, `guest_tables` | Colonne di business, `deleted_at` (eliminazione e ripristino). `DELETE` fisico solo su righe già eliminate e con `guests/delete` | `create_guest_family`, `guests_bulk`, `guests_bulk_undo`, `import_guests`, `undo_guest_import` |
| `guest_groups.rsvp_mode` | Solo questa colonna, dal menu del gruppo, con versione e grant di colonna | — |
| `rsvp_links`, `rsvp_link_people`, `rsvp_responses` | Nessuna (`rsvp_links` senza `token_hash`). Cancellazione solo a cascata | `rsvp_create_links`, `rsvp_rotate_link`, `rsvp_revoke_link`, `rsvp_mark_shared`, `rsvp_unmark_shared`, `rsvp_submit` (solo `service_role`) |
| `audit_log`, `heartbeats`, `notification_log`, `private.*` | Nessuna | Trigger e job |

Le funzioni eseguibili da `authenticated` includono, tra le altre: `create_wedding`, `complete_onboarding`, `accept_pending_invitation`, `create_invitation`, `rotate_invitation`, `revoke_invitation`, `upsert_partner_b`, `update_partner_email`, `sync_my_email`, `authorize_account_op`, `choose_option`, `reopen_decision`, `set_reference_scenario`, `insert_template_tasks`, `record_seen`, `record_export`, `dismiss_welcome`, `last_heartbeat`. Solo con la chiave segreta: `record_heartbeat`, `login_gate`, `login_record`, `auth_user_id_by_email` (solo bootstrap), `invitation_by_token`, e le funzioni `job_*`.

## Regole non negoziabili

- Una migrazione è **additiva**. Una modifica distruttiva richiede un piano separato e revisionato (vedi [runbook](ambienti-e-rilascio.md#migrazioni)).
- Un trigger o una funzione `SECURITY DEFINER` non deve mai essere più permissiva di quanto dichiarato nel nome e nel commento della funzione.
- Le viste SQL devono avere `security_invoker = true`, altrimenti bypassano la RLS.
- Il `DELETE` fisico è ammesso solo per le tabelle degli invitati, e solo su righe già eliminate logicamente (ADR-0002). Le tabelle `rsvp_*` non si cancellano direttamente: vanno a cascata quando la persona o il gruppo sono eliminati definitivamente. Le altre tabelle di dominio non hanno `DELETE`; l'unica eccezione precedente è `option_reactions`, con le proprie righe.

## Storico delle modifiche

| Data | Feature | Modifica |
|---|---|---|
| 2026-11-24 | FEAT-2026-001 | Prima stesura (F4, T18) |
| 2026-11-25 | FEAT-2026-003 | Tabelle `guests`, `guest_groups`, `guest_tables`; permesso `guests` con `delete`; RPC di famiglia, di massa e di importazione |
| 2026-11-28 | FEAT-2026-004 | Tabelle `rsvp_links`, `rsvp_link_people`, `rsvp_responses`, `rsvp_mode` su `guest_groups`; RPC dei link e pubbliche; `undo_guest_import` salta chi ha risposto o un link |
| 2026-11-28 | FEAT-2026-005 | PR2: tabella `rsvp_settings`; RPC della coppia (risposta, Segna presenza, Annulla, scadenza, avviso data); `rsvp_status`, `rsvp_page`, `rsvp_submit` con le nuove chiavi; flag di ripristino (ADR-0004) |
