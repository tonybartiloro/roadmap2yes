# FEAT-2026-017 — code review, round 2

Verdict: approved (no blocking; 1 should, 4 nits, all in docs or text; 0 code defects found)
Scope reviewed: step S2, `e74dcd1..492a349` (T5 `fea34ac`, T4 `5cbcd5f`, T7 `4816fc5`, T6 `492a349`). Read by diff and surrounding code; the suite was not run (the coordinator runs `adf verify`).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-10 | should | `docs/technical/modello-dati.md:265`, `docs/technical/architettura.md:171` | Both say the client sends `cost_items_writer = 3` "when the sheet shows a lit cost **or a `per_unit`**". The code (`decisions/data.ts` `updateOption`) sends 3 only for a lit cost, 2 for `per_unit` alone, and the test "an 'A quantità' cost alone does not claim level 3" pins it. | A technical doc that contradicts the code misleads whoever writes the next seed or client (the level is a data-safety handshake). | Reword: "3 when the sheet (or the conflict row) shows a lit cost; otherwise 2 when it shows a `per_unit`; otherwise nothing." | | |
| REV-11 | nit | `docs/technical/modello-dati.md:265` | Missing line break: "…una sola scrittura.- **Sonda `public.location_cost_items_level()`**" — two bullets glued, the second renders as plain text. | The probe bullet is not a list item. | Put the probe bullet on its own line. | | |
| REV-12 | nit | `docs/technical/modello-dati.md:267` | "effetto noto, vedi runbook `ambienti-e-rilascio.md#migrazioni`": the runbook has no R-17 note (grep for FEAT-2026-017 / `alsoParty` finds nothing; line 468 is R-08's rollback). | Dangling cross-reference. | Point to the feature's release plan, or add the R-17 rollback line in F4 (release manager) and keep the link then. | | |
| REV-13 | nit | `docs/functional/scelte.md:49-52` | The switch is a bullet of the list of cost types ("A persona", "Conta anche…", "Una volta sola", "A quantità"), and the paragraph on the party price (line 51) sits between the bullets, splitting the list in two. The switch is not a type. | The Guide reads as if there were a fourth kind of cost. | Fold the switch into the "A persona" bullet (sub-bullet) and move the paragraph after "A quantità". "Lo leggete con…" can be "Il suo aiuto dice…". | | |
| REV-14 | nit | `docs/functional/scelte.md:65` | "Una versione precedente a questa può mostrare ancora il suo testo…" is correct but reads oddly for the user. | Fine to keep in the Guide: a stale tab is exactly where a partner would meet the old text, and the sentence reassures. | Shorter: "Se la pagina è molto vecchia, il messaggio può parlare solo di costi «A quantità»: i costi sono al sicuro comunque." The rollback itself (D6: lit costs hidden, location read-only) stays in the technical doc, where it is. | | |

## Specific points
1. **Two parentheses ("(anche solo al party) (solo se lo vuoi)"): accept.** Brief AC5 says "una sola parentesi" for the choice and "(solo se lo vuoi) in coda come oggi"; `design.md` Testi repeats it. Today's text already has "(bambini € 5) (solo se lo vuoi)" (`model.ts:837`, `location-costs.test.ts:727`). The choice and the child amount share one parenthesis, as required. Merging the optional marker would change existing texts and tests: not worth it.
2. **Docs vs real output: match.** Checked against `text.ts` (`lineText`, `itemText`) and the tests: 576 row, 0 a tutto (€ 140), "95 persone a tutto + 32 solo al party", "5 bambini party × € 5 = € 155", the Confronta 2 and conflict parentheses, and the e2e row ("Open bar · 10 persone a tutto + 4 solo al party: … = € 135", 90 + 5 + 40). The Q1 case from round 1 (only infants at the party: the row stays as today) is in the Guide. Rollback sentence: see REV-14 (keep, shorten).
3. **No disabled switch for read-only users: accept.** The sheet is the only place with the switch; the other readers (cards, Confronta 2, conflict) show the choice in text. The database refuses the write (pgTAP, AC10). Note: I could not confirm in the code that "Modifica" (`DecisionDetail.tsx:246`) is hidden without `decisions/write`; it is not gated there. If it is not gated higher up, a read-only user gets the same error as with every other field of the sheet: not specific to R-17.

## Checked and found correct
- **Probe** (`reads.ts:106-116`): `PGRST202`/`42883` give `false`; any other error throws `LocationCostsLoadError` inside the same `Promise.all` as the operator probe; integration test covers `PGRST202`, `42883` (hidden) and `42501`, `XX000`, `PGRST301` (load error). `partyCostsReady` needs `writesReady` in the sheet.
- **Writer level** (`data.ts`): 3 when the sheet saw a lit cost, else 2 with `per_unit`, else nothing; all behind `writable.ready`. The flag comes from the start list or the conflict row (`hasPartyCost`, `OptionFormSheet.tsx:160,408,783`), so a lit cost cannot be dropped silently: a stale or old client sends 1/2 and the S1 trigger refuses (integration tests: removing, switching off, emptying; untouched lit cost still saves). Level 3 satisfies the `< 2` guard when a `per_unit` is also there (test "both"). Client-asserted, as level 2: a handshake, not authorization.
- **Switch**: off by default and on existing costs (`costsToFormState` reads only `true`); `rowForKind` clears it on every kind change; stored only for `per_person` in `parseCosts` and `lenientCosts` (stray flag on other kinds never stored, tested); `aria-label` "…: {name or costo N}" contains the visible text; help linked by `aria-describedby`; `min-h-11` on the label; own row above "Contalo nel totale".
- **Texts**: "scrivi 0" hint is live (`hasAlsoPartyRow(state.rows)`) and tested both ways; group sentence and type help have three states (new / `partyReady` only / plain); neutral outdated message in `model.ts` and the tests; conflict row and `itemsSummary` read the choice in the parenthesis.
- **T5**: the key is copied as stored (absent when off), `schemaVersion` 1, CSV untouched; unit + integration tests.
- **Tests not weakened**: golden files untouched; the only edits to existing tests are the new `alsoParty: false` field, the neutral message, and prettier whitespace (`location-costs.data.test.ts` reformats three unrelated statements: harmless noise). Version matrix (old reader of main, writer 1/2/3, probe closed to `anon`), AC6 (Porta nel Budget 870.000 → stale → linked), e2e at 320 px with keyboard, axe.
- **Next.js 16**: no new route, server action or `use client` boundary change; the new schema field has a default, so old callers parse.
- **Security**: no new entry point; the probe reads nothing; no personal data in logs or history (test: history names the field, no amounts, no flag).

## AC coverage
AC1 ✅ (component tests, e2e keyboard/44 px/help) · AC4 ✅ (hint, group sentence, states) · AC5 ✅ (unit, views, conflict) · AC6 ✅ (integration + e2e: Porta nel Budget 115.500, "stima cambiata") · AC7 ✅ (0 party: switch present, row as today) · AC8 ✅ (conflict, history without amounts) · AC9 ✅ (export unit + integration) · AC11 ✅ (probe, old schema hides switch, old reader, writer 1/2) · AC12 ✅ at 320 px for the sheet and card; the 12 themes run once in F4 (as the plan says). Note: the e2e skips the overflow check on Confronta 2 (declared pre-existing, 20 px); AC12 covers the sheet only, but worth a look at F4.

## Questions for the developer
- Q1: is the 20 px sideways scroll of Confronta 2 at 320 px really present on `main` (the e2e comment says QA-1, pre-existing)? If so, a roadmap line, not this PR.

## Risposte
- REV-10: fixed in `eb8b384`. modello-dati and architettura now say 3 only for a lit cost, 2 for `per_unit` alone.
- REV-11: fixed in `eb8b384`, the probe bullet is on its own line.
- REV-12: fixed in `eb8b384`. The dangling runbook link now points to `.adf/features/FEAT-2026-017/plan.md` (Release plan).
- REV-13: fixed in `eb8b384`. The switch is folded into the "A persona" bullet, the party-price paragraph comes after the list; the help reads "Il suo aiuto dice ...". Anchors unchanged.
- REV-14: fixed in `eb8b384`, sentence shortened.
- Guide tests after the fix: `npx vitest run src/features/guide`, 5 files, 76 tests passed.

## CI fix

Scope: `606ecd4` (matrix entry) and `390fca4` (probe `plpgsql stable`, pgTAP, regression test). Read by diff; suite not run.

Verdict: approved (0 blocking; 1 should, 1 nit).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-20 | should | `tests/acceptance/location-costs.test.ts:864-872` | The warm-pool test is probabilistic: it depends on PostgREST/pooler reusing a connection and on a generic plan being reached (5 custom plans first). 20 parallel calls may well never hit the same prepared statement, so it can pass on the old immutable probe (the report says so). The deterministic, cheap guard is a same-session pgTAP case: `set local role authenticated; prepare p as select public.location_cost_items_level(); execute p` (6+ times, to pass the generic-plan switch), then `set local role anon; select throws_ok('execute p', '42501')`. That fails on `language sql immutable` by construction. | The regression is the exact defect that reached CI; a guard that may stay green on the bug is weak, and the full-suite order is luck, not a guard. | Add that pgTAP case in `location_costs.test.sql` (plan 362). Keep the HTTP test as the end-to-end check, but its comment should say it is best-effort. | | |
| REV-21 | nit | `plan.md:13` | Still says the probe is "immutabile". `docs/technical/architettura.md` and `modello-dati.md` do not mention volatility (grep: no "immutable"/"immutabile"), so they stay accurate. | Plan vs shipped design drift. | Reword plan.md:13 to "stabile, plpgsql (mai inlined né ripiegata in costante)", or note the change in the log. | | |

Checked and correct:
- **Fix is minimal and right**: only language/volatility/body change; `security invoker`, `set search_path = pg_catalog, pg_temp`, returns 3 unchanged. A STABLE plpgsql function cannot be inlined or constant-folded, so the EXECUTE check runs at every call.
- **Grants unchanged**: `revoke all ... from public, anon, authenticated; grant execute ... to authenticated` untouched (context lines of the diff); pgTAP privilege asserts untouched.
- **pgTAP**: volatility assert now `s/integer/0`, new assert pins `plpgsql`; plan 360 to 361 matches the one added assertion; the QA security test is updated to `/s`. No assertion weakened or removed.
- **Matrix** `matrix.ts:536` `user`, consistent with `qa_catalog_matrix.test.sql:127`.
- **HTTP test**: asserts 200 x20 for signed-in, then 401 + `42501` x20 for anon (the correct PostgREST mapping for anon); stricter than the neighbouring `[401,403,404]` test. Slightly more brittle if PostgREST changes the mapping; acceptable.
- Migration not applied anywhere: in-place edit is fine.

## Risposte (CI fix)

- REV-20: fixed. pgTAP guard in `supabase/tests/location_costs.test.sql` (plan 364: 3 asserts, not 1): as authenticated, PREPARE the probe and EXECUTE it 8 times, then as anon the prepared statement and a direct call must raise 42501. Checked on the old `language sql immutable` probe (local only): the prepared-statement assert fails (no exception), so it is deterministic; on the new probe it passes. The HTTP test comment now says it is best-effort.
- REV-21: fixed. `plan.md:13` now says stable, plpgsql, never inlined nor folded.
