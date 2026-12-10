# FEAT-2026-013 — Costi oltre la location: UX/UI design

<!-- F2, finale. Brief: brief.md (AC1-AC15, D1-D11). Piano: plan.md. Stile e componenti: FEAT-2026-006/design.md. -->

## Screens and flows
### A. Entrare
1. **Budget**: subito sotto titolo e testo, una riga-card intera (`Link`, ≥ 44 px), fuori dal ramo `hasTotal` (c'è anche con "Budget da definire"): "Costi stimati", sottotitolo "Fotografo, musica, fiori e il resto", a destra il totale complessivo o "Da inserire", e, se ci sono, "N stime cambiate" in testo. Chevron come le card delle categorie. Senza `costsReady` (schema vecchio) la card non c'è.
2. **Scelte**: nel riepilogo della location scelta, link testuale "Altri costi della coppia" (solo con `costsReady`).
3. **`/budget/costi`**: "← Budget" in cima, h1 "Costi stimati", sottotitolo "Quanto spendi oltre la location e in tutto. Il Budget cambia solo se lo porti tu.", `HelpLink`. Menu: Budget attivo. Link dal Budget ai costi: `/budget/costi#cost-{id}` porta alla riga (focus sul nome).

### B. Leggere (ordine fisso, AC4)
1. **Totale** (`role=status` polite, testo "Totale € X"): "Totale stimato € 31.500", "Location {nome} € 22.000 · Altri costi € 9.500", link "Vedi la location"; se ci sono facoltativi "Con gli extra a scelta: € Y".
2. **Persone**: `PeopleChange` ("per 92 persone · dalla lista invitati · Cambia", "Cambiato da {nome}"). Senza `decisions/read` non c'è alcun numero (mai un ripiego): vedi stati.
3. **Location**: con scelta, il dettaglio di (1); senza, h2 "Totale con ciascuna location", righe a due righe ("{nome} € T" / "location € A + altri costi € B"), poi "Incompleta", poi "Costi da inserire"; nessuna candidata: "Nessuna location ancora: conta solo gli altri costi".
4. **Costi**: h2 + "Aggiungi un costo" (outline, accanto al titolo, nessuna FAB). Gruppi h3 per categoria nell'ordine del Budget, "Foto e video · € 2.500" (subtotale contato); un eventuale gruppo "Senza categoria" per ultimo.
5. **Riga** (`id="cost-{id}"`): nome (bottone che apre il foglio), riga del calcolo, "Solo se lo vuoi" in testo per i facoltativi, e sotto: contato non ancora nel Budget → "Porta nel Budget"; nel Budget → "È nel Budget: € X previsti" + "Vedi nel Budget"; facoltativo → solo testo; stima cambiata → "La stima è cambiata: € Y (nel Budget € X)" + "Aggiorna il previsto".

### C. Aggiungere e modificare (foglio, come `ItemSheet`)
1. Nome; Categoria (select nativo, vuota); "Come si paga" (radio, nessuno scelto, una riga d'aiuto ciascuno); solo dopo, i campi del tipo (importo; "Bambini" facoltativo; prezzo unitario + quantità); "Contalo nel totale" (switch, attivo). Totale del costo in diretta (debounce 800 ms come la location).
2. "Salva": errori per campo + riepilogo `role=alert`, "Scegli come si paga" al salvataggio. Categoria eliminata: gruppo "Senza categoria" e nel foglio "Scegli una nuova categoria" prima di salvare.
3. "Elimina" solo in modifica, in fondo al foglio. Conferma, poi toast con "Annulla". Se il costo è nel Budget la conferma dice "La voce nel Budget resta: la togli da lì." Annulla al 100° costo: errore "Hai raggiunto i 100 costi."
4. Conflitto (AC13): dialogo esistente (`useConflict`), "Una volta sola € 2.500 · contato".

### D. Porta nel Budget e stima cambiata
`BudgetLinkDialog` generalizzato: categoria modificabile, descrizione "{nome}", "Previsto € X" (con "per N persone"), e "In {categoria} c'è già: Fotografo € 2.000". Dopo la conferma il focus va a "Vedi nel Budget". In Budget (pagina della categoria) la voce collegata mostra lo stesso avviso con link al costo; "Il costo collegato è stato eliminato" / "…non è più contato" senza "Aggiorna".

### E. Eliminare una categoria del Budget (BR5)
1. Con costi nella categoria, "Elimina categoria" apre una conferma nuova: "Eliminare {categoria}? N costi stimati andranno in Senza categoria." Pulsanti "Elimina" e "Annulla" (poi toast "Annulla" come oggi). Senza costi: comportamento di oggi.
2. Con voci, "Sposta in…" (`MoveSheet`) mostra sotto la scelta: "Le voci vanno nella categoria scelta. N costi stimati andranno in Senza categoria." (i costi non si spostano: DES-14).

## States
| Screen / component | Loading | Empty | Error | Success | Permission denied |
|---|---|---|---|---|---|
| Riga-card (Budget) | già nella pagina | "Da inserire" | errore di lettura isolato: card senza cifra, Budget aperto | totale (+ "N stime cambiate") | senza `budget/read` il Budget stesso non si apre |
| Pagina `/budget/costi` | `loading.tsx` scheletro | spiegazione con esempi + "Aggiungi un costo"; totale con la sola location | `error.tsx` come le altre sezioni | — | solo lettura: i comandi restano visibili, il database rifiuta (R-08 D14) |
| Schema vecchio, apertura diretta dell'URL | — | "I costi stimati non sono ancora disponibili. Riprova tra poco." + "← Budget" (DES-12) | — | — | — |
| Totale | — | "Da inserire" | "Incompleta: manca il prezzo a persona della location" / "Numero non disponibile" / "Location non disponibile", senza cifra grande, con le parti note etichettate ("Una volta sola e a quantità € C"); mai "€ 0" | "Totale stimato € …" | senza `decisions/read`: nessun numero né location, "Totale senza la location" |
| Numero per le stime | "Un attimo…" | — | "Scrivi un numero da 0 a 9999" | toast | senza `decisions/write`: "Cambia" visibile, rifiuto "Non puoi cambiare il numero." |
| Foglio costo | — | campi vuoti | per campo + riepilogo; "Scegli una nuova categoria"; conflitto | toast "Costo salvato" | rifiuto del database: "Non puoi modificare i costi." |
| Elimina / Annulla | "Un attimo…" | — | "Non è stato possibile eliminare. Riprova."; Annulla al limite: "Hai raggiunto i 100 costi." | toast + "Annulla" | "Non puoi modificare i costi." |
| Limite 100 | — | — | — | — | "Aggiungi un costo" disattivato (`aria-disabled`, `aria-describedby`): "Hai raggiunto i 100 costi." |
| Porta nel Budget | "Un attimo…" | — | "Non è stato possibile portarlo nel Budget. Riprova."; "È già nel Budget"; "Prima contalo nel totale" | toast + "Vedi nel Budget" | "Non puoi modificare il Budget: chiedi a {partner}." |
| Porta, bloccato | — | oltre € 1 miliardo: "Il costo supera il limite del Budget (€ 1 miliardo)."; senza numero a persona: "Numero non disponibile" | — | — | — |
| Porta, schema senza colonna (solo migrazione A) | — | comando disattivato, motivo: "Per ora non si può portare nel Budget." | — | — | — |
| Stima cambiata | — | assente se "Concordato"/"Annullata", numero non disponibile | conflitto del Budget | toast "Previsto aggiornato a € Y" | come Porta |
| Conferma elimina categoria | — | — | come oggi | toast "Annulla" | come oggi |

## Components
| Need | Existing (path) | New? |
|---|---|---|
| Importi | `src/components/MoneyInput.tsx`, `formatEuroBig` | no |
| Numero persone | `PeopleChange`, `GuestCountDialog` (`src/features/location-costs/`) | no |
| Riga del calcolo, testi | `itemLine`, `text.ts`, pattern `CostBreakdown` | no |
| Porta nel Budget | `BudgetLinkControl`, `BudgetLinkDialog`, `EstimateChangedHint` | generalizzare per props (non copiare); `CostChangedHint` sottile |
| Foglio | pattern `ItemSheet` (`src/features/budget/`), radio/switch di `CostsSection` | `OtherCostSheet` |
| Conflitto | `src/features/budget/use-conflict.tsx` | no |
| Stati vuoti, aiuto | `EmptyState`, `HelpLink` | no |
| Pagina e righe | stile card di `BudgetOverview`, `parts.tsx` | `OtherCostsPage`, `GrandTotal`, `CandidateTotals`, `OtherCostRow` |
| Card in Budget | stile card delle categorie | `CostsLink` |
| Conferma categoria | dialogo di conferma esistente; `MoveSheet` | solo testo nuovo |
Nessuna FAB nella pagina, nessuna voce di menu nuova.

## Copy
| Place | Text (italiano, tu) |
|---|---|
| Card | "Costi stimati" · "Fotografo, musica, fiori e il resto" · "Da inserire" · "2 stime cambiate" |
| Vuoto | "Qui scrivi i costi come te li danno i fornitori: fotografo, musica, fiori, abiti. Contali nel totale o tienili come facoltativi." |
| Pulsanti | "Aggiungi un costo", "Porta nel Budget", "Vedi nel Budget", "Aggiorna il previsto", "Elimina", "Salva", "Annulla", "Cambia" |
| Tipi | "A persona" (adulti e bambini, non i neonati) · "Una volta sola" · "A quantità" (prezzo × quantità) |
| Switch | "Contalo nel totale" / "Solo se lo vuoi" |
| Errori | "Scrivi un nome", "Scegli una categoria", "Scegli come si paga", "Scrivi un importo", "Scegli una nuova categoria", "Hai raggiunto i 100 costi." |
| Blocchi | "Prima contalo nel totale", "Per ora non si può portare nel Budget." |
| Eliminazione | "Eliminare «{nome}»?" · "La voce nel Budget resta: la togli da lì." |
| Categoria | "N costi stimati andranno in Senza categoria." (singolare: "1 costo stimato andrà in Senza categoria.") |
| Voce collegata | "Il costo collegato è stato eliminato" / "…non è più contato" |

## Accessibility
- Titoli: h1 pagina, h2 sezioni, h3 gruppi; la card è un solo link, nome accessibile "Costi stimati, totale € X" (+ "N stime cambiate").
- Totale in `role=status` polite (solo totale e stato), toast e "Annulla" annunciati senza spostare il focus.
- Focus: foglio e dialoghi → elemento che li ha aperti; dopo elimina → titolo del gruppo successivo o "Aggiungi un costo"; dopo "Porta" → "Vedi nel Budget"; dopo conferma elimina categoria come oggi; ancora `#cost-{id}` → nome della riga.
- Comandi disattivati con `aria-disabled` + `aria-describedby` sul motivo, ancora focalizzabili. Bersagli ≥ 44 px. Tipo e "Solo se lo vuoi" in testo. Radio in un `fieldset`/`legend`, select con `label`, errori legati ai campi. Contrasto: axe nei 12 temi (pagina, foglio, dialoghi, card).

## Responsive behaviour
Colonna unica a tutte le larghezze. Da 320 px: `min-w-0`, `break-words`, `tabular-nums`, pulsanti `flex-wrap`, niente scorrimento orizzontale né importi troncati (anche "Con gli extra a scelta" e le righe AC8 a due righe). Fogli a tutta larghezza su mobile come `ItemSheet`.

## Mockup
```
← Budget                         (?)
Costi stimati
Quanto spendi oltre la location…
┌───────────────────────────────┐
│ Totale stimato  € 31.500      │
│ Location Villa X € 22.000 ·   │
│ Altri costi € 9.500           │
│ Con gli extra a scelta € 32.100│
└───────────────────────────────┘
per 92 persone · dalla lista · Cambia
Costi            [+ Aggiungi un costo]
Foto e video · € 2.500
┌───────────────────────────────┐
│ Fotografo                     │
│ una volta sola · € 2.500      │
│ [Porta nel Budget]            │
└───────────────────────────────┘
```

## Visual acceptance checks
- [ ] Card in Budget: con e senza totale del Budget, "Da inserire", "N stime cambiate"; assente con schema vecchio. Link da Scelte presente solo con la location scelta.
- [ ] `/budget/costi` e `/budget/{id}` aprono ciascuno la propria pagina; "← Budget", Budget attivo, 7 voci di menu.
- [ ] 320 px su pagina, foglio, dialoghi, card: nessuno scorrimento orizzontale, importi interi, bersagli ≥ 44 px.
- [ ] Stati del totale: location scelta, candidate (ordine AC8), nessuna candidata, incompleta, "Numero non disponibile", senza `decisions/read`: mai cifra grande né "€ 0".
- [ ] Foglio: nessuna preselezione, campi dopo il tipo, errori e riepilogo, "Senza categoria", conflitto, switch con "Solo se lo vuoi".
- [ ] Elimina + "Annulla" (anche con costo nel Budget e al 100°), conferma categoria con "N costi stimati…" e riga in "Sposta in…".
- [ ] "Porta nel Budget": voci già presenti, "Vedi nel Budget", "È già nel Budget", facoltativo solo testo, schema A-only disattivato con motivo.
- [ ] "La stima è cambiata" su costo e voce del Budget, "Aggiorna il previsto", costo eliminato / non contato, `#cost-{id}`.
- [ ] Tastiera e focus come in Accessibility; sola lettura: comandi visibili, rifiuto con messaggio.
- [ ] axe pulito nei 12 temi.
