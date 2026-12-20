# FEAT-2026-018 — F1 challenge (architect)

Verdict: feasible as an M removal. Q3 confirmed. 0 blocking, 4 should, 2 note, 1 question-for-developer (Q1, refined).

## ARC-1 (should) — Release window: the drop breaks the "additive" rule of `migrate.yml`. It is safe here, but say so in the plan
- Evidence: `.github/workflows/migrate.yml:10,18-20` says migrations run in parallel with the Vercel deploy and "MUST be additive and backward compatible", and "a destructive change needs its own reviewed plan". The only earlier drop is a `private` helper (`20261208200000_sposi_testimoni.sql:217`), so dropping public RPCs sets a new precedent.
- What breaks if the migration finishes before Vercel does, so the old code is still serving:
  - Export keeps working: `record_export` failing is only logged and the files are still returned (`src/features/export/data.ts:857-862`).
  - Import shows the fixed `IMPORT_FAILED` message and writes nothing, because the RPC is atomic (`src/features/guests/import-actions.ts:125-137`).
  - Undo shows `UNDO_FAILED` (`:151-155`).
  - No data is at risk, and the window lasts minutes.
- Proposal: one PR with one migration that only does `drop function if exists` with exact signatures: `public.import_guests(jsonb)`, `public.undo_guest_import(uuid)`, `public.record_export()`. `plan.md` records the exception to the additive rule and the reason above. Add a "pre-R-18 client" case to `tests/acceptance/old-client.contract.test.ts`: the 3 calls fail, and the guest and group counts stay the same. Remove the `import_guests` half of `:337-351` and keep `create_guest_family`. Rejected alternative: two PRs (remove the code, then drop the functions in a later release). It doubles CI, deploy and review work, and protects nothing.

## ARC-2 (should) — Q3: agree. Drop the 3 functions and keep the columns, indexes, triggers and `touch_state`
- Removing `import_batch_id` means touching the `guard_row('import_batch_id')` triggers (`20261202100000_guests.sql:173,191`), the immutability tests (`supabase/tests/guests_model.test.sql:86`, `guests_rls.test.sql:122`), the column allowlists (`guests_model.test.sql:300,306`, `qa_sala_sposi_security.test.sql:332`) and a test fixture that inserts the column directly (`guests_model.test.sql:263-276`). It is irreversible and gains nothing.
- `last_export_at` is also returned by `private.touch_state` for every kind (`20261201100000_core.sql:1155-1190`). Re-creating `touch_state` without the `'export'` branch would rewrite the function behind `record_seen` and the welcome dismissal for no benefit. Keep it: the branch becomes unreachable, and the plan says so. The partial indexes (`20261202200000_guests_import.sql:13-14`) stay too: they are tiny.
- AC8 needs no code: once the functions are gone, nothing writes `import_batch_id` any more, and imported rows already behave like any other row.

## ARC-3 (should) — The test scope is wider than "the tests of the deleted functions" (AC9)
Export and import are also used as an oracle or a fixture inside tests of other features. These need surgical edits, not deleting whole files:
- Unit and integration: `tests/integration/rsvp.couple.test.ts:495-498`, `rsvp.actions.test.ts:319-342`, `tests/acceptance/rls-api.test.ts:825-844`, `tests/acceptance/location-costs.test.ts:1039`, `tests/integration/home.data.test.ts:170,398-410`, `core.rls-api.test.ts:247`, `src/features/home/HomeScreen.test.tsx:7,68,314-320`, `model.test.ts:20,83`.
- e2e: `e2e/invitati.desktop.spec.ts:277-286`, `location-costs.spec.ts:1083-1085`, `themes.spec.ts:234-240,443-446`, `degraded.spec.ts:369-790` (the export cases) and `:983-996`, `invitati.party.spec.ts:404-443`, `rsvp.tools.spec.ts:371-464`, `rsvp.invitati.spec.ts:374+`, `home.spec.ts:210-215`, `home.time.spec.ts:95`. The route lists in `cache.spec.ts:25`, `a11y.spec.ts:140` and `login.spec.ts:36` also list `/altro/esporta`.
- pgTAP: `guests_import.test.sql` (the whole file), `rsvp_model.test.sql:314-355`, `rsvp_lifecycle.test.sql:93-95`, `party_only.test.sql:184-202`, `core_login.test.sql:80`. Remove the entries in the allowlists `core_schema.test.sql:24,26,36`, `qa_catalog_matrix.test.sql:112,119` and `tests/acceptance/support/matrix.ts:509,520-521`.
- Proposal: reword AC9 to "si tolgono i test delle funzioni eliminate e, nei test di altre funzioni, solo le asserzioni su export/import". Tighten the invariant: `guests_model.test.sql:332-333` and `rsvp_model.test.sql:355` exempt `undo_guest_import` as the only function allowed to hard-delete guests. After the drop that exemption goes away, so no function hard-deletes guests (a security gain the tests should assert). QA checks that every removed assertion tested only what the export or import produced.

## ARC-4 (should) — Dead code beyond the brief: the whole CSV/JSON stack goes, and Home changes its read
- No other consumers (grep): `src/domain/export/*` (including `csv.ts` `toCsv` and `last-export.ts`), `src/domain/guests/csv-export.ts`, `csv-import.ts`, `src/domain/gifts/csv-export.ts` and their tests, `src/features/export/*` (including `download.ts`), and in guests `ExportButton.tsx`, `ImportSheet.tsx`, `ImportPreview.tsx`, `import-actions.ts` and their tests. `toStoredItems` is location-costs and has nothing to do with this (`src/features/decisions/data.ts:2`). `PartnerNames` in guests comes from `view.ts:32`, not from the CSV module.
- Home: `src/features/home/data.ts:10,86,103,115,546`, `types.ts:2,27,69`, `model.ts:28,53,61`, `HomeScreen.tsx:79-83`. Home stops selecting `last_export_at` and loses `lastExport`/`lastExportAt`. This is safe because the column stays.
- Regenerate `src/lib/supabase/database.types.ts` with `npm run db:types` (`package.json:74`): the 3 functions disappear and the columns stay.
- ADR-0002 (`docs/adr/0002-dati-personali-invitati.md`) describes the import functions (SECURITY DEFINER). It gets a dated "superseded in part by R-18" note, not a new ADR.

## ARC-5 (note) — AC2: deleting the route does not give "the app's not-found page"
- There is no app-wide `not-found.tsx`, only per-segment ones (`src/app/(app)/budget/[id]/not-found.tsx`, `scelte/[key]`, `guida/[...pagina]`). `/altro/esporta` would show Next's default 404, in English and with no way back, so AC2 fails as written. See Q1.

## ARC-6 (note) — AC6 and AC7 need careful checking
- AC6: a text scan must match `esport*`, `importa*`, `CSV`, `JSON` and "copia di sicurezza". It must not match `importo`/`importi` (amounts in Budget and Lista nozze).
- AC7 data: the migration contains only `drop function`, so the data is unchanged by construction. After the deploy, do a read-only count check (guests, groups, tables, responses, budget items, gifts) against counts noted before the merge.

## Q1 `question-for-developer` (refines the brief's Q1) — the old `/altro/esporta` address
- Proposal: a permanent redirect to `/altro`, as one entry in `next.config.ts` `redirects()`. No route file is needed. This is the cheapest option that "offers a way back" (AC2 reworded accordingly).
- Alternatives:
  - (a) an app-wide `src/app/not-found.tsx` in Italian with a link to Home. This is a small new feature that benefits every wrong URL;
  - (b) accept Next's default 404 and drop "offre un modo per tornare" from AC2.
