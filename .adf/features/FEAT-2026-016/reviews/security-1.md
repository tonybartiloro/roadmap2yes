# FEAT-2026-016 — security review, round 1

Verdict: approved with should-fix (no blocking finding). SEC-1 should be fixed (or consciously rejected) before F3 closes.
Scope reviewed: `141efa5..HEAD`, step S1 (T1 migration `20261219100000_gift_reservations.sql` + pgTAP/QA tests). Read against ADR-0008, ADR-0003, brief AC11/AC12/AC13, plan P2-P4/P7/P8 and the current bodies of `rsvp_page`, `gift_items_guard_kind`, `undo_guest_import`. Static review; the suite was not run (the coordinator runs `adf verify`).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| SEC-1 | should | `20261219100000_gift_reservations.sql:538-541`, `:57` | `undo_guest_import` protects people with choices, but the final `delete from guest_groups` only checks "no members". A batch group left with zero member rows (members hard-deleted one by one with "Elimina definitivamente") that holds a reservation is deleted, and the `on delete cascade` FK (`:57`) wipes the choice. AC11 says "Annulla importazione non elimina gruppi o persone con scelte"; the header comment (`:498-500`) claims the same. The test (`guests_import.test.sql`) covers only groups that still have members. | Silent loss of the couple's data through a path that has no gifts/write check, against an explicit AC. | Add `and not exists (select 1 from public.gift_reservations x where x.group_id = gg.id)` to the group delete, and a pgTAP case "empty batch group with a choice stays". | fixed in 1f5afb0 | ✅ |
| SEC-2 | note | `:60-62`, `:174-178`, `:105-106`, `:472-473` | Every lookup on the public hot path is `where r.item_id = i.id` (3 correlated `exists` per item in `rsvp_gifts_json`, run on every page load by anyone with a token). The only indexes on `item_id` are partial (`where kind='item'`, `where group_id is not null`, `where guest_id is not null`); the planner cannot use them for these predicates, so each is a scan of the whole table (all weddings). Tiny today. | Cost grows with all weddings, on an unauthenticated surface; cheap to prevent. | Add a plain `create index gift_reservations_item_idx on public.gift_reservations (item_id)`. | fixed in 1f5afb0 | ✅ |
| SEC-3 | note | `:303-346`, `:293-295` | Calls with a WORKING link and a bad `p_op` / null `p_item_id` raise `invalid_choice` (P0001) before the limiter, so malformed calls are not counted; and the answer differs from the neutral one. Not a leak (only a token holder sees it) and the server wrapper is the only caller. | Make sure the `public-rpc.ts` wrapper validates uuid and `op` first and maps any P0001 to the neutral/400 page without logging the token, the item id or the message (ADR-0008 s.10). | Check in the app review of S2/S3; no change in the migration. | handed to S2 (wrapper) | ✅ here, re-check in S2 |
| SEC-4 | note | `:337-341`, ADR-0008 Consequences | The accepted residual (forwarded link: up to 5 Regali, 20 actions per 15 min) covers Regali only. Quote have no cap: a forwarded link can also join every Quota (20 actions per window). Same trust boundary as the Gate B decision, but not written down. | The developer decided on "5 Regali"; the Quote case was not in front of them. | One line in the ADR residual (or a cap if the developer wants one). | handed to architect (ADR-0008 in T9) | ✅ here, re-check in T9 |
| SEC-5 | note | `:164-198`, `:322-334`, `:477-481` | The "taken" predicate is written three times (page, choose, restore) and the constant 5 twice (`limit_reached`, `limit`). ADR already warns they must change together. | Drift between the page state and the write outcome would turn into a leak (`taken` vs `available`) or a false "available". | Optionally factor a `private.gift_item_taken(item)` and a constant function, as `rsvp_limits()` does. Not blocking. | fixed in 1f5afb0 | ✅ |
| SEC-6 | note | `:30-38`, `core.sql:325-336` | `gift_settings` has no `id` column, so its audit rows get `row_id = null` (`audit_row` reads `id`/`user_id`). The audit is complete but not keyed by row. | AC13 (who, when, operation) still holds through `wedding_id`; only traceability per row is lower. | Accept, or have `audit_row` fall back to `wedding_id`. | no change: audit by wedding_id is enough for AC13 | ✅ |

## Checked and found sound (no finding)
- **Definers.** All five new public functions, `rsvp_page`, the three `private` definers and the two guards pin `search_path = pg_catalog, pg_temp`; objects are schema-qualified (`extensions.digest`, `auth.uid`, `public.*`). `create or replace` keeps signature, mode and grants; the bodies of `rsvp_page`, `gift_items_guard_kind`, `undo_guest_import` match the previous ones plus the intended change (verified against the earlier migrations).
- **Grants.** `rsvp_gift_choose`: service_role only (PUBLIC, anon, authenticated revoked, catalog tests for each). Couple RPCs: authenticated only, anon/PUBLIC revoked. Tables: `select` to authenticated only, no column or table write grant, no anon privilege (default privileges also revoked in core), one SELECT policy per table with `has_permission(.., 'gifts','read')`; no view depends on them.
- **Tenancy.** Item lookup always `i.id = p_item_id and i.wedding_id = <link wedding>`: foreign and random ids follow the same code path (`gone`, byte-identical answer, tested) and a foreign item is never locked. Composite FKs `(item_id, wedding_id, kind)`, `(group_id, wedding_id)`, `(guest_id, wedding_id)` make a cross-wedding row impossible even for the owner; restore with a foreign recipient ends in `target_gone`, remove with a foreign id in `already_removed`. Couple RPCs take the wedding from `current_wedding_id()`, never a parameter.
- **Leaks.** Closed key set (page, block, item, answer) with sentinel scans; `taken` is one branch for promised/received/reserved; `mine` covers received (BR3); funds never carry a goal; `limit_reached` and `limit` only reflect the caller's own recipient; neutral answer is exactly `{ok:false}` with no `gifts` key; `list_off` is decided before any item is read.
- **Limiter.** Own key `digest('gifts:'||link)` (cannot collide with the answers' key); tested that 21st action is blocked while `rsvp_submit` on the same link still passes and the reverse. Counted before writes under the row lock. IP limiter unchanged for invalid links.
- **Locks.** Guest path: limiter row, then advisory(recipient), then item `for update`; couple paths: item only (UPDATE, `for update`) and never the advisory lock; one item per request; FK cascades from guest/group deletes do not take item locks. I found no cycle. The promised/kind guards run after the row lock (BEFORE UPDATE fires after the tuple lock; READ COMMITTED re-reads), so the sequential tests mirror the concurrent outcomes. A token holder can only contend on their own recipient (rate-limited 20 per 15 min).
- **Audit.** Only ids and enum values (no name, no label, no token); actor null for the guest; cross-wedding read of audit tested.
- **undo_guest_import** otherwise cannot delete choices: protected people (own choice, or in a group with a choice) are excluded from the candidate delete; permission is still `guests/delete`.
- **Input.** Guest controls only `item_id` (uuid) and `op` (closed list); item `url` is constrained to `https?://` in the table, name/url reach the page only through the closed block.

## AC coverage (security-relevant)
AC1 ✅ (qa_gift_reservations_security A, F) · AC11 ✅ after round 2 (empty-group case fixed and tested) · AC12 ✅ (key sets, sentinels, grants, RLS, neutral answers, per-actor matrix) · AC13 ✅ (audit tests J; SEC-6 accepted) · D10 limiter independence ✅.
Not provable in pgTAP: real concurrent races (ADR-0008 delegates them to the acceptance `Promise.all` tests in later steps; keep them as a gate).

## Questions for the developer
1. SEC-1: confirm the intended behaviour for an empty batch group with a choice (my reading of AC11: it stays).
2. SEC-4: do you want Quote to be covered by the accepted residual, or capped?

## Risposte
- SEC-1 → fixed in 1f5afb0 (group with no members but with choices is kept and counted in skipped; pgTAP case added).
- SEC-2 → fixed in 1f5afb0 (plain index on item_id).
- SEC-3 → not mine (S2 wrapper).
- SEC-4 → not mine (ADR residual line, architect).
- SEC-5 → fixed in 1f5afb0 (shared private helpers and limit constant).
- SEC-6 → no change: audit by wedding_id is enough for AC13.

## Round 2
Read: commit 1f5afb0 only (migration, `gift_reservations.test.sql`, `guests_import.test.sql`) and the answers above.

- SEC-1 closed. The group delete now also requires `not exists` a reservation, and such groups are counted in `skipped` (same condition, so counts and deletes agree). New pgTAP case: an empty batch group with a choice stays, counts as skipped, keeps its choice.
- SEC-2 closed. Plain `gift_reservations_item_idx (item_id)`.
- SEC-3 closed here, moved to the S2 wrapper review (check there: uuid/op validation, P0001 mapped to the neutral page, no token or id in logs).
- SEC-4 closed here, moved to the architect (ADR-0008 residual line in T9: Quote uncapped).
- SEC-5 closed. `gift_item_taken`, `gift_live_choices` and `gift_limit` replace the duplicated predicates in page, choose and restore with the same logic. All three pin `search_path = pg_catalog, pg_temp` and are in the `revoke all ... from public, anon, authenticated`. Checked in the local catalog: anon, authenticated and service_role have no EXECUTE on them (reached only through the definers). `gift_item_taken` is not scoped by wedding, which is fine: every caller passes an id already locked and scoped to the wedding. New test: a deleted item stops counting toward the limit.
- SEC-6 closed (accepted: AC13 holds through `wedding_id`).
- Side change reviewed: a `foreign_key_violation` on the guest's insert now answers the neutral `{ok:false}` (recipient deleted meanwhile), like a dead link; the sub-transaction rolls the insert back and no detail leaks. Fine.

Verdict round 2: approved. Open findings: none (SEC-3 to re-check in S2, SEC-4 in T9).
