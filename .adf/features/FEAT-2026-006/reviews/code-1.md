# FEAT-2026-006 — code review, round 1 (step S1)

<!-- kind: code. Reviewer: Sonnet 5.5. Original findings text: commit b9205ed. Closed after verification below. -->

Verdict: approved (all findings closed)
Scope reviewed: `git diff a1fb60c..HEAD -- . ':(exclude).adf'` (T2, T3, T4, `rls-api.test.ts`), then the fixes `d1fcc71`, `121151c`, `89db441`, `2a5d202`, and the REV-3 part of T5 (`0116d01`, `b133d91`).
Verification (round 1 close): `db:test` 30 files, 2550 tests PASS; vitest domain + money + parity guard 161 PASS; probe of REV-2 now prints "Open bar · solo se lo vuoi · a persona · € 0"; `typecheck`: no error at S1 files (the `model.test.ts:39` error is gone). It still reports 26 errors, all in the uncommitted T7 work in progress (`OptionInput.costCents`, `costText`, `OptionView.costCents` in `decisions/*`, `tests/integration/*`): not S1, but T7 must finish before any commit gate.

| ID | Severity | Evidence | Finding (short) | Response (author) | Closed |
|---|---|---|---|---|---|
| REV-1 | blocking | `model.test.ts:39` | Fixture lacked `cost_items` and `price_*_cents`; typecheck red | Fixed in `d1fcc71`. Error no longer reported. | ✅ |
| REV-2 | should | `text.ts:50-52` | Optional per-person line with no people gave " = € 0" | Fixed, test added. Reproduced fix with the probe. | ✅ |
| REV-3 | should | migration `:305-308`; T5 `setEstimate` | PostgREST upsert puts `wedding_id` in `SET` and fails with 42501 | `setEstimate` is update, then insert on 0 rows, retry update on `23505` (`data.ts:261-297`); real-client tests incl. concurrent first write (`b133d91`). Not an upsert. | ✅ |
| REV-4 | should | cases file, `items.ts`, pgTAP `:80` | `1e2` marked invalid but DB accepts it | Now `valid: true` in both engines, override removed, comments fixed. The change-log sentence is the coordinator's (not blocking). | ✅ |
| REV-5 | nit | pgTAP case copy | No drift guard | `tests/unit/cost-items-pgtap-parity.test.ts` passes. | ✅ |
| REV-6 | nit | pgTAP prices at the cap | Boundaries 0 and 1e11 on the price columns | T3 unit test added. The pgTAP `lives_ok` at the cap was not added (not found in the file); waived as a nit, the CHECK is a plain `between`. | ✅ (waived) |
| REV-7 | nit | pgTAP W2 | Dead `case`, non-independent oracle | Fixed with a hand-computed literal. | ✅ |
| REV-8 | nit | `items.ts`, `text.ts` | U+0000 and lone surrogates; ungrouped counts | Fixed; shared `castError` cases covered by `throws_ok` in pgTAP. | ✅ |
| REV-9 | nit | `estimate.ts` rank, texts | `unavailable` shares the empty group; texts not in design | Accepted: the guest number is shared, so it applies to all locations at once (comment added). Texts now in design.md, "scritti a mano". | ✅ |

## AC coverage (S1 scope)
AC2, AC3, AC4, AC5, AC6, AC7, AC10, AC11, AC12, AC14, AC15, BR2, BR3, BR7 ✅. AC1, AC8, AC9, AC13, AC16: later steps.

## Questions for the developer
Answered: (1) `setEstimate` is not an upsert; (2) unreadable counts sharing the last group is intended.
