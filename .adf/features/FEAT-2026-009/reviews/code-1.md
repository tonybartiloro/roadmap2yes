# FEAT-2026-009 — code review, round 1

Verdict: approved (0 blocking, 2 should, 5 notes). Round closed: all should items and notes fixed and verified in `1a28b7f` and `a9d6db8`; REV-3 stays an accepted note.
Scope reviewed: step S1 plus T7 early: `aaf3893` (T3 domain), `cb2e2fb` (T2 migration, pgTAP, core_schema, types), `5ca3407` (T7 bar); fixes read in `1a28b7f` and `a9d6db8`. Unit tests run: `src/domain/gifts` and `src/components` green (91, before the fixes). Not run by me: `db:reset`, `db:test` (coordinator reports 2874 green), e2e.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should (T7) | `src/app/(app)/layout.tsx:2,21-22`, `src/components/AppNav.tsx:1,27-29` | The server layout imported the **values** `GUESTS_HREF`/`GIFTS_HREF` from `AppNav.tsx`, a `"use client"` module: in a Server Component that is a client reference, not the string. Fragile and new; no test covers the layout. | A silent failure would show or hide the wrong items only on the real server path. | Move the constants to a module without `"use client"`; e2e (T11) covers users without gifts / guests. | Fixed: constants moved to `src/components/nav-routes.ts`, imported by AppNav and layout. Dev-server check not done; e2e coverage is T11's. | ✅ verified (`nav-routes.ts`, both imports) |
| REV-2 | should (T2) | `20261207100000_gifts.sql:90-99` | `SELECT ... true INTO ... v_found` left `v_found` null when no row matched, so `if not v_found` did not return; correct only by accident. | A future edit would make a missing or foreign item a decision on NULLs. | Use `if not found then return new;`. | Fixed: `if not found`, `v_found` removed. | ✅ verified (diff a9d6db8: early return for off list, `found` after the select) |
| REV-3 | note (T2) | `20261207100000_gifts.sql:93-96` | `BEFORE` triggers run before the RLS `WITH CHECK`: a foreign `wedding_id` plus a foreign `item_id` could make the DEFINER guard answer a P0001 code instead of `42501`. Needs two random UUIDs; Invitati's guard has the same shape. | Theoretical cross-tenant state oracle. | No change required; T4 may add a case (never P0001) and T12 notes the accepted risk. | Accepted as a note (T4/T11 may add a case). | ❌ open note, no action |
| REV-4 | note (T2) | `gifts_model.test.sql` | Missing the UPDATE path "move onto a fund without amount"; header should say single-row statements. | Closes the last guard branch. | One pgTAP case; header sentence. | Fixed: case added (plan 118), header comment added. | ✅ verified (diff a9d6db8) |
| REV-5 | note (T3) | `received.ts`, `state.ts`, `fund.ts` | (a) `receivedFor` untested, `fundText` outside the T3 list; (b) `whatLabel` `""` for a missing linked item; (c) `eligibleItems` leaves a deleted current item out of the edit form (BR4). | Hole the UI meets in T10. | Tests, fallback, handle the current item. | Fixed: `receivedFor` test; `whatLabel` falls back to `what` then "Fuori lista"; new `currentItemOf(received, items)` for the read-only deleted item; `fundText` kept for T9. | ✅ verified (diff 1a28b7f) |
| REV-6 | note (T7) | `layout.tsx:11-15` | JSDoc line over 100 columns. | Style. | Re-wrap. | Fixed: re-wrapped. | ✅ |
| REV-7 | note | `nav-visibility.ts:35-46` | Verified: fail-open per area, explicit `false` hides only that item, old schema hides "Regali" while `/regali` shows `not_migrated`. No finding. | — | — | — | ✅ |

## What was checked and is fine
- Migration: additive, one transaction; RLS on; policies only for `authenticated` with `gifts` read/write; no DELETE grant or policy; nothing for `anon`; column grants as planned; composite FK blocks cross-wedding links; checks match the plan and P9.
- Guards: `SECURITY DEFINER`, `search_path = pg_catalog, pg_temp`, schema-qualified, `revoke all` for `public/anon/authenticated` (tested); semantics match plan and QA-2; trigger order harmless; each statement locks its own row plus one item, the kind guard does not lock received; race outcomes hold under read committed.
- Audit: exclusions via `tgargs`, allowlist tests fail on a new unclassified column, sentinel absent from `audit_log`. Types match the DDL; `core_schema.test.sql` lists correct.
- Domain: exact integers, `BigInt` percent rounded down, P8, summary excludes deleted, stable sort, injected `today`, Rome day-change cases, limits at 1e11 x 200/1.000.
- Bar: `hiddenHrefs`, `min-w-11 flex-auto whitespace-nowrap`, `text-[11px] min-[360px]:text-xs` with `lg:text-base` last in the compiled CSS (Tailwind 4.3.5); 7 x 44 px = 308 px fits 320.

## AC coverage
AC3 ✅ · AC4 ✅ · AC5 ✅ · AC6 ✅ (UI form later) · AC7 ✅ · AC8 ✅ · AC9 ✅ · AC12 ✅ data layer (full matrix is T4) · AC1 ◐ (component test; 320/360/375 px in T11) · AC14 ◐ (DB link check; UI/network in T9/T11) · BR1-BR5, BR8 ✅ at domain/database level (BR8 enforced by T5).

## Questions for the developer
1. REV-5c: answered by `currentItemOf`; T10 shows the deleted item read-only. Closed.
2. REV-1: layout path not yet checked in a dev server; the constants move removes the risk and T11 e2e will cover users without gifts / guests. Closed.
