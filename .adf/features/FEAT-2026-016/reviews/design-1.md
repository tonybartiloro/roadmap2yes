# FEAT-2026-016 — Visual check (F3), designer, round 1

Method: local Supabase, `next dev` on 3302, Playwright (Chromium) driving the built UI with seeded fake data; screenshots and DOM metrics at 320/360/1280 px, light and dark, themes `giardino` (default) and `velluto`. Screenshots are in the session scratchpad, not committed. Verdict: **no blocking finding**; 2 should, 4 notes.

## Findings

- **DES-30 (should) — layout shift on the first outcome.** At 360 px, with no choice yet, "Lo regalo io" moves the cards below by 126 px (status box plus the "Hai scelto 1 regalo su 5" line appear in flow above the list; the sticky box is in flow when filled). Design §1 asked for no shift; focus does land on the item. Fix: reserve the height of the count line (always render it, or render the status absolutely/overlaid) so only the status box grows, or accept and document. Owner: `src/features/rsvp/public/GiftSection.tsx`.
- **DES-31 (should) — "At 5" button looks active.** With 5 Regali chosen, "Lo regalo io" on the others has `aria-disabled="true"` but the same fill as an enabled button (screenshot: limit-light/dark 360). The reason line below is visible and described (OK), but a sighted user taps a button that looks live. Fix: switch the blocked button to the outline/secondary look (no `opacity`, keep contrast) when `blocked`. Owner: `GiftSection.tsx` ~line 317.
- **DES-32 (note) — switch hit area.** On `/regali` the `Switch` control is 28 px high (single <44 px element found in main at all widths). The label sits beside it; confirm the label is a `<label for>` so the whole row is the target. Owner: `src/features/gifts/VisibilitySwitch.tsx` ~line 83.
- **DES-33 (note) — "Partecipanti (N)" has no affordance.** Rendered as plain text without chevron, unlike a recognisable disclosure; the same as "Contributi" if that is how R-05 looks, otherwise add the chevron. Owner: `ItemRow.tsx`.
- **DES-34 (note) — stacked toasts.** After switching off and then undoing a removal within seconds, two toasts show together ("Lista nascosta…" with Annulla, "Non posso ripristinarla…"). Design wants one at a time; Sonner default. Low risk.
- **DES-35 (note) — dev badge.** The Next dev indicator overlaps the section title in screenshots; dev-only, ignore.

## Checks performed (all passed unless listed above)
- Guest page 320/360/1280, light/dark, giardino/velluto: no horizontal scroll (0 px everywhere); text in section 18 px, nothing <16 px; "Vai alla lista nozze" 44 px; every button/link/summary in the section >= 44 px; 80-char name with emoji wraps; long shop domain truncated with ellipsis; price 0 shows only "Regalo"; Quota shows no price; order: mine, available, "Già presi (N)" folded.
- States seen: free, chosen by me, taken by others (folded "Già presi", no command), Quota open/participating, at 5 limit with reason, closed page (banner, intro line, list works), answered No (summary + list).
- Outcomes: reserve/cancel/quota status text exact, focus on the row `li`, order unchanged; `taken` alert text exact and row becomes "Già preso" in place; `limite` alert text exact (JS blocked click sends nothing; no-JS gets 303 `?esito=limite#voce-…`).
- No JS: 303 to `?esito=preso#voce-…`, `:target` ring visible (2px ring + offset); `taken` opens "Già presi" (`details[open]`).
- Couple: switch off by default with state text; turn-on dialog "6 voci diventano visibili…", focus on Annulla; turn-off toast with Annulla; "Prenotato da Famiglia Alfa", "non più tra i link attivi", "Partecipano: 2" with disclosure; received+reserved keeps "Ricevuto" plus "Prenotato da"; "Togli prenotazione" dialog text and focus on Annulla; undo after another link took it: "Non posso ripristinarla: l'ha già presa qualcun altro."; Segna promesso lost race toast "L'ha appena prenotato Famiglia Beta." with focus back on the row. No overflow at 320 px, both themes.

## Round 2 (commit 94a6c35, measured at 320 and 360 px, Chromium, local)
- DES-30 status: shift on first outcome is now 4 px (was 126), same at 320 and 360. But the reserved slot is 96 px of **blank space** between the intro and the first card before any outcome (screenshot r2-blank-360: a visible hole under the section intro, on every visit, also for users who never act). **Not acceptable as is: should-fix.**
- DES-30 alert (`taken`, `limite`): the `role="alert"` line still inserts in flow: 82 px shift at both widths. Same defect, not covered by the fix.
- DES-31: closed. Blocked "Lo regalo io" is outline (bg light, border, opacity 1, 44 px high), reason line visible below.
- DES-32: closed. The `::after` extends 8 px each side (62x42 px area); a click 4 px above the 28 px track toggled the switch.
- **Instruction (replaces the min-h slot):** render the status and the alert regions inside one zero-height sticky wrapper: `sticky top-0 z-10 h-0 overflow-visible`, with the box inside it `absolute inset-x-0 top-0` (keep `bg-background`, border, padding, shown only when non-empty, regions always mounted, `role` and `aria-live` unchanged). The wrapper takes no flow space, so there is no hole before an outcome and no shift on status or alert, whatever the text length. Remove `min-h-24`. Keep `scroll-mt-28` on the items so focus lands below the bar; the bar may cover the item above it until the next action, as it already does when stuck. Re-measure: shift 0 for status and alert, no blank gap.

## Not checked
axe in all 12 themes (QA owns it), Safari iOS / WhatsApp browser (F4), 200 items, read-only role, "un invitato" label, deleted-item/guest restore errors, kind-lock reason text, delete-item dialog extra line, "Da chi" prefill, noscript line on an open form (not asserted), link revoked mid-action (covered by QA e2e). Axe-level contrast was judged by eye on giardino/velluto light and dark only.
