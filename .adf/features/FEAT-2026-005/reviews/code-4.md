# FEAT-2026-005 — code review, round 4 (step S4, PR2 migration)

Verdict: approved (0 blocking; all 5 findings closed). Security round: `security-2.md` (another reviewer).
Scope reviewed: `67278d6` (T9: `rsvp_settings`, 5 RPCs, stamp trigger, `rsvp_status`, pgTAP, types), `cbd3a7a` (T10: `rsvp_page`, `rsvp_submit`), `93c4d70` (T20 matrix, read for contract and fake data only), against brief AC4-AC7, AC9-AC11, AC14, AC15, BR1-BR11, D2/D4/D6/D7/D10, plan P1-P13. Closure checked on `cf971f8`. I did not run the DB tests; the coordinator ran `db:test` (2180 pass, `rsvp_couple` plan(212)).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-50 | should | `rsvp_couple.sql` `rsvp_set_deadline`, `rsvp_dismiss_date_notice` | `rsvp_settings.version` was both the deadline token and the row version, so "Ho capito" caused a false `deadline_changed` and a false partner message. | False conflict about the deadline (BR6, AC9, P3). | Separate token bumped only by `rsvp_set_deadline`; test dismiss then set_deadline. | Fixed in `cf971f8`: column `deadline_version` (0 = never set), bumped only by `rsvp_set_deadline`; `rsvp_status` returns it as `deadline_version`; test "dismiss, then set_deadline with the token read before (0): accepted" | ✅ verified (the dismissal never moves it, tested; set_deadline returns it as `version`) |
| REV-51 | nit | `rsvp_restore_responses` | A missing `token` key was read as "no row now". | BR7. | `coalesce(jsonb_typeof(...), '')`. | Fixed in `cf971f8` for `token`, `previous.diet`, `previous.diet_note`, with tests | ✅ verified |
| REV-52 | nit | `audit_row()` | `row_id` null for `rsvp_settings`. | History lookups by row. | Accept and document. | Accepted; to document in `modello-dati.md` (T18) | ✅ accepted |
| REV-53 | nit | T20 header, `rsvp_couple.test.sql:93` | Stale comments, dead `case`. | Readability. | Fix. | Fixed in `cf971f8` | ✅ |
| REV-54 | nit | `database.types.ts` | Nullable RPC args typed `string`. | Call-site type safety. | Cast once in `data.ts`. | Rejected: generated file; T11 casts once in `data.ts` | ✅ accepted |

## Notes from the fixes (no finding)
- `cf971f8` also renamed the `rsvp_status` key `settings_version` to `deadline_version` (nothing released used it). The plan's "rsvp_status" paragraph, design §5 and T11/T14 still say `settings_version`: update them with the next plan change, and make sure T11 reads `deadline_version`.
- New bounds in `rsvp_set_deadline` (`deadline_invalid`: non-finite or more than 1096 days ahead), `rsvp_restore_responses` (finite `answered_at`, not before 2000, note rules, a vanished or re-answered person is `left`, not a failure) and id-ordered inserts in `rsvp_submit` are consistent with the contracts and tested at their edges. T14's `DeadlineSheet` needs a fixed text for `deadline_invalid` (design §5 lists only `deadline_past` and `deadline_changed`).

## Checked in round 1, no finding
- **P9 conflict semantics.** The token is compared before the identical-content test: a stale token is a conflict even for identical content, a right token with identical content is `changed:false`, the row untouched; a missing row with a non-null token, a row that appeared with a null token, and the insert race are conflicts. `updated_at` as an opaque string keeps microseconds; ABA is covered.
- **Restore.** Flag forced off by every other writer, on only around each write; data and constraint errors roll the whole call back (the GUC too) and become `invalid_items`; `left` is a count that does not tell other wedding, unknown and deleted apart; BR7 via the token; `answered_at` against the DB now (P11); locks in id order.
- **Rome 23:59.** One SQL rule for status, page and submit; the pgTAP instants for the three DST days and "oggi" at 23:30/00:30 are right for CET/CEST.
- **BR8/D10/D4/AC7.** Already-valued people untouched, yes keeps preferences of who was yes, no clears, null deletes, ids deduplicated, 1000/1001 limits, counts without oracle.
- **Backward compatibility (P12).** Old keys of `rsvp_status`, `rsvp_page`, `rsvp_submit` unchanged (superset); `closed` after `rsvp_resolve` and before validation and limiter (P4); expired links stay neutral.
- **Additivity.** One new table, new functions, `create or replace` with unchanged signatures, grants explicit, matrices updated, nothing dropped.
- **pgTAP fixtures.** Disabling user triggers around a single fixture `update` inside a rolled-back transaction is acceptable (the flag cannot move `updated_at`); fixed instants, fake data, no sleeps.
