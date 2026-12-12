# Security review 1 - FEAT-2026-015 (R-14), step S1

Reviewer: adf:reviewer. Scope: migration `20261212100000_operators.sql`, pgTAP `operators.test.sql` and
`qa_operators_security.test.sql`, server code `operators-data.ts`, `actions.ts`, `schemas.ts`, `budget/costi/page.tsx`.
Read-only review; no test run.

**Round 1 verdict: approved with 1 should-fix (process) and 5 low/info notes. No blocking finding.
Round 2 verdict: approved, all SEC closed (see the end of the file).**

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

| ID | Sev | Where | Finding and fix | Owner | Status |
|---|---|---|---|---|---|
| SEC-1 | Should (Medium, process) | `docs/adr/` (no 0007); migration header l.22-24 | The ADR `0007-operatori-conteggio-fra-aree.md` is planned in F3 but did not exist. The decision "a `budget` aggregate is readable with `decisions/read` through a DEFINER integer" must be recorded before release, with the accepted exposure (one integer, own wedding, no names) and the rule "no other budget-derived number crosses areas". Fix: draft and accept the ADR before the PR. | architect / coordinator | closed (R2) |
| SEC-2 | Low | `qa_operators_security.test.sql:251-281` | The RPC matrix had no hostile jsonb case: extra keys in `p_cost` (`id`, `version`, `deleted_at`, `created_by`) must be ignored; a null element in `p_roles`; `included` not a boolean (22P02). Fix: add the assertions. | T1 / QA | closed (R2) |
| SEC-3 | Low | `operators-data.ts:184-186` | After the RPC commits, the follow-up `select id, version` could fail and the action would return an error although the cost exists; a retry duplicates it. Fix: return the id from `created.data` with version 1. | T4 | closed (R2) |
| SEC-4 | Info | migration header l.7-10 | The 99 limit is a consistency cap, not a storage quota (create/delete cycles grow soft-deleted rows; each insert writes an audit row). Same as `other_costs`. Accept and document. | T1 (comment) | closed (R2) |
| SEC-5 | Info | migration l.19 (audit), role field | Free-text role goes into the append-only `audit_log`; a user may type a person name. D10 "role only", same trade-off as cost names. Mitigation: hint "ruolo, non il nome". | T5 | closed (R2) |
| SEC-6 | Info | `operators-data.ts:34,86`; `page.tsx:41` | `weddings.select id limit 1` has no `order by`, while `current_wedding_id()` orders by `created_at`. Equal with one wedding per user (R1); existing pattern, note for a multi-wedding feature. | none | accepted, no action |

## Risposte T1
- SEC-2: fixed in `operators.test.sql` (not in QA's file): extra keys `id`, `version`, `deleted_at`, `created_by` are ignored (own id, version 1, live, `created_by` = caller), a null role element gives 23502 with nothing left, a non-boolean `included` gives 22P02 with nothing left.
- SEC-4: sentence added to the migration header: 99 is a consistency cap, not a storage quota.

## Risposte T4
- SEC-3: fixed. `createCostWithOperators` returns `{ id: created.data, version: 1 }` right after the RPC succeeds; no follow-up read, so no retry duplicate.

## Round 2 (reviewer)

Read diff 8cb9f89..HEAD (supabase, other-costs, ADR). All SEC closed, no new finding.
- SEC-1: ADR-0007 states the DEFINER integer, the accepted exposure, the "no other cross-area number without an ADR" rule and the compliance tests. Its status is `proposed`: the developer sets it to accepted at the PR.
- SEC-2: `operators.test.sql` covers ignored extra keys (own id, version 1, live, created_by the caller), null role (23502), non-boolean `included` (22P02), each with rollback checks.
- SEC-3: result `{id, version: 1}` returned with no follow-up read; the new `create` context maps 23503 to `category_deleted`, never the foreign-supplier text.
- SEC-4/SEC-5: recorded in the migration header and ADR points 5-6; the hint "Il ruolo, non il nome della persona." is cited in the ADR (T5 UI not re-read in this round). SEC-6 stays info.
- New in round 2 and checked: `seq bigint generated always as identity` is outside the insert/update grants and a test asserts 428C9 on write; only the index changed. Info: it is a global counter, so its gaps show total insert volume across weddings (negligible; never expose `seq` in an API response).
