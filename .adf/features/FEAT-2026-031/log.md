# FEAT-2026-031 — decision log

## F0-F2, 2026-12-24
- Request: second of the three releases of the new look (FEAT-2026-029, design approved with the computer drawings on 2026-12-24): Invitati (Persone, Tavoli) and Soldi, on phone and computer. The couple asked to start it after the Inviti page went live ("Si"), in the same session ("Continua qui").
- Size L. Expected: no migration, no new dependency, no cost. Inviti tab already redone in FEAT-2026-030: only its frame is shared.
- Approved source of the design: `design.md` of FEAT-2026-029 (sections 2-5, 10, 15) and its computer drawings; the first proposal for the phone.
- Production needs its own yes.
- Gate A and B, 2026-12-24: the couple saw the phone drawings and the points of the plan and answered "Sì, mi piace, vai avanti". Approved with it: "Vi restano" counts the higher figure, in Home too; Presenza saves in one click with "Annulla"; phone groups start closed; one wider frame for the three tabs. Not the production release.
- Where design.md and plan.md differ, plan.md → "Scostamenti dal design" wins.
- T2 starts with T1: its first part (money function, Home, routes) needs none of the shared pieces.

## F3, 2026-12-24
- T1/T3 (shared pieces, Persone), T2 (Soldi, the one money count) and T4 (Tavoli, Sala) built by three developers in parallel on separate files; T6 docs and ADR 0016 written before the last fixes and rechecked against the final code.
- Every page compared by the coordinator with the approved drawings at several widths, full and near-empty. Corrections asked: Soldi (empty spaces, edges, rows), Sala (seats around the table, names, the couple side by side), Persone (chips, separators, edges, "Senza tavolo", button labels).
- Reviews, one per part: code-1 (Soldi, 13 findings), code-2 (Tavoli, 10), code-3 (Persone, 14). All closed. The important ones were on Presenza saved in one click (code-3): a write lost in silence, a value shown and not saved, the card moving to another person. The rule now: the card changes person only by the user's choice, and the data read last always wins; path table in code-3.md.
- Decisions of the coordinator: the saved person stays in the card even outside the filter (deviation 7); three buttons instead of radios (deviation 8); "Non assegnato" stays visible at 0 (deviation 6); the amount in the highlighted payment keeps its inner padding, as in the drawing; Home keeps its live wording.
- 500 guests, same machine: 2.2 s before and after this change (the 1 s limit is for CI, unchanged).
- "Select all, delete, Annulla": looked like a production fault, it is not: the people come back, the screen needs some seconds under load.

- Full suite (qa-1): four findings, fixed by the coordinator: list higher on a phone, lens while selecting, `?vista=inviti` really opens Inviti (it never did, also in production), long names in 80 px. "Elenco · Sala" got the height of the tabs.

## F4, 2026-12-25
- Docs written in F3 (functional, architecture, ADR 0016). None of the last fixes changes what they say. No in-app news item.

## F5, 2026-12-25
- PR 48. First CI run red: every failure was a check that read the page too early or an old locator, no product change needed (qa-1, last section).

- Second CI run (78496e3f) all green, old-schema projects included. Merged as b7c4a6df on 2026-12-25 after the couple's explicit yes; production looked at read-only (Invitati, Sala, Soldi, Home at 1440 and 390 px), no runtime errors. Not tried on a real phone.

## Seguito — 2026-12-26: "Vi restano" conta ogni spesa una volta sola
- Difetto trovato spiegando i costi allo sviluppatore, correzione chiesta da lui ("Correggi"). Prima: la cifra più alta fra tutta la stima e tutto il concordato; una spesa concordata sopra la sua stima, o fuori dalla stima, poteva non contare. Ora: prezzo concordato se c'è, altrimenti la stima; le voci non collegate si sommano e il totale lo dice.
- Un solo calcolo per Soldi e Home (`moneyOutlook`, `moneyLedger`). Nessuna migrazione, nessun dato cambiato.

## Seguito — 2026-12-26: avviso sul prezzo concordato
- Chiesto dallo sviluppatore: "aggiungi l'avviso quando cambiano gli invitati e il prezzo è concordato". Il previsto di una voce è l'ultima stima confermata: se la stima attuale è diversa, il prezzo è stato concordato su altri numeri. Nessuna colonna nuova, nessuna migrazione.
- Il concordato non cambia mai da solo: "Aggiorna il concordato" propone il prezzo con la stessa differenza, "Lascia così" conferma solo la nuova stima.
- Limite: l'avviso nasce da qualunque cambio della stima (anche un prezzo corretto), non solo dal numero di persone; i pagamenti non si ricalcolano.

## Seguito — 2026-12-26: il previsto segue la stima, caparra prima dell'accordo, presenze
- Chiesto dallo sviluppatore: il prezzo della location si concorda più avanti, ma la caparra va registrata subito; gli invitati possono variare fino al giorno prima e il prezzo deve seguirli; devono contare le presenze.
- Una voce **Previsto** collegata vale la stima di adesso, calcolata alla lettura. "Aggiorna il previsto" e il suo avviso sono tolti: non possono più servire. Nessun dato scritto da solo.
- I pagamenti di una voce **Previsto** contano ovunque (Soldi, Fornitori, Pagamenti, promemoria); "Stimato" scende della stessa cifra, quindi niente è contato due volte. "Non contati" resta solo per le voci annullate.
- "La lista invitati" non conta chi ha risposto "no" (migrazione additiva `20270105100000`, due chiavi in più in `location_estimate_counts`). Vale per tutte le stime, anche delle location non scelte.
- Limiti: le quantità dei costi "A quantità" non seguono gli invitati; il saldo già scritto non si ricalcola.

## Known limits
- Crossing 1024 px with the selection sheet open restarts its unsent choice.
- "Posiziona tutti" still packs the tables at the top of the room (as before): names then fall back to the short sign with the list under the map.
