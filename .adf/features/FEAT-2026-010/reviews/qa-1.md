# QA review 1 - FEAT-2026-010 (T12a: seed and DB-level acceptance)

## Run
- `db:reset` ok (06_room.sql applies), `db:test` 35 files / 3319 tests PASS.
- Acceptance: `seats.concurrency` (9 scenarios x 50 rounds + 1000-person bulk), `room.concurrency` (QA-2 a-e, 50 rounds, BR9),
  `old-client.contract`: 27 tests green, about 40 s. No round reduction.
- `test:integration` (whole project): 58 files pass, 1 fails (below). 1256 passed, 4 failed, 2 skipped, 245 s.
- `tsc --noEmit` and eslint on the T12a files: clean.

## Test fixes made (test bugs, no invariant weakened)
- `invariants()` read people with one request: PostgREST caps at 1000 rows, so the 1000-person scenario saw nothing. It now pages.
- Room tests now check only the pair under test (a, b): the wedding-party table placed by an earlier test could sit on the same cells.
- Old client: `rsvp_set_response` "no" needs a null note (an empty note is `invalid_response`, as since R-09); the hard delete of the
  party table is filtered by RLS (no error, row stays), the soft delete raises `spouses_table_locked`.

## Findings
- QA-F1 (medium, regression test of an earlier feature, not product): `tests/integration/rsvp.couple.test.ts` 4 tests
  (mark -> restore, restore leaves who changed, skipped ids, validate the shape) expect `restoreResponses` to equal
  `{ restored, left }`. FEAT-2026-010 added `leftSpouses` (src/features/rsvp/data.ts:521), so `toEqual` fails.
  Cause: intended product change, stale expectation. Fix: add `leftSpouses: 0` to the four expectations (owner of that file).
  Not touched by T12a.

## Product bugs
None found. Residual overlap race is as BR4 accepts: asserted as "touching only if both saved".
