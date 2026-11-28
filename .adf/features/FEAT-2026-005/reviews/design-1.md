# DES-99 — design review, round 1 (PR1)

<!-- Visual check F3 of PR1, run in the browser pane on `next dev` (port 3300) at HEAD 905db41, local Supabase, fake seed data (seedRsvpTools, seedQueueRecipients, 6 guests without links, empty wedding). -->

Verdict: approved with changes (no blocking)
Scope reviewed: design.md §11 PR1 at 320, 390 and 1280 px; dark and light; themes giardino, sera, velluto (data-theme switched client-side); sticky "Mostra N", focus order and return, Annulla strip, empty states.

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| DES-99 | should | Filtri sheet at 320 px and 1280 px: bar `sticky bottom-0` is at 567-676 of a 700 px dialog; the 24 px below it (dialog `p-6`) shows scrolled content ("Nessun link" radio cut under "Azzera filtri"; the "Tutti" select at the top of the sheet) | The "Mostra N" bar is sticky and always visible (905db41 works), but content scrolls visibly in the strip under it | Looks broken and invites a mis-tap on a half-hidden option | Give the bar `-mb-6 pb-6` (or `bottom-[-1.5rem]` with `pb-6`) so it covers the dialog padding; keep `-mx-6` | Fixed: sticky offset is measured from the content box, so the bar now has `bottom-[calc(-1*max(1.5rem,env(safe-area-inset-bottom)))]` (keeps the safe-area max()), with the matching `-mb`/`pb`. | |
| DES-100 | note | Coda, step 2, 320 px: "Modifica il messaggio" is bold text indented, with no chevron | Design 2 showed a `>` disclosure; it does not read as interactive | Discoverability of the edit | Add the same chevron as "Per lato"/"Riepilogo alimentare" | Fixed: ChevronRight/ChevronDown by `aria-expanded`. | |
| DES-101 | note | After removing a chip ("Rimuovi filtro Presenza: Sì") `document.activeElement` is the body | Focus is lost when the focused chip disappears; likely the same for old chips | Keyboard and screen-reader users restart from the top | Move focus to "Filtri" (or the next chip) after removal | Fixed: focus goes to the chip that takes its place, else to "Filtri" (component test). | |
| DES-102 | note | Riepilogo alimentare open with the "Con preferenze alimentari" filter already on: "Mostra nell'elenco" still shown and unchanged | Redundant action, no feedback | Minor confusion | Hide it or show it as pressed/"Già nell'elenco" while the filter is on | Fixed: hidden while `withDiet` is on (prop `inList`). | |
| DES-103 | note | 320 px: "In attesa" wraps with the icon centered beside two lines, number baseline differs from "Sì 12"/"No 5"; detail row breaks as "...1 neonato ·" / "11 posti" (dot at end of line) | Cosmetic, within the design (wrap allowed) | Slightly uneven | Optional: icon above the word on all three, or put the leading dot on the next line | Partly: the icon is now above the word on all three toggles, so the numbers align. The detail-row dot stays at the line end (wrap between segments is within the design). | |

## Re-check after fa8d889 (dev server on 3320)
- DES-99 closed: bar now ends at the viewport bottom (320x700: 567-700; 1280x800: 719-800), `elementFromPoint` at the bottom edge is the bar, no content in the strip.
- DES-100 closed: chevron shown on "Modifica il messaggio" (desktop side sheet).
- DES-101 closed: removing the only chip moves focus to "Filtri".
- DES-102 closed on the code (`inList ? null : <Button>`, DietSummary.tsx:100); not seen in the browser (needs a wedding with yes answers).
- DES-103 accepted as a note (icon above the word; not re-photographed at 320 px).

## Passed (observed)
- 320 px: no horizontal scroll (scrollWidth 320); toggles 82x78 px, 16 px text; the list is reachable at the second screen. 390 px: "In attesa" on one line.
- Toggle: names "Sì 12, mostra solo loro" (do not change with `aria-pressed`); on: chip "Presenza: Sì" (44 px), "12 di 42 persone" in the polite live region, "Filtri (1)", numbers unchanged; second tap removes it; focus stays on the toggle. Zero = dashed text boxes "Sì 0"/"No 0". "Ancora nessun sì" shown.
- Filtri: section "Risposte" (h3) with Presenza, "Con preferenze alimentari" + hint, Link; Sì + preferenze = "Mostra 4 persone" (matches seed); chips and count; focus returns to "Filtri" on close.
- Riepilogo alimentare: closed by default, `aria-expanded`, nested disclosures 44 px, "Senza glutine · 0" as text, notes list, "Conta anche i neonati..." note; "4 persone su 12 con preferenze".
- Menu Altro: order correct, CSV description "Include presenze e preferenze alimentari: custodiscilo con cura."; import preview shows the `role=note` "ignorate" line.
- Coda: step 1 (with "Continua con quelli pronti (3)", or "Non ora" when none); step 2 with focus on the recipient title; WhatsApp/Copia link/Salta (no Condividi without `navigator.share`); striscia "Appena segnato: X [Annulla]" stays across steps, two separate `role=status`; Annulla returns to the cancelled recipient (N up); Salta keeps N; second round "Ricomincia dai saltati"; end "Hai mandato tutti i link"; singular "Ne resta 1 su 3"; focus returns to "Altro" or to the card button on close/Esc. Errors: URL not prepared (`role=alert`, Riprova/Salta; reproduced with `RSVP_LINK_SECRET` missing) and clipboard denied (message + selectable field, no advance).
- Contrast (computed): toggles 13-16:1, active 7.4-9.4:1 (light) and 7.4-8.4:1 (dark), disclosures 5.6-9.5:1, detail text 5.7:1 min, in giardino, sera, velluto.
- Desktop 1280: card full width; Filtri and queue as side sheet.

## Not checked
- Read-only (`family`) view: the seed helper user is not accepted into the wedding in the UI (lands on /su-invito).
- Queue empty ("Non c'è nulla da mandare"), expired links, `link_not_working` / already shared skips, "Condividi" with `navigator.share`.
- The remaining 9 themes, axe (the e2e suite covers it), real Safari/WebKit, real WhatsApp. Themes were switched by `data-theme` on the client, not via the wedding setting.
- No screenshot files saved; findings are descriptions of what the pane showed.

## Questions for the developer
None.
