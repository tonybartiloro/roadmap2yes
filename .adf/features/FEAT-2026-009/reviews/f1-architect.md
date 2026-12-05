# F1 challenge — architect — FEAT-2026-009 Lista nozze

Verdict: feasible within the current architecture (two wedding-scoped tables, RLS, triggers, versioned updates, existing export). No new dependency or service; free-tier impact negligible (~1.200 rows). D1, D2, D4, D7, D9, D10 are sound. 0 blocking · 7 should · 4 note · 1 question-for-developer.

## ARC-1 (should) — Deleting an item: keep the pointer, do not rewrite the received
- **Evidence:** BR4/AC10 ask to turn the received into "fuori lista" with "Cosa" = item name, and the Annulla to restore the links. That is a multi-row write needing an RPC plus an undo RPC (as `guests_bulk`/`guests_bulk_undo`, `20261202100000_guests.sql:325-458`). Guests already solve the same case with soft delete keeping the pointer ("no group" is computed as `id is null or the element is deleted`, `guests.sql:9-10`).
- **Proposal:** soft delete the item (`deleted_at`), received keep `item_id`; the app shows a received whose item is deleted as "fuori lista" with the item's name; Annulla = restore one row through the existing pattern. Reword BR4/AC10 as behaviour ("they show as fuori lista with the item's name"), not as a data rewrite. The JSON export keeps `itemId` pointing to a `giftItems` row marked `deleted: true`.

## ARC-2 (should, question-for-developer) — `gifts/delete` has no use without a definitive delete
- **Evidence:** in Guests the `delete` action only gates the HARD delete of rows that are already soft deleted (`guests.sql:11-12, 240-241`; "Elimina definitivamente", `src/features/guests/data.ts:530-534`). Soft delete runs under `write`. The brief has only Annulla, with no "Eliminati di recente".
- **Proposal:** area `gifts` with `read`/`write` only, like `budget` (`20261201100000_core.sql:263-269`); soft delete under `write`; update AC12 and the permissions table. **Question:** do we need a definitive delete for gifts? Proposed answer: no, out of scope. Deleted rows (giver names included) stay in the database and are exported marked as deleted, as Guests does today. Personal household use; the "Dati di terzi" text in the export guide covers it.

## ARC-3 (should) — Rules across the two tables need guards, also against both partners acting at once
- **Evidence:** BR3, BR5 and AC12 depend on the item's kind and state, which live in the other table. `versionedUpdate` only protects UPDATEs (`src/lib/supabase/versioned-update.ts:74-103`), so two "Segna ricevuto" on the same Regalo, or a received added while the other partner deletes or retypes the item, slip past it.
- **Proposal (detail at F2):** a partial unique index for one live received per Regalo (kind denormalised on the received row, or a guard trigger). A trigger refuses links to a deleted item with `FOR SHARE`, like `guests_guard_refs` (`guests.sql:139-166`). Changing the kind is refused while live received exist. Stable codes `P0001` (`item_already_received`, `item_deleted`, `kind_locked`) map to clear messages. Restoring a received can hit the unique index too: give it the same message. Add to AC11: "second Segna ricevuto on the same Regalo → clear message, never a generic error".

## ARC-4 (should) — "Not in the future" cannot be a database check
- **Evidence:** a CHECK cannot use `now()` (not immutable). The e2e clock moves "today" through the `r2y-test-now` cookie (`project.md → Tests`), which the database ignores.
- **Proposal:** "not in the future" for the received and thanked dates is validated by the app (zod with the injected `today`). The database checks only what lives in the row: `thanked_on >= received_on`, amounts, kind, link. Consequence for AC8: moving a received date after its thanked date must give a field error. AC12 stays as it is.

## ARC-5 (should) — 1.000 received exceed the PostgREST page
- **Evidence:** `max_rows = 1000` (`supabase/config.toml:14`). 1.000 live received plus the deleted ones are more than one response, so the summary would undercount without any error. Guests use paged reads for this (`src/features/export/data.ts:76`).
- **Proposal:** paged reads for the received in the page and in the export. Show the list in slices with "Mostra altri" (`ShowMore.tsx`). The 200/1.000 limits are checked by the app, like location costs (`CostsSection.tsx:120`). No count trigger: a race can exceed a limit by one, which is harmless.

## ARC-6 (should) — 7th item in the bar at 320 px
- **Evidence:** today each item gets 320/6 ≈ 53 px; with 7, ≈ 45.7 px (`AppNav.tsx:68`, `flex-1 px-0.5 text-xs`). "Percorso" at 12 px is about 50 px wide (estimate), so it is likely clipped or wrapped. `showGuests` is a single boolean (`AppNav.tsx:49-56`, `src/app/(app)/layout.tsx:19`).
- **Proposal:** the designer measures before Gate A (12 themes, 320 px) and keeps the D8 fallback ready. Technically: replace the boolean with a set of hidden routes, and check `gifts/read` alongside `guests/read` (`Promise.all`, same 1.5 s fail-open, `src/components/guests-nav.ts:5-13`), so no extra wait. Fail-open means the item may show by mistake: the page must handle a denial or the old schema with its message (NFR compatibility).

## ARC-7 (should) — Audit exclusions: list the columns, the link included
- **Evidence:** the audit exclusion is a deny-list (`guests.sql:14-16`, `core.sql:311-340`), and `audit_log` is append-only, so a slip cannot be cleaned up (`core.sql:300-303`).
- **Proposal:** exclude `gift_items`: name, url, notes, promised_by; `gifts_received`: giver, what, notes. A link can contain names (personal registries, tracking), so it goes on the list too: add "link" to AC14. Add a pgTAP allowlist of the structural columns, like `guests_model.test.sql`. Amounts, kind, dates and `item_id` stay: an amount without a name says nothing about who gave it.

## ARC-8 (note) — Export details
Follow Guests: deleted rows in the JSON with `deleted`/`deletedAt` (`src/domain/export/types.ts:59-73`, `build.ts:225`). Add `id` to `giftsReceived`. A missing table gives empty arrays (`NOT_MIGRATED_CODES`, `data.ts:125`). The CSV leaves out deleted rows, like Budget (`build.ts:74,97`), and goes through `toCsv`, which neutralises formula injection in "Da chi" and "Cosa" (`csv.ts:14-16`). Add a 5th entry to `ExportPanel.tsx:14-37`, and add gifts to the "Dati di terzi" paragraph of `esportazione.md:30`. Suggested additions to AC13: `deleted`, the received `id`, and that the CSV leaves out deleted rows.

## ARC-9 (note) — Money and links
Use `bigint` columns, `between 0 and 100000000000`, like Budget (`20261201300000_budget_notifications.sql:60,82`); received amount > 0. Worst-case sum: 1.000 × 1e11 = 1e14, below 2^53, so exact sums in `number` work; formatting uses the existing helpers (`src/lib/money.ts`). For links: database check `^https?://` with length ≤ 2000, rendered with `target="_blank" rel="noopener noreferrer"`. AC14 "no request to the links" also rules out prefetch, favicons and previews.

## ARC-10 (note) — Item state is computed, "promised" is kept
Regalo state = "Ricevuto" if a live received is linked, otherwise "Promesso" if `promised`, otherwise "Da regalare". The promised fields stay when the gift is received, so deleting the received goes back to the previous state (AC4) with nothing to restore. The database allows `promised` only when kind = item (BR5).

## ARC-11 (note) — Size: M at the upper limit
Scope: 2 tables, about 3 guard triggers with pgTAP, a page with summary, list and filter, 2 forms with conflicts, the bar, JSON + CSV export, Guide. One PR is still reasonable, delivered in steps. If something has to give, the cheapest cuts touch no data: "Regali (CSV)" (D9) and the Invitati suggestions (D4).

## Risposte del product-owner (2026-12-05)
- ARC-1 accettata: BR4 e AC10 descrivono il comportamento (ricevuti mostrati fuori lista col nome della voce), non una riscrittura; soft delete con puntatore.
- ARC-2 accettata: area `gifts` solo read/write (tabella permessi, AC12); eliminazione definitiva → domanda D11, proposta "no" (Out, BR9).
- ARC-3 accettata: AC11 (messaggio chiaro sul secondo "Segna ricevuto", anche da ripristino; voce eliminata) e AC12 (collegamento a voce eliminata, cambio di tipo con ricevuti).
- ARC-4 accettata: BR2 (futuro controllato dall'app), AC8 (errore sul campo se la data del regalo supera quella del ringraziamento), AC12 (ringraziato ≥ ricevuto).
- ARC-5 accettata: AC7 "Mostra altri", NFR letture a pagine, BR8 limiti controllati dall'app.
- ARC-6 accettata insieme a DES-1: AC1 con soglia di accettazione, D8 con 11 px e alternativa; NFR compatibilità (voce comparsa per errore).
- ARC-7 accettata: AC14 elenca le colonne escluse, link e "promesso da" compresi, con test sulle colonne ammesse.
- ARC-8 accettata: AC13 con `id`, `deleted`/`deletedAt`, array vuoti, CSV senza eliminati e protetto dalle formule; "Dati di terzi" in Scope.
- ARC-9 accettata: BR1, AC14 (né anteprime né prefetch).
- ARC-10 accettata: AC4 (stato calcolato, promesso conservato), AC12 (promesso solo su Regalo), BR5.
- ARC-11 accettata: D12 indica l'ordine dei tagli (CSV, poi suggerimenti).
