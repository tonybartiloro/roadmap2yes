# FEAT-2026-015 — code review, round 1 (closed in round 2)

Verdict: **approved** (round 2). Round 1 was: changes requested (0 blocking, 1 should, 5 notes, 2 questions).
Scope reviewed: step S1 (T1-T5 + QA 8d92276), `git diff 2605af9..HEAD -- src tests supabase`; round 2: `git diff 5c4bf53..HEAD`. Read-only, no test run. The security review `security-1.md` is separate (its SEC-2, SEC-3, SEC-4 are covered by the same round-2 changes: hostile-jsonb cases, `{id, version: 1}` without follow-up read, consistency-cap sentence in the migration header).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should | `20261212100000_operators.sql` RPC loop, index, `reads.ts` `loadOperators` | The RPC inserts all roles in one transaction: same `created_at` (`now()`), tie broken by random uuid, so the typed order of roles is lost after the first "Salva" (AC3 shows 3 roles then "e altri N"; AC5 summary). | Stable order is the visible contract of a list. | `seq bigint generated always as identity`, order by it, assert the typed order. | T1/T4: `seq` identity (not granted), index on `(wedding_id, other_cost_id, seq)`, `order("seq")`; pgTAP asserts `['Cuoco','Aiuto','Sala']` and `428C9` on insert/update of `seq`; integration test no longer sorts. Checked in the diff. | ✅ |
| REV-2 | note | `operators-data.ts` `createCostWithOperators` | The follow-up `select id, version` after the committed RPC could fail and invite a duplicate retry (= SEC-3). | Atomicity lost on the last hop. | Return `{id, version: 1}`. | Fixed: returns `{id: created.data, version: 1}`, no extra read. | ✅ |
| REV-3 | note | `operators-data.ts` `mapOperatorError` | `23503` always read as "costo eliminato", wrong in the create path. | Misleading text. | Context flag. | Fixed: `context.create` maps `23503` to `category_deleted`; both catch paths pass it. | ✅ |
| REV-4 | note | `OperatorsSection.tsx` `commitAdd` | Same status string twice is not re-announced. | a11y. | Clear then set. | Fixed (`""` then `setTimeout 0`), test observes the clear (MutationObserver). | ✅ |
| REV-5 | note | `sheet-form.ts` vs `schemas.ts` | Role messages written twice. | Drift. | Single source. | Fixed: `ROLE_EMPTY_TEXT`, `ROLE_TOO_LONG_TEXT` in domain `text.ts`, used by schema and sheet. | ✅ |
| REV-6 | note (S2) | `actions.ts` `refreshed` | Only `/budget` paths are revalidated, while S2 shows operator counts in Scelte. | AC10 parity. | Check in T6/T8. | Deferred to S2 (T6/T8) by the coordinator. | ❌ carried to S2 (not blocking S1) |

## Verified without findings (round 1)
- Limit and guard order, domain/SQL parity of counting, RPC atomic/INVOKER and not bypassing RLS, probe missing vs error, versioning/conflicts, trigger redefinitions identical apart from `operator_price_cents`, estimate domain, UI states (draft, limit with pending roles, read-only, focus, 44 px, 320 px), tests behavioural (none vacuous found).

## AC coverage (S1 scope)
AC2 ✅ · AC3 ✅ (order fixed) · AC4 ✅ · AC13 ✅ · AC14 ✅ operators (price conflict is S2) · AC15 ✅ probe/old schema (export is S2). AC1, AC5-AC12 are S2.

## Questions for the developer (answered)
1. AC7 (P alone with N = 0 gives `incomplete`, not `empty`): the coordinator kept the implemented behaviour and reworded AC7 in the brief. Closed.
2. Conflict on an operator deleted meanwhile: same behaviour as costs, explained by T5. Closed.

## Accepted deviation (not a finding)
After a successful create the sheet closes with "Costo salvato" (design said it switches to edit): coordinator accepted.
