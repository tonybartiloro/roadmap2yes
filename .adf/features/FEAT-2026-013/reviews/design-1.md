# FEAT-2026-013 — Design check (F3), round 1

Reviewer: designer. Method: dev server on 3302 (local DB, fake data: couple "Mario/Giulia", costs Fotografo/Bomboniere/DJ/Allestimento, locations "Villa Prova"/"Castello Finto"). Browser at 320 px and 1280 px, dark and light (device scheme, default theme), no horizontal scroll at 320 px on any screen, all targets in the page >= 44 px. Verdict: **approved with remarks** (0 blocking, 3 should, 5 note).

## Checked and OK
- Budget card: "Da inserire" (also with "Budget da definire"), figure, "senza la location", "1 stima cambiata"; `/budget/costi` vs `/budget/{id}` both open; "← Budget", Budget active in the menu.
- Page: empty state, full, no location (candidates ordered: complete, then "Costi da inserire"), chosen location (detail + "Vedi la location"), "Senza categoria" group, "Solo se lo vuoi" in text, "Con gli extra a scelta".
- Sheet: nothing preselected, fields appear after the kind, errors per field + summary `role=alert`, focus on Nome at open, returns to the opener on close; delete confirmation (focus on "Annulla"), toast "Annulla" restores; BR5 confirmation "1 costo stimato andrà in Senza categoria"; "Scegli una nuova categoria".
- Porta nel Budget with "In Foto e video c'è già: …", focus on "Vedi nel Budget"; "La stima è cambiata" on both sides (cost row and Budget item), "Aggiorna il previsto" dialog; "…non è più contato"; Scelte link "Altri costi della coppia" (44 px).

## Findings
- **DES-V1 (should, page T4)** With 0 people the total box repeats the same sentence twice: bold "Nessuna persona nel numero scelto: contano solo i costi…" inside "Totale stimato" and the same text again under the box (screenshot: 320 px, empty number with a per-person cost). Proposal: keep it once (under the box, with "Cambia"); the box keeps "Una volta sola e a quantità € C".
- **DES-V2 (should, page T4/T11)** After "Sì, aggiorna" in "Aggiorna il previsto" the button disappears and focus falls to `body` (checked via `document.activeElement`). Proposal: move focus to "Vedi nel Budget" of that row, as after "Porta".
- **DES-V3 (should, page T4)** A per-person cost with 0 people shows "a persona · € 0" and an enabled "Porta nel Budget" (the row text says "Persone da indicare"). It would bring "€ 0" to the Budget, against "mai € 0". Proposal: disable with the reason "Numero non disponibile" / "Persone da indicare", like the location.
- **DES-V4 (note, sheet T4)** After a failed save the field errors ("Scrivi un nome", "Scegli come si paga", "Scrivi un importo") stay on screen while the fields are already valid, until the next "Salva"; focus stays on "Salva". Proposal: clear each error when its field changes (as the location does for rows) or move focus to the summary.
- **DES-V5 (note, page T4)** Only optional costs and no counted ones: total says "Da inserire" with no "Con gli extra a scelta: € Y" (AC9 reads "sotto il totale"). Proposal: show the extras line when the optional sum is > 0.
- **DES-V6 (note, Budget card T5)** At 320 px the card subtitle wraps to three lines next to the figure; fine, but "senza la location" and "1 stima cambiata" are right-aligned small text only. No action needed unless the developer wants a shorter subtitle.
- **DES-V7 (note, sheet T4)** The "off" state of "Contalo nel totale" has a very low track contrast in the dark theme (track almost equal to the background); text "Solo se lo vuoi" carries the meaning. Proposal: check non-text contrast (3:1) in axe/F4 for the 12 themes.
- **DES-V8 (note, all)** The "Annulla" toast lasts about 4.3 s (existing pattern of the Budget); acceptable, mention in the Guida. "Cambiato da {nome}" (AC6) was not visible on the page after Mario saved the number; same as the location card, so likely the existing behaviour: QA to confirm against AC6.

## Risposte (T4)
- DES-V1: fixed. The total box no longer prints the no-people reason; the page's people line (with "Cambia") says it once. Test: exactly one occurrence.
- DES-V4: fixed. A changed field drops its own error; the summary shows while any error is left. Test added.
- DES-V5: fixed in the page: with only optional costs the extras line "Con gli extra a scelta: € Y" shows under "Da inserire" (the domain gives `withExtras: null` in `to_enter`, so the sum comes from `others.optional`; a domain change would be cleaner, left to the coordinator).
- DES-V7: the off state of the switch uses `border-muted-foreground` (the text token, so >= 3:1 on the background); axe in the 12 themes is for F4/QA.
- DES-V2/V3: not mine (OtherCostRow, T11).
- DES-V3 (group subtotal, mine): fixed in `OtherCostsPage`. A group with a counted per-person cost and nobody to count now reads "{categoria} · Persone da indicare" (the domain's `COST_BRING_BLOCK_TEXT.no_people`), never "€ 0". Test added.

## Re-check after fixes (6ef80a4, 0e7ae02, bd3c43e) — all closed
- V1 closed: the sentence appears once (the box now only holds "Totale stimato" when nothing is known; fine).
- V2 closed: after "Sì, aggiorna" focus is on "Vedi nel Budget".
- V3 closed, and my report was wrong: I read the button from the text dump only. In that state it was `aria-disabled="true"` with `aria-describedby` on "Persone da indicare" (re-checked now: 0 people from onboarding "Non lo so ancora" = manual numbers empty; per-person cost). The real defect was the "€ 0" row text, now "a persona · Persone da indicare". Minor leftover: group heading still reads "Catering · € 0" in that state (note).
- V4 closed: errors clear when the field changes, focus goes to the first invalid field; the summary stays only while a field is still invalid.
- V5 closed: "Con gli extra a scelta: € 1.320" under "Da inserire" with only optional costs.
- V6 closed: the card stacks title, subtitle, then figure and "senza la location" at 320 px.
- V7 closed: off switch has a visible light border in dark (theme Scuro).
Desktop (1280 px) re-checked: no layout issue. Checked in the Giardino theme, light and dark.

## Not checked
Old schema (card hidden, "Porta" disabled): needs a DB without the migrations. Read-only partner (`budget/read` only) and no `decisions/read`: only one role exists locally. The 101st cost and the conflict dialog with two partners: not run (QA covers them). 12 themes and axe: only light and dark; axe not run. "Incompleta" candidate (location with an extra cost and no price): not created. Keyboard: sheet, delete, Porta and undo flows by focus checks; no full Tab walk of the page.
