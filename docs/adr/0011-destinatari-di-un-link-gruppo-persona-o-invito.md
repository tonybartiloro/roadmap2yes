# ADR-0011 — Destinatari di un link: gruppo, persona o invito

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-12-23 | architect (proposta, T1); sviluppatore (Gate B, 2026-12-22; regola del link personale, 2026-12-23) | FEAT-2026-026 (`.adf/features/FEAT-2026-026/plan.md`, §1) | — (estende ADR-0003 §4 e ADR-0008 §4) |

## Context
- Oggi un link vale per un gruppo "insieme" o per una persona. Lo sviluppatore vuole poter mandare inviti diversi a persone dello stesso gruppo ("Scegli tu").
- I link già mandati a invitati veri devono rispondere come prima, e le persone si spostano anche dopo l'invio.
- ADR-0003: lo stato di un link si calcola, senza trigger. ADR-0008: una prenotazione della lista nozze appartiene al destinatario, non al link.
- In produzione `service_role` non riceve privilegi predefiniti; in locale li riceve tutti e l'errore non si vede.

## Decision
1. **Terzo modo e terzo bersaglio.** `guest_groups.rsvp_mode` accetta `custom`. `rsvp_links` e `gift_reservations` hanno `split_id`: esattamente uno fra gruppo, persona e invito.
2. **Identità stabile.** Un invito è una riga di `rsvp_splits`; le persone stanno in `rsvp_split_people`, con la persona come chiave primaria: una persona, un solo invito. Spostarla non cambia l'invito né il suo link.
3. **Una sola regola.** `private.rsvp_targets` dà a ogni persona viva **un solo** bersaglio; `rsvp_cover`, la creazione dei link e lo stato ne derivano. Nessuno può essere coperto da due link.
4. **Link di origine.** Un invito nato attorno a una persona "a sé" (`origin_guest_id`) usa ancora il suo link e i suoi regali: chi la raggiunge non glielo spegne. Vale finché lei è in quell'invito e nel gruppo, anche nel cestino.
5. **Un link personale segue sempre la sua persona.** Se la persona di origine esce dall'invito, `origin_guest_id` diventa nullo: il suo link smette subito di aprire gli altri. Da sola, apre solo lei; in un altro invito, non apre nessuno. L'invito che lascia tiene i regali e resta senza link finché non se ne crea uno con `split_id`, che parte come non mandato. Se cambia gruppo, link e regali vanno con lei e "Annulla" rimette tutto com'era. Vedi la nota del 2026-12-23.
6. **Cambiare modo non cancella la divisione.** Ogni modo ritrova i propri link. Togliere un invito lo segna `removed_at`: il link si spegne; la storia e gli id di chi c'era restano.
7. **"Elimina definitivamente".** Se restano altre persone, link e regali della persona di origine passano all'invito. Con l'ultima persona spariscono invito, link e regali.
8. **Ordine dei nomi.** `private.rsvp_people_order`: posizione scelta, poi adulti, bambini, neonati, poi inserimento e nome. `rsvp_name_order` ha righe solo per gli inviti riordinati. Le famiglie nuove conservano l'ordine di scrittura.
9. **Due partner.** `rsvp_set_split` confronta la versione del gruppo e la aumenta sempre (`group_changed`); `rsvp_set_name_order` confronta l'ordine visto (`order_changed`).
10. **Privilegi.** Le tre tabelle sono in sola lettura per `authenticated` (RLS `guests/read`); `anon` e `service_role` non ricevono nulla, con `revoke` esplicito. Audit con soli id.

**Segno "mandato"** (M2): `rsvp_links.invite_at` è del link. `invite_marks` tiene i 10 invii più recenti, per annullarne uno qualunque, e resta fuori dall'audit.

## Nota del 2026-12-23: il link segue la persona
La prima stesura (PO-2) lasciava il link all'invito anche quando la sua persona ne usciva: chi l'aveva ricevuto avrebbe continuato a vedere nomi, risposte e note alimentari degli altri. La revisione (SEC2-2, QA2-1) l'ha segnalato e il coordinatore ha deciso il contrario per la privacy. Resta valida l'altra metà di PO-2: chi raggiunge una persona sola usa il suo link.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Dividere creando gruppi più piccoli | nessun modello nuovo | cambia elenco, tavoli, filtri e regali |
| Salvare come invito anche ogni persona sola | un bersaglio in meno in "Scegli tu" | spegne i link personali già mandati |
| Spostare subito il link sull'invito nuovo | niente origine | il link non torna alla persona se cambia gruppo o modo |
| Persone copiate sul link | copertura immediata | copia da tenere allineata a cestino, ripristino e spostamenti |

## Consequences
- **Positive:** il link di un invito resta valido quando le persone si spostano; "Annulla", cestino e ripristino funzionano senza codice dedicato; modi e regali seguono la stessa regola.
- **Negative:** l'origine è un caso in più da spiegare, e se la sua persona esce chi resta ha bisogno di un link nuovo; un trigger passa link e regali alla cancellazione; tre funzioni dei regali sono ricreate con una colonna o un argomento in più.
- **Codice vecchio, schema nuovo:** mostra un gruppo diviso come "Ognuno per sé"; pagina, risposte e regali funzionano. Non mostra i link degli inviti, non ne crea e non annulla "Togli" su un loro regalo. Se cambia il modo, la divisione resta salvata.
- **Più difficile:** ogni nuovo bersaglio o regola di copertura passa da `rsvp_targets`; una tabella nuova senza privilegi per `service_role` non compare a chi elenca le tabelle con la chiave segreta.

## Compliance
- `tests/acceptance/rsvp.golden.test.ts`: risposte di prima di M1 identiche.
- pgTAP `rsvp_splits.test.sql`: modi per bersaglio, origine, cestino, cancellazione, regali, ordine, versione vecchia, privilegi letti dal catalogo, audit senza nomi.
- `tests/acceptance/rsvp-splits.concurrency.test.ts`: due partner insieme, senza tempi fissi; chi arriva secondo riceve `group_changed`.
- pgTAP `qa_catalog_matrix.test.sql`: classe `session`, funzioni negate anche alla chiave segreta.
- Review: ogni modifica a `rsvp_targets` o `rsvp_cover` richiede un giro di sicurezza.
