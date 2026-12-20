# FEAT-2026-018 — code review, round 1

Verdict: changes requested (no blocking; 2 should, 3 nit)
Scope reviewed: `ad58bbc..HEAD` (6fae2d2 T2, a0da091 T3, 237e6e2 T1), 79 files. Suites not run (the coordinator runs `adf verify`, `db:test`, `test:integration`).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should | `src/lib/money.ts:143`, `src/lib/money.test.ts:94` | `formatCentsPlain` ("1500,00", "for CSV cells") has no caller left: the only users were `domain/export/build.ts` and `domain/gifts/csv-export.ts`, both deleted. Its own test keeps it alive. | Brief scope: "il codice CSV/JSON che non usa più nessuno" goes (ARC-4). A dead export plus a test that only proves itself is the dead code the feature is meant to remove. | Delete the function and the "formats plain decimals for CSV" test (and its import in `money.test.ts:6`). | | ❌ |
| REV-2 | should | `e2e/themes.spec.ts:428` | The rewritten toast test opens `getByTestId("guest-row").first()`. In a new wedding the two spouses are on the list and sort by last name (`compareNames`, empty last name first); a spouse's sheet has no "Elimina" button (`GuestSheet.tsx:918`, `SPOUSE_DELETE`). The click may land on a spouse and the next line then waits for a button that is not there, 24 times (12 themes x 2). The same file already selects by text (`:338`). | A test that depends on list order, with a wedding that always has two undeletable rows, is fragile. I could not run it: please confirm it is green in `--with-e2e`. | `page.getByTestId("guest-row").filter({ hasText: "Prova Esempio" }).click()`. | | ❌ |
| REV-3 | nit | `src/domain/guests/diet.ts:1`, `src/domain/gifts/state.ts:13`, `e2e/rsvp.tools.spec.ts:4,12-13` | Comments still say "CSV": "(public page, couple screens, CSV)", "summary and CSV unchanged", "the CSV and its reimport", "AC12 CSV: ...". The e2e header also still lists the AC12 test that is deleted. | Plan: comments about CSV/import in touched files are rewritten; these are the ones left (and the AC6 grep on `src` hits them). | Drop the word / the AC12 line from the three comments. | | ❌ |
| REV-4 | nit | `e2e/location-costs.spec.ts:1068-1097` | The test lost the item-level checks that the export gave for free (names, kinds, `included`, `quantity`; `locationEstimate.source`; budget item `locationOptionId`). It still covers prices, `costCents` and the 6/7 key counts, which is the AC16 point. Acceptance `location-costs.test.ts` and pgTAP still cover `location_option_id`. | Not a weakening beyond the export assertions: those fields were read through the export only here. Reported so it is a conscious choice. | Optional: add `expect(stored.data.cost_items.map(c => [c.kind, c.included]))` on the stored JSON if cheap. Otherwise leave. | | ❌ |
| REV-5 | nit | `e2e/invitati.mobile.spec.ts:140-155` | The AC4 e2e checks only that "Seleziona" comes before "Eliminati di recente" and that no label has Esporta/Importa. The full ordered list is asserted in the unit test (`components.test.tsx`, `menuLabels`), so AC4 is covered; the e2e adds little on order. | Duplication that looks stronger than it is. | Leave, or compare the exact list as in the unit test. | | ❌ |

## What I checked and found right
- **Migration** `20261220200000_drop_export_import.sql`: exact signatures `import_guests(jsonb)`, `undo_guest_import(uuid)`, `record_export()`, no `cascade`, header states the one-off exception to "additive only", B5, D4 and the rollback. One definition per signature (no overloads); no later migration or function body calls them (grep). Dropping removes the grants with the functions. Newest timestamp. No data touched. Three `SECURITY DEFINER` functions less, including the only hard-delete of guests.
- **Types / allowlists:** `database.types.ts` loses only the 3 functions; `matrix.ts`, `qa_catalog_matrix`, `core_schema` allowlist (+ `hasnt_function` x3), `core_login`, `core.rls-api` consistent. pgTAP plans re-add up: `core_login` 31→30, `core_schema` 18→21, `guests_model` 153→154 (one rule without exception + the `import_batch_id` rule), `party_only` 82→78 (4 import assertions), `rsvp_model` 139→125 (14 undo assertions), `rsvp_lifecycle` 80→78 and the matrix 54→52 (cases 19 and 47 removed; 18 and 46 become plain inserts via `lc_add`; the two-wedding check at :343 kept).
- **AC7:** `old-client.contract` "pre-R-18" block: 3 calls to `PGRST202`, `data` null, guest/group counts and `last_export_at` equal. **AC9:** row with `import_batch_id` (service role): edit, soft delete, restore, table, link, answer, `rsvp_gift_choose` with the link hash, batch id unchanged and not writable by the user; plus the pgTAP structural rules.
- **Removed tests** were all export/import: `rls-api` poisoned-payload export, `rsvp.actions`/`rsvp.couple` export blocks, `home.data` 30-day reminder, the degraded-schema export fallbacks (proxy options `costLink`, `giftsRefused` are still used by other tests), `rsvp.tools` CSV tests, `invitati.party` AC8, `invitati.desktop` AC22. `themes.spec` import-preview step removed; the toast test no longer has a description (no other toast in the app has one, so nothing lost). No unused imports found in the touched specs.
- **App:** Opzioni, Home (`STATE_COLUMNS`, `parseStateRow`, `lastExport`, grid footer), Invitati (menu, empty state, `importNames`, `sheet.kind "import"`, `csvRsvp`, `names`), `RecentlyDeleted` (`after?`, `filter(Boolean).join(" ")`: no trailing space) all as in the plan. `rg last_export_at src`: only `database.types.ts`. No visible text matches `esport|importa|csv|json|scarica|copia di sicurezza` in `src` (non-test); "importo/importi" not hit. `/altro/esporta` appears nowhere in `src`, `next.config.ts` untouched (D2).
- `menuActions`/`emptyExtra`/`MenuAction.description` kept (DES-7, still used).

## AC coverage
AC1 ✅ (`altro.spec` order) · AC2 ✅ (`altro.spec` 404 / login) · AC3 ✅ (`HomeScreen.test`, `home.time.spec` 3 states; the 320/768/1280 gap is a T5 visual check) · AC4 ✅ (`components.test` x2, `invitati.mobile`) · AC5 ✅ (unit x2, `invitati.mobile`) · AC6 ✅ for `src` (`components.test`, `invitati.mobile`; Guida text is S2) · AC7 ✅ (contract, `core_schema`) · AC8 not in S1 (release plan) · AC9 ✅ (pgTAP + contract) · AC10 pending the runs · AC11 S2.

## Questions for the developer
1. REV-2: did `themes.spec` "a toast with an action" pass in your local `--with-e2e` run, and which row did `.first()` hit?
2. Were `db:test` (new `import_batch_id` rule red before the migration, as the plan asks) and `test:integration` run locally?

## Risposte

| Finding | Risposta |
|---|---|
| REV-1 | Fatto: grep senza chiamanti, tolti `formatCentsPlain` (`money.ts`) e il suo test e import (`money.test.ts`). |
| REV-3 (src) | Fatto: tolta la parola CSV da `diet.ts:1` e `state.ts:13`. La parte e2e (`rsvp.tools.spec.ts`) non è mia. |
| REV-2 (e2e) | Fatto: `themes.spec` clicca `guest-row` filtrata su "Prova Esempio" (invitato seminato, mai uno sposo). E2e non lanciato da me (lo fa QA); solo lint. |
| REV-3 (e2e) | Fatto: tolte le righe CSV dall'intestazione di `rsvp.tools.spec.ts`. |
