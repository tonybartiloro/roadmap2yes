# FEAT-2026-010 — F2 designer review (design finale contro piano)

Verdetto: design coerente con la griglia 48 × 30 e con le meccaniche del piano; 3 punti da correggere nel piano o nel brief prima di S4.

| # | Sev. | Evidenza | Proposta |
|---|---|---|---|
| DES-25 | media | Il piano scrive "rettangolare 1,5 × lato": con lato 5 dà 7,5 caselle, ma le posizioni e il check sono interi. | `design.md` fissa interi: `w = ceil(1,5 × s)` (6/8/9/12/15 per lato 4/5/6/8/10). `footprint()` e i test ai confini (4/5/8/9/12/13/20/21) li usano. |
| DES-26 | media | Brief AC28: tavolo degli sposi "ha 0 posti" senza sposi; piano: `seatCount` almeno 2 e posti 1-2 liberi (T1, BR16). Contraddizione. Inoltre non è detto se qualcuno può scegliere a mano il posto 1-2 con "Cambia posto". | Design: almeno 2 posti sempre disegnati ("1 · libero", "2 · libero"), "Nessuno seduto" sul tavolo. Chiunque può scegliere 1-2 a mano; la riserva vale solo per l'assegnazione automatica (parte da 3). Aggiornare AC28 ("0 posti" → "2 posti liberi") o il piano. |
| DES-27 | media | Il piano non nomina l'ingresso "Cambia posto" dalla scheda della persona (AC23) né la sua restrizione per gli sposi (solo il tavolo degli sposi): T10 elenca `GuestSheet` solo per Testimone e limiti. | Aggiungere a T10 (`GuestSheet`) la voce "Cambia posto" che apre `ChangeSeatDialog` (T9) e a T9 il filtro dei tavoli per uno sposo. |
| DES-28 | media | "Mostra nomi dove entra" (AC3) e `localStorage` non compaiono in T8; serve una regola deterministica. | Regola in `design.md`: lato del tavolo >= 96 px calcolato da larghezza mappa / 48 × lato in caselle (nessun `ResizeObserver` per tavolo); interruttore visibile solo se almeno un tavolo la soddisfa. Aggiungere a T8 e a `room.test.tsx`. |
| DES-29 | alta | AC15 chiede contrasto >= 3:1 di tavoli, posti e bordo in 12 temi, ma il piano lo prova solo con axe (che non misura il contrasto non testuale) e `contrast.ts` non controlla `border`. | Disegnare con `border-input` (già >= 3:1 su background/card/muted in `REQUIRED_PAIRS`) e `bg-primary`; mai `border-border`. Aggiungere a T11 un controllo che i token usati dalla Sala siano in `REQUIRED_PAIRS` (test unit in `contrast.test.ts`), e la misura a occhio in F3 su 2 temi. |
| DES-30 | media | Mappa a 320 px: il tavolo minimo è 24,0 px solo se il contenitore è 288 px (padding 16); un padding di pagina maggiore sul telefono lo porta sotto 24 px (2.5.8). | Test e2e a 320 px: bounding box di ogni tavolo >= 24 × 24; il piano lo ha ("bersagli >= 24 px" in e2e mobile): aggiungere "contenitore >= 288 px" e `RoomMap` senza padding extra. |
| DES-31 | bassa | Il piano non dice cosa fa l'avviso D26 dopo "Salva" di una Modifica (nell'Elenco non c'è la mappa) né chi ha il bottone "Sposta" nel banner quando i tavoli sono due. | Toast "Il Tavolo 3 ora tocca il Tavolo 5." + "Sposta" (porta alla Sala con la barra); banner con un "Sposta il Tavolo N" per ciascuno. Da inserire in T8/T9. |
| DES-32 | bassa | Il piano non dice se la stampa include i tavoli "Da posizionare" e il Tavolo degli sposi senza sposi. | Stampa: tutti i tavoli nell'elenco, quelli non posizionati con "non posizionato"; `RoomPrint` (T8). |
| DES-33 | bassa | Nome provvisorio degli sposi richiesto da T1. | "Partner 1" e "Partner 2" come nome, cognome vuoto: il trigger copia solo le parti non null, quindi il nome vero lo sostituisce. |

Copertura piano contro design: Sala desktop/tablet/telefono (T8), Da posizionare (T8 `UnplacedList`), pannello con posti (T9 `SeatList`), Cambia posto (T9, vedi DES-27), barra Sposta (T8 `MoveBar`), testimoni (T10 `WitnessesSwitch`), tavolo degli sposi vuoto (T3 `seatCount`, DES-26), avvisi (T8, DES-31), stampa (T8 `RoomPrint`, DES-32), stati vuoti dell'Elenco (T9: serve il testo "Ti servono altri tavoli?" con il tavolo degli sposi sempre presente), sola lettura (frasi in T9/T10, e2e), 12 temi (T11, DES-29).

Nessuna domanda per lo sviluppatore.

## Risposte dell'architetto (2026-12-08)
- **DES-25 accettata.** `w = ceil(1,5 × s)` in `footprint()` (T3), con test ai confini.
- **DES-26 accettata.** Il tavolo degli sposi ha sempre almeno 2 posti; 1 e 2 sono riservati solo all'assegnazione automatica, che per chi non è sposo parte da 3. A mano chiunque può scegliere 1-2. Il product-owner allinea AC20, AC28 e BR16.
- **DES-27 accettata.** "Cambia posto" va anche in `GuestSheet` (T11); il filtro dei tavoli per uno sposo (solo il tavolo degli sposi) va in `ChangeSeatDialog` (T10).
- **DES-28 accettata.** Regola deterministica, lato ≥ 96 px calcolato dalla larghezza della mappa; interruttore solo se almeno un tavolo la soddisfa; `localStorage`. In T9.
- **DES-29 accettata.** Solo `border-input` e `bg-primary`, mai `border-border`; test dei token in `contrast.test.ts` (T12).
- **DES-30 accettata.** `RoomMap` senza padding proprio; e2e a 320 con contenitore ≥ 288 px e `boundingBox` ≥ 24 px.
- **DES-31 accettata.** Dopo "Salva" di una Modifica che fa toccare due tavoli: toast con "Sposta" che apre la Sala con la barra. Il banner ha un "Sposta il Tavolo N" per ciascun tavolo (T9, T10).
- **DES-32 accettata.** La stampa elenca tutti i tavoli; quelli non posizionati hanno "non posizionato" (T9).
- **DES-33 accettata.** "Partner 1" / "Partner 2" con cognome vuoto (T5).
