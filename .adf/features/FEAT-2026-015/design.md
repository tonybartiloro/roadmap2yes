# FEAT-2026-015 — Location: operatori nel totale: design UX/UI (F2, finale)

Brief: `brief.md` (AC1-AC12, D1-D5). Qui: dove, stati, testi, accessibilità, controlli. Modello: R-10 (`.adf/features/FEAT-2026-012/design.md`, parte 2). Italiano, "tu". Nomi finti. Nessun componente nuovo.

## Screens and flows
### 1. Prezzo operatori (foglio location, `CostsSection.tsx`)
1. Subito dopo il `fieldset` "Prezzo party a persona" (:184) c'è un campo importo singolo (stesso input monetario dei prezzi), etichetta visibile "Prezzo operatori", nome accessibile "Prezzo operatori, a persona", aiuto "Prezzo agevolato per fotografo, DJ e altri operatori. 0 se non si paga; vuoto se non lo so." (`aria-describedby`).
2. Con operatori > 0 e campo vuoto, `hint` sul campo: "Manca il prezzo operatori: senza, il totale è incompleto." (come party, :195). Con 0 operatori nessun hint.
3. Un solo "Salva" del foglio; 0 ≠ vuoto; errore di importo: messaggio dei prezzi di oggi.
4. Avviso doppio conteggio: lo stesso `Alert role="status"` del party (:276), uno per foglio, mai per riga. Visibile se (persone al party > 0 **o** operatori > 0) e c'è un costo "A quantità". Testi: solo operatori "Hai 4 operatori. Se un costo a quantità li conta già, non contarli due volte."; solo party come oggi; entrambi "Hai 30 persone solo al party e 4 operatori. Se un costo a quantità li conta già, non contarli due volte." (singolare con 1: "Hai 1 operatore. Se un costo a quantità lo conta già, non contarlo due volte.").
5. Sola lettura (`decisions/read`): il prezzo è testo, come gli altri prezzi.

### 2. Numero di operatori ("Per quante persone?", `GuestCountDialog.tsx`)
1. Il campo "Operatori" sta **sotto la scelta della fonte e sotto i campi manuali** (dopo :279, fuori dal blocco `source === "manual"`), sempre visibile con qualunque fonte, perché non dipende dalla fonte. Separato da una riga sottile e un `<label>` "Operatori", `inputmode="numeric"`, 0-99, vuoto = 0, aiuto "Fotografo, DJ e altri: non sono invitati." Nome accessibile "Operatori, non invitati".
2. Errore: "Scrivi un numero da 0 a 99." (`role="alert"` come l'errore esistente, legato con `aria-describedby`). Un solo "Salva" del dialogo.
3. Conferma dopo il salvataggio: aggiunge " · 4 operatori" a "Ora le stime usano 92 persone + 30 solo al party · 4 operatori." (senza punto interno; con 0 operatori come oggi).
4. Lo `span` "Cambiato da {nome}" resta; nel dialogo il numero è ultima-scrittura-vince (piano P3): nessun dialogo di conflitto sul numero (vedi DES-P2).

### 3. Riepilogo, dettaglio, confronto, Budget
- **EstimateSummary**: "Totale stimato per 92 persone + 30 solo al party · 4 operatori"; con 0 operatori identico a oggi. Dettaglio fonte: "per 92 persone · 4 operatori".
- **CostBreakdown**: riga "Operatori · 4 × € 35 = € 140" dopo le righe party e prima dei costi fissi; con P = 0 "Operatori · 4 × gratis = € 0" (come "neonati × gratis"). La somma delle righe è il totale.
- **Stati del totale**: "Incompleta: manca il prezzo operatori"; combinati: "Incompleta: mancano il prezzo a persona e il prezzo operatori", "…il prezzo party e il prezzo operatori", "…il prezzo a persona, il prezzo party e il prezzo operatori" (virgole e "e" finale). "Nessuna persona nel numero scelto" invariato con 0 persone, ma se N × P esiste il totale € 140 si mostra sotto, come per i costi fissi. Con N = 0 nessuna riga e nessun avviso, anche se P è scritto.
- **CostCompare**: accanto ai prezzi "Prezzo adulti € 90 · Prezzo party € 40 · Prezzo operatori € 35" (va a capo a 320 px). "Costi fissi" non cambia.
- **Confronta 2** (`decisions/CompareOptions`): riga "Prezzo operatori", valore "€ 35" o "—".
- **BudgetLinkDialog**: importo proposto con operatori, testo "per 92 persone + 30 solo al party · 4 operatori"; `EstimateChangedHint` come oggi (confronta il totale), nessun testo nuovo.
- **Sala, Invitati, Presenze, pagina pubblica**: nessuna modifica (AC9). Costi stimati (R-11): nessuna modifica visibile.

## States
| Schermata | Caricamento | Vuoto | Errore | Successo | Sola lettura / negato |
|---|---|---|---|---|---|
| Prezzo operatori | come il foglio | vuoto = "non lo so"; hint solo con N > 0 | importo fuori limite: messaggio dei prezzi | "Salvato" | testo, nessun input |
| Operatori (dialogo) | scheletro come oggi | vuoto = 0 | "Scrivi un numero da 0 a 99." / "Non sono riuscito a salvare. Riprova." | "Ora le stime usano … · 4 operatori." | dialogo non si apre; "· 4 operatori" in testo |
| Totale | scheletro | N = 0: come oggi; solo P vuoto: "Costi da inserire" | "Numero non disponibile" (BR4, anche con N leggibile) | totale + riga | come oggi |
| Confronto | come oggi | "—" in Confronta 2 | come oggi | come oggi | come oggi |
| Schema non pronto (`operatorsReady` falso) | campo, riga, "· operatori", avviso e righe di confronto **nascosti**; totali come oggi; nessun testo di errore in lettura | | scritture: "Questa funzione non è ancora pronta. Riprova tra qualche minuto." | | |

## Components
| Need | Riuso | Nuovo? |
|---|---|---|
| Importo, aiuto, hint | input monetario e `Field` di `CostsSection.tsx` (come "Prezzo party") | no |
| Numero intero | campo di `NumberFields` in `GuestCountDialog.tsx` | no |
| Avviso | `ui/alert` già nel foglio | no |
| Riga | `CostBreakdown.tsx` | no |
| Testi | `src/domain/location-costs/text.ts` | no |

## Copy
Vedi flussi. Singolare/plurale: "1 operatore" / "4 operatori". Termine "operatori" sempre minuscolo, "party" resta così.

## Accessibility
- Etichette complete ("Prezzo operatori, a persona"; "Operatori, non invitati"); aiuti e errori legati con `aria-describedby`.
- Riga operatori, "Incompleta: …" e hint sempre in testo, mai solo colore o icona.
- Tastiera: ordine del foglio invariato (prezzo operatori dopo party); nel dialogo "Operatori" dopo i radio e i campi manuali; Esc chiude, focus intrappolato e ritorno al comando.
- Avviso `role="status"` (non assertivo); un solo avviso, non ripetuto dal toast.
- Bersagli ≥ 44 px; contrasto con i token del tema.

## Responsive
Da 320 px: prezzo operatori e "Operatori" a tutta larghezza, in colonna; "Prezzo operatori € 35" nel confronto e "· 4 operatori" vanno a capo (`break-words`), nessuno scorrimento orizzontale né importo troncato. Il dialogo resta drawer/dialogo come oggi.

## Mockup
```
Per quante persone?        [x]
(*) La lista invitati (per 92 persone)
( ) Chi ha detto sì ...
( ) Scrivo io i numeri
-----------------------------
Operatori
[ 4 ]
Fotografo, DJ e altri: non sono invitati.
[Annulla]               [Salva]

Totale stimato per 92 persone · 4 operatori
Operatori · 4 × € 35 = € 140
```

## Visual acceptance checks
Su 2 temi (chiaro e scuro) a 320 e 1280 px; axe 12 temi è dell'e2e.
- [ ] Foglio: "Prezzo operatori" dopo il party, aiuto, 0 ≠ vuoto, hint solo con N > 0
- [ ] Dialogo: "Operatori" visibile con ciascuna fonte, errore 0-99, nome accessibile, conferma con "· 4 operatori"
- [ ] Riepilogo "· 4 operatori" e identico a oggi con 0
- [ ] Riga "Operatori · 4 × € 35 = € 140" e a € 0; somma = totale
- [ ] "Incompleta" singola e le tre combinazioni; N = 0 senza avviso
- [ ] 0 persone con N × P: stato "Nessuna persona…" e totale operatori
- [ ] Confronto con "Prezzo operatori € 35" e Confronta 2 ("—")
- [ ] Porta nel Budget con importo e testo; "stima cambiata" cambiando prezzo o numero, mai con 0 operatori
- [ ] Avviso doppio conteggio: solo operatori, solo party, entrambi, singolare
- [ ] Sola lettura e schema vecchio: nulla di operatori, totali come oggi
- [ ] Invitati, Presenze, Sala identici con N > 0
