# FEAT-2026-012 — security review, rounds 1-2

Verdict (round 2): approved
Scope reviewed: round 1: 8fbc591, f8a3805, 482d500, 1bed2e5. Round 2: 8162619 only. Full local pgTAP after the fix: 36 files, 3417 tests, PASS (one earlier run in round 2 hit deadlocks/missing-plan errors in unrelated files while another session used the same local DB; clean on rerun).

| ID | Severity | Evidence | Finding | Response (author) | Closed |
|---|---|---|---|---|---|
| SEC-1 | should | `party_only.test.sql:45` | Default-false count was not scoped to the test weddings (24 committed rows locally). | Scoped to w1/w2 + a column default/NOT NULL assertion. | ✅ |
| SEC-2 | should | `party_only.test.sql` | No assertion that `private.guests_a_party()` is not executable by anon/authenticated. | `has_function_privilege` assertion added (0 rows executable). | ✅ |
| SEC-3 | note | `party_only.test.sql:59-62` | `alter table ... disable trigger` takes a table lock (deadlock risk). | `set local session_replication_role = replica` / `origin`, no lock. | ✅ |
| SEC-4 | note | migration `:211` | `undo` accepted string "true"/"false" for `party_only`. | `jsonb_typeof(x -> 'party_only') is distinct from 'boolean'` + test with the string "true". | ✅ |

Extra in 8162619 (checked, fine): `admin_mark_spouse` on a party-only person fails with `party_only_spouse` and leaves the row unchanged (documented in the migration header, tested); the existing undo tests now send a real boolean. Only comments, a stricter validation and tests changed; no grant, mode or body change elsewhere.

## AC coverage
AC10 ✅ (party_only.test.sql 82 tests, rsvp_public/rsvp_rls tests) · BR3/BR4/BR7/BR8 ✅

## Questions for the developer
None.
