# FEAT-2026-018 — code review, round 1 (closed in round 2)

Verdict: approved (round 2: REV-1, REV-2, REV-3 fixed in b8b38c0 and 1b30092; REV-4 and REV-5 were optional nits and are closed without change). Open condition: `themes.spec` "a toast with an action" must be green in QA's e2e run (reviewer could not run it).
Scope reviewed: `ad58bbc..HEAD` (6fae2d2 T2, a0da091 T3, 237e6e2 T1), 79 files; round 2: `237e6e2..HEAD`. Suites not run by the reviewer. T1 reports `db:test` 4327 pass and full `test:integration` 1494 pass after `db:reset`.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | should | `src/lib/money.ts:143`, `src/lib/money.test.ts:94` | `formatCentsPlain` ("1500,00", "for CSV cells") has no caller left: the only users were `domain/export/build.ts` and `domain/gifts/csv-export.ts`, both deleted. Its own test keeps it alive. | Brief scope: "il codice CSV/JSON che non usa più nessuno" goes (ARC-4). A dead export plus a test that only proves itself is the dead code the feature is meant to remove. | Delete the function and the "formats plain decimals for CSV" test (and its import in `money.test.ts:6`). | Fatto (b8b38c0). Verified: function, test and import gone, no remaining reference. | ✅ |
| REV-2 | should | `e2e/themes.spec.ts:428` | The rewritten toast test opens `getByTestId("guest-row").first()`. In a new wedding the two spouses are on the list and sort by last name (`compareNames`, empty last name first); a spouse's sheet has no "Elimina" button (`GuestSheet.tsx:918`, `SPOUSE_DELETE`). The click may land on a spouse and the next line then waits for a button that is not there, 24 times (12 themes x 2). The same file already selects by text (`:338`). | A test that depends on list order, with a wedding that always has two undeletable rows, is fragile. | `page.getByTestId("guest-row").filter({ hasText: "Prova Esempio" }).click()`. | Fatto (1b30092): exactly that filter. Green run still to be confirmed by QA. | ✅ (pending QA run) |
| REV-3 | nit | `src/domain/guests/diet.ts:1`, `src/domain/gifts/state.ts:13`, `e2e/rsvp.tools.spec.ts:4,12-13` | Comments still say "CSV" / list the deleted AC12 test. | Plan: comments about CSV/import in touched files are rewritten. | Drop the word / the AC12 line. | Fatto (b8b38c0, 1b30092). Verified in the diff. | ✅ |
| REV-4 | nit | `e2e/location-costs.spec.ts:1068-1097` | The test lost the item-level checks the export gave for free. It still covers prices, `costCents` and the 6/7 key counts (the AC16 point); acceptance and pgTAP still cover `location_option_id`. | Reported so it is a conscious choice. | Optional. | No change (optional). | ✅ |
| REV-5 | nit | `e2e/invitati.mobile.spec.ts:140-155` | AC4 e2e checks order only weakly; the unit test asserts the full ordered list. | Duplication that looks stronger than it is. | Leave. | No change (AC4 covered by the unit test). | ✅ |

## What I checked and found right
- **Migration** `20261220200000_drop_export_import.sql`: exact signatures `import_guests(jsonb)`, `undo_guest_import(uuid)`, `record_export()`, no `cascade`, header states the one-off exception to "additive only", B5, D4 and the rollback. One definition per signature; no later migration or function body calls them. Dropping removes the grants. No data touched. Three `SECURITY DEFINER` functions less, including the only hard-delete of guests.
- **Types / allowlists:** `database.types.ts` loses only the 3 functions; `matrix.ts`, `qa_catalog_matrix`, `core_schema` allowlist (+ `hasnt_function` x3), `core_login`, `core.rls-api` consistent. pgTAP plans add up: `core_login` 31→30, `core_schema` 18→21, `guests_model` 153→154, `party_only` 82→78, `rsvp_model` 139→125, `rsvp_lifecycle` 80→78 (matrix 54→52).
- **AC7:** "pre-R-18" block in `old-client.contract`: 3 calls to `PGRST202`, nothing written. **AC9:** a row with `import_batch_id` behaves like any other (edit, delete, restore, table, link, answer, "Lo regalo io"), batch id unchanged and not user-writable; plus the pgTAP structural rules, no exception left in the hard-delete rule.
- **Removed tests** were all export/import-only; no other assertion weakened. `themes.spec` toast test no longer has a description (no other toast in the app has one).
- **App:** Opzioni, Home, Invitati, `RecentlyDeleted` as planned. `rg last_export_at src`: only `database.types.ts`. No visible text in `src` matches `esport|importa|csv|json|scarica|copia di sicurezza`. `/altro/esporta` appears nowhere in `src`; `next.config.ts` untouched (D2).

## AC coverage
AC1 ✅ · AC2 ✅ · AC3 ✅ (the 320/768/1280 gap is a T5 visual check) · AC4 ✅ · AC5 ✅ · AC6 ✅ for `src` (Guida text is S2) · AC7 ✅ · AC8 release plan · AC9 ✅ · AC10 ✅ per T1 runs (e2e with QA) · AC11 S2.

## Questions for the developer
1. Answered: `db:test` and `test:integration` ran green. `themes.spec` goes with QA's run.

## Risposte
| Finding | Risposta |
|---|---|
| REV-1 | Fatto: grep senza chiamanti, tolti `formatCentsPlain` (`money.ts`) e il suo test e import (`money.test.ts`). |
| REV-3 (src) | Fatto: tolta la parola CSV da `diet.ts:1` e `state.ts:13`. La parte e2e (`rsvp.tools.spec.ts`) non è mia. |
| REV-2 (e2e) | Fatto: `themes.spec` clicca `guest-row` filtrata su "Prova Esempio" (invitato seminato, mai uno sposo). E2e non lanciato da me (lo fa QA); solo lint. |
| REV-3 (e2e) | Fatto: tolte le righe CSV dall'intestazione di `rsvp.tools.spec.ts`. |
