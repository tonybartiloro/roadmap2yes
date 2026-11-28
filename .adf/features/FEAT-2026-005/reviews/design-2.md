# DES-110 — design review, round 2 (PR2)

<!-- Visual check F3 of PR2 on `next dev` (port 3330) at HEAD ec1af7f, local Supabase, fresh fake weddings (seedCoupleTools: deadline today, future, closed, none), test clock cookie `r2y-test-now` (E2E_CLOCK=1). No reset of the local stack. -->

Verdict: approved with changes (no blocking)
Scope reviewed: design.md §11 PR2 at 320, 390 (card) and 1280 px; dark and light; themes giardino, sera, velluto; toasts, focus, public page open/closed/refused (JS on) and SSR HTML (JS off, via curl).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| DES-110 | should | Card row "Risposte aperte fino al 8 dic", "Risposte chiuse il 8 dic"; public "Rispondi entro il 8 dicembre."; "Le risposte si sono chiuse il 8 ..."; queue message "Rispondi entro il 8 dicembre." | Italian article: before 8 and 11 it is "l'8", "l'11" ("fino all'8 dic", "chiuse l'8 dic", "entro l'8 dicembre") | Visible error in the couple's UI and in the message sent to guests | One date helper that picks "il" / "l'" (8, 11) and "al" / "all'" in all deadline strings (card, sheet, queue, public page, WhatsApp text); add a test on the 8th and 11th | | |
| DES-111 | note | Guest sheet: Salva closes the sheet and `document.activeElement` is the body (toast "Modifiche salvate.") | Focus is not returned to the opener (the row re-renders after refresh) | Keyboard users restart from the top of the page | Return focus to the row's new element by guest id, or to the list heading, after save | | |
| DES-112 | note | Desktop 1280: selection panel shows "Segna presenza", "Assegna…", "Elimina" on one row and "Fine" alone on the second | 4 buttons wrap with one orphan | Slightly untidy | Allow 2x2 grid at md or widen the panel | | |
| DES-113 | note | Queue message with an open deadline: "...ci sarete. Rispondi entro il 8 dicembre. Rispondi da qui, ci vuole un minuto: ..." | Two "Rispondi" sentences in a row | Tone only | e.g. "Rispondi da qui entro l'8 dicembre, ci vuole un minuto" | | |

## Re-check after 972ba03 (dev server on 3331, fresh fake wedding, clock cookie)
- DES-110 closed: "Risposte aperte fino all'8 dic", "Risposte chiuse l'8 dic", queue note "Le risposte si chiudono l'8 dicembre.", message "...entro l'8 dicembre". Public page string not re-opened (same helper per the author).
- DES-113 closed: "Rispondi da qui entro l'8 dicembre, ci vuole un minuto: {link}".
- DES-112 closed: at 1280 px the panel is a 2x2 grid (Segna presenza / Assegna…, Elimina / Fine, 211 px each).
- DES-111 closed with a note: after Salva focus lands on the "Altro" button of the toolbar (no longer the body), not on the row.

## Passed (observed)
- Card (320/390): three toggles with icon above the word, "In attesa" on one line at 320; deadline row 48 px with chevron; states "Risposte aperte fino al 8 dic", "Le risposte si chiudono stasera alle 23:59" (clock 8 Dec), "Risposte chiuse il 8 dic" (clock 9 Dec).
- Avviso data: info block (not `role=alert`), "2 persone hanno risposto prima che la data fosse scelta...", "Ho capito" 44 px; after tap the notice goes, focus on h2 "Presenze" (tabindex -1), `role=status` "Avviso nascosto".
- Scadenza sheet: focus on the date field (min = today), "Valgono fino alle 23:59", today -> "Le risposte si chiudono stasera alle 23:59.", after the wedding date -> "È dopo la data del matrimonio (28 marzo).", past date -> field error "Questa data è già passata..." with `aria-invalid`/`aria-describedby`; save -> toast "Scadenza salvata.", row updates, focus back on the row; buttons 44 px.
- Segna presenza: bar with 4 buttons on two rows at 320; dialog (alertdialog, focus on Annulla) with radios (labels 44 px), no default, "Segna" disabled until a choice; live text exactly as designed ("Segno Sì per 7 persone. 1 aveva già risposto, 1 dall'invitato. 1 ha già detto Sì: resta come è.", "1 preferenza verrà cancellata", "Tolgo la risposta a 8 persone"); primary "Segna Sì/No/in attesa"; toast "7 persone segnate Sì. 1 era già Sì, non toccata." lasts about 10 s, Annulla 44 px high, "Ripristinate 8 persone."; focus to "Altro" after the dialog.
- Foglio invitato: Presenza radios (50 px), diet checkboxes and "0 / 200" only with Sì, "Ultima risposta: 28 novembre, da voi", Salva 44 px; No with saved preferences -> `role=status` "Le preferenze di Anna Rossi verranno cancellate."; toast "Modifiche salvate. Le preferenze ... sono state cancellate." + Annulla 44 px -> "Risposta di Anna Rossi ripristinata.".
- Conflict (guest changed on the public page while the sheet was open): dialog "L'invitato ha modificato questo elemento meno di un minuto fa", "Vedi cosa è cambiato" shows Presenza Tu "In attesa" / L'invitato "No", "Salva comunque" and "Annulla" 44 px.
- Queue D9: closed responses -> note "Le risposte sono chiuse: chi apre il link vede solo le risposte."; message has no deadline; with an open deadline the message adds "Rispondi entro ...".
- Public page 320/18 px, dark and light: open shows "Rispondi entro il 7 gennaio." under the place; closed (SSR HTML) has no `<form>` and no `<details>`, banner `role=note` with Lock icon first, summary "Marta Rossi: Nessuna risposta"; refused late submit (clock moved after load): banner `role=alert`, tabindex -1, TriangleAlert, first element and focused, "...Quello che hai appena scelto non è stato salvato...", saved answers shown, no form. No horizontal scroll.
- Contrast (computed) of the mark dialog (primary 7.3-9.3:1, live 14-17:1, intro 5.7-7:1) in giardino, sera, velluto.

## Not checked
- Read-only (`family`) view of the new controls (seed user lands on /su-invito); "Assegna…" menu content; "Segno… N di M" progress and "Ripristino…" (needs thousands of rows); `deadline_changed`, `deadline_invalid` and generic save errors; partial-save alert; `guest_deleted`; "Togli la scadenza".
- JS-off was verified on SSR HTML only (no JS toggle in the pane); real WebKit/Safari; the other 9 themes (switched with `data-theme`); axe (covered by e2e); no screenshot files saved.

## Questions for the developer
None.
