# FEAT-2026-012 — code review, round 1 (closed in round 2)

Verdict: approved (round 2, after 8162619 and 47c6a2c; REV-1..REV-7 closed)
Scope reviewed: step S1, commits 3e8cb0c (T2), 8fbc591 + f8a3805 (T1), 482d500 + 1bed2e5 (T3). Out of scope: c93e29f, a70f4b2, 4937e44 (S4).
Round 1 checks: unit tests green (478), `tsc --noEmit` clean, `supabase test db` red only on REV-1.
Round 2 checks: `supabase test db` all 36 files green (the first two runs hit a deadlock and "function plan does not exist" errors caused by another session using the same local DB at the same time; the third run, alone, passed); unit tests 475 green. Developer extras checked: undo `party` now requires a JSON boolean (stricter than asked, pgTAP updated); `session_replication_role = replica` replaces `ALTER TABLE ... DISABLE TRIGGER` in the test (no table lock).

SQL redefinitions compared with the previous newest body (`guests_bulk`, `guests_bulk_undo`, `set_seat_witnesses`, `create_guest_family`, `import_guests`, `private.rsvp_people_json`): the diff is only the party lines; signatures, security mode, `search_path`, REV-3/REV-12 lock order and exception handlers intact.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | blocking | `supabase/tests/party_only.test.sql:45` | First test counted `party_only` rows in the whole table (24 after the integration suite), so `supabase test db` failed. | A DB-global assertion depends on what ran before; verify goes red like a regression of AC10. | Scope to the test weddings or assert the column default. | accepted (8162619): count scoped to the two test weddings, plus a `false/NO` default assert and an ACL assert | ✅ |
| REV-2 | should | `src/domain/guests/counts.ts:3-5` | Hidden `export * from "./party"` in `counts.ts`. | Surprise for readers; couples `counts` to `party`. | Export from `index.ts`. | accepted (47c6a2c) | ✅ |
| REV-3 | should | `src/features/guests/data.ts:744` | Witness pull used the stored `party_only`, ignoring `partyOnly: false` in the same save. | Silent wrong seat decision from stale state. | Use `input.partyOnly ?? stored`, add a unit case. | accepted (47c6a2c): `partyAfter`, unit case added | ✅ |
| REV-4 | note | `src/features/guests/data.ts` `undoParty` doc and `partyUndoMessage` | Wrong comment about `skipped`; "Rimesse a posto." shown when nothing was restored. | False statement on the toast. | Fix comment, neutral line for 0 restored. | accepted (47c6a2c): comment fixed, message "Non ho rimesso nessuno: …" + test | ✅ |
| REV-5 | note | `validation.ts`, `party.ts`, `counts.ts` | `validatePartyOnly`, `tableAfterParty`, `canBePartyOnly`, `countPeople` have no caller yet. | Dead API if T4/T5 do not use it. | Use or remove at the end of S2. | deferred to S2 | ✅ (reminder for S2 review) |
| REV-6 | note | migration header | `admin_mark_spouse` on a party-only person fails with `party_only_spouse`, undocumented and untested. | Operator has no hint. | Header line, pgTAP case. | accepted (8162619) | ✅ |
| REV-7 | note | commits 8fbc591 / f8a3805 | Allowlist suites in a later commit than the migration. | Bisect-unfriendly only. | Keep together in later steps. | noted | ✅ |

## AC coverage (S1 scope)
- AC10 (DB and data layer) ✅ `party_only.test.sql` (82 tests, green), `data.fallback.test.ts`, `guests.data.test.ts`.
- AC2, AC3, AC6 (DB rule, `skipped_party`, `seat_moved`, witnesses, bulk and Annulla) ✅.
- AC7 (DB: exact keys on `rsvp_page` and `rsvp_submit`, no leak) ✅ `rsvp_public.test.sql`.
- AC8 (DB: `import_guests`) ✅; CSV side is T8.
- AC1, AC4 (domain) ✅ `guests.test.ts`; UI is T4.
- BR2, BR4, BR5, BR7 ✅; BR9: no real-looking names (first names and "Rossi"/"Verdi" as in earlier tests; `no-real-names` guard green). Old code on new schema (BR8) is T15.

## Questions for the developer
- Annulla of "Cambia posto" atomic when one person was marked meanwhile: the coordinator decided it is intended; the readable message and the new integration test (47c6a2c) cover it. Closed.
