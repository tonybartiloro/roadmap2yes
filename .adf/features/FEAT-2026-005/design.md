# FEAT-2026-005 — RSVP: strumenti della coppia: UX/UI design

<!-- DRAFT F1 round 1. Owner: designer. Refers to brief.md; objections in reviews/f1-designer.md (DES-64..84). -->

## Screens and flows
### Invitati (tab Persone), top to bottom
Summary line (R-03) · over-capacity line · **card Presenze** (3 toggles, breakdown line, deadline line) · AC14 notice (dismissible) · disclosures "Per lato", **"Riepilogo alimentare"** (closed) · search + Filtri + Altro · chips · list.
1. Tap Sì/No/In attesa: filter Presenza replaces the previous one, chip appears, "12 di 42" updates; tap again clears.
2. No link at all: the card shows "Non hai ancora mandato nessun link" + "Invia i link".

### Risposta a mano (foglio dell'invitato)
1. Open the person, section Presenza: In attesa / Sì / No, preferences with Sì.
2. Choosing No/In attesa with preferences: inline "Le preferenze di {nome} verranno cancellate".
3. Salva: guest data and response saved (response only if changed). Toast "Annulla" 10 s.
4. Conflict: existing dialog with rows "Presenza", "Preferenze" (DES-66).

### Segna presenza (selezione)
Seleziona → persone → [Segna presenza] → one dialog: Sì/No + live consequences → "Segna Sì/No" → toast "N persone segnate Sì. Annulla"; those changed meanwhile are not touched and the toast says so.

### Scadenza delle risposte
Altro > Scadenza delle risposte (or the card line): sheet with date, "Togli la scadenza"; today or past: confirmation "le risposte si chiudono subito".

### Coda "Invia i link" (Altro, card Presenze)
Sheet: (1) "Crea i link mancanti (N)" if needed → (2) one recipient at a time: names, counter "Ne restano N su M", message preview, WhatsApp / Condividi / Copia link / Salta; tap marks "Condiviso" and advances; strip "Appena segnato: X · Annulla" without timer → (3) end ("Hai mandato tutti i link" or "Ricomincia dai saltati").

### Pagina pubblica
Before deadline: "Rispondi entro il {data}". After: read-only list (reuse `RsvpSummary`), banner of closure; after a refused submit, `role="alert"` "Quello che hai appena scelto non è stato salvato" (DES-67).

## States
| Component | Loading | Empty | Error | Success | Permission denied |
|---|---|---|---|---|---|
| Card Presenze | none (server data) | hidden with no live person; no links: invite to "Invia i link" | — | numbers + filter chip | visible, no deadline button |
| Foglio, Presenza | "Un attimo…" on Save | In attesa | message in the sheet; partial save says what was saved | toast "Modifiche salvate." + Annulla (if prefs cleared) | today's read-only section |
| Segna presenza | buttons "Un attimo…" | Save disabled with 0 selected | toast.error, nothing changed | toast with Annulla | button hidden |
| Riepilogo alimentare | none | "Ancora nessun sì" / "Nessuna preferenza indicata" | — | counts + names | visible |
| Scadenza | "Un attimo…" | no deadline: "Nessuna scadenza" | inline error, sheet stays | line updates for both partners | line only |
| Coda | skeleton while URL loads (current + next prefetched) | "Non c'è nulla da mandare" | "Riprova" + "Salta"; mark failure does not advance | counter, strip with Annulla | action hidden; link expired: disabled + R-04 AC12 text |
| Pagina pubblica | server rendered | "Nessuna risposta" per person | neutral page (link expired/revoked, R-04) | read-only list + closure banner | — |

## Components
| Need | Reuse | New? |
|---|---|---|
| Presenze card | layout of `Summary.tsx` (`src/features/guests/`) | `PresenceCard.tsx` (toggle buttons, aria-pressed) |
| Filters | `FiltersSheet.tsx` (radio chips, `FilterChips`) | checkbox "Con preferenze alimentari" |
| Guest sheet response | `GuestSheet.tsx` "Tipo" radio pattern, `useConflict`, `DIET_OPTIONS` | `ResponseFields.tsx` shared with `rsvp/public/RsvpForm.tsx` |
| Bulk | `SelectionBar.tsx`, `ActionMenu` (`GroupHeader.tsx`), `ConfirmDialog` (`RecentlyDeleted.tsx`) | `MarkPresenceDialog.tsx` |
| Catering summary | disclosure of "Per lato" | `DietSummary.tsx` |
| Deadline | native date field as Decisions; `Sheet`+`PanelContent` | `DeadlineSheet.tsx` |
| Queue | `LinkSheet.tsx` actions (extract `LinkActions`), `CreateAllDialog.tsx`, `view.ts` (`whatsappText`, `linkState`) | `QueueSheet.tsx` |
| Public read-only | `RsvpSummary.tsx`, `RsvpShell.tsx`, `LinkUnavailable.tsx` | banner only |

## Copy (informal "tu")
| Place | Text |
|---|---|
| Card | "Presenze", "Sì 30", "No 5", "In attesa 12", "28 posti", "Risposte aperte fino al 12 giu", "Non hai ancora mandato nessun link" / "Invia i link" |
| Sheet | "Le preferenze di {nome} verranno cancellate", "Ultima risposta: {data}, da voi / dall'invitato" |
| Bulk | "Segna presenza di 7 persone", "3 avevano già risposto, 2 dall'invitato. 2 preferenze verranno cancellate.", "Segna Sì", "7 persone segnate Sì" |
| Queue | "Ne restano 13 su 20", "Appena segnato: {nome}", "Hai mandato tutti i link", "Non c'è nulla da mandare" |
| Public | "Rispondi entro il {data}", "Le risposte si sono chiuse il {data}. Per cambiare qualcosa scrivi a chi ti ha invitato.", "Nessuna risposta" |
| CSV | "Include presenze e preferenze alimentari: custodiscilo con cura." |

## Accessibility
Toggles with `aria-pressed`, name starts with visible text ("Sì 30, mostra solo loro"); state by text + icon; targets ≥ 44 px; dialogs return focus to the opener (PR #7); toast actions 44 px; queue: focus on the recipient title at each step, counter `role="status"`, strip with Annulla reachable by keyboard; banner after refused submit `role="alert"`; public page 18 px, no JavaScript needed.

## Responsive behaviour
320 px: Presenze in 3 columns, one-line breakdown wraps; selection bar with 4 buttons (same height as today); queue as bottom sheet. md+: card full width of the column, bar as floating panel, queue as side sheet.

## Mockup
```
Invitati                         [?]
42 persone · 30 adulti · ...
+-----------------------------------+
| Presenze                          |
| [v Sì 30] [x No 5] [o In att. 12] |
| 24 adulti · 4 bambini · 2 neon. · 28 posti |
| Risposte aperte fino al 12 giu >  |
+-----------------------------------+
> Per lato    > Riepilogo alimentare
[ Cerca        ] [Filtri] [Altro]
```

## Visual acceptance checks
- [ ] 320 px: list reachable without long scroll; no horizontal scroll; Presenze fits 3 columns.
- [ ] Toggle filter, chip and "12 di 42" consistent; keyboard and screen reader names.
- [ ] Guest sheet: save of another field does not change origin/date; conflict dialog shows Presenza/Preferenze.
- [ ] Segna presenza: dialog numbers, Annulla restores prefs, skipped persons message.
- [ ] Queue on a phone: WhatsApp round trip, strip Annulla persists, skip pass, end states.
- [ ] Public page: before/after deadline, refused submit alert, without JS, 18 px.
- [ ] 12 themes (contrast of states), dark/light, read-only permission, axe clean.
