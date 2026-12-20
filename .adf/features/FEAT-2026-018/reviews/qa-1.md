# FEAT-2026-018 — QA, round 1 (T5)

Branch HEAD 82c09ce. Verdict: **ok to proceed** (no blocker). One flaky pre-existing test found (QA-1, not caused by R-18). Full e2e (`adf verify --with-e2e`) is left to the coordinator: `themes.spec` "a toast with an action" (code-1 open condition) is covered there, not run here.

## Runs
| What | Result |
|---|---|
| `npm run db:reset` | ok, all 21 migrations incl. `20261220200000_drop_export_import.sql`, seeds ok |
| `npm run db:test` | 41 files, 4327 tests, PASS |
| `npm run test:integration` (full) | 1493 pass, 2 skipped, **1 fail** (`home.data.test.ts` QA-10); the file alone re-run: 15/15 pass |

## AC coverage
| AC | Proof | |
|---|---|---|
| AC1 | Browser: Opzioni has the 9 items in order, light 1024 px and dark 320 px, no overflow. Unit/e2e (`altro.spec`) by the plan | ✅ |
| AC2 | Browser, logged in: `/altro/esporta` → 404. Not-logged-in case: `altro.spec` e2e (coordinator run) | ✅ / e2e pending |
| AC3 | `rg last_export_at src` → only `database.types.ts`. Browser Home 320 px dark: no export line, no gap at the bottom (last card ends above the bar). 3-state case: `home.time.spec` e2e (coordinator) | ✅ / e2e pending |
| AC4 | Browser: menu Altro = Seleziona, Eliminati di recente, Crea link per tutti, Invia i link, Scadenza delle risposte | ✅ |
| AC5 | Unit tests only; Persone empty state **not seen in the browser** (the seed wedding has guests; no empty wedding at hand) | ✅ unit, visual not run |
| AC6 | Text check below; Eliminati: Persone item without note, confirm description is exactly `"Non si può annullare."` (read from DOM, no trailing space). Fetched `/`, `/altro`, `/invitati`, `/guida*`: no esport/importa*/csv/json/copia di sicurezza in visible text | ✅ |
| AC7 | pgTAP `core_schema` (`hasnt_function` x3) and `old-client.contract` "pre-R-18" (3 x PGRST202) green in the integration run | ✅ |
| AC8 | Release plan (developer, prod read-only counts) | n/a here |
| AC9 | pgTAP structural rules + `old-client.contract` import_batch_id case green | ✅ |
| AC10 | Suites above; removed assertions re-read (below) | ✅ except QA-1 |
| AC11 | Script (scratchpad, one-off): 64 relative/`/guida/` links in 16 files of `docs/functional/`, all targets and anchors exist, 0 links to esportazione. App: `/guida/esportazione` shows the Guida's own "Pagina non trovata" | ✅ |

## AC6 text check (`rg -ni "esport|importa([rtz]|\b)|\bcsv\b|\bjson\b|copia di sicurezza|scarica|file salvato"`)
- `src` (no tests, no `database.types.ts`): only code `JSON` (JSON.stringify/parse, `Json` types, `NextResponse.json`, comments "plain JSON", `package.json`). No visible text. Judged expected, as the plan says.
- `docs/functional`: 15 hits, all rows of the Guida change-history tables (dated rows, including the new FEAT-2026-018 rows). No hit in body text. Allowed (PO-2). Hits for "scarica"/"file salvato": none.
- `src`/`e2e` hits of "esport" are only negative assertions (`not.toBeVisible`/`not.toContain`) in `altro.spec`, `home.time.spec`, `invitati.mobile.spec`, `components.test.tsx`, `HomeScreen.test.tsx`.

## AC10: removed assertions re-read (diff `ad58bbc..HEAD`)
- `rsvp_lifecycle`: `lc_imp` replaced by `lc_add` (plain insert of one person in the group). Removed only cases 19 and 47 (import then undo), the two import cases rewritten with the same expected state (`g1=A,B,C,E R:-`, `a1=A l1=L R:-`), the two-weddings check kept with the same expectation. Matrix 54 → 52 matches plan 80 → 78. Nothing beyond import/undo gone.
- `rsvp_model`: the whole `undo_guest_import` section (:314-355) removed, including the "only function that hard-deletes guests" check, which moved to `guests_model` as one rule with no exception (plan QA-3). 139 → 125. Nothing else touched.
- `degraded.spec`: removed steps and 3 whole tests (AC13, AC15 x2) only download/JSON-export checks, plus the `expectPartyImportRefused` helper and its 2 uses. The surrounding assertions (Budget opens, no notice, Invitati/Elenco/Presenze/Scelte open, `newColumnWrites`) remain.
- `location-costs.spec`: export checks removed; the storage checks stay and gain DB reads of prices and `cost_cents` (rewritten, not weakened). Dropped without equivalent: `locationEstimate` source "manual" and `locationOptionId` of the Budget item via export (REV-4: covered by acceptance/pgTAP).
- `themes.spec`: import-error step removed from the Invitati test; the toast test now deletes "Prova Esempio" (REV-2 filter) and checks `button[data-action]`; it loses the description check, because no toast has a description any more.

## Visual checks (design.md), app on port 3302, local seed users, then stopped
| # | Check | Result |
|---|---|---|
| 1 | Opzioni, 9 items | ok light 1024, dark 320 (not run: light 320, dark 1280, Tab order) |
| 2 | `/altro/esporta` logged in | 404 |
| 3 | Home | ok dark 320 (not run: 768, 1280, light, 3 `last_export_at` states; e2e `home.time` covers the states) |
| 4 | Menu Altro | ok dark 320, writing mode with responses (not run: read-only mode, keyboard; unit tests cover) |
| 5 | Persone empty state | **not run** (see AC5) |
| 6 | Eliminati + confirm | ok dark 320; confirm cancelled, nothing deleted |
| 7 | Text search in UI and Guida | ok by fetch of pages (no false positive on "importo") |

## Findings
| ID | Severity | Evidence | Finding | Proposal | Owner |
|---|---|---|---|---|---|
| QA-1 | should (flaky, not caused by R-18) | `tests/integration/home.data.test.ts:434-444`, "RSVP links and answers never reach 'Novità'" | Failed once in the full run: `not to contain 'ada'`, the match was inside the random `actorId` UUID (`…4adad433…`). The forbidden-word list has the 3-letter names "Ada"/"Bea" and the check is a substring over the JSON that contains random UUIDs. Re-run of the file: 15/15 green. The test and its words predate R-18 (last touched by 237e6e2 only at :397-411/:170). | Search the words in the `text` fields only, or drop the UUID/`actorId` before checking; do not weaken the word list. A flaky test is a bug, but it is outside R-18 scope: fix here or open a ticket. | developer |

## Not run
- Persone empty state in the browser; light/320 combos not listed above; full e2e (coordinator).
