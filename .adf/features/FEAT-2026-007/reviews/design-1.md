# FEAT-2026-007 — design review, round 1 (F3, browser)

Verdict: approved with notes
Scope reviewed: production build of HEAD on local Supabase, port 3300, fake data (two locations, 80/10/2 manual). Viewports: 320x700 dark (sheet, cards, compare, dialog), 1280 light (compare, Confronta 2, conflict dialog).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| DES-1 | note | 320 px, sheet: re-select "A quantità" on a row whose quantity had an error | After a failed Salva, switching the row to another kind and back shows the old "Scrivi la quantità, ad esempio 30." under the freshly emptied field | An error appears before the user touched the field | Clear the row's errors on kind change (T5, `CostsSection.tsx`) | Fixed: a kind change drops that row's errors until the next Salva (component test added). | ❌ |
| DES-2 | note | "Costi a confronto" header with 0 people | Header reads "per 0 persone · scritti a mano" while each row says "Nessuna persona nel numero scelto"; same pattern as R-08 | Slightly redundant, not wrong | None needed; optional: drop "per 0 persone" when 0 | | ❌ |

## Checks (design.md, Visual acceptance checks)
- ✅ 320 px: three radios stacked (rows 44 px high), fields full width, no horizontal scroll (page and sheet, overflow 0) with 4 costs.
- ✅ No preselection on a new kind; "Quantità" has `inputmode="numeric"`, label, hint "Un numero da 0 a 9999"; "Prezzo unitario" with € and 40,00.
- ✅ Errors: "3,5" gives "La quantità è un numero intero da 0 a 9999." in red, field focused, `aria-invalid`; empty gives "Scrivi la quantità, ad esempio 30." with `aria-describedby` (error + hint); summary alert "Controlla i campi segnati…".
- ✅ Kind switch: to "Una volta sola" the quantity field disappears; back to "A quantità" the quantity is empty, price kept.
- ✅ Live row "30 × € 40 = € 1.200" (visible, not live); it disappears while the quantity is empty.
- ✅ Announcement: "Totale stimato € 12.100 per 92 persone. Con gli extra a scelta: € 12.150" (people count present; empty-quantity cost left out while typing).
- ✅ "Mostra il calcolo": "Ospiti solo al party · 30 × € 40 = € 1.200"; "Fuochi · solo se lo vuoi · 1 × € 50 = € 50"; sum = total (7.600+450+850+2.000+1.200 = 12.100); correct wrapping at 320.
- ✅ "Costi a confronto": "Costi fissi € 3.200" (2.000 + 1.200, extras excluded) and "€ 450" for the other location.
- ✅ 0 people: card "Nessuna persona nel numero scelto: contano solo i costi che non dipendono dal numero." with total € 3.200; compare rows keep the totals.
- ✅ Confronta 2 (1280): "Navetta · 3 × € 150"; "Ospiti solo al party · 30 × € 40"; "Fuochi · 1 × € 50 (solo se lo vuoi)".
- ✅ Conflict dialog: "Altri costi" row "…Ospiti solo al party 3.050 × € 40, …" (Tu) vs "3.040" (Tony), readable.
- ✅ Dark (320) and light (1280) legible, no contrast issue seen.

## Not checked
- `cost_items_outdated` message: needs an old client/tab, not reachable here (unit/integration only).
- Axe and the 12 themes (QA T6), Budget flow, full keyboard pass, quantity 10000/"abc"/-1 by hand (covered by unit tests), tablet width, conflict at 320 px.

## Questions for the developer
None.
