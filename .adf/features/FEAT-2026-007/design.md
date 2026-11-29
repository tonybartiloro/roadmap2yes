# FEAT-2026-007 — Location: altri costi "A quantità": UX/UI design

<!-- F2 FINALE (designer), allineato a plan.md; obiezioni in reviews/f2-designer.md. Delta su FEAT-2026-006/design.md: ciò che non è qui resta come lì. Importi con formatEuroNb/formatEuroBig (U+00A0 dopo "€"). Rimanda a brief.md (AC1-AC11, D1-D12). -->

## Screens and flows
### A. Inserire un costo a quantità (foglio della location, "Altri costi")
1. "Aggiungi un costo" → card come oggi. "Come si paga" ora ha tre scelte, nessuna preselezionata: "A persona" · "Una volta sola" · "A quantità".
2. Con "A quantità" la card mostra: **Prezzo unitario** (MoneyInput) e **Quantità** (intero), sulla stessa riga da `md`, in colonna sotto. Nessun "Importo bambini". Sotto i campi, nota "Non cambia con il numero di persone." (stile della nota "Conta adulti e bambini…"). Poi "Contalo nel totale" (acceso) e "Elimina".
3. **Importo dal vivo della riga**: appena prezzo e quantità sono leggibili compare sotto i campi "30 × € 40 = € 1.200" (testo normale, tabular-nums, non annunciato: l'annuncio è solo quello del totale della sezione). Altrimenti non compare.
4. **Cambio tipo** (AC2): si tengono solo i campi del tipo scelto. Verso "A quantità": Quantità vuota, "Importo bambini" azzerato, Prezzo unitario conserva il valore già scritto (è lo stesso campo importo). Da "A quantità" verso gli altri: Quantità azzerata. Nome e "Contalo nel totale" restano. Nessun avviso (come oggi per l'importo bambini).
5. Salva: errori accanto alla riga, primo errore a fuoco; conflitto col dialog esistente.

### B. Leggere
1. Card e foglio "Mostra il calcolo": riga "Ospiti solo al party · 30 × € 40 = € 1.200"; spento: "Ospiti solo al party · solo se lo vuoi · 30 × € 40 = € 1.200". Quantità 1: "1 × € 40" (nessun plurale, il testo non nomina l'unità). Quantità 0 o prezzo 0: "… · 0 × € 40 = € 0".
2. "Costi a confronto": nella riga della location, dove oggi c'è "Una volta sola € 2.000" ora c'è **"Costi fissi € 3.200"** (una volta sola + a quantità, solo se > € 0 e solo i contati). Il resto invariato.
3. "Confronta 2 → Altri costi": "Ospiti solo al party · 30 × € 40" (senza "= totale", D8), con "(solo se lo vuoi)" se spento; gli altri tipi come oggi.
4. 0 persone: se ci sono costi a quantità o una volta sola con totale > € 0 la card mostra il totale e il messaggio sotto; altrimenti solo il messaggio.

## States
| Screen / component | Loading | Empty | Error | Success | Permission denied |
|---|---|---|---|---|---|
| Costo "A quantità" (foglio) | — | Prezzo e Quantità vuoti, nessuna scelta in "Come si paga" | Vedi Copy: errori per campo, `aria-describedby`; "Scegli come si paga" se nessuna scelta | riga dal vivo + toast "Location salvata" | come oggi |
| Totale: 0 persone | — | messaggio "Nessuna persona nel numero scelto: contano solo i costi che non dipendono dal numero." (AC4) + Cambia; totale mostrato se > € 0 | — | — | — |
| Totale incompleta | — | "Incompleta: manca il prezzo a persona" se, con persone > 0, manca il prezzo adulti e ci sono solo costi a quantità / una volta sola | — | — | — |
| Schema vecchio | — | — | salvataggio con costo a quantità: errore di oggi sui costi non validi, foglio conserva il testo (AC11) | — | — |
| Pagina non aggiornata (`cost_items_outdated`) | — | — | avviso `role=alert` nella sezione Costi del foglio, sopra "Salva" (stesso posto di `errors.general`), primo a fuoco; il foglio resta aperto con quanto scritto, nessun costo perso | — | — |
| Conflitto foglio | — | — | "Altri costi" elenca "Ospiti solo al party 30 × € 40" (AC8) | — | — |

## Components
Tutto riuso da FEAT-2026-006, nessun componente nuovo.
| Need | Existing (path) | Change |
|---|---|---|
| Tipo | `RadioGroup` in `CostCard` (`src/features/location-costs/CostsSection.tsx`) | terza voce; griglia `grid-cols-1 sm:grid-cols-3` (oggi `sm:grid-cols-2`) |
| Prezzo unitario | `src/components/MoneyInput.tsx` | solo etichetta e hint diversi |
| Quantità | `Input` + `Label` come "Nome" (`ui/input`) | `inputMode="numeric"`, `autoComplete="off"`; stesso trattamento errore/hint di `MoneyInput` (`Field` in `form-bits` se più comodo) |
| Righe | `lineText`, `itemSummary`/`itemsSummary` (`src/domain/location-costs/text.ts`); riga di `CostCompare.tsx`; riga "Altri costi" in `src/features/decisions/model.ts` (~811) | nuovo ramo per il tipo |

## Copy
| Dove | Testo |
|---|---|
| Tipo | "A quantità" (terza scelta di "Come si paga") |
| Prezzo unitario | etichetta "Prezzo unitario"; hint se vuoto "Per ogni unità, ad esempio 40" |
| Quantità | etichetta "Quantità"; hint se vuota "Un numero da 0 a 9999"; `inputmode="numeric"` (tastiera numerica, niente decimali) |
| Nota | "Non cambia con il numero di persone." |
| Importo riga | "30 × € 40 = € 1.200" |
| Errore quantità vuota | "Scrivi la quantità, ad esempio 30." |
| Errore quantità non valida (non intera, negativa, > 9999, lettere) | "La quantità è un numero intero da 0 a 9999." |
| Errore prezzo | quello di oggi: "Inserisci un importo in euro, ad esempio 1.500,00." |
| Calcolo | "Ospiti solo al party · 30 × € 40 = € 1.200" · "Ospiti solo al party · solo se lo vuoi · 30 × € 40 = € 1.200" |
| 0 persone (card, foglio, annuncio) | "Nessuna persona nel numero scelto: contano solo i costi che non dipendono dal numero." (sostituisce "…conta solo ciò che si paga una volta sola.") |
| Confronto, titolo gruppo e riga | gruppo invariato "Nessuna persona nel numero scelto"; colonna "Costi fissi € 3.200" (sostituisce "Una volta sola") |
| Confronta 2, Altri costi | "Ospiti solo al party · 30 × € 40" |
| Conflitto | "3 costi: Open bar € 10 a persona (bambini € 5), Ospiti solo al party 30 × € 40, Affitto sala € 2.000 una volta sola" · spento: "Ospiti solo al party 30 × € 40 (solo se lo vuoi)" |
| Errore `cost_items_outdated` | "Questa location ha costi «A quantità» che questa pagina non conosce, quindi non è stata salvata. I costi sono al sicuro: ricarica la pagina e riprova." (nessun pulsante: ricaricare perderebbe il testo scritto, lo dice la frase; chi vuole copia prima) |
| Storico | invariato: "Jessica ha modificato Altri costi di «Villa X»" |
Vocabolario nuovo per R1 §7.1: "A quantità", "Prezzo unitario", "Quantità", "Costi fissi". Aggiornare `scelte.md` e la Guida con gli stessi testi.

## Accessibility
- Radio: stesso fieldset+legend "Come si paga", 3 radio ≥ 44 px, frecce per spostarsi nel gruppo, Spazio seleziona; nessuna preselezione, errore "Scegli come si paga" con `aria-describedby`.
- "Prezzo unitario" e "Quantità" con `Label htmlFor`; errore e hint collegati con `aria-describedby`, `aria-invalid`; primo errore a fuoco al Salva. Cambiando tipo il focus resta sul radio scelto (i campi appaiono dopo).
- **Annuncio del totale (difetto CI di R-08)**: `liveTotalText` continua a includere il numero: "Totale stimato € 9.600 per 92 persone", e con 0 persone il messaggio nuovo seguito dagli extra. La riga "30 × € 40 = € 1.200" non è una regione live. Annuncio a pausa (800 ms) o al blur, focus fermo.
- Il tipo si legge dal testo ("A quantità", "30 × € 40"), non da colore o icona; `<li aria-label="Costo 2: Ospiti solo al party">` come oggi; "Elimina Ospiti solo al party".
- Tastiera: Tab in ordine Nome → Come si paga → Prezzo unitario → Quantità → Contalo nel totale → Elimina; dopo Elimina focus come oggi. Contrasto AA nei 12 temi con i token esistenti, luce e buio.

## Responsive behaviour
320 px: colonna unica; le tre scelte impilate (una per riga, ≥ 44 px), Prezzo unitario e Quantità uno sotto l'altro a tutta larghezza, riga dal vivo con `break-words` e `tabular-nums` (anche "€ 99.999.999.999 × 9.999" non esce dal foglio). Da `sm` le tre scelte in tre colonne; da `md` Prezzo unitario e Quantità affiancati. Nessuno scorrimento orizzontale salvo "Confronta 2".

## Mockup
```
 Nome  [Ospiti solo al party   ]
 Come si paga
 ( ) A persona
 ( ) Una volta sola
 (*) A quantità
 Prezzo unitario [ € 40 ]   Quantità [ 30 ]
   Per ogni unità…              Un numero da 0 a 9999
 30 × € 40 = € 1.200
 Non cambia con il numero di persone.
 [x] Contalo nel totale            Elimina
```

## Visual acceptance checks
- [ ] 320 px: tre scelte impilate, campi a tutta larghezza, nessuno scorrimento orizzontale con 30 costi (misti) e importi/quantità al massimo; tastiera numerica sul campo Quantità, campo a fuoco visibile.
- [ ] Nessuna preselezione; errori: quantità vuota, "3,5", "-1", "10000", "abc"; limiti 0 e 9999 validi; prezzo 0 valido; errore accanto al campo e primo errore a fuoco.
- [ ] Cambio tipo in tutte le direzioni: i campi dell'altro tipo spariscono e, dopo il salvataggio, non restano (riaprendo il foglio).
- [ ] Riga dal vivo e "Mostra il calcolo" (card e foglio): "30 × € 40 = € 1.200" con U+00A0, somma righe = totale; spento = "solo se lo vuoi" e fuori dal totale, dentro "Con gli extra a scelta".
- [ ] Cambio del numero per le stime: l'importo a quantità non cambia; 0 persone: totale se > € 0 e nuovo messaggio ovunque (card, foglio, annuncio); solo costi a quantità senza prezzo adulti con persone > 0 = "Incompleta".
- [ ] "Costi a confronto": "Costi fissi" somma una volta sola + a quantità contati; ordine invariato. "Confronta 2": "Ospiti solo al party · 30 × € 40".
- [ ] Budget: previsto con il costo a quantità; modifica di prezzo/quantità/tipo/interruttore → "La stima della location è cambiata".
- [ ] Conflitto: dialog leggibile con il costo a quantità; storico invariato; schema vecchio: errore chiaro e testo conservato.
- [ ] Lettore di schermo: l'annuncio del totale include "per N persone"; tastiera completa; sola lettura; axe pulito nei 12 temi; bersagli ≥ 44 px.
