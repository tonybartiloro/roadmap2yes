# FEAT-2026-012 — design review, round 1 (F3 visual check)

Verdict: approved. No defect found. DES-V1 re-checked after the server restart (see below); DES-V2 withdrawn; DES-V4 closed.
Scope reviewed: dev server 3302, fake wedding built through the UI and the CSV import (12 people, 6 solo al party, "Famiglia Rossi" mixed, "Famiglia Bianchi" all party, "Tavolo 3", two location options with party prices and two costs). Light at 1024 px and 320 px, dark ("Scuro") at 320 px. Viewport reset to desktop, theme back to "Chiaro".

| ID | Severity | Screen | Saw vs spec | Proposal |
|---|---|---|---|---|
| DES-V1 | closed ✅ | Pagina pubblica RSVP | After the restart, links were created. All-party link (Bianchi) and mixed link (Rossi, Marco "tutto"): at 320 px no overflow, body 18 px; each party person reads "Invito: solo al party", "Ti aspettano al party.", "Ora e luogo te li dicono gli sposi."; the "tutto" person reads "Invito: tutto". Date and place stay on top. The server HTML (fetched without JS) contains the same copy and the form `<details>` is open. Note: the link text uses host 127.0.0.1:3000, I opened it on 3302. | None. Side note: the console shows a hydration warning on `<details open>` in `RsvpSummary`/`RsvpForm` (server open, client closed); probably the intended no-JS behaviour, harmless. |
| DES-V2 | withdrawn ✅ | Foglio location, prezzo party | Rechecked with party fields empty and 5 party people: "Prezzo party, adulti" is described by "Manca il prezzo party: senza, il totale è incompleto.", bambini by "Vuoto: come gli adulti", neonati by "Vuoto: gratis". My earlier null was read after values had been typed. | None. |
| DES-V3 | note | Toast a 320 px | A toast from the previous action sat on top of the focused "Gruppo" select in "Aggiungi un gruppo intero" for a few seconds; in the list the toast covers rows (about y 480-560). Spec: focus never covered by a toast. Pre-existing placement. | Optional: lift toasts above an open sheet or close them when a sheet opens. |
| DES-V4 | closed ✅ | Modulo persona, "Solo al party" | "Testimone" stays available for a party-only person. Developer: intended by brief BR4. | None. |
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
- Pagina pubblica: ✅ gruppo misto, tutto al party, 320 px, 18 px, HTML senza JavaScript (DES-V1). ❌ not seen: a link with no party person.
- Numero per le stime: ✅ two fieldsets, names "Adulti, solo al party", sources "per 4 persone + 4 solo al party", column at 320 px, row at 1024 px.
- Foglio location: ✅ party price fields and help, "Manca il prezzo party…", single info alert, breakdown lines ("Party · 4 adulti × € 40 = € 160", "Open bar · 6 persone a tutto: …"; sum 895 verified), "Prezzo adulti € 90 · Prezzo party € 40", "Incompleta: manca il prezzo party", Costi a confronto, Confronta 2 with "Prezzo party", Porta nel Budget "per 6 persone + 6 solo al party", "La stima della location è cambiata" after changing the numbers and after moving people. ❌ not seen: the "Ora le stime usano…" confirmation; the state with both prices missing.
- 0 party: ✅ summary, Presenze ("8 posti"), numbers "per 12 persone" read as today.
- Schema vecchio: ❌ not checkable on this database.
- axe in 12 themes: e2e, not here.

## Questions for the developer
DES-V4 (witness with party-only).
