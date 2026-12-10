# FEAT-2026-012 — code review, round 3 (step S3, security focus), closed in round 2

Verdict: approved (round 2, after 20f89d2, 6b6bab5, 7a59219; REV-1..REV-4 closed). Round 1 was: changes requested.
Scope: 350cdbc + 74e4f92 (T7), 0821e09 + 5ed7d75 (T8), fe1b5e5 (T9). T15 (QA/e2e) out of scope.
Round 1 checks: unit 835 pass, 3 fail (REV-1); typecheck clean.
Round 2 checks: unit tests green (542 in export, domain/guests, features/guests). e2e not run by me (QA runs it in integration); the two extra header edits (themes, import mobile) are import inputs with 8-cell rows, still valid (missing `invito` = tutto). Not blocking: `prettier --check` still warns on `src/domain/guests/csv-import.test.ts` and `src/domain/guests/party.ts`; run `npm run format` before the PR if `format:check` is a gate.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | blocking | `src/domain/export/export.test.ts:401,579,594` | Three existing tests still expected the guests CSV header without `invito`; 3 unit tests failed. | `adf verify` red; the export bundle test is the contract of the CSV (AC8). | Add `;invito` to the headers. | accepted (20f89d2); the test now also asserts `tutto` / `party` per row | ✅ |
| REV-2 | should | `e2e/rsvp.tools.spec.ts:386` | The e2e that downloads the CSV with answers asserted the old 10-column header; no owner. | Would fail in CI e2e. | Update the header. | accepted (6b6bab5, plus 7a59219 for two more e2e inputs); titles say 11 columns | ✅ |
| REV-3 | note | `tests/integration/export.data.test.ts:332` (T9) | Integration only checked `partyOnly === false` for all; T9 reuses `loadGuests` (plan said own select). | Stored `true` through `gatherGuests` untested at the integration level. | Seed one party guest. | accepted (20f89d2): first of the 1200 is party-only, asserted `["Prova1"]`, spouses false | ✅ |
| REV-4 | note | `ImportSheet.tsx:70`, prettier | `partyReady` default `true` (siblings `false`); prettier warnings. | Fails open in the preview (server guard still holds). | Default `false`, format. | accepted (6b6bab5); formatting fixed on the files flagged in round 1 | ✅ |

## Security checks (no findings)
- [SEC] Public parser (`public-rpc.ts:93-97`): `party_only` accepted only as absent or a JSON boolean; anything else makes the page `retry`; the person object is rebuilt key by key, nothing reflected; test covers `"true"`, `1`, `null`, `{}`. OK.
- [SEC] Public page reveals one boolean per covered person, nothing about other groups; copy is server-rendered (works without JS; tests use `renderToString`); title and intro never mention lunch or ceremony (grep on the rsvp sources). Closed view keeps only that boolean (`minimalPeople`). OK.
- [SEC] `importGuestsAction`: `z.literal(true).optional()` (refuses `"true"`, `1`, `false`, `null`); no client `partyAvailable` input: the server probes the schema itself (`detectSchemaLevel`, only when a party row exists) and refuses below m3 or when the probe fails, before the RPC; the SQL RPC also rejects non-boolean values. Tests cover each branch. OK.
- [SEC] CSV export: `invito` is one of two fixed words through the same `toCsv`; formula/quote tests green. Import: case/space-insensitive, invalid value = row error; pre-change header: values never read (QA-5a); positional file with answers fails visibly on the 9th column (ARC-7). OK.
- JSON export: `partyOnly` boolean, spouses `false`, `schemaVersion` 1. No new data leaves.

## AC coverage
- AC7 ✅, AC8 ✅, AC9 ✅ (unit and integration with a stored `true`), AC10 import on old schema ✅ (preview error + server guard).

## Questions for the developer
- None.
