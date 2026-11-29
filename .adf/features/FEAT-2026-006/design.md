# FEAT-2026-006 — Location: costi a persona, extra e totale stimato: UX/UI design

<!-- DRAFT (F1, designer). Refers to brief.md ACs. Final in F2 after the developer's answers. -->

## Screens and flows
### A. Inserire i costi (foglio della location)
1. "Aggiungi un'opzione" o "Modifica" apre il foglio esistente (`OptionFormSheet`). Nome, Comune, Link, poi **Costi**, poi Pro, Contro, Note. Un solo "Salva".
2. Costi: gruppo "Prezzo a persona" (Adulti, Bambini, Neonati, tutti facoltativi, hint "Vuoto: come gli adulti" / "Vuoto: gratis").
3. "Altri costi": elenco di card, "Aggiungi un costo" (focus su Nome). Ogni card: Nome, Importo, "Come si paga" (A persona / Una volta sola, nessuna preselezione), interruttore "Contalo nel totale" (acceso), "Elimina".
4. Fine sezione: "Totale stimato € X · per N persone [Cambia]" + "Mostra il calcolo" (details). Si aggiorna mentre scrivi (annuncio dopo pausa).
5. Salva: conflitto, errori per riga, oppure toast "Location salvata".

### B. Numero per le stime ("Per quante persone?")
Dialog aperto da "Cambia" (foglio, card, confronto). Gruppo di scelta: "La lista invitati (80 adulti, 10 bambini, 2 neonati)", "Chi ha detto sì (…)", "Scrivo io i numeri" (3 campi interi 0-9999). Nota fissa: "Vale per tutte le location e per Jessica." Salva = ultimo vince, toast "Ora le stime usano 92 persone."

### C. Leggere e confrontare
1. Card: riga "Totale stimato" (sostituisce "Costo indicativo"), sotto "per 92 persone · [Cambia]", se ci sono extra a scelta "Con gli extra a scelta: € Y"; details "Mostra il calcolo".
2. Sezione "Costi a confronto" sopra le card (comprimibile): numero e fonte in testa, righe ordinate "Dal più economico", incomplete poi "Costi da inserire", scartate in details chiuso.
3. "Confronta 2": righe Prezzo adulti/bambini/neonati, Altri costi, Totale stimato (resta la tabella con scorrimento orizzontale).

## States
| Screen / component | Loading | Empty | Error | Success | Permission denied |
|---|---|---|---|---|---|
| Sezione Costi (foglio) | pagina già caricata | tutti i campi vuoti, hint; "Nessun altro costo. Aggiungi affitto sala, open bar…" | errore per campo/riga, riepilogo `role=alert` | toast | sola lettura: foglio non offerto, dettagli visibili |
| Totale (card) | "Calcolo…" non serve (client) | "Costi da inserire" + "Aggiungi i costi" | — | totale | testo senza pulsante |
| Totale con 0 persone | — | "Nessuna persona nel numero scelto" + Cambia | — | solo costi una volta sola | senza Cambia |
| Totale incompleto | — | tag "Incompleta: manca il prezzo a persona" | — | — | — |
| Dialog numero | pulsante "Un attimo…" | A mano vuoto: "Quante persone pensi di invitare?" | 0-9999 intero | toast | link assente |
| Costi a confronto | — | nessuna location: sezione assente | — | lista | visibile, senza Cambia |
| Conflitto | — | — | dialog esistente con "Prezzi a persona", "Altri costi" leggibili | — | — |

## Components
| Need | Existing (path) | New? |
|---|---|---|
| Importo | `src/components/MoneyInput.tsx` | no |
| Campo con etichetta/errore | `Field` in `src/features/decisions/form-bits` | no |
| Foglio, dialog | `ui/sheet`, `ui/dialog` | no |
| Tipo | `ui/radio-group` (come ItemSheet) | no |
| Interruttore | `ui/switch` (da verificare, altrimenti `Checkbox`) | forse |
| Card riga | `OptionCard.tsx` `Row` | no |
| Elenco costi, calcolo, dialog numero, "Costi a confronto" | — | sì: `CostsSection`, `CostBreakdown`, `GuestCountDialog`, `CostCompare` in `src/features/decisions/` |
| Formattazione | `formatEuro`, `parseEuroToCents` (`src/lib/money.ts`) | no |

## Copy
| Dove | Testo |
|---|---|
| Sezione | "Costi" · "Prezzo a persona" · "Altri costi" |
| Vuoto bambini / neonati | "Vuoto: come gli adulti" · "Vuoto: gratis" |
| Tipo | "Come si paga": "A persona" · "Una volta sola"; "Conta adulti e bambini, non i neonati." |
| Interruttore | "Contalo nel totale" · se spento "Solo se lo vuoi" |
| Aggiungi / limite | "Aggiungi un costo" · "Hai raggiunto il massimo di 30 costi" |
| Totale | "Totale stimato € 12.345,00" · "per 92 persone" · "Con gli extra a scelta: € 13.000,00" |
| Calcolo | "80 adulti × € 95,00 = € 7.600,00" · "Affitto sala · una volta sola · € 2.000,00" · "Open bar · a persona · 90 persone × € 12,00" |
| Vuoti | "Costi da inserire" · "Incompleta: manca il prezzo a persona" · "Nessuna persona nel numero scelto" |
| Dialog | "Per quante persone?" · "La lista invitati" · "Chi ha detto sì" · "Scrivo io i numeri" · "Vale per tutte le location e per Jessica." |
| Confronto | "Costi a confronto" · "Dal più economico" |
| Errori | "Scrivi il nome del costo" · "Scegli come si paga" · "Inserisci un importo in euro, ad esempio 1.500,00." |
| Storico | "Prezzi a persona" · "Altri costi" |

## Accessibility
Fieldset+legend per "Prezzo a persona" e "Come si paga" (radio, ≥ 44 px). Ogni card costo è un `<li>` con nome accessibile "Costo 2: Open bar"; Elimina "Elimina Open bar"; dopo l'eliminazione focus alla riga successiva o ad "Aggiungi un costo" + annuncio. Totale in regione `aria-live=polite` (blur o 800 ms), focus fermo. Errori collegati con `aria-describedby`, primo errore a fuoco. "A persona"/"Una volta sola"/"Solo se lo vuoi" sempre in testo. Dialog annidato: focus trap, ritorno del focus al "Cambia". Contrasto AA nei 12 temi con token esistenti, nessun colore da solo.

## Responsive behaviour
320-360 px: tutto in colonna, etichette sopra i valori, `tabular-nums` e `break-words`. Importo e tipo su righe separate nella card costo. "Costi a confronto" righe a due linee (nome / totale). Da 768 px: card costo su due colonne (Nome+Importo, Tipo+Interruttore). "Confronta 2" mantiene lo scorrimento orizzontale.

## Mockup
```
Costi
 Prezzo a persona
 Adulti [ € 95,00 ]
 Bambini [        ] Vuoto: come gli adulti
 Neonati [        ] Vuoto: gratis
 Altri costi
 +-------------------------------+
 | Nome   [Affitto sala        ] |
 | Importo [€ 2.000,00]          |
 | Come si paga                  |
 |  ( ) A persona (*) Una volta sola |
 | [x] Contalo nel totale  Elimina |
 +-------------------------------+
 [+ Aggiungi un costo]
 Totale stimato € 9.600,00
 per 92 persone [Cambia]
 Mostra il calcolo v
```

## Visual acceptance checks
- [ ] Sheet at 320 px: no horizontal scroll with 30 costs, keyboard open keeps focused field visible.
- [ ] Every state of the table above reachable and readable; read-only has no Cambia/Aggiungi.
- [ ] Total sums equal the breakdown rows; "Con gli extra a scelta" only when excluded costs exist.
- [ ] Number dialog changes totals on all cards; partner sees it on reload.
- [ ] Conflict dialog readable for costs; history shows "Prezzi a persona"/"Altri costi".
- [ ] axe clean in 12 themes; targets ≥ 44 px; focus order after delete.
