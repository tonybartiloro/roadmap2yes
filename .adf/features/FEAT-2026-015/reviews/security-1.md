# Security review 1 - FEAT-2026-015 (R-14), step S1

Reviewer: adf:reviewer. Scope: migration `20261212100000_operators.sql`, pgTAP `operators.test.sql` and
`qa_operators_security.test.sql`, server code `operators-data.ts`, `actions.ts`, `schemas.ts`, `budget/costi/page.tsx`.
Read-only review; no test run.

**Verdict: approved with 1 should-fix (process) and 4 low/info notes. No blocking finding.**

## What was verified (no finding)

- DEFINER hygiene: guard, count and the two redefined trigger functions pin `search_path = pg_catalog, pg_temp`, qualify
  every object (`public.`, `private.`, `auth.`), no dynamic SQL. `options_before_write`/`options_after_write` differ from
  `20261210200000_party_prices.sql` only by the `operator_price_cents` lines (same security mode, search_path, BR2 and
  `cost_items_writer` handshake; `create or replace` keeps owner and grants).
- EXECUTE: guard revoked from public/anon/authenticated; count and RPC revoked from public/anon/authenticated and granted to
  `authenticated` only (default privileges in core.sql also revoke). Catalog tests A cover ACL, no PUBLIC entry, signature,
  single overload.
- Count: no argument; wedding from `private.current_wedding_id()` (auth), then `has_permission(decisions, read)`; else
  null; anon has no EXECUTE. Returns one integer. Tests: other wedding sees its own 3, spoofed argument gives 42883,
  `decisions/read` only gives the number but 0 rows from the table.
- RLS/grants: select `budget/read`, insert/update `budget/write`, wedding-scoped through `wedding_id`; no delete policy or
  grant; anon revoked; insert grant `(wedding_id, other_cost_id, role)`, update grant `(role, deleted_at)`; `other_cost_id`
  immutable (`guard_row('other_cost_id')`) and `wedding_id` immutable (core guard + no grant). Composite FK blocks a
  foreign supplier (23503, same text as "deleted" in the app: no cross-wedding existence leak).
- Guard order: trigger names fire bump_version, guard, row_guard, set_audit_cols; permission check (a) is the first read-free
  step, the supplier read is after it and wedding-scoped, the advisory lock precedes the count (c). No deadlock cycle found
  (locks: cost row FOR SHARE, then the per-wedding operator lock; cost guard uses a different lock key).
- RPC INVOKER: explicit column list, so unknown jsonb keys (`id`, `version`, `deleted_at`, `created_by`) are ignored;
  spoofed `wedding_id` fails RLS (42501), foreign category fails the FK; casts fail with 22P02/23514 and roll back all;
  the loop is bounded by the 99 limit even with a huge `p_roles`.
- Audit: role only, no amounts, no decision event (tests F, AC14). Actions: zod `safeParse` first, session from cookies,
  wedding id never read from client input (taken from the RLS-visible `weddings` row), deleted_at stamped server-side,
  fixed Italian messages by SQLSTATE/guard code, no DB text, no logging, no admin client.

## Findings

| ID | Sev | Where | Finding and fix | Owner |
|---|---|---|---|---|
| SEC-1 | Should (Medium, process) | `docs/adr/` (no 0007); migration header l.22-24 | The ADR `0007-operatori-conteggio-fra-aree.md` is planned in F3 (plan.md) but does not exist yet. The decision "a `budget` aggregate is readable with `decisions/read` through a DEFINER integer" must be recorded before release, with the accepted exposure (one integer, own wedding, no names) and the rule "no other budget-derived number crosses areas". Fix: draft and accept the ADR in this feature, before the PR. | architect / coordinator |
| SEC-2 | Low | `qa_operators_security.test.sql:251-281` | The RPC matrix covers roles, cross-wedding and rollback but not hostile jsonb: extra keys in `p_cost` (`id`, `version`, `deleted_at`, `created_by`) must be ignored; a null element in `p_roles`; `included` not a boolean (22P02). The code is correct today; the test would catch a future `jsonb_populate_record` refactor. Fix: add 3 assertions (cost created with default version 1, `deleted_at` null, `created_by` = caller; null role refused, nothing left). | T1 / QA |
| SEC-3 | Low | `operators-data.ts:184-186` | After the RPC commits, the follow-up `select id, version` can fail (network, 42501 on read race); the action then returns an error although the cost and its operators exist, and a retry duplicates the cost. Fix: map this failure to success with the id from `created.data` and version 1 (a new cost is always version 1), or have the RPC return `(id, version)`. | T4 |
| SEC-4 | Info | migration header l.7-10 | The 99 limit counts only LIVE operators of LIVE costs, so a writer can cycle create / delete (or add / soft-delete) and grow deleted rows without bound; each insert also writes an audit row. Same property as `other_costs` and the whole soft-delete model, writer is a member of the wedding, free-tier size only. Accept; add one sentence to the limit rule/ADR that 99 is a consistency cap, not a storage quota. | T1 (comment) |
| SEC-5 | Info | migration l.19 (audit), role field | The role is free text and goes into the append-only `audit_log`; a user may type a person name ("Marco"), which an erasure request could not remove from the log. D10 already decided "role only"; same trade-off as cost names. Mitigation: the sheet's hint/placeholder should say "ruolo, non il nome". Check in T5 review. | T5 |
| SEC-6 | Info | `operators-data.ts:34,86`; `page.tsx:41` | `weddings.select id limit 1` has no `order by`, while `current_wedding_id()` orders by `created_at`. With R1 (one wedding per user) they agree; if a second membership ever exists, the actions and the count could point at different weddings. Existing pattern (`data.ts:92`, `reads.ts:203`), not introduced here; no change now, note for the multi-wedding feature. | none |

## Risposte T1
- SEC-2: fixed in `operators.test.sql` (not in QA's file): extra keys `id`, `version`, `deleted_at`, `created_by` are ignored (own id, version 1, live, `created_by` = caller), a null role element gives 23502 with nothing left, a non-boolean `included` gives 22P02 with nothing left.
- SEC-4: sentence added to the migration header: 99 is a consistency cap, not a storage quota.

No blocking item. Re-review only SEC-1 (document) and SEC-3 (small code change) if the coordinator wants them closed in S1.

## Risposte T4
- SEC-3: fixed. `createCostWithOperators` returns `{ id: created.data, version: 1 }` right after the RPC succeeds; no follow-up read, so no retry duplicate.
