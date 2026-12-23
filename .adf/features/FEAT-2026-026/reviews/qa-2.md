# QA review 2 — FEAT-2026-026, release 2 (T13)

Verdict: **not green**. Tests are written and committed (c78e74b, 052879c); 3 tests fail on purpose and prove defects QA2-1 (SEC2-2 mismatch) and QA2-3.

## Tests added
| File | Tests | Result |
|---|---|---|
| tests/integration/rsvp.division.test.ts | 12 | 11 pass, 1 FAIL (QA2-1) |
| tests/integration/rsvp.division.isolation.test.ts | 11 | 10 pass, 1 FAIL (QA2-1) |
| tests/acceptance/rsvp.invitation.test.ts | 17 | pass |
| tests/acceptance/rsvp.invitation-page.test.ts (built app) | 12 | pass (scratch build) |
| tests/acceptance/old-client.invites.contract.test.ts | 13 | pass |
| tests/integration/service-role-grants.test.ts | +11 | pass |
| tests/integration/rsvp.logs.test.ts | +11 | pass |
| supabase/tests/qa_invites_security.test.sql | 337 | pass |
| e2e/inviti.old-schema.spec.ts (old DB) | 4 | 3 pass, 1 FAIL (QA2-2) |

Full vitest integration+acceptance: 2275 pass, 3 fail (2 mine = QA2-1, 1 not mine = QA2-4). Full `supabase test db`: 49 files PASS on a freshly reset DB. tsc, eslint, prettier, check:test-emails clean. No flaky test seen (key files run 2-3 times).

## AC coverage
- AC5 / AC6 (the mark; only a sent invitation opens; cancel and undo in both orders, two partners, message-only): ✅ rsvp.invitation.test.ts (mark rules, cancel and undo, forged `previous`, double undo).
- AC8 (nobody reaches another recipient): ✅ isolation test (answers, gifts, move, rotation, revoke, trash, permanent delete of person and group) and the HTTP test. ❌ for the move of the origin person (QA2-1).
- AC17 (numbers of the confirmation equal the real coverage): ✅ matrix together/separate/custom back and forth; ❌ for the move between two sent invitations (QA2-1).
- AC19 (exact key set, headers, logs, privileges, old client): ✅ invitation key set; rsvp.invitation-page (headers, noindex, no-store, same-origin referrer, no name in head, no third-party resource, neutral 404 byte for byte, no write); logs test; pgTAP and service-role-grants (privileges by role and column); old-client contract; old-schema e2e (❌ QA2-2).
- BR1, BR10-BR16: covered by the files above; BR15 see QA2-1.

## Findings
### QA2-1 (high, owner T4 `division.ts` + T2/M1 `rsvp_set_split`) — the client now says "link follows the person"; the database still keeps the link on the invitation
Commit a71e16d changed `modeChangeImpact` (a person moved out of an invitation stops its link), but M1 `rsvp_set_split` ("an id already there keeps invitation and link, whoever is in it now") is unchanged. Result:
1. Sofia is sent her personal link; Leo joins her (invitation uses Sofia's link, origin Sofia).
2. The couple moves Sofia to another invitation.
3. Sofia's link still opens **Leo's** name, answer and diet, and she can answer for him. The screen says "1 link smette di funzionare": false.
Tests: isolation "the person whose link an invitation uses moves out" (leak) and division "a person moved between two invitations already sent: the confirmation says what the database does" (stop 1 predicted, 0 real). Fix: the migration must set `origin_guest_id = null` for an invitation whose origin leaves it (and the link then needs a new one), or the client must go back. Please decide with the coordinator; the tests are rule-neutral on the numbers and strict on the leak.
### QA2-2 (medium, owner T5 `GroupModeDialog.tsx`)
On the old schema (no `rsvp_splits`) the "Come rispondono" dialog still offers "Scegli tu". Plan says it must not appear. Test: old-schema e2e 4.
### QA2-3 (note, closed)
The earlier QA2-1 (origin of an existing invitation read as null) is fixed by a71e16d; its test now passes.
### QA2-4 (low, owner T3/T7) — stale test not mine
`tests/integration/gifts.data.test.ts:577` (AC10) expects 4 keys; `removeReservation` now also returns `splitId: null`.
### Notes
- `rsvp_mark_shared(uuid,timestamptz,boolean)` is executable by `service_role` through default privileges; harmless (raises `forbidden` without `auth.uid()`, tested). M2 revokes only public/anon/authenticated.
- Old reader on `main` reads a `custom` group as `together`; old Annulla of an invitation gift gives stable `invalid_target`. Accepted degradation, tested.
- Running vitest before `supabase test db` leaves rows that make 4 older pgTAP files fail; a `db reset` first is needed (pre-existing).

## CI
New step in `e2e-full`, shard 1, last: `supabase db reset --version 20261222200000` and `playwright test --project=old-schema` (about 10 s of tests + 30-60 s of reset, so about 1 minute). `playwright.config.ts` got the project `old-schema` (outside my owned list; minimal). The T12 size checks are not in `ci.yml` yet: my commit touches only the e2e part.

## Not run
Built-app tests ran on a scratch copy (a normal `next build` would break the dev servers using `.next`); CI will run them with HEADERS_REQUIRED=1. The full e2e suite and the nightly mobile project were not run. Heavy matrices not required.
