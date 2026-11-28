# FEAT-2026-005 — Designer review F1, round 1

Reviewed: brief.md (draft), FEAT-2026-004/003 designs, Summary, FiltersSheet, SelectionBar, GuestSheet, GuestsScreen, LinkSheet, public components. Numbering continues from DES-63 (FEAT-2026-004). Severity: blocking / should / note.

## Blocking

**DES-64 · AC7/AC13 · Annulla del toast non regge i giri su WhatsApp** (blocking)
Evidence: `UNDO_TOAST_MS` = 10 s; LinkSheet marks "Condiviso" on the WhatsApp tap, then the app goes to the background. AC13 passes to the next recipient on tap: the user comes back after 30-60 s to the next name, with the previous Annulla expired and no sign of what was marked.
Proposal: after the tap the queue advances, but a persistent strip "Appena segnato: Famiglia Rossi · Annulla" stays (no timer) until the next mark or until closing; same pattern as the Annulla line inside LinkSheet (DES-45: a modal sheet blocks the toaster, so no toast inside the queue). The state always comes from the server ("Da condividere"), never from memory: iOS may reload the tab while WhatsApp is open.

**DES-65 · AC4 · Salvare il foglio non deve "firmare" la risposta** (blocking)
Evidence: GuestSheet has one Save and one `version`; the response has its own version and `answeredAt`. Fixing a surname must not rewrite an invitee's answer as "inserita da voi" with a new date.
Proposal: write the response only if presence or preferences changed (dirty tracking). Guest data and response are two writes with two versions; the user sees one "Salva". Failure of the second after the first: say what was saved ("Il nome è salvato, la presenza no") and keep the sheet open.

**DES-66 · AC5 · Conflitto su risposta: il dialogo esistente è per campi del foglio** (blocking, needs architect)
Evidence: `useConflict` works with `GUEST_FIELD_LABELS` and guest `version`. The response conflict comes from `rsvp_responses` (another version) and from a person who is not "a partner".
Proposal: reuse the same dialog with two labelled rows "Presenza" and "Preferenze", saved value vs mine, partner name replaced by "L'invitato" or "Il tuo partner" according to `source`. Conflict is whole-response, never per field. Architect to confirm the response carries a comparable version.

**DES-67 · AC11 · Dopo la scadenza l'invio del modulo non può fallire in silenzio** (blocking)
Evidence: the original AC11 said "Le tue ultime scelte non sono state salvate"; the brief keeps only the read-only page. The invitee who typed for two minutes would read a calm page and think the answers went through.
Proposal: when the submit is refused for the deadline, the read-only page opens with `role="alert"` first: "Le risposte si sono chiuse il {data}. Quello che hai appena scelto non è stato salvato. Per cambiare qualcosa scrivi a chi ti ha invitato." (the plain banner of AC10 otherwise, `role="note"`). Works without JS (server render, focus on the banner heading).

## Should

**DES-68 · AC1/AC2 · Posto e peso di "Presenze" nel schermo** (should)
Evidence: today above the search row at 320 px there are: summary line, over-capacity line, "Per lato", permission line. Adding Presenze, deadline line, AC14 notice and "Riepilogo alimentare" pushes the list under the fold.
Proposal: one card "Presenze" right under the summary line: 3 toggle buttons in `grid-cols-3` (min 44 px tall: icon + word + number, no wrapping needed at 320 px), then one line "24 adulti · 4 bambini · 2 neonati · 28 posti" (under the Sì only, not repeated), then the deadline line ("Risposte aperte fino al 12 giu", a button that opens the deadline sheet for writers, plain text for read-only). "Riepilogo alimentare" is a disclosure next to "Per lato", closed by default. Order: summary, over-capacity line, Presenze card, AC14 notice (dismissible), disclosures, search row. Max one notice block visible at a time besides over-capacity; the permission line (one, already there) stays one line.

**DES-69 · AC2 · I tre numeri sono filtri a scelta singola** (should)
Proposal: `aria-pressed` toggles; tapping the active one clears the filter; tapping another replaces the Presenza value. The button counts the whole list (Q3 accepted) and the chip + "12 di 42" explain the difference when other filters are on. Accessible name must start with the visible text (WCAG 2.5.3): "Sì 30, mostra solo loro" rather than "Mostra i 30 sì". With 0 the block is plain text "No 0" (not a dead button).

**DES-70 · AC4 · Sezione "Presenza" nel foglio dell'invitato** (should)
Proposal: replace the read-only `PresenceSection` (GuestSheet.tsx) for writers with: segmented radios In attesa / Sì / No (same `grid-cols-3` label pattern as "Tipo"), "Preferenze" checkboxes from `DIET_OPTIONS` plus "Allergie o altro" (textarea, 200, counter) shown only with Sì, then the existing "Ultima risposta: {data}, da voi / dall'invitato" line and the invite line. Place it after table/group, at the end of the form (the sheet is already long); for a new guest the section is absent (add the person first; Q-D5). Reuse the diet controls of `RsvpForm.tsx` through a shared component, not a copy. Read-only users keep today's section.

**DES-71 · AC6 · Avviso di cancellazione preferenze inline, non dialogo** (should)
Proposal: choosing No or In attesa on a person with preferences shows an inline `role="status"` line "Le preferenze di {nome} verranno cancellate" under the control (the user sees it before Save, no extra modal); after Save the toast "Annulla" (10 s, 44 px action, PR #7) restores response, preferences, source and date. The toast says only the response was undone, not other fields saved with it.

**DES-72 · AC7 · "Segna presenza" non sta nella barra di selezione** (should)
Evidence: the bar already has "Assegna a gruppo", "Assegna a tavolo", "Elimina", "Fine" + counter + "Seleziona tutti" (pb-44, up to three rows at 320 px). A fifth button makes it four rows.
Proposal: bar = [Segna presenza] [Assegna…] [Elimina] [Fine]; "Assegna…" opens the existing `ActionMenu` (GroupHeader.tsx) with "Assegna a gruppo" / "Assegna a tavolo" (same names, so tests and labels survive). Hidden for read-only. Bar height equals today's.

**DES-73 · AC7 · Un solo dialogo di conferma, con conseguenze vive** (should)
Proposal: one `AlertDialog` (pattern of `ConfirmDialog`, focus returns to the "Segna presenza" button, PR #7) titled "Segna presenza di 7 persone", with radios Sì / No (no default) and a text that updates with the choice (`aria-live="polite"`): "3 avevano già risposto, 2 dall'invitato. 2 preferenze verranno cancellate." (zero lines omitted). Primary button "Segna Sì" / "Segna No", cancel "Annulla". Never two stacked modals on mobile. After confirm the bar closes like the other bulk actions (focus on "Altro") and the toast says "7 persone segnate Sì. Annulla"; if some were skipped: "Annulla ripristina 6; 1 era cambiata nel frattempo e non è stata toccata" (window long enough to read it: the toast must stay at least 10 s).

**DES-74 · AC7 · Persone che hanno già quella risposta** (should)
Evidence: marking Sì on someone who is already Sì would turn the origin into "da voi" and move the date for no change.
Proposal: those already at the chosen value are left alone and counted in the dialog ("2 hanno già detto Sì: restano come sono"). Q-D2.

**DES-75 · AC8 · Riepilogo alimentare: struttura e privacy sullo schermo** (should)
Proposal: closed disclosure (`min-h-11`, like "Per lato") "Riepilogo alimentare" (so health data is not on screen by default). Inside: a line "9 persone su 30 con preferenze"; each voce is a nested disclosure "Vegetariano · 5" listing names (`<ul>`; a name is a button that opens the guest sheet); "Allergie o altro" lists name + text (wraps, 200 chars). One short note: "Conta anche i neonati. Le note degli invitati sono a parte." States: no Sì yet "Ancora nessun sì"; Sì without preferences "Nessuna preferenza indicata". A "Mostra nell'elenco" button applies the "Con preferenze alimentari" filter. Visible to read-only partners.

**DES-76 · AC9 · Scadenza risposte: scopribilità e impostazione** (should)
Evidence: "Altro" already holds 7 items; a buried setting is not found.
Proposal: accept Q2 (menu item "Scadenza delle risposte") and add the entry point in the Presenze card line (DES-68) and in the link sheet (read-only text). Sheet "Scadenza delle risposte": native date input (pattern used in Decisions), hint "Fino alle 23:59 di quel giorno", "Salva", "Togli la scadenza"; non-blocking warning if after the wedding date or after the link expiry ("i link scadono il {data}, vale prima quella"); a date today or past opens the AC11 confirmation "Le risposte si chiudono subito" before saving. Read-only: the line only. Messages already sent will not carry a new deadline: one line in the sheet says so.

**DES-77 · AC13 · La coda: struttura, passo "Crea i link mancanti", Salta** (should)
Proposal: a Sheet (`PanelContent`), not a page, with three states:
1. Missing links: "12 destinatari non hanno ancora il link" + "Crea i link mancanti (12)" (reuse `CreateAllDialog` text and date warning); not mandatory, "Continua con quelli pronti" if some are ready.
2. Recipient: title with names (focus there at each step, `tabIndex=-1`), counter `role="status"` "Ne restano 13 su 20" (inviti, not persone: a group counts one), message preview in 3 lines with "Modifica" disclosure (edit applies to this recipient only), WhatsApp, Condividi (only if `navigator.share`), Copia link, "Salta". The URL of the current and of the next recipient is prefetched: `navigator.share` and the clipboard need the user gesture, no await before them (LinkSheet already loads on open).
3. End: "Hai mandato tutti i link" if none skipped; with skipped: "Ne restano 3 che hai saltato" + "Ricomincia dai saltati" (otherwise "Salta" makes people vanish). Empty (no "Da condividere"): "Non c'è nulla da mandare". After link expiry: disabled with the R-04 AC12 sentence.
Errors: URL fetch failed → inline "Riprova" + "Salta"; mark failed → stays on the recipient with the message, never advances. "Crea link per tutti" in Altro stays; the queue's step 1 is the same action, so keep a single copy of text.

**DES-78 · AC13 · "Da rimandare" nella coda** (should, question Q-D3)
Evidence: the original AC21 listed "Da condividere" and "Da rimandare"; the brief only "Da condividere".
Proposal: include "Da rimandare" recipients after step 1 (they have no working link, so step 1 creates one and they become "Da condividere"); the recipient card says "Link nuovo: il vecchio non funziona più".

**DES-79 · AC3 · Foglio dei filtri troppo lungo con tre gruppi in più** (should)
Evidence: FiltersSheet has Lato, Tipo, Gruppo, Tavolo; three more at 320 px is a long scroll with the "Mostra N" action far away.
Proposal: new subheading "Risposte" after the existing groups with: Presenza (Tutti / Sì / No / In attesa, same radio chips), "Con preferenze alimentari" as a single checkbox (it is boolean, not Tutti/Con), Link (6 chips wrapping). Footer action stays sticky. Chips: "Presenza: Sì", "Con preferenze alimentari", "Link: Da condividere" each removable ("Rimuovi filtro …"). "Con preferenze" + Presenza No/In attesa gives an empty list: hint under the checkbox "Solo persone che vengono". The groups are hidden without RSVP data, as today.

**DES-80 · AC12 · Il CSV porta dati sanitari e l'import li ignora: dirlo** (should)
Proposal: description line on the "Esporta CSV" menu item (`ActionMenu` supports it): "Include presenze e preferenze alimentari: custodiscilo con cura." In `ImportSheet`/preview: "Le colonne presenza e preferenze alimentari vengono ignorate: le risposte si cambiano dall'app." Otherwise people edit presence in the file and expect it back.

## Notes

**DES-81 · AC14 · Avviso data** (note): not `role="alert"`; text "1 persona ha risposto / 4 persone hanno risposto prima che la data fosse scelta: forse non la conoscevano" with "Ho capito" (44 px); read-only partners see the text without the button. Hides itself at zero. No "Vedi chi" (out of scope).
**DES-82 · States of the public page** (note): reuse `RsvpSummary`/`answerText` for the read-only list; person with no answer: "Nessuna risposta" (not "In attesa", which is a couple's word). Deadline before: "Rispondi entro il 12 giugno" under the title, 18 px. No hour shown (it is 23:59).
**DES-83 · Desktop** (note): Presenze card full width of the content column (max-w as the page); the selection bar is the floating 28 rem panel (md), four buttons fit; the queue is the same side sheet as LinkSheet. Check 12 themes: state is text + icon, but the contrast of icons and pressed state must hold in each.
**DES-84 · Grandi liste** (note): `MAX_SELECTION` = 5000, fine for "Segna presenza" on 1000 filtered people; the consequence numbers are computed on the selected set, not on a page.

## Questions for the developer (`question-for-developer`)
- **Q-D1 (Q2)** Deadline in "Altro > Scadenza delle risposte" plus the line in the Presenze card? Proposal: yes (DES-76).
- **Q-D2** "Segna presenza" on someone already at that value: leave untouched (origin and date kept)? Proposal: yes, counted in the dialog (DES-74).
- **Q-D3** Queue includes "Da rimandare" through step 1, and "Salta" gives a second pass for skipped ones? Proposal: yes (DES-77/78).
- **Q-D4** The Annulla in the queue is persistent (no timer) until the next mark, instead of the 10 s toast of AC13 "con Annulla"? Proposal: yes (DES-64).
- **Q-D5** Presence settable when creating a new guest? Proposal: no, only editing (DES-70).
- Q1, Q3, Q4, Q5, Q6 and BR3, BR7, BR10: agree with the PO's proposals.
