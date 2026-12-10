# FEAT-2026-013 — Costi oltre la location: UX/UI design

<!-- DRAFT (F1). Da rifinire in F2 dopo le decisioni sulle obiezioni DES-1..9 (log.md). Brief: brief.md (AC1-AC15). Stile e componenti: FEAT-2026-006/design.md. -->

## Screens and flows
### A. Entrare nella pagina
1. In Budget, subito sotto titolo e testo, una riga-card intera (≥ 44 px, `Link`): "Costi stimati" + totale complessivo (o "Da inserire") + chevron. Fuori dal ramo `hasTotal`: c'è anche con "Budget da definire". Schema vecchio: la riga non c'è.
2. (DES-1, da confermare) In Scelte, nel riepilogo della location scelta: link testuale "Altri costi della coppia" → `/budget/costi`.
3. `/budget/costi`: "← Budget" in cima, h1 "Costi stimati", sottotitolo (DES-9), `HelpLink`.

### B. Leggere (ordine fisso, DES-3)
1. **Totale complessivo** (`role=status` polite): "Totale stimato € 31.500" + "Location {nome} € 22.000 · Altri costi € 9.500" + link "Vedi la location" (card in Scelte). Sotto, se ci sono facoltativi: "Con gli extra a scelta: € Y".
2. **Persone**: "per 92 persone · dalla lista invitati · Cambia" e "Cambiato da {nome}" (riuso `PeopleChange`).
3. **Senza location scelta**: h2 "Totale con ciascuna location"; ogni riga a due righe: "{nome} € T" / "location € A + altri costi € B"; poi "Incompleta", poi "Costi da inserire". Nessuna candidata: "Nessuna location ancora: conta solo gli altri costi".
4. **Costi**: h2 + "Aggiungi un costo" (outline, accanto al titolo; disattivato con motivo al 100°). Gruppi per categoria nell'ordine del Budget: h3 "Foto e video · € 2.500" (subtotale contato), poi righe.
5. **Riga**: nome (bottone che apre il foglio), riga del calcolo (stile `CostBreakdown`), "Solo se lo vuoi" in testo, stato Budget ("È nel Budget: € 2.500 previsti" + "Vedi nel Budget", oppure "Porta nel Budget" solo se contato), avviso "La stima è cambiata: € Y (nel Budget € X)" + "Aggiorna il previsto".

### C. Aggiungere e modificare (foglio)
1. Campi in ordine: Nome; Categoria (select nativo, vuota); "Come si paga" (radio A persona / Una volta sola / A quantità, nessuno scelto, una riga d'aiuto ciascuno); poi solo i campi del tipo (importo; Bambini facoltativo; prezzo unitario e quantità); "Contalo nel totale" (switch, attivo) con "Solo se lo vuoi" quando spento. Totale del costo in diretta (debounce 800 ms, come la location).
2. "Salva" valida tutto: errori per campo + riepilogo `role=alert`. Elimina nel foglio (solo in modifica), conferma, toast con "Annulla".
3. Chiusura: focus al pulsante/riga che l'ha aperto. Conflitto (AC13): dialogo esistente, campi in testo ("Una volta sola € 2.500 · contato").

### D. Porta nel Budget / stima cambiata
Come `BudgetLinkControl`/`BudgetLinkDialog` per costo; il dialogo aggiunge "In {categoria} c'è già: …" (anti-doppioni) e la categoria modificabile. Dopo la conferma il focus va a "Vedi nel Budget".

## States
| Screen / component | Loading | Empty | Error | Success | Permission denied |
|---|---|---|---|---|---|
| Riga-card in Budget | dati già nella pagina | "Da inserire" | — | totale | assente senza `budget/read` |
| Pagina | `loading.tsx` scheletro | "A cosa serve" + esempi (fotografo, musica, fiori, abiti) + "Aggiungi un costo"; totale con la sola location | `error.tsx` come le altre sezioni | — | senza `budget/write`: nessun pulsante di scrittura, solo lettura |
| Totale | — | "Da inserire" | Incompleta: "Incompleta: manca …" senza cifra grande (DES-2); "Numero non disponibile" | "Totale stimato € …" | senza `decisions/read`: "Location non disponibile", "Totale senza la location" |
| Foglio costo | — | campi vuoti | per campo + riepilogo; "Scegli come si paga" | toast "Costo salvato" | "Non puoi modificare i costi." |
| Elimina | "Un attimo…" | — | "Non è stato possibile eliminare. Riprova." | toast + "Annulla" | come sopra |
| Porta / Aggiorna | "Un attimo…" | — | "Non è stato possibile portarlo nel Budget. Riprova." / "È già nel Budget" | toast + "Vedi nel Budget" | "Non puoi modificare il Budget: chiedi a {partner}." |
| Limite 100 | — | — | — | — | "Aggiungi" disattivato: "Hai raggiunto i 100 costi." (`aria-describedby`) |

## Components
| Need | Existing (path) | New? |
|---|---|---|
| Importi | `src/components/MoneyInput.tsx`, `formatEuroBig` | no |
| Numero persone | `PeopleChange`, `GuestCountDialog` in `src/features/location-costs/` | no |
| Calcolo e riga | `estimate`, `CostBreakdown` pattern, `text.ts` | adattare la riga a un solo costo |
| Porta nel Budget | `BudgetLinkControl`, `BudgetLinkDialog`, `EstimateChangedHint` | generalizzare a "costo" (props), non copiare |
| Foglio | pattern `ItemSheet` (`src/features/budget/`), `CostsSection` per radio/switch | `OtherCostSheet` (nome, categoria, tipo, importi) |
| Conflitto | `src/features/budget/use-conflict.tsx` | no |
| Elenco e gruppi | `parts.tsx` (Budget), `EmptyState`, `HelpLink` | `OtherCostsPage`, `OtherCostRow` |
| Riga-card in Budget | stile card di `BudgetOverview` | `CostsLink` |
Nessuna FAB in pagina (DES-3); nessuna voce di menu nuova.

## Copy
| Key / place | Text (italiano, tu) |
|---|---|
| Riga-card | "Costi stimati" · "Fotografo, musica, fiori e il resto" · "Da inserire" |
| Sottotitolo | "Quanto spendi oltre la location e in tutto. Il Budget cambia solo se lo porti tu." |
| Vuoto | "Qui scrivi i costi come te li danno i fornitori: fotografo, musica, fiori, abiti. Contali nel totale o tienili come facoltativi." |
| Pulsanti | "Aggiungi un costo", "Porta nel Budget", "Vedi nel Budget", "Aggiorna il previsto", "Elimina", "Salva", "Annulla" |
| Tipi | "A persona" (aiuto: adulti e bambini, non i neonati) · "Una volta sola" · "A quantità" (prezzo × quantità) |
| Switch | "Contalo nel totale" / "Solo se lo vuoi" |
| Errori | "Scrivi un nome", "Scegli una categoria", "Scegli come si paga", "Scrivi un importo" (resto come la location) |
| Bloccato | "Prima contalo nel totale", "Il costo supera il limite del Budget (€ 1 miliardo).", "Hai raggiunto i 100 costi." |
| Collegata | "Il costo collegato è stato eliminato" / "…non è più contato" |

## Accessibility
- Titoli: h1 pagina, h2 sezioni, h3 gruppi categoria; riga-card = unico link con nome accessibile "Costi stimati, totale € X".
- Totale in `role=status` polite (solo totale e stato); toast e "Annulla" annunciati senza spostare il focus.
- Focus: foglio → ritorno al punto di apertura; dopo elimina → titolo del gruppo successivo o "Aggiungi un costo"; dopo "Porta" → "Vedi nel Budget".
- Disattivati con `aria-disabled` + `aria-describedby` sul motivo, ancora focalizzabili. Bersagli ≥ 44 px. Tipo e "Solo se lo vuoi" sempre in testo, mai solo colore. Contrasto verificato nei 12 temi (axe).

## Responsive behaviour
Colonna unica; da 320 px `break-words`, `tabular-nums`, `min-w-0`, nessuno scorrimento orizzontale né importi troncati; riga costo: testo a capo, pulsanti `flex-wrap`. Da `md` i gruppi restano in colonna (testo lungo), le candidate AC8 in una colonna.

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
- [ ] Riga-card visibile in Budget con e senza totale; assente con schema vecchio; "Da inserire" a vuoto.
- [ ] 320 px: nessuno scorrimento orizzontale, importi interi, bersagli ≥ 44 px (pagina, foglio, dialoghi).
- [ ] Ogni stato della tabella raggiungibile; incompleta senza cifra grande; "Numero non disponibile" mai "€ 0".
- [ ] Tastiera: foglio, elimina+Annulla, Porta, Aggiorna, conflitto; focus come da Accessibility.
- [ ] "Solo se lo vuoi" e tipo in testo; lettura sola con `budget/read` senza scrittura.
- [ ] axe pulito nei 12 temi; menu a 7 voci; `/budget/costi` non confuso con `/budget/[id]`.
