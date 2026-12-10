# FEAT-2026-012 — design review, round 1 (F3 visual check)

Verdict: approved, conditional on DES-V1 (public RSVP page not seen: the dev server on 3302 cannot create links; to re-check after a restart with `RSVP_LINK_SECRET`). No defect found in what was reachable.
Scope reviewed: dev server 3302, fake wedding built through the UI and the CSV import (12 people, 6 solo al party, "Famiglia Rossi" mixed, "Famiglia Bianchi" all party, "Tavolo 3", two location options with party prices and two costs). Light at 1024 px and 320 px, dark ("Scuro") at 320 px. Viewport reset to desktop, theme back to "Chiaro".

| ID | Severity | Screen | Saw vs spec | Proposal |
|---|---|---|---|---|
| DES-V1 | should (check not done) | Pagina pubblica RSVP | "Crea link" answers "Non sono riuscito a creare il link. Riprova."; `.env.local` has no `RSVP_LINK_SECRET` (only e2e config passes the fake one), so no mixed or all-party link could be opened. Not seen: "Invito: solo al party", "Ti aspettano al party.", page without party, no-JS. | Restart the dev server with `RSVP_LINK_SECRET` (fake value in `.env.example`), then re-run these checks. Not a code finding. |
| DES-V2 | note | Foglio location, prezzo party | `aria-describedby` is empty on "Prezzo party, adulti" and "Prezzo party, bambini": "Manca il prezzo party…" and "Vuoto: come gli adulti" are not tied to the field (the neonati field is). Spec: messages tied to the field. | Link the hints with `aria-describedby` in the party price group (`src/features/location-costs/CostsSection.tsx`). |
| DES-V3 | note | Toast a 320 px | A toast from the previous action sat on top of the focused "Gruppo" select in "Aggiungi un gruppo intero" for a few seconds; in the list the toast covers rows (about y 480-560). Spec: focus never covered by a toast. Pre-existing placement. | Optional: lift toasts above an open sheet or close them when a sheet opens. |
| DES-V4 | note | Modulo persona, "Solo al party" | "Testimone" stays available for a party-only person (a witness with no seat). Spec is silent. | Developer to confirm; otherwise hide it like "Tavolo". |
| DES-V5 | note | Prezzo party con 0 persone al party | The "Prezzo party a persona" group stays in the option form with 0 party guests (numbers and totals read as today). Fine if prices may come before guests. | None unless the developer wants it hidden. |
| DES-V6 | note | Titolo gruppo a 320 px | "Famiglia Rossi · 2 adulti, 1 bambino, 1 neonato · 4 in attesa · 3 solo al party" wraps to 4 lines; nothing is cut. | None. |

## Visual checks (design.md)
- Segno in riga, titolo gruppo, Presenze, diete at 320 px: ✅ text visible, no overflow (scrollWidth 320), dark ok. Sign order name → type/side → "Solo al party" → response.
- Modulo persona: ✅ "Viene a" segments, help, "Tavolo" gone with "Solo al party", confirm "Marco Rossi lascia il tavolo «Tavolo 3»." with "Segna comunque" / "Annulla", toast "Segnato solo al party." with Annulla.
- Nuovo gruppo: ✅ "Viene a" on top, per-row switch "Solo al party" with visible label.
- Foglio "Viene a": ✅ outcome before "Segna" ("3 cambiano, 1 ha già questo valore, 1 sposo saltato."; plural "2 sposi saltati"), "Lasciano il tavolo: …", "Nessuno cambia." with disabled button, toast with Annulla; Annulla gave "Rimesse a posto." and restored the seat. ❌ not exercised: Annulla with an occupied seat; the 8 s duration.
- Filtro/chip/"5 di 12 persone…", "Nessuno viene solo al party." + "Togli il filtro": ✅.
- Sala: ✅ candidates without party people, line "N persone solo al party non hanno tavolo.", all-party group disabled ("Sono tutti solo al party."), mixed result sentence; "Stampa" DOM lists only seated people (not seen on paper).
- Presenze: ✅ "Sì 8, di cui 4 solo al party", "Posti a tavola 4", diet "Vegetariano · 2 (1 al party)" with sign next to the name.
- Segna presenza (DES-21): ✅ party people are included (6 marked Sì).
- Pagina pubblica: ❌ DES-V1.
- Numero per le stime: ✅ two fieldsets, names "Adulti, solo al party", sources "per 4 persone + 4 solo al party", column at 320 px, row at 1024 px.
- Foglio location: ✅ party price fields and help, "Manca il prezzo party…", single info alert, breakdown lines ("Party · 4 adulti × € 40 = € 160", "Open bar · 6 persone a tutto: …"; sum 895 verified), "Prezzo adulti € 90 · Prezzo party € 40", "Incompleta: manca il prezzo party", Costi a confronto, Confronta 2 with "Prezzo party", Porta nel Budget "per 6 persone + 6 solo al party", "La stima della location è cambiata" after changing the numbers and after moving people. ❌ not seen: the "Ora le stime usano…" confirmation; the state with both prices missing.
- 0 party: ✅ summary, Presenze ("8 posti"), numbers "per 12 persone" read as today.
- Schema vecchio: ❌ not checkable on this database.
- axe in 12 themes: e2e, not here.

## Questions for the developer
DES-V4 (witness with party-only).
