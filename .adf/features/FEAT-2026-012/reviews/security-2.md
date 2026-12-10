# Security review 2 - FEAT-2026-012, F3 / S4 (T10 migration)

Scope: commit 7d39447 (`supabase/migrations/20261210200000_party_prices.sql` and its pgTAP). Read-only review; no test run.

**Verdict: approved** (0 blocking, 0 should, 2 nits).

## Checked and found correct

- **Functions keep their definition.** `options_before_write` and `options_after_write` stay `plpgsql`, `security definer`, `set search_path = pg_catalog, pg_temp`, as in their newest definitions (`20261206100000` and `20261205100000`). `location_estimate_counts` stays `stable security definer` with the same `search_path` as `20261208200000`. `create or replace` with an unchanged signature keeps the owner and ACL, and no migration adds a grant to the two private triggers. The original `revoke all ... from public, anon, authenticated` plus `grant execute ... to authenticated` on `location_estimate_counts` (`20261205100000:350-351`) therefore still stands. Anon is still refused (42501) by the existing tests in `qa_location_costs_security`.
- **Counts function.** The guard is unchanged (`auth.uid()`, wedding, `has_permission(guests, read)`, else null). The scope is unchanged (`g.wedding_id = v_wedding and g.deleted_at is null`). The two new keys are only `count(*) filter` integers per category: no name, id or per-person value (BR10). The tests assert the exact key set and the absence of names. `guestList` and `yes` still include party people (BR8).
- **BR2 and the deleted-row guard.** The `cost_items_writer` handshake and the BR2 guard are intact, and a diff against `20261206100000` shows only the party additions. The deleted-row tuple now includes the three party prices on both sides, so a deleted option cannot be edited through them. The costs-only-on-location check includes them (`costs_location_only`).
- **Grants.** The three price columns get `insert` and `update` for `authenticated`, the same as `price_*_cents`. The three `manual_party_*` columns get the same as `manual_*`. There is no grant to anon, and RLS is unchanged (decisions/write). The check ranges match (`0..1e11` for money, `0..9999` for headcount), and both are tested at and over the cap. The catalog tests (`core_schema`, `qa_catalog_matrix`) list the new columns in the exact insert/update sets.
- **History (AC16).** `party_prices` is recorded as a field name only, with a separate `if`. The test proves no amount appears in the payload and that an unchanged update writes no event.
- **Reachability.** The anon RSVP RPCs read only `o.title` and `o.comune` from `decision_options`. The party prices are not exposed on the public page.

## Findings

### SEC-1 - nit - `supabase/tests/location_costs.test.sql:739` (section 12)
No test pins that the three redefined functions keep `prosecdef`, `proconfig` and `proacl` after the migration. The generic catalog tests and the anon 42501 case cover this only indirectly. A future `create or replace` that drops `security definer` or the `search_path` would not be caught here. Fix (optional): one `has_function_privilege` / `pg_proc` assertion for `location_estimate_counts`.

### SEC-2 - nit - `supabase/migrations/20261210200000_party_prices.sql:192`
The comment says "A spouse is never party (check)". That is correct (`guests_party_only_check`), but the counts function relies on it only for the semantics of `spouses`. Nothing is wrong; this is noted because the dependency on the 20261210100000 migration is the reason for the ordering, and the header already says so. No action needed.

## Questions
None.
