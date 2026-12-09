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
T12a: none found. Residual overlap race is as BR4 accepts: asserted as "touching only if both saved".

T12b (e2e churn), found while updating the old specs. Tests kept, left failing on purpose:
- QA-F2 (low): the Altro menu "Esporta CSV" says "Esporta tutti i 5 invitati" (3 people + 2 spouses) but the
  file has 3 rows: the CSV leaves the spouses out (AC14). `exportMenuAction` counts `live`, spouses included
  (src/features/guests/ExportButton.tsx:34). Repro: new wedding, add 3 people, Altro: the text says 5.
  Test: `invitati.import.mobile.spec.ts` "export with a filter on" (soft check, "tutti i 3 invitati").
- QA-F3 (medium): the date notice "N persone hanno risposto prima che la data fosse scelta... rimanda il link"
  counts the spouses (their automatic "yes" has `answered_at` at creation, always before the date):
  `dateNoticeCount` (src/features/rsvp/view.ts:435) does not skip them. Repro: new wedding, 2 guests answer,
  choose the date: the notice says 4, expected 2; with no guest answers it would still say 2 for people who
  have no link to resend. Tests: `rsvp.couple.spec.ts` "the date notice" (mobile and desktop) and
  `cross-browser.spec.ts` "RSVP PR2" (webkit-smoke).
- Response QA-F2 (developer): fixed. `exportMenuAction` counts `guestsBesidesSpouses(live)`, the same people as the CSV; only spouses means disabled, "Nessun invitato da esportare." Unit test in `ExportPanel.test.tsx`. E2e not run.
- Response QA-F3 (developer): fixed. `dateNoticeCount` skips spouses (`guestsBesidesSpouses`). Unit test in `view.test.ts` (2 early spouse answers: count stays 2, and 0 with only spouses). E2e not run.
- Observation (not a bug): after "Segna presenza" on a selection with spouses, the dialog says "2 sposi
  saltati." but the result toast does not (the spouses never reach the server); test asserts the dialog.

T12c (new Sala e2e run for the first time):
- QA-F4 (medium, product): restoring a table whose old spot was taken puts it in "Da posizionare" (right) but the
  toast says only "Ripristinato."; design.md (states, AC10/P10) wants "Il tavolo è tornato in Da posizionare: il suo
  posto è occupato.". `restoreTableAction` returns `data.notice` but `use-guest-actions.ts` `restore()` ignores it
  (src/features/guests/use-guest-actions.ts:54-59); `RESTORED_UNPLACED` is never shown. Repro: Sala, delete a table,
  create another on its spot, Persone > Altro > Eliminati di recente > Ripristina. Test left red:
  `invitati.sala.desktop.spec.ts` "AC10, P10: restoring a table whose spot was taken says so" (the placing itself,
  "AC10, BR11", is green). The Annulla of a delete toast has the same gap.
- QA-F5 (medium, product, DESV-2 not fixed): axe `label-content-name-mismatch` (2.5.3) fails in all 12 themes,
  light and dark, on a table that shows its name and count (roomy): `button[aria-label="Tavolo 2 0 / 20 posti"]`
  while the button's `textContent` is "Tavolo 20 / 20 posti" (the two lines are block flex items with no space
  between them, so the visible text is "Tavolo 2" + "0 / 20 posti" glued). Repro: a rect table of 20 seats on
  the Sala at 1280 px, axe with the rule enabled. Round 8-seat tables (count only, "3/8") pass. Likely fix: a
  space text node between the label and the count lines in MapTable.tsx (~line 211-214), or a name built from
  the glued string. The 12-theme run is otherwise clean: the panel and "Cambia posto" have no findings.
  Test left red: `invitati.sala.axe.desktop.spec.ts` (24 "Sala" findings, 0 elsewhere).
