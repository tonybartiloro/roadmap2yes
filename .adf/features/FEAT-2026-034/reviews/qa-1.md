# FEAT-2026-034: QA, round 1 (release 1)

Verdict: **approved**. Production build, local database, invented data only.

## Results
- New specs: `fornitori.mobile` 2/2, `fornitori.desktop` 2/2, degraded without the table 1/1, old client against the new schema 46/46.
- On the build before the review fixes the computer test failed on REV-5 and REV-8; both pass on the fixed one.
- Unit 5552, `suppliers.test.sql` 143, integration `suppliers` 18 and `budget.data` 22.
- Touched areas in the browser: 243 of 251 passed first; the other 8 were timeouts on a busy machine and pass alone (`nuova-grafica-3` widths in two halves, 90 and 100 s).
- Looked at by the coordinator, light and dark, at 320, 390, 1024, 1440 and 1680 px, full and near-empty data: no page scrolls sideways, no console errors. Fixed: stacked buttons in Costi stimati, a name over its date in Soldi, broken names in Pagamenti under 1280 px, the title at 320 px, one number of people everywhere.
- Not run here: the whole pgTAP suite on an empty database and the old-schema projects (CI).

## AC coverage
| AC | Tests |
|---|---|
| 1, 2, 4-7, 9, 11 | e2e `fornitori.*`, component and integration tests |
| 3, 8, 12 | component, unit and integration tests |
| 10 | unit tests of the Monday email |
| 13 | release 2 |
| 14 | `a11y`, `nuova-grafica`, `nuova-grafica-2`, visual check |
