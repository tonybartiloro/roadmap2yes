# F1 challenge — architect — FEAT-2026-016 Lista nozze per gli invitati

Verdict: feasible within the current architecture (one new wedding-scoped table, one settings row, the R-04 public surface extended under ADR-0003, triggers on `gift_items`). No new dependency or service; free-tier impact negligible (≤ 200 items, a few hundred reservations). D1-D7 are technically sound. 0 blocking · 6 should · 7 note · 2 question-for-developer.

## ARC-1 (should) — AC12's key list misses what AC7 needs
- **Evidence:** AC7 disables "Lo regalo io" with a reason when the recipient has 5 Regali; the page can only know this from the RPC. AC12 says the functions return "esattamente" id, tipo, nome, link, prezzo, stato (+ "lista sì/no"), and pgTAP will check that exact set (as `rsvp_page`, ADR-0003:86).
- **Proposal:** add one list-level boolean `limit_reached` (no counts) to AC12's closed set. The block is `gifts: null` when the list is off or has no visible items (AC1, AC2), so "lista sì/no" is not a separate key.

## ARC-2 (should, question-for-developer) — Shared per-link limit can lock the RSVP form
- **Evidence:** BR9's per-link counter is 20 submits / 15 min with a 15-minute lock (`20261203200000_rsvp_public.sql:32-39, 87-95`), and it is hit before every `rsvp_submit` (`:306-310`). If list actions share it, a guest who reserves and cancels a few times gets "Troppi tentativi" on the RSVP answer too.
- **Proposal:** use the same limiter (`private.rsvp_hit`, same numbers) with a separate key: the digest of `'gifts:' || link_id`. **Question:** separate counter for the list? Proposed answer: yes, same 20/15 min, and the lock applies only to the list section. Invalid tokens still count on the IP key, as for submits.

## ARC-3 (should) — AC6 and BR4 also need the other races written down
- **Evidence:** the brief covers reservation vs reservation and reservation vs "Segna promesso". It does not say what happens with "Segna ricevuto", "Elimina voce" or a kind change at the same moment. All of these lock the item row (`gifts.sql:101-102` locks it `FOR UPDATE`; an UPDATE holds it).
- **Proposal:** add to the brief: (a) received vs reservation: whichever commits first wins the AC5 rule. If the received is first, the reservation is refused with "Già preso"; if the reservation is first, both stay (BR3). (b) delete vs reservation: if the delete is first, "Questa voce non c'è più"; otherwise the reservation stays hidden with the item (AC10). (c) kind change with reservations: refused with `kind_locked` (extend `gift_items_guard_kind`, `gifts.sql:140-143`).

## ARC-4 (should) — ADR for the first public write on a couple's area
- **Evidence:** ADR-0003:36-38 limits `public-rpc.ts` (the fifth `admin.ts` scope) to exactly `rsvp_gate`, `rsvp_page` and `rsvp_submit`. R-15 adds a guest write on gift data and puts couple data (item names, links, prices) on a public page. FEAT-2026-009 AC14 explicitly forbade that.
- **Proposal:** an ADR-0008 (or an ADR-0003 follow-up) at F2. It should cover: the new RPC in the same scope, the closed key set, the separate limiter key (ARC-2), and the AC14 invariant being replaced. This sets a precedent, so it needs Gate B approval.

## ARC-5 (should) — "Annulla importazione" would silently delete reservations
- **Evidence:** `undo_guest_import` hard-deletes guests and groups. It protects them only for responses, active person links and the link-people snapshot (`20261203100000_rsvp.sql:590-608`). With the FK cascade required by AC11 ("Elimina definitivamente"), two cases lose the reservation without any warning: a group reserved through an unshared group link, or a person whose link was revoked.
- **Proposal:** add "has reservations or participations" to the `protected` condition (the counter is `skipped`, already shown by the UI). Add one line to AC11.

## ARC-6 (should) — Explicit operation, never a toggle
- **Evidence:** AC3 "doppio invio senza effetti doppi". Without JavaScript, a resubmitted form or a back-and-resend replays the POST. A toggle would undo the reservation.
- **Proposal:** the form sends `op = reserve | cancel` and the item id. Both are idempotent ("already mine" → ok; "not mine" on cancel → ok, with the current state).

## ARC-7 (note) — How "garantito dal database" is met (F2 detail)
- The item row lock is the single serialization point, as in `gifts_received_guard`. The guest RPC takes a transaction advisory lock on the recipient, then `FOR UPDATE` on the item. Under those locks it checks deleted / promised / live received / reserved / limit of 5 (live items only). The per-link limiter lock (`rsvp_public.sql:55-57`) is per link, not per recipient, so it is not enough during a "Nuovo link".
- A new `BEFORE UPDATE OF promised` trigger on `gift_items` refuses false→true when a reservation exists (`P0001 item_reserved`). The couple's versioned update (`src/features/gifts/data.ts:398-408`) maps it to "L'ha appena prenotato {destinatario}". Reservations do not bump `gift_items.version`, so AC10 edits never conflict with them.
- Backstop: the reservation row copies `kind` with a composite FK `(item_id, wedding_id, kind)`. This allows a partial unique index on `(item_id) where kind = 'item'` and a unique index per (fund, recipient).

## ARC-8 (note) — Storage and contracts
- **Reservation:** `group_id` XOR `guest_id`, the same shape as `rsvp_links` (`rsvp.sql:29-50`), with composite FKs `on delete cascade`. It belongs to the target, not the link (AC11). Soft delete, mode change and spouse rules come from `rsvp_cover` (`20261208200000_sposi_testimoni.sql:630-655`). The couple's label "non più tra i link attivi" is computed with the same rule.
- **Visibility switch:** a new one-row `gift_settings` table. It follows the `rsvp_settings` pattern (`20261204100000_rsvp_couple.sql:24-57`), but under the `gifts` permission because `rsvp_settings` belongs to the RSVP area. A missing row means off, so AC1 needs no backfill.
- **Authenticated writes:** the reservation table is SELECT-only for `authenticated`. "Togli" and the restore that "Annulla" triggers go through RPCs that check `gifts/write`. The reasons: `gifts` has no delete action (D11 of FEAT-2026-009), and the matrix forbids a direct hard DELETE on live rows (`supabase/tests/qa_catalog_matrix.test.sql:352`). The table also goes into `qa_tables` and `tests/acceptance/support/matrix.ts`.
- **Public read:** extend `rsvp_page` with the `gifts` block instead of adding a read RPC. That keeps one token resolve and one snapshot. Old code drops the key (`src/features/rsvp/public-rpc.ts:126-143`), and an old schema has no key, so there is no section (NFR compatibility). The new write RPC returns the same block, so a no-JS POST re-renders with fresh states. On the couple side, a missing table or RPC (deploy race, `.github/workflows/migrate.yml:21-66`) must degrade to "no reservations" and must not break /regali.

## ARC-9 (note) — The couple's page freshness
- `/regali` is dynamic and refreshed only by the couple's own actions (`src/features/gifts/actions.ts:34`). A guest action cannot refresh an open couple screen, and `revalidatePath` from the public action would do nothing useful. The couple sees new reservations on the next navigation or reload. A stale "Segna promesso" is caught by ARC-7's trigger. Realtime is not needed and is out of scope. One line in AC8 would set the expectation.

## ARC-10 (note) — Limit of 5 is checked only when the guest reserves
- Restoring a deleted item, the couple's "Annulla" of a removal, or a reservation surviving a group/person change can leave a recipient with 6 or more. Do not block those cases: the limit is anti-abuse, not an invariant. Persons who later join a "together" group are separate recipients (AC11), so a family can hold more than 5 overall.

## ARC-11 (note) — Neutral page on a late action is a 200
- A server action cannot change the HTTP status (ADR-0003 §6, `src/features/rsvp/public-actions.ts:19-20`). For AC7's "anche su un'azione partita prima", the response is the neutral content with status 200, as for the RSVP submit.

## ARC-12 (note, question-for-developer) — No-JS gift action and an unsaved RSVP form
- Without JavaScript, every "Lo regalo io" is a full POST plus a re-render, so any unsaved changes in the RSVP form on the same page are lost. **Question:** acceptable? Proposed answer: yes. The list section sits after the RSVP form and has a short hint, with the details left to the designer. With JS, the two forms are independent.

## ARC-13 (note) — Audit and Novità already fit AC13
- `audit_log.actor_id` is nullable and filled from `auth.uid()` (`20261201100000_core.sql:227, 311-327`), so guest writes are logged with a null actor ("invitato"). The audit excludes nothing personal, because the row has only ids. Novità drops null actors and whitelists tables (`src/features/home/data.ts:381-383`), so the new table stays off that whitelist. Recipient names for the couple come from `guests` / `guest_groups` under RLS. That is fine for partners. A future role with only `gifts/read` would see no name.

## Risposte F1
- ARC-1 accettata: AC12 aggiunge un solo sì/no "limite raggiunto"; nulla quando la lista è spenta o vuota.
- ARC-2 accettata: AC7 con contatore separato; domanda confluita in D10 (proposta: sì, 20/15 min, blocco solo sulla lista).
- ARC-3 accettata: AC6 esteso e nuovo BR10 (ricevuto, eliminazione, cambio di tipo).
- ARC-4 accettata: NFR Sicurezza chiede l'ADR in F2, approvato al Gate B.
- ARC-5 accettata: AC11 ("Annulla importazione" non elimina chi ha scelte).
- ARC-6 accettata: AC3 (azione esplicita prenota/annulla, idempotente, esiti "Lo regali già tu" / "È di nuovo disponibile").
- ARC-7 accettata come dettaglio F2; BR9 (le scelte non toccano la `version`).
- ARC-8 accettata come dettaglio F2; NFR Compatibilità aggiunge `/regali` senza prenotazioni su schema vecchio.
- ARC-9 accettata: riga in AC8 (nessun tempo reale; tempo reale in Out).
- ARC-10 accettata: BR7.
- ARC-11 accettata: AC7 (contenuto neutro con stato 200).
- ARC-12 accettata: confluita in D9 (proposta: sì, con la riga di avviso e la sezione fuori dal modulo, AC2/AC3).
- ARC-13 accettata: nessun cambio (AC13 già coerente).
