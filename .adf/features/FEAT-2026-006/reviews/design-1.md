# FEAT-2026-006 — F3 design check (design-1)

Method: local app (`next dev`, port 3300) on the local Supabase, fake seed (4 locations, 92 guests, partner B), logged in as partner A. Viewports 360, 320 and desktop; default theme light and dark, plus `vivace` light (tokens switched via `data-theme`/`data-mode`; 12 themes stay covered by axe in e2e). Walked through with real clicks and JS probes. Server stopped at the end.

Verdict: the design is implemented faithfully; no blocking finding. 0 blocking, 3 should, 6 note.

## Checked and OK
- Sheet at 360 and 320 px: no horizontal scroll (scrollWidth = clientWidth), Costi after Link, hints "Vuoto: gratis", cost cards with radio group, child amount only for "A persona", "Conta adulti e bambini, non i neonati.", counter "3 di 30 costi", live total at the end of the section (€ 17.750 after switching to 150 people: 150 x 95 + 1.500 + 2.000, correct).
- Per-row errors ("Scrivi il nome del costo", "Scegli come si paga", importo message), first invalid field focused, `aria-invalid` and `aria-describedby` set, summary `role=alert`. Add focuses Nome; Elimina moves focus to "Aggiungi un costo" and announces "Costo eliminato" (44 px target).
- "Per quante persone?" opens over the sheet without losing it, totals recalculate, "Cambiato da Tony", focus returns to "Cambia". Numbers verified against the seed (81 adulti, 8 bambini, 3 neonati): Villa Rosa € 10.905 (7.695 + 360 + 2.000 + 850), extras € 12.405, Masseria € 7.620.
- States seen: "Costi da inserire", "Incompleta: manca il prezzo a persona", "Nessuna persona nel numero scelto: ..." (0 persone), extras a scelta line, "Solo se lo vuoi".
- "Costi a confronto" order (complete, Incompleta, Costi da inserire), "Scartate (3)" closed, "Confronta 2" with the new rows (scroll hint kept).
- Budget: dialog (Location preselected, description, "Previsto € 10.905 · per 92 persone", extras note, reminder for another location), "Vedi nel Budget" (link to the category), stale hint on card and on the Budget voice with "Aggiorna il previsto" and its confirm, toast "Previsto aggiornato a € 11.310", after reopening "La location collegata non è più scelta" with no Aggiorna. History "Cambiato: Prezzi a persona".
- Dark default theme: contrast of Cambia and secondary lines 7.4 to 9.5.

## Findings
| ID | Sev | Finding | Proposal |
|---|---|---|---|
| DES-F1 | should | At 320/360 px amounts break after the euro sign: "= €" / "7.695", "Totale stimato €" / "10.905", in the card breakdown, the stale hint ("cambiata: €" / "11.310") and the Aggiorna dialog. Hard to read, and "€" alone looks like a different number. Cause: `formatEuro` returns "€ 95" with a normal space (`src/domain/location-costs/text.ts:15`, `src/lib/money.ts`). | Use a no-break space (U+00A0) between "€" and the number in the strings shown on cards, hint and dialog (or `whitespace-nowrap` on each amount). |
| DES-F2 | should | Inside the card the breakdown lives in the value column of the `dl` (about 160 px wide at 360 px), so each row wraps to 2-4 lines ("Open bar · 81 adulti × € 10 + 8 bambini × € 5 = € 850" takes four) and the total looks lost. | Show "Mostra il calcolo" full width under the row (label above, not beside), or stack the whole "Totale stimato" row. Same for the hint. |
| DES-F3 | should | With 0 people, "Costi a confronto" ranks a location with only a per-person cost first with "€ 0" (Tenuta Bianca, "Dal più economico"), against AC7 "mai € 0" for missing prices and the F1 rule not to rank incomplete totals. Also "per 0 persone" is shown beside the explanation. | With 0 people sort/label like Incompleta ("Nessuna persona nel numero scelto") and never print "€ 0" as a total when every line is 0 because of 0 persons; drop "per 0 persone" in favour of the message. |
| DES-F4 | note | `EstimateSummary.tsx:72`: the "·" before "Cambia" stays at the start of a wrapped line at 360 px ("· Cambia"); the separator is dangling. | Hide the separator when it wraps (use `gap` only, or put it inside the button label) or put Cambia on its own line always. |
| DES-F5 | note | `CostsSection.tsx:207`: the live region wraps the whole total block, so each update re-reads "Cambia il numero di persone", "Mostra il calcolo", the source line. Noisy for screen readers. | Keep only "Totale stimato € X" (and "Con gli extra a scelta: € Y") in the `role=status`. **Response (T9): fixed.** The visible block is no longer live; a separate `sr-only` `role=status` carries only the total and extras (or the state text), from `liveTotalText`. Test added. |
| DES-F6 | note | Delete buttons are named "Elimina costo 4"; design asked for the cost name ("Elimina Open bar"). Not a violation; a name is easier to follow with 30 costs. | Use the name when it is filled, "costo N" otherwise. **Response (T9): already so, no code change.** The `aria-label` uses the trimmed name when filled ("Elimina Open bar") and "Elimina costo N" only for a cost with an empty name, such as a just-added one. Test added for named costs in the sheet. |
| DES-F7 | note | "Confronta 2", row "Altri costi": items are joined in one run-on sentence with commas, hard to read in a narrow column. | One item per line (list) in that cell. |
| DES-F8 | note | The Riapri la scelta dialog does not say that the voice in the Budget stays as it is. The user only learns it on the Budget screen. | Add to the existing sentence when a linked voice exists: "La voce nel Budget resta com'è." |
| DES-F9 | note | Footer order of the confirm dialogs: visually "Sì, aggiorna" is above "No" (reverse column) but the initial focus is on "No" and Tab goes upward. Same in the other sheets of the app, so acceptable, but worth a look. | None required; optionally focus the primary action in Aggiorna il previsto. |

Response (T8, DES-F2): fixed. The card's "Totale stimato" is stacked (label above, value full width), so the breakdown rows use the whole card width. The stale hint is T10's.

Response (T8, DES-F3 view part): fixed. `EstimateSummary` prints the total only when `hasTotal`; with 0 people it shows the explanation in place of "per 0 persone" (Cambia stays). `CostCompare` ranks by `hasTotal`: a `no_people` location without a figure goes to its own group "Nessuna persona nel numero scelto", never "€ 0". Tests added.

Response (T8, DES-F4): fixed. The "·" before "Cambia" is gone (the link is underlined instead), so nothing dangles when it wraps.

Response (T8, DES-F1 view part): `CostCompare` uses `formatEuroNb`; `views.test.tsx` compares with the NBSP normalised.

Response (T10, DES-F8): fixed. `ReopenSheet` takes `budgetItemStays`; `DecisionDetail` passes it when the chosen location has a live linked item, and the description gets " La voce nel Budget resta com'è." (wording as proposed). Component test in `budget-link.test.tsx`.

Response (T7, DES-F7): fixed in `comparisonRows`. The "Altri costi" cell is now `{kind: "list", tone: "plain", items}` with one cost per line; `CompareOptions` already renders that shape as a list, so no view change is needed.

## Re-check (designer, after the responses)
Browser, 360 px, local app on port 3400, own fake data: DES-F1 closed (card breakdown, totals and amounts keep "€" with the number; NBSP present), DES-F2 closed (label above, breakdown rows full width, readable on one line each), DES-F3 closed (with 0 people: "Nessuna persona" in the compare list, no "€ 0" for the per-person-only location; card shows the explanation), DES-F4 closed (no dangling dot, "Cambia" underlined). Left as is: the compare header still reads "per 0 persone · da chi ha detto sì" (accurate, note only). DES-F5..F8 accepted from the responses (code/test evidence), not re-walked. design-1.md closed: 0 open should.

## Not checked (and why)
- Conflict dialog with the new fields and the Budget conflict on "Aggiorna il previsto": needs two sessions editing at once; covered by QA, not walked through here.
- Read-only partner (sola lettura su decisions/budget), "Numero non disponibile" (no guests/read), old-schema degraded mode, over-€ 1 miliardo disabled button, 30-cost limit message: not reachable with the seed in this pass; left to the e2e specs.
- Hint inside `ItemSheet` (Budget "Modifica") and "Porta nel Budget" with an incomplete estimate.
- Real on-screen keyboard (not emulated); full tab order was only probed for dialogs. 12 themes: only default light/dark and `vivace` looked at (token switch, not the runtime picker).
- Temporary data: a throw-away fake wedding was seeded in the local database only (nothing committed).
