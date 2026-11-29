# FEAT-2026-006 — Location: costi a persona, extra e totale stimato: UX/UI design

<!-- F2 final (designer). Refers to brief.md ACs and plan.md components. Amounts use `formatEuro`: "€ 12.345", "€ 95,50" (cents only when not whole). -->

## Screens and flows
### A. Inserire i costi (foglio della location)
1. "Aggiungi un'opzione" / "Modifica" apre il foglio esistente (`OptionFormSheet`): Nome, Comune, Link, **Costi**, Pro, Contro, Note. Un solo "Salva"; "Costo indicativo" non c'è più.
2. "Prezzo a persona" (gruppo): Adulti, Bambini, Neonati, facoltativi; hint sotto i vuoti: "Vuoto: come gli adulti" / "Vuoto: gratis".
3. "Altri costi": card per costo, "Aggiungi un costo" (focus sul Nome). Card: Nome · Importo · "Come si paga" (A persona / Una volta sola, nessuno preselezionato) · solo per "A persona": campo "Importo bambini" ("Vuoto: come gli adulti") e "Conta adulti e bambini, non i neonati." · interruttore "Contalo nel totale" (acceso) · "Elimina". Contatore "3 di 30 costi".
4. Fine sezione: totale dal vivo "Totale stimato € 9.600 · per 92 persone [Cambia]" + "Mostra il calcolo".
5. Salva: errori per riga, conflitto (dialog esistente), toast "Location salvata".

### B. "Per quante persone?" (dialog, sopra il foglio senza chiuderlo)
Gruppo di scelta: "La lista invitati (80 adulti, 10 bambini, 2 neonati)", "Chi ha detto sì (…)", "Scrivo io i numeri" (3 interi 0-9999); la fonte predefinita porta "(predefinita)". Nota: "Vale per tutte le location e per Jessica." Sotto: "Cambiato da Jessica" (D3). Salva → toast "Ora le stime usano 92 persone."

### C. Leggere e confrontare
1. Card: riga "Totale stimato" (al posto di "Costo indicativo"), "per 92 persone · [Cambia]", se serve "Con gli extra a scelta: € 13.000", dettaglio "Mostra il calcolo".
2. "Costi a confronto" richiudibile sopra le card (aperta se 2+ location hanno costi): in testa numero, fonte, "Cambia"; righe "Dal più economico", poi "Incompleta", poi "Costi da inserire"; scartate in parte chiusa. Nome = link alla card.
3. "Confronta 2": Prezzo adulti/bambini/neonati, Altri costi, Totale stimato.

### D. Budget (AC10-AC12)
1. **Porta nel Budget** (solo sulla card della location *scelta*, accanto a "Riapri la scelta"). Senza `budget/write` il comando resta visibile e il rifiuto dà "Non puoi modificare il Budget: chiedi a {partner}."
2. Dialog "Porta nel Budget": Categoria (select, predefinita "Location", BR8), Descrizione "Location: {nome}" (in sola lettura), "Previsto € 9.600 · per 92 persone" (senza gli extra a scelta; se ci sono: "Gli extra a scelta (€ 3.400) non sono contati"), nota "Il Budget non cambia da solo: potrai aggiornarlo quando vuoi." Se esiste la voce di un'altra location: "Hai già «Location: Villa Y» nel Budget: annullala dal Budget se non serve più." Pulsanti "Porta nel Budget" / "Annulla". Se incompleta: avviso "Incompleta: manca il prezzo a persona" e il pulsante resta attivo.
3. Dopo la conferma: toast "Portata nel Budget" e il comando diventa link **Vedi nel Budget** (apre la categoria) con testo "È nel Budget: € 9.600 previsti".
4. Due conferme quasi insieme: il secondo vede "È già nel Budget" (dialog si chiude, il comando diventa "Vedi nel Budget").
5. **Stima cambiata** (voce "Previsto"): sulla card e sulla voce nel Budget (`CategoryDetail`, `ItemSheet`), avviso "La stima della location è cambiata: € 10.200 (nel Budget € 9.600)" + "Aggiorna il previsto". Conferma breve: "Il previsto passa da € 9.600 a € 10.200?" → Sì scrive; se la voce è cambiata nel frattempo, dialog di conflitto del Budget. "Concordato" o "Annullata": nessun avviso.
6. **Location non più scelta/eliminata**: sulla voce "La location collegata non è più scelta" / "…è stata eliminata"; nessun "Aggiorna". Voce eliminata: la location mostra di nuovo "Porta nel Budget".

## States
| Screen / component | Loading | Empty | Error | Success | Permission denied |
|---|---|---|---|---|---|
| Sezione Costi | dati già nella pagina | campi vuoti + hint; "Nessun altro costo. Aggiungi affitto sala, open bar…" | per riga e campo + riepilogo `role=alert`; schema vecchio: "Per ora i costi si possono solo leggere." | toast | scrittura rifiutata: "Non puoi modificare le scelte." |
| Totale (card/foglio) | — | "Costi da inserire" + "Aggiungi i costi" | — | totale | testo senza pulsante, rifiuto del database |
| Totale: 0 persone | — | "Nessuna persona nel numero scelto: conta solo ciò che si paga una volta sola." + Cambia | — | — | — |
| Totale: numero non leggibile | — | "Numero non disponibile" (mai "Nessuna persona"), nessun totale | — | — | senza `guests/read`: "Chiedi a {partner} di aprire Invitati" non serve, solo testo |
| Totale incompleta | — | "Incompleta: manca il prezzo a persona" | — | — | — |
| Dialog numero | "Un attimo…" | A mano vuoto: "Quante persone pensi di invitare?"; fascia "over 120": "120 dalla fascia che avevi indicato: correggi" | "Scrivi un numero da 0 a 9999" | toast | rifiuto: "Non puoi cambiare il numero." |
| Costi a confronto | — | sezione assente senza location | — | lista | sola lettura = come ora |
| Porta nel Budget | pulsante "Un attimo…" | nessuna categoria: si creano le predefinite | "Non è stato possibile portarla nel Budget. Riprova."; "Solo la location scelta si porta nel Budget." | toast + "Vedi nel Budget" | "Non puoi modificare il Budget: chiedi a {partner}." |
| Porta: totale > € 1 miliardo | — | pulsante disattivato, motivo sotto (`aria-describedby`): "Il totale supera il limite del Budget (€ 1 miliardo)." | — | — | — |
| Avviso stima cambiata | — | assente se stato Concordato/Annullata, totale vuoto o numero non disponibile | conflitto Budget | toast "Previsto aggiornato a € 10.200" | rifiuto come sopra |
| Voce collegata (non più scelta / eliminata) | — | — | — | testo di stato | — |
| Conflitto foglio | — | — | dialog con "Prezzi a persona" ("Adulti € 95 · Bambini come gli adulti · Neonati gratis") e "Altri costi" ("3 costi: Open bar € 10 a persona (bambini € 5), …") | — | — |

## Components
| Need | Existing (path) | New? |
|---|---|---|
| Importi | `src/components/MoneyInput.tsx`, `formatEuro`, `formatEuroBig` (T3) | no |
| Campo, errore | `Field` in `src/features/decisions/form-bits` | no |
| Foglio, dialog, select | `ui/sheet`, `ui/dialog`, `NativeSelect` | no |
| Tipo | `ui/radio-group` (come `ItemSheet`) | no |
| Interruttore | `ui/switch` se esiste, altrimenti `Checkbox` | verificare in T9 |
| Avvisi | `ui/alert` (come `DecisionDetail`) | no |
| Righe della card | `Row` in `OptionCard.tsx` | no |
| Conflitto | `use-conflict.tsx` (Budget), dialog Scelte | no |
| Viste | — | `EstimateSummary`, `CostBreakdown`, `GuestCountDialog`, `CostCompare`, `CostsSection`, `BudgetLinkControl`, `BudgetLinkDialog`, `EstimateChangedHint` (piano T8-T10) |

## Copy
| Dove | Testo |
|---|---|
| Sezione | "Costi" · "Prezzo a persona" · "Altri costi" |
| Tipo | "Come si paga": "A persona" · "Una volta sola" · "Conta adulti e bambini, non i neonati." |
| Interruttore | "Contalo nel totale" · spento: "Solo se lo vuoi" |
| Aggiungi | "Aggiungi un costo" · "3 di 30 costi" · "Hai raggiunto il massimo di 30 costi" |
| Totale | "Totale stimato € 9.600" · "per 92 persone" · "Con gli extra a scelta: € 13.000" |
| Calcolo | "80 adulti × € 95 = € 7.600" · "Open bar · 80 adulti × € 10 + 10 bambini × € 5 = € 850" · "Affitto sala · una volta sola · € 2.000" · "Fuochi · solo se lo vuoi · € 1.500" |
| Composizione | "80 adulti, 10 bambini, 2 neonati · dalla lista invitati" |
| Fonte (dopo "·") | "dalla lista invitati" · "da chi ha detto sì" · "scritti a mano" (sostituisce "scritti da voi": niente "voi", R1 §7.1) |
| Riassunti nel conflitto | "Adulti € 95 · Bambini come gli adulti · Neonati gratis" · "Nessun prezzo a persona" · "Adulti da inserire" · "Nessun costo" · "3 costi: …" (approvati) |
| Motivi di "Porta nel Budget" disattivato | "Per ora i costi si possono solo leggere." · "Inserisci i costi per portare la stima nel Budget." · "Numero non disponibile: non si può calcolare la stima." · "Il totale supera il limite del Budget (€ 1 miliardo)." (approvati) |
| Vuoti | "Costi da inserire" · "Aggiungi i costi" · "Incompleta: manca il prezzo a persona" · "Numero non disponibile" |
| Confronto | "Costi a confronto" · "Dal più economico" |
| Errori | "Scrivi il nome del costo" · "Scegli come si paga" · "Inserisci un importo in euro, ad esempio 1.500,00." |
| Budget | "Porta nel Budget" · "Vedi nel Budget" · "È già nel Budget" · "Previsto € 9.600 · per 92 persone" |
| Avviso | "La stima della location è cambiata: € 10.200 (nel Budget € 9.600)" · "Aggiorna il previsto" |
| Stati voce | "La location collegata non è più scelta" · "La location collegata è stata eliminata" |
| Storico | "Prezzi a persona" · "Altri costi" ("Jessica ha modificato Altri costi di «Villa X»") |
Vocabolario nuovo per R1 §7.1: Costi, Altri costi, A persona, Una volta sola, Totale stimato, Extra a scelta.

## Accessibility
Fieldset+legend per "Prezzo a persona" e "Come si paga" (radio ≥ 44 px). Ogni costo è un `<li>` con nome "Costo 2: Open bar"; "Elimina Open bar"; dopo l'eliminazione focus alla riga successiva o ad "Aggiungi un costo" + annuncio "Costo eliminato". Errori con `aria-describedby`, primo errore a fuoco. Totale in `aria-live=polite` (dopo blur o 800 ms), focus fermo. Dialog (anche annidato sul foglio): focus trap, al chiudere il focus torna a "Cambia" / "Porta nel Budget". "Porta nel Budget" disattivato resta focalizzabile (`aria-disabled`) con il motivo letto. Avvisi di stima come `role=status`, mai solo colore. "A persona", "Una volta sola", "Solo se lo vuoi", "Incompleta" sempre in testo. Contrasto AA nei 12 temi con i token esistenti. Link "Vedi nel Budget" e nomi in "Costi a confronto" ≥ 44 px di area.

## Responsive behaviour
320-360 px: colonna unica, etichette sopra i valori, `tabular-nums` e `break-words`, nessun importo troncato; importo e tipo su righe separate; "Costi a confronto" a due linee per riga (nome / totale). Dialog e foglio a tutta larghezza con piè fisso; tastiera aperta non copre il campo a fuoco. Da 768 px: card costo su due colonne. "Confronta 2" mantiene lo scorrimento orizzontale.

## Mockup
```
Costi
 Prezzo a persona
 Adulti  [ € 95 ]
 Bambini [      ] Vuoto: come gli adulti
 Neonati [      ] Vuoto: gratis
 Altri costi                    2 di 30 costi
 +-------------------------------+
 | Nome    [Open bar          ]  |
 | Come si paga                  |
 | (*) A persona  ( ) Una volta sola |
 | Importo [€ 10]  Importo bambini [€ 5] |
 | Conta adulti e bambini, non i neonati. |
 | [x] Contalo nel totale  Elimina |
 +-------------------------------+
 [+ Aggiungi un costo]
 Totale stimato € 9.600
 per 92 persone · Cambia
 Mostra il calcolo v

Card scelta
 Villa X   [Scelta]
 Totale stimato € 9.600 · per 92 persone · Cambia
 ! La stima della location è cambiata: € 10.200 (nel Budget € 9.600)
   [Aggiorna il previsto]
 [Vedi nel Budget]  [Riapri la scelta]
```

## Visual acceptance checks
- [ ] Foglio a 320 px: nessuno scorrimento orizzontale con 30 costi; con la tastiera il campo a fuoco resta visibile; totale in fondo alla sezione.
- [ ] Ogni stato della tabella è raggiungibile e leggibile: vuoto, incompleta, 0 persone, numero non disponibile, extra a scelta.
- [ ] Importi nel formato app (`€ 12.345`, `€ 95,50`), mai troncati nemmeno oltre € 1 miliardo; somma righe = totale.
- [ ] Costo a persona con importo bambini vuoto/pieno: riga di calcolo corretta, neonati esclusi.
- [ ] "Per quante persone?" aperto dal foglio non perde i valori; i totali cambiano su tutte le card; "Cambiato da".
- [ ] "Costi a confronto": ordine complete → incomplete → da inserire, scartate chiuse, link alla card.
- [ ] Porta nel Budget: conferma con categoria Location, previsto senza extra, promemoria altra location, totale > € 1 miliardo disattivato con motivo, "È già nel Budget" al secondo tentativo.
- [ ] Stima cambiata: avviso su card e su voce Budget, Aggiorna con conferma e conflitto; nessun avviso se Concordato/Annullata.
- [ ] Location riaperta/scartata/eliminata e voce eliminata: testi di stato, comando corretto.
- [ ] Sola lettura (Scelte e Budget): niente di nascosto, rifiuti con messaggio; schema vecchio: Costi in sola lettura.
- [ ] Conflitto e storico leggibili; axe pulito nei 12 temi; bersagli ≥ 44 px; focus dopo Elimina.
