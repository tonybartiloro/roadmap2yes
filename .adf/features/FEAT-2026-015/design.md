# FEAT-2026-015 — Operatori dei fornitori e prezzo operatori: design UX/UI (F2, v2)

Brief: `brief.md` (AC1-AC15, D1-D11). Modello: R-10 (`FEAT-2026-012/design.md`, parte 2) e R-11. Italiano, "tu", nomi finti. Un solo componente nuovo: `OperatorsSection` (più il riepilogo in sola lettura `OperatorsSummary`).

## Screens and flows
### 1. Operatori di un fornitore (`other-costs/OtherCostSheet.tsx`, nuova `OperatorsSection`)
1. Nel foglio di ogni costo, **anche nuovo e non salvato** (D14), sotto i campi e sopra "Elimina", con titolo `h3` "Operatori".
2. Aiuto: "Fotografo, DJ e altri che il fornitore porta. Non sono invitati." Nota **in modifica**: "Gli operatori si salvano subito, senza «Salva»." (azioni proprie e versionate). **In creazione** gli operatori restano nel foglio e si salvano col costo al primo "Salva"; nota: "Si salvano insieme al costo." Aggiungi, modifica, elimina lavorano sulla bozza, senza toast né Annulla di ripristino (togli la riga); "Annulla" del foglio le scarta. Errore di salvataggio: il foglio resta aperto con le righe intatte. Dopo il "Salva" il foglio passa alla modifica con le stesse righe.
3. **Vuoto**: "Nessun operatore." + bottone "Aggiungi un operatore".
4. **Aggiungi**: compare una riga con campo "Ruolo" (obbligatorio, max 60, `datalist`/suggerimenti Fotografo, Aiuto fotografo, DJ, Videomaker, scelta anche da tastiera; testo libero; aiuto "Il ruolo, non il nome della persona.") e bottoni "Aggiungi" / "Annulla". Dopo l'aggiunta il focus va sul bottone "Aggiungi un operatore" e un annuncio `role="status"`: "Aggiunto: Fotografo."
5. **Elenco**: una riga per operatore: ruolo in testo + "Modifica" e "Elimina" (≥ 44 px; nomi accessibili "Modifica Fotografo", "Elimina Fotografo"). Modifica: la riga diventa il campo con "Salva" / "Annulla". Elimina: subito, toast "Operatore eliminato." con "Annulla" (ripristino, come il costo); focus sulla riga successiva, o sul bottone "Aggiungi" se era l'ultima.
6. **Limite** (99 vivi per matrimonio): "Aggiungi un operatore" disattivato (`aria-disabled`, resta focalizzabile) con motivo in testo: "Hai già {n} operatori: il massimo è 99. Elimina un operatore per aggiungerne altri."
7. Errori: ruolo vuoto "Scrivi il ruolo."; oltre 60 "Il ruolo può avere al massimo 60 caratteri."; limite lato database "Hai già {n} operatori: il massimo è 99."; conflitto: dialogo dei "Costi stimati" con il ruolo in testo; fornitore eliminato nel frattempo "Questo costo è stato eliminato: gli operatori non si possono cambiare."; generico "Non sono riuscito a salvare. Riprova.".
8. Costo "Solo se lo vuoi": nella sezione "Questi operatori non vengono contati nelle location finché il costo è facoltativo." Costo eliminato: operatori non visibili; col ripristino tornano.

### 2. Riga del costo (`OtherCostRow.tsx`)
Seconda riga di testo: "Porta 2 operatori: Fotografo, Aiuto fotografo"; con 1 "Porta 1 operatore: DJ"; facoltativo: aggiunge " · non contati". Elenco lungo: i primi 3 ruoli e "e altri 4". Va a capo a 320 px. Senza operatori la riga non c'è.

### 3. Scelte, Location (`EstimateSummary`, `OperatorsSummary`)
- Accanto a "Per quante persone?" **in sola lettura**: "· 5 operatori" (solo contati; niente riga con 0). Nessun campo nel `GuestCountDialog` (che non cambia).
- Con `budget/read`, sotto: elenco per fornitore ("Fotografo: Fotografo, Aiuto fotografo · DJ: DJ") e link "Modifica nei Costi stimati". Senza `budget/read`: solo il numero, senza elenco né link.
- Totale: "Totale stimato per 92 persone + 30 solo al party · 5 operatori"; con 0 operatori identico a oggi.

### 4. Parti che restano (location)
- **Prezzo operatori** (`CostsSection.tsx`, dopo il fieldset party): importo singolo, etichetta "Prezzo operatori", nome accessibile "Prezzo operatori, a persona", aiuto "Prezzo agevolato per fotografo, DJ e altri operatori. 0 se non si paga; vuoto se non lo so.". Con operatori contati > 0 e vuoto: hint "Manca il prezzo operatori: senza, il totale è incompleto." Sola lettura: testo.
- **Avviso doppio conteggio** (`Alert role="status"`, uno per foglio): operatori contati > 0 o persone party > 0, e un costo "A quantità". Varianti: "Hai 5 operatori. Se un costo a quantità li conta già, non contarli due volte." / party come oggi / "Hai 30 persone solo al party e 5 operatori. Se un costo a quantità li conta già, non contarli due volte." / singolare "Hai 1 operatore. Se un costo a quantità lo conta già, non contarlo due volte."
- **Dettaglio**: "Operatori · 5 × € 35 = € 175" (con P = 0 "5 × gratis = € 0"). **Stati**: "Incompleta: manca il prezzo operatori", combinata con prezzo a persona e/o party ("mancano il prezzo a persona e il prezzo operatori" ecc.); 0 persone: "Nessuna persona nel numero scelto" e sotto il totale operatori; N = 0: nessuna riga né avviso.
- **Confronto**: "Prezzo operatori € 35" accanto ai prezzi; "Confronta 2": riga "Prezzo operatori" ("—" se vuoto). **Porta nel Budget**: importo e testo con "· 5 operatori"; `EstimateChangedHint` senza testi nuovi.

## States
| Schermata | Caricamento | Vuoto | Errore | Successo | Sola lettura / negato |
|---|---|---|---|---|---|
| Sezione Operatori | "Un attimo…" sul bottone | "Nessun operatore." | messaggi del punto 1.7 | annuncio + toast Annulla (modifica); in creazione bozza, senza toast, salvata col costo | senza `budget/write`: elenco in testo, nessun bottone; senza `budget/read` il foglio non si apre |
| Riga del costo | come oggi | nessuna riga | — | "Porta N operatori…" | come oggi |
| Riepilogo Scelte | come oggi | niente riga con 0 | numero non leggibile: riga assente | "· 5 operatori" | senza `budget/read`: solo il numero |
| Prezzo, totale, confronto | come oggi | N = 0: come oggi | "Numero non disponibile" (BR4) | totale + riga | testo |
| Schema non pronto (`operatorsReady` falso) | sezione, riga, riepilogo, prezzo, righe: nascosti; totali come oggi | | scritture: "Questa funzione non è ancora pronta. Riprova tra qualche minuto." | | |

## Components
| Need | Riuso | Nuovo? |
|---|---|---|
| Foglio, riga, Annulla | `OtherCostSheet`, `OtherCostRow`, toast con Annulla (`other-costs/actions`) | no |
| Campo, errore, bottoni | `Field`, `ui/input`, `ui/button` di `sheet-form.tsx` | no |
| Avviso, prezzo, riga | `CostsSection`, `ui/alert`, `CostBreakdown` | no |
| Elenco operatori nel foglio | — | sì, `OperatorsSection`: stato proprio (azioni immediate, niente "Salva"), non estendibile da `Field` |
| Riepilogo Scelte | `EstimateSummary` | `OperatorsSummary` piccolo: elenco per fornitore e link, dati sotto RLS |

## Accessibility
- Sezione `section` con `aria-labelledby` "Operatori"; elenco `ul`; campo "Ruolo" con etichetta, aiuto ed errore legati (`aria-describedby`); suggerimenti anche da tastiera, testo libero sempre valido.
- Focus (uguale in creazione): dopo "Aggiungi" sul bottone di aggiunta, dopo "Elimina" sulla riga successiva o sul bottone, dopo Annulla del toast sulla riga rimessa; mai perso nel foglio. Esc chiude il campo aperto, poi il foglio.
- Una regione `aria-live="polite"` per aggiunta, modifica, eliminazione, limite; il toast non ripete il testo.
- Stati sempre in testo; bersagli ≥ 44 px; token del tema.

## Responsive
320 px: righe operatore in colonna (ruolo sopra, "Modifica"/"Elimina" sotto, affiancati), campo ruolo a tutta larghezza, "Porta N operatori" e "· 5 operatori" a capo (`break-words`), nessuno scorrimento orizzontale. ≥ 640 px: ruolo e azioni sulla stessa riga.

## Mockup
```
Operatori
Fotografo, DJ e altri che il fornitore porta.
Non sono invitati. Si salvano subito.
- Fotografo          [Modifica] [Elimina]
- Aiuto fotografo    [Modifica] [Elimina]
[ Aggiungi un operatore ]

Scelte: Per quante persone? 92 persone · 5 operatori
  Fotografo: Fotografo, Aiuto fotografo · DJ: DJ
  Modifica nei Costi stimati
```

## Visual acceptance checks
Su 2 temi (chiaro e scuro) a 320 e 1280 px; axe 12 temi è dell'e2e.
- [ ] Foglio di creazione: sezione presente, nota "Si salvano insieme al costo.", righe nella bozza, scartate con "Annulla", salvate col primo "Salva"
- [ ] Modifica: sezione vuota, aggiungi con suggerimenti e testo libero, modifica, elimina + Annulla, errori di ruolo
- [ ] Limite 99: bottone disattivato con motivo; focus dopo aggiungi/elimina
- [ ] Riga del costo "Porta N operatori: …", "e altri", "· non contati" con "Solo se lo vuoi"; fornitore eliminato e ripristinato
- [ ] Sola lettura: elenco in testo senza bottoni; schema vecchio: nulla di operatori
- [ ] Scelte: "· 5 operatori", elenco e link con `budget/read`, solo numero senza; `GuestCountDialog` invariato
- [ ] Location: prezzo operatori, hint con N > 0, avviso nelle 4 varianti, riga operatori e a € 0, tre "Incompleta", 0 persone
- [ ] Confronto e Confronta 2 ("—"); Porta nel Budget; "stima cambiata" cambiando operatori o prezzo, mai senza operatori
- [ ] Invitati, Presenze, Sala identici con operatori
