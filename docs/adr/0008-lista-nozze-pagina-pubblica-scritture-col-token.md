# ADR-0008 — Lista nozze sulla pagina pubblica: scritture col token, concorrenza e invariante di privacy

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-12-19 | architect (proposta); sviluppatore (Gate B, anche per il residuo del link inoltrato) | FEAT-2026-016 (`.adf/features/FEAT-2026-016/plan.md`) | — (estende ADR-0003; sostituisce la parte "nessun dato della lista arriva alla pagina pubblica" di AC14 di FEAT-2026-009) |

## Context
- **R-15:** chi ha il link personale di R-04 vede la lista nozze e dice "Lo regalo io" (Regali) o "Partecipo alla quota" (Quote), senza login. Gli altri invitati vedono "Già preso" senza sapere da chi; la coppia vede chi ha scelto cosa e può togliere una scelta.
- **ADR-0003** limita la superficie pubblica a tre RPC `SECURITY DEFINER` concesse solo a `service_role` (`rsvp_gate`, `rsvp_page`, `rsvp_submit`), con un insieme chiuso di chiavi e il wrapper `src/features/rsvp/public-rpc.ts` come quinto ambito di `admin.ts`.
- **FEAT-2026-009 AC14** vietava che un dato della lista arrivasse alla pagina pubblica o ad `anon`. R-15 lo cambia: è la prima **scrittura** di un invitato sull'area di un'altra funzione (`gifts`) e la prima **lettura** pubblica di dati della coppia oltre a nomi, data e luogo.
- **Vincoli:**
  - RLS è l'unico livello di autorizzazione della coppia;
  - `anon` non tocca tabelle;
  - repo pubblico, tutto gratuito, nessuna dipendenza nuova;
  - una server action non può cambiare lo stato HTTP;
  - la pagina deve funzionare senza JavaScript (D9);
  - il lock della voce (`gift_items ... for update`, `20261207100000_gifts.sql:101-102`) è già il punto di serializzazione dei ricevuti.

## Decision
1. **Interruttore della coppia.**
   - Tabella `gift_settings` (una riga per matrimonio, area `gifts`). Nessun backfill: la riga assente vuol dire acceso (decisione del 2026-12-20, vedi la nota in fondo; prima voleva dire spento, con rilascio al buio).
   - Si scrive solo con `gifts_set_visible(p_visible)` (`gifts/write`).
   - A interruttore spento la pagina pubblica non riceve nulla e ogni scrittura risponde `list_off`.
2. **Lettura pubblica nel blocco `gifts` di `rsvp_page`**, senza una RPC nuova.
   - La chiave `gifts` è **sempre presente** nella risposta `{ok:true}`, con `null` a lista spenta o vuota (P7). La risposta neutra resta esattamente `{ok:false}`, senza `gifts`.
   - La lista **ignora la scadenza delle risposte**: conta solo che il link funzioni (P8, D4). È visibile e utilizzabile anche sulla pagina chiusa e da chi ha risposto No.
   - Il blocco vale `null` (spento o senza voci vive) oppure `{ limit_reached, items: [{ id, kind, name, url, price_cents, state }] }`.
   - `price_cents` c'è solo per i Regali, mai per le Quote (obiettivo).
   - `state` è calcolato per il destinatario del link: Regalo `mine | taken | available`, Quota `joined | open`.
   - `id` è l'uuid casuale della voce, che non rivela nulla.
3. **Scrittura pubblica: una RPC, `rsvp_gift_choose(p_token_hash bytea, p_ip_key bytea, p_item_id uuid, p_op text, p_kind text, p_now timestamptz default null)`**, con lo stesso modello di ADR-0003 (DEFINER, solo `service_role`, `p_now` dal server, risposta neutra per ogni link che non funziona).
   - L'operazione è esplicita (`reserve` | `cancel`), mai un'inversione, quindi è idempotente: un POST ripetuto non cambia l'esito.
   - `p_kind` è il tipo che la pagina ha mostrato (`item` | `fund`). Se non coincide con il tipo attuale della voce, la RPC non scrive nulla e risponde `gone`: una pagina vecchia non deve mai trasformare "Lo regalo io" in una partecipazione a una Quota (AC6).
   - La voce deve essere del matrimonio del link; altrimenti risponde `gone`, come per una voce eliminata.
   - La risposta contiene lo stesso blocco `gifts`.
   - Il wrapper resta in `public-rpc.ts`: nessun sesto ambito di `admin.ts`.
4. **La scelta appartiene al destinatario, non al link.**
   - `gift_reservations` registra il gruppo XOR la persona (stessa forma di `rsvp_links`), con FK `on delete cascade` sul destinatario.
   - Nuovo link, revoca e scadenza non toccano le scelte.
   - "Elimina definitivamente" cancella le scelte. "Annulla importazione" salta chi ne ha.
5. **Concorrenza.**
   - L'invitato prende un lock advisory di transazione sul destinatario, poi il lock della voce (`for update`). Sotto i due lock controlla voce eliminata, promesso, ricevuto vivo, prenotazione esistente e limite di 5 Regali.
   - La coppia blocca solo la voce (UPDATE o `for update`) e mai il destinatario, quindi non c'è ciclo di lock.
   - Nuova guardia sul promesso: `item_reserved` se c'è una prenotazione. La guardia sul tipo si estende alle scelte (`kind_locked`).
   - Rete di sicurezza: indice unico parziale `(item_id) where kind = 'item'` e FK composta `(item_id, wedding_id, kind)`.
   - Le scelte non cambiano la `version` della voce.
   - **Regole in un solo posto:** `private.gift_item_taken(item)` (promesso, ricevuto vivo o prenotato), `private.gift_live_choices(wedding, group, guest)` (Regali vivi del destinatario) e `private.gift_limit()` (la costante 5, come `rsvp_limits()`). Le usano la pagina (`rsvp_gifts_json`), la scrittura (`rsvp_gift_choose`) e il ripristino della coppia; nessuno le può eseguire direttamente (`execute` revocato a tutti i ruoli API).
6. **Limiti.**
   - Le azioni sulla lista hanno un contatore per link separato da quello delle risposte (chiave `digest('gifts:' ‖ link_id)` in `private.rsvp_attempts`, stessi numeri di `rsvp_limits()`), così un blocco della lista non blocca le risposte.
   - I link non validi contano sulla chiave IP, come oggi.
   - Il limite di 5 vale solo quando prenota l'invitato. Ripristini e Annulla della coppia non sono mai bloccati.
7. **Nuovo invariante di privacy della pagina pubblica**, che sostituisce la parte citata di AC14 di FEAT-2026-009:
   - dati della lista solo dal blocco `gifts`, con l'insieme chiuso del punto 2, solo a interruttore acceso;
   - mai note, "promesso da", ricevuti, "Da chi", obiettivi, raccolto, importi dei ricevuti, nomi o numero di altri destinatari, voci eliminate;
   - promesso, prenotato da altri e ricevuto danno lo stesso `taken` e la stessa risposta;
   - `anon` non legge né scrive le tabelle;
   - nessuna richiesta verso i link inseriti (niente anteprime né prefetch).
8. **Senza JavaScript, Post/Redirect/Get.** L'azione risponde 303 verso `/rsvp/{token}?esito={codice}#voce-{id}`, con il codice preso da una lista chiusa. Con JavaScript restituisce lo stato senza redirect. Un link che non funziona più non fa redirect: la pagina resa dal POST è il contenuto neutro con stato 200, come per le risposte.
9. **Lato coppia.**
   - `gift_reservations` è in sola lettura sotto RLS (`gifts/read`).
   - "Togli" e il suo Annulla passano da RPC con `gifts/write` (`gift_reservation_remove`, `gift_reservation_restore`). Il ripristino non sovrascrive mai la scelta di un altro (`item_taken`).
   - Nomi dei destinatari e stato "link attivo" arrivano da una RPC STABLE solo con `guests/read`. Senza quel permesso: "un invitato".
10. **Audit e log.** Le righe contengono solo id; l'audit è completo, con attore nullo per l'invitato. Nulla in Novità; nessun token, id o scelta nei log dell'app.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| RPC di lettura separata (`rsvp_gifts`) | `rsvp_page` intatta | due risoluzioni del token, una funzione pubblica in più, due snapshot che possono divergere |
| Policy `anon` sulle tabelle con il token in un'intestazione | niente RPC | `anon` sulle tabelle della coppia (contro ADR-0002/0003); insieme di chiavi non chiuso |
| Colonna "prenotato da link" su `gift_items` | nessuna tabella | scelta legata al link (si perde con "Nuovo link"), cambia la `version`, niente partecipazioni multiple alle Quote |
| Operazione "inverti" | un solo pulsante | un POST ripetuto (senza JS, back + reinvio) annulla la scelta |
| Contatore condiviso con le risposte | nessuna chiave nuova | chi prenota e annulla qualche volta non può più inviare le risposte |
| Limite di 5 con trigger sulla tabella | regola nel modello | bloccherebbe i ripristini della coppia (BR7); servirebbe comunque un lock per destinatario |
| Pagina o link separati solo per la lista | superficie distinta | secondo token, secondo segreto, fuori scope (brief) |

## Consequences
- **Positive:**
  - nessun servizio o dipendenza nuovi;
  - una sola risoluzione del token per pagina;
  - gare decise dal database con esiti stabili;
  - spegnimento immediato senza deploy (il rilascio al buio è stato poi tolto: vedi la nota del 2026-12-20);
  - le scelte sopravvivono a Nuovo link e revoca.
- **Negative:**
  - la superficie pubblica passa da 3 a 4 RPC e legge dati dell'area `gifts`;
  - tre funzioni ridefinite (`rsvp_page`, `gift_items_guard_kind`, `undo_guest_import`) da tenere allineate ai corpi precedenti;
  - **residuo accettato dallo sviluppatore al Gate B (2026-12-19):** chiunque abbia un link, anche inoltrato, può prenotare fino a 5 Regali a nome del destinatario (20 azioni ogni 15 minuti), come già oggi può rispondere per lui (R-04). Lo stesso residuo copre le **Quote**, che non hanno un tetto: con lo stesso link si può partecipare a tutte le Quote, sempre entro le 20 azioni ogni 15 minuti (SEC-4). Una partecipazione non porta alcun importo. La coppia vede tutto in "Prenotato da" e "Partecipano" e può togliere la scelta o revocare il link; il gruppo non riceve avvisi (D7).
- **Più difficile:**
  - ogni nuova chiave verso la pagina pubblica, o ogni nuova scrittura di un invitato, richiede di aggiornare questo ADR, il test sull'insieme delle chiavi e la ricostruzione in `public-rpc.ts`;
  - una nuova regola di stato o di limite si cambia nei tre helper privati del punto 5, non nei chiamanti.

## Compliance
- pgTAP `gift_reservations.test.sql`: chiavi esatte di `rsvp_page` e del blocco per ogni stato e tipo (spento, vuoto, solo eliminate), nessun valore di note, obiettivi o ricevuti nel JSON, stessi `taken` nei tre casi, idempotenza, limiti separati, gare in sequenza (BR10), guardie, `undo_guest_import`.
- pgTAP `qa_gift_reservations_security.test.sql` e `qa_catalog_matrix.test.sql`: ruolo × operazione, `execute` solo `service_role` per `rsvp_gift_choose`, nessun grant di scrittura su `gift_reservations`/`gift_settings`.
- Acceptance: gare con `Promise.all` (due destinatari, limite con due schede, coppia contro invitato), senza deadlock; PostgREST nega `anon` e `authenticated` sulla RPC pubblica.
- Unit: `pickGifts` scarta le chiavi in più; l'azione non scrive log con token o id.
- Review: ogni migrazione che tocca `rsvp_page`, `gift_items`, `gift_reservations`, `gift_settings` o `public-rpc.ts` va controllata contro questo ADR e contro ADR-0003. Round di sicurezza in F3.

## Nota del 2026-12-20: l'interruttore parte acceso

Il rilascio al buio del punto 1 è stato tolto, per decisione dello sviluppatore: l'app non è ancora distribuita agli invitati, quindi non c'è niente da proteggere. Ora **nessuna riga in `gift_settings` vuol dire lista visibile** (`visible` ha default `true`, e `rsvp_page` e `rsvp_gift_choose` leggono la riga assente come acceso). Resta tutto il resto: si spegne con una riga `visible = false`, riaccenderlo chiede conferma e una lista senza voci vive non mostra nulla. La migrazione `20261219100000_gift_reservations.sql` è stata modificata sul posto, perché non era ancora rilasciata.

## Nota del 2026-12-23 (FEAT-2026-026, uscita 2): prenotazioni per invito

Senza modificare le decisioni sopra: una prenotazione appartiene al destinatario, e ora il destinatario può essere anche un **invito** di un gruppo diviso. `gift_reservations.split_id` affianca `group_id` e `guest_id` (esattamente uno dei tre, con indici unici parziali); il limite di 5 regali conta per invito. Le funzioni dei regali (`gift_live_choices`, `rsvp_gifts_json`, `rsvp_gift_choose`, `gift_reservations_list`, `gift_reservation_restore`) sono state riscritte con lo stesso contratto più `split_id`. Quando la persona il cui link un invito usa esce dall'invito o viene eliminata per sempre, i regali che aveva prenotato restano o passano all'invito (ADR-0011). Il codice vecchio su schema nuovo non mostra i regali di un invito e non annulla "Togli" su di essi.
