# FEAT-2026-006 — F2 QA challenge (test plan and testability)

Read: brief (AC1-AC16, BR1-BR8), plan (T1-T13, Test plan), log, project Gotchas. Verdict: the plan is well aimed (logic risk in unit/pgTAP, e2e for the money flow, no new browser matrix). Two blocking points (QA-1, QA-2), the rest should/note. Locators in new e2e: role locators or `.filter({ visible: true })` (hidden `S:` streaming copy).

## Objections

**QA-1 (blocking) — `degraded` cannot prove "new code on old schema" with today's proxy.**
Evidence: `e2e/support/stub-supabase.ts:80-91` only rewrites `rsvp_status`/`rsvp_page` JSON; every other call goes to the real (new) schema. The plan only says "`degraded`: schema vecchio" (T11, test plan E2E).
Proposal: T11 extends `startOldSchemaProxy` with a location mode. Table `location_estimates` answers PGRST205, RPC `location_estimate_counts` PGRST202, new columns stripped from `select *` of `decision_options` and `budget_items`, explicit-column selects containing them answer 42703 (export), writes containing new columns answer PGRST204. Assertions: Scelte opens with "Costi" read-only and the old `cost_cents` shown as "Costo indicativo"; "Numero non disponibile"; no "Porta nel Budget"; Budget opens without notices; `/api/export` returns 200 with the old keys. Add one case where the probe fails with a different error (500 or RLS-empty) to prove `writesReady` is not confused with "missing table".

**QA-2 (blocking) — BigInt limits need an independent oracle and boundaries written down.**
Evidence: test plan says "limiti ... esatti in bigint" but not against what. The maximum is about 30 x 1e11 x 19998 = 6e16 cents, above 2^53 (9.0e15). Typical bugs: `Number(...)` in a sort comparator, in `formatEuroBig`, in a prop, in `Intl`.
Proposal (T3, no new dependency): (a) expected values as hard-coded BigInt/decimal-string literals plus a seeded random loop (500 cases) against a naive reference written separately in the test; (b) cases: total = 2^53 and 2^53+1 cents, adults 9999 + children 9999 + list beyond 9999, 30 costs at 1e11, price 0 vs empty; (c) `formatEuroBig`: `€ 12.345`, `€ 95,50`, 1e11 and total beyond 2^53 with cents exact; (d) "Costi a confronto" ordering with two totals differing by 1 cent above 2^53; (e) Budget cap: total = 1e11 enabled, 1e11+1 disabled with the reason, `estimateChanged` false above the cap; (f) one component test that renders such a total in card, comparison and confirmation (DOM text exact). One `webkit-smoke` assertion on the same render (BigInt formatting in Safari).

**QA-3 (should) — parity test dataset must be specified.**
Evidence: T5 says "parità ... sugli stessi dati"; the RPC has two aggregates, `countGuests`/`presenceCounts` work on loaded rows (`summary.ts:90-113`, `counts.ts:15`).
Proposal: one fixture with adults/children/infants, deleted guests (some with a "yes" response), responses no/pending/none, plus a second set above 1000 rows (`max_rows`) to prove no truncation. Compare RPC vs `countGuests` and `presenceCounts.yesAdults/Children/Infants` field by field. Also: a caller without `guests/read` gets `null` (family, planner, read-only role without guests) and `anon` has no EXECUTE; AC8 with two sessions (add guest and answer, reopen, new numbers; nothing saved).

**QA-4 (should) — RLS matrix: define the surfaces, not the full cartesian product (T4).**
Roles: anon, other wedding, family, planner, read-only `decisions`, read-only `budget`, partner. Surfaces and expectations:
- `decision_options` new columns: select/insert/update per role; 31 costs, unknown key, string or float amount, negative, 1e11+1, name 81 chars or only spaces rejected by the check even via direct PostgREST; costs on a non-location decision refused.
- `location_estimates`: select/insert/update allowed per area, delete denied for all.
- `budget_items.location_option_id`: insert only with `budget/write`; update of the column denied (immutable); partner with `decisions/write` but no `budget/write` denied.
- Gap to settle: `budget_item_guard_location` is `SECURITY DEFINER`, so a user with `budget/write` but without `decisions/read` could probe an option id (error vs success) and reveal existence/status of a location. Test it; if confirmed, make the error the same as for a missing option or require read in the guard. Composite FK: option of another wedding refused without leaking.
- RPC allowlist in `qa_catalog_matrix` and grants in `matrix.ts`.

**QA-5 (should) — one-linked-item race: repeat and cover the crossings.**
Evidence: plan has "due Porta concorrenti" (T11 acceptance), pattern exists in `tests/acceptance/rsvp.concurrency.test.ts` (real parallel HTTP).
Proposal: two partner sessions, N=10 rounds, always exactly one live row and one `23505`->`already_linked`; also Porta vs Porta after the item was soft-deleted; Annulla (restore) vs a new Porta (one wins, the other gets the clear message, never two live); "Aggiorna il previsto" vs a manual Budget edit with the same version -> conflict dialog (e2e with two contexts, existing infra). Category totals unchanged by the failed attempt.

**QA-6 (blocking) — BR7 conversion cannot be proven by pgTAP after the migration has run.**
Evidence: pgTAP runs on the fully migrated DB, so a legacy `cost_cents` row must exist before the data step, and "no history event" depends only on step order (data step before the new `options_after_write`, plan T2 and P6). Re-running the step in a test would fire the new trigger and either log an event or prove nothing. Also the step updates soft-deleted options, which the new `option_deleted` guard would refuse if the order slipped.
Proposal: prove it on a real migration order, not a copy. Option A: a CI/db script that resets to the previous migration, seeds legacy rows, applies `20261205100000`, asserts. Option B: the step as `private.convert_cost_cents()` called by the migration and by the test with the guard/trigger paths exercised as in the migration (document why that is equivalent). Fixture: location with `cost_cents` 0 and >0, deleted location option, non-location decision with `cost_cents`, option already with `cost_items`. Assertions: items created once, idempotent on second call, `cost_cents` intact, version bumped, zero `decision_events` rows. Architect to choose A or B.

**QA-7 (should) — compatibility "old code on new schema" is only testable at HTTP level; say so and make it concrete.**
Proposal (`tests/acceptance/location-costs.test.ts`): replay the literal old payloads: PATCH `decision_options` with `cost_cents` and the old column list, POST `budget_items` without the link, old explicit column select of the export, `select=*` tolerance; after new-code writes `cost_cents` is unchanged; a patch of the old code on a location with costs leaves costs intact and the version bumps. A real old build is out of scope (not proportionate).

**QA-8 (should) — history (AC14) assertions.**
Proposal: `option_updated.fields` contains only `per_person_prices`/`cost_items`, never amounts or names; payload under 4000 bytes with 30 costs and other fields changed together; no event when prices are re-saved unchanged; null -> 0 is a change; `setEstimate` writes no `decision_events`; an old `cost_cents` event still renders "Costo indicativo" (fixture).

**QA-9 (should) — export keys: fix the shape of the fallback and test the contract.**
Spec gaps (question-for-developer for the PO, proposal in brackets): `locationEstimate` when no row exists [`null`]; behaviour on old schema [keys present with `null`/`[]`, never an error]; costs of a soft-deleted location in the export [same as other fields of a deleted option today]. Tests: exact key set of the new keys (including `childAmountCents: null`); old keys unchanged (snapshot superset); `schemaVersion` 1; fallback when each new read fails (REV-63 isolation).

**QA-10 (should) — validator parity zod vs `cost_items_ok`.**
Risk named in the plan (M/M) but the case list is generic. Add cases where the two engines differ: name of 80 emoji (JS length in UTF-16 units vs PG characters), trim of NBSP/newline/tab (JS `trim` vs PG `btrim`), integer-valued float `100.0` and `1e2` in jsonb, string `"100"`, `included: "true"`, id not a uuid, duplicate ids, `childAmountCents` on `one_off`, `null` element, `cost_items` = object or null. One shared table of cases consumed by the unit test and by pgTAP (generated or copied with a comment).

**QA-11 (should) — AC-to-level gaps (e2e only where it adds value).**
- AC3 "Cambia" without losing the open sheet and focus return: needs e2e (stacked dialog, unsaved values kept); component tests cannot prove it.
- AC2 "nulla è salvato fino a Salva": e2e delete a cost, close the sheet, reopen -> unchanged; one "Salva" for all.
- AC7 "Numero non disponibile": integration with a real role without `guests/read` plus component state; no e2e needed.
- AC12 states: integration for all five (riaperta, scartata, eliminata, voce eliminata, altra location scelta); e2e only deleted item -> bring again, and Annulla restores the link.
- AC10 "senza conferma nulla cambia", total > 1e11 disabled: component.
- AC13 conflict text: e2e with two contexts (existing conflict infra).
- Not proportionate: full flow on both mobile and desktop and the 12 themes for every new dialog. Proposal: full flow on mobile 360 only; desktop for "Costi a confronto" and "Confronta 2"; 320 px as a layout-only test with the worst case (30 costs, 80-char names, huge total, no horizontal scroll except Confronta 2); axe on sheet with costs, comparison, the two dialogs; themes only for the new surfaces in `e2e-full`.

**QA-12 (note) — regression and flakiness.**
- The `option_deleted` guard changes existing behaviour (restore with a field change, `reopen_decision` on deleted rows): the full existing decisions/timeline suites and `scelte.spec.ts` must stay green; add one pgTAP for restore plus change.
- aria-live total: assert a polite `role=status` with the text and that `document.activeElement` did not move; the plan should say the live total is debounced (no announcement per keystroke).
- No date logic: the `time` project is not needed. Seed with fake data only.

## Questions for the developer
None for the business; QA-9 spec gaps are for the PO to settle in the brief or `esportazione.md`.

## Risposte dell'architetto (2026-11-29)
| ID | Esito | Nel piano |
|---|---|---|
| QA-1 | accettata | T11 estende `startOldSchemaProxy` (modalità location) come proposto; la sonda dà `writesReady = false` solo con "tabella assente", ogni altro errore resta errore |
| QA-2 | accettata | T3: letterali bigint più un riferimento ingenuo; casi (a)-(f); `webkit-smoke` in T11 |
| QA-3 | accettata | Insieme di dati e più di 1000 righe, `null` senza `guests/read`, AC8 con due sessioni |
| QA-4 | accettata | Superfici come proposte. Il trigger richiede `decisions/read` e dà lo stesso `location_not_chosen` in ogni caso di rifiuto (nessuna fuga) |
| QA-5 | accettata | 10 giri e tutti gli incroci in `tests/acceptance/location-costs.test.ts` |
| QA-6 | accettata, **opzione B** | `private.convert_cost_cents()` con flag `r2y.cost_convert`: lo storico tace e la guardia delle eliminate lascia passare. Migrazione e pgTAP chiamano la stessa funzione con gli stessi trigger, quindi la prova è equivalente e non dipende dall'ordine. Fixture come proposte (P8) |
| QA-7 | accettata | Payload letterali solo a livello HTTP; nessuna build vecchia |
| QA-8 | accettata | In pgTAP di T2 |
| QA-9 | accettata, decisa dall'architetto (P9) | `locationEstimate: null` senza riga; sullo schema vecchio chiavi con `null`/`[]`, mai errore; costi delle eliminate inclusi come gli altri campi (l'esportazione è una copia completa, BR4 riguarda le viste) |
| QA-10 | accettata | `cost-items.cases.ts` e copia in pgTAP; code point, trim fatto dall'app, importi solo `^[0-9]+$` |
| QA-11 | accettata | Livelli come proposti |
| QA-12 | accettata | pgTAP ripristino più modifica; totale aggiornato dopo il blur o 800 ms; nessun progetto `time` |

## Coverage view (AC -> level)
All 16 AC are mapped in the plan; after QA-1, QA-2, QA-6 the weak ones become provable: AC4/AC9 (precision), AC15/BR7 (conversion, security), AC16 (fallback), NFR compatibility.
