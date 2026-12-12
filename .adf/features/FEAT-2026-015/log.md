# FEAT-2026-015 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-12
- Request: `/adf:feature R-14` — roadmap R-14 "Location: operatori (fotografo, DJ, …) nel totale con prezzo agevolato, senza essere invitati" (sviluppatore 2026-11-29: prezzo agevolato scritto a mano per tutta la categoria, gli operatori non risultano invitati).
- Housekeeping: FEAT-2026-014 (R-12) chiusa su questo branch (Gate C e produzione 2026-12-12, PR #20 3971a53); R-12 done.
- Code: prezzi della location e costi in `decision_options` (price_*, party_price_*, `cost_items` jsonb con per_person/one_off/per_unit, `supabase/migrations/20261205100000_location_costs.sql:91`, `20261206100000_location_costs_per_unit.sql`, `20261210200000_party_prices.sql`); numero condiviso in `location_estimates` (`20261205100000_location_costs.sql:270`); calcolo in `src/domain/location-costs/estimate.ts` (`estimate()` :163, righe party :74, `itemLine` :126); UI `src/features/location-costs/`. I costi di R-11 (`other_costs`, `20261210300000_other_costs.sql:19`) non hanno un numero di persone: "operatori presi dai fornitori" non esiste ancora come dato.
- Size: S — una voce dedicata nel calcolo esistente (prezzo per location + numero condiviso), probabilmente una migrazione additiva, nessun nuovo servizio; la roadmap la stima S.
- Team: product-owner, architect, designer (UI), developer, reviewer, qa-engineer, technical-writer. S: nessun challenge in F1, un solo stop requisiti + architettura dopo F2 (voce di roadmap: Gate A via roadmap).
