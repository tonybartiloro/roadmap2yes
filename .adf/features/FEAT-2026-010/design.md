# FEAT-2026-010 — Sala: disposizione visuale dei tavoli: UX/UI design

<!-- DRAFT F1 (secondo giro). La versione F2 risolve le DES/QD di reviews/f1-designer.md. AC/BR/D: vedi brief. -->

## Screens and flows
### Vedere la sala (AC1-AC4, AC15)
1. Invitati > Tavoli: "Vista: Elenco · Sala" (gruppo radio a segmenti, `?vista=sala`), "Crea tavolo", "Stampa", interruttore "Mostra nomi" (solo dove i nomi entrano, DES-14).
2. Sala: riquadro a griglia, intero nella larghezza (nessuno scorrimento 2D), tavoli con forma, posti, "7/8", segno "!" se oltre. Legenda sotto la mappa ("! = oltre la capienza").
3. Prima apertura: il Tavolo degli sposi è in "Da posizionare" e la mappa è vuota: testo sulla mappa "Metti il Tavolo degli sposi per cominciare" + "Posiziona" (mai automatico, D12; DES-18).
4. Tab entra nella sala (roving); frecce spostano il focus tra tavoli; Invio apre il pannello (foglio modale); chiuso, il focus torna sul tavolo.

### Spostare un tavolo (AC5, AC6, AC8)
- Trascinare (>= 768): fantasma che segue il puntatore; su punto occupato etichetta "Occupato" (testo + contorno tratteggiato); rilascio su occupato: torna indietro + "Qui c'è già un altro tavolo". Libero: salva, toast "Tavolo 3 spostato" + Annulla (>= 8 s).
- Tastiera: Spazio prende (annuncio "Tavolo 3 preso: colonna 5, riga 2"), frecce spostano, Spazio/Invio posa, Esc annulla.
- Pulsanti (unico modo sotto 768): pannello > "Sposta" > pannello si chiude, barra sotto la mappa: 4 frecce >= 44 px + "Fatto". La barra è `position: sticky` in fondo alla viewport ma sopra il fondo della mappa, non copre il tavolo (DES-20).

### Posti (AC20-AC26)
- Mappa: i posti sono segni attorno al tavolo (non interattivi, `aria-hidden`; pieno = occupato, vuoto = libero con contorno), il bersaglio è il tavolo. Nomi ai posti solo con "Mostra nomi" e solo dove entrano (DES-14).
- Pannello: sezione "Posti" come lista ordinata: "1 · Mario Rossi [Cambia posto] [Rimuovi dal tavolo]", "4 · libero [Aggiungi]". Sotto: "Senza posto (2)" con avviso "Oltre la capienza" e "Cambia posto" per ognuno (DES-17). Opzionale a >= 640: disegno del tavolo con i posti come bersagli >= 44 px, trascinabili tra loro (DES-15).
- "Cambia posto" (Drawer/Dialog): 1) Tavolo (select), 2) Posto: gruppo radio "Posto 3 · libero", "Posto 4 · occupato da Anna: vi scambiate"; "Conferma". Esito: toast "Mario Rossi al posto 4" o, se scambio, "Mario Rossi al posto 4, Anna Bianchi al posto 2" + Annulla (>= 8 s); stessa frase nell'annuncio.
- Trascinare una persona (>= 768): nel pannello da una riga all'altra con maniglia (>= 44 px); sulla mappa solo se il posto >= 24 px (DES-15). Bersaglio: etichetta "Scambia con Anna" / "Libero".

### Sposi e testimoni (AC16-AC19)
- Tavolo degli sposi: primo nell'Elenco, segno "Sposi"; pannello senza "Elimina" ma con la riga "Il tavolo degli sposi non si elimina." e senza campo Capienza ("Un posto per ogni persona seduta."). Righe degli sposi: segno "Sposi", solo "Cambia posto" (nello stesso tavolo), niente "Rimuovi".
- "Fai sedere i testimoni qui": interruttore (`ui/switch.tsx`) con descrizione "3 testimoni"; con 0: "Nessun testimone: segnalo dalla scheda di una persona." Se alcuni siedono altrove: dialogo "Sposta / Lascia dove sono". Spegnere: toast "I testimoni sono senza tavolo" + Annulla.
- Scheda persona: casella "Testimone" (assente per gli sposi); filtro "Testimoni" in FiltersSheet.

### Creare / modificare (AC9, AC25)
Modulo: Nome, Capienza, "Forma" (radio: Rotondo, Rettangolare orizzontale, Rettangolare verticale). Riducendo la capienza con persone sui posti tolti: avviso sopra "Salva" ("Mario Rossi e Anna Bianchi perdono il posto"), non bloccante; dopo il salvataggio sono "Senza posto". Se il tavolo non entra più: va in "Da posizionare" con messaggio (DES-19).

## States
| Screen / component | Loading | Empty | Error | Success | Permission denied |
|---|---|---|---|---|---|
| Sala | scheletro del riquadro | mappa con invito a posizionare gli sposi | ErrorState; spostamento fallito: torna dov'era + toast errore | "Tavolo 3 spostato" + Annulla | sola visione, niente maniglie né barra |
| Da posizionare | — | assente con 0 | tavolo resta in lista + messaggio ("2 non entrano") | "Tavolo 3 posizionato" | solo elenco |
| Posti nel pannello | come il pannello | "Nessuno qui: aggiungi persone" + posti liberi | "Il posto 3 è appena stato occupato" + vista aggiornata | "Mario Rossi al posto 4" + Annulla | righe senza comandi |
| Tavoli sovrapposti (due partner) | — | — | banner sopra la mappa "Tavoli sovrapposti: spostane uno", i due con contorno doppio + segno | — | banner senza comandi |
| Tavolo degli sposi | — | — | — | — | nessuno "Elimina" per nessuno |

## Components
| Need | Existing (path) | New? |
|---|---|---|
| Vista Elenco/Sala | `ui/radio-group.tsx` (stile a segmenti) | no |
| Pannello, foglio modale | `TableSheet.tsx`, `PanelContent` | estensione (Posti, Forma, Sposta, sposi) |
| Barra "Sposta" | `ui/button.tsx` | `MoveBar.tsx` nuovo, non modale |
| Cambia posto | `ui/drawer.tsx`/`dialog.tsx`, `radio-group`, `select` | no |
| Interruttori (Mostra nomi, testimoni) | `ui/switch.tsx` | no |
| Vuoto/Errore/Banner | `EmptyState.tsx`, `ErrorState.tsx`, `ui/alert.tsx` | no |
| Toast Annulla | `use-guest-actions.ts` | no |
| Mappa, tavolo, posti | — | `RoomMap.tsx`, `MapTable.tsx`, `SeatMarks.tsx` nuovi |

## Copy
| Place | Text |
|---|---|
| Vista | Vista: Elenco · Sala |
| Da posizionare | Da posizionare (3) · Questi tavoli non hanno ancora una posizione. · Posiziona · Posiziona tutti · "2 tavoli non entrano nella sala." |
| Spostamento | Sposta · Fatto · Su/Giù/Sinistra/Destra · Occupato · Qui c'è già un altro tavolo · Tavolo 3 spostato |
| Posti | Posto 3 · libero · occupato da Anna: vi scambiate · Cambia posto · Senza posto (2) · Oltre la capienza · Il posto 3 è appena stato occupato |
| Sposi | Tavolo degli sposi · Sposi · Il tavolo degli sposi non si elimina. · Fai sedere i testimoni qui · Testimone |
| Mappa | Mostra nomi · "! = oltre la capienza" · Per spostare un tavolo aprilo e scegli Sposta. (telefono) |
| Annunci | Tavolo 3: colonna 5, riga 2 · Mario Rossi al posto 4 |
| Capienza | Mario Rossi e Anna Bianchi perdono il posto. |

## Accessibility
- Roving tabindex: un tavolo = un bottone, nome "Tavolo degli zii, 7 di 8 posti" (2.5.3: il testo visibile compatto "7/8" è nel nome; DES-13). I posti sulla mappa non sono focalizzabili: ogni azione sui posti ha l'equivalente nel pannello.
- Una sola regione `aria-live="polite"` per gli annunci di spostamento e scambio; il toast con Annulla non ripete il testo (DES-11 del primo giro).
- Pannello modale: focus trap, Esc, ritorno al tavolo. Barra "Sposta" non modale: il focus resta sul pulsante, `Fatto` e `Esc` lo chiudono, focus al tavolo; scroll-padding per 2.4.11.
- Bersagli: sulla mappa il tavolo >= 24 px a 320 px (DES-13); fuori mappa >= 44 px (frecce, maniglie, righe posto).
- Stati senza colore: tavolo preso (contorno spesso + segno), occupato (testo "Occupato" + tratteggio), focus (anello 2 px + offset), oltre la capienza (icona + testo), sposi (segno "Sposi").
- Solo token del tema; contrasto >= 3:1 per bordo sala, tavolo e posti, anche in scuro.

## Responsive behaviour
- 320-767: sala a tutta larghezza (cella ~6-7 px), nessun trascinamento, nomi solo nel pannello, legenda, barra "Sposta" in basso. 768-1279: trascinamento, "Mostra nomi" se entrano; "Da posizionare" sotto. >= 1280: "Da posizionare" accanto (AC4). Orizzontale consigliato sul telefono, senza imporlo.
- Griglia: proporzione 8:5; proposta 48 × 30 caselle (da fissare al Gate B con l'architetto). Vincolo: lato minimo del tavolo >= 24 px a 320 px, cioè >= 4 caselle (cella >= 6 px); gradini (lato in caselle, rotondo): <= 4 posti 4; <= 8 posti 5; <= 12 posti 6; <= 20 posti 8; > 20 posti 10; rettangolare: lunghezza = 1,5 x lato.

## Mockup
```
Vista: [Elenco |*Sala*]  [Crea tavolo] [Stampa]  Mostra nomi (o)
+--------------------------------------------+
|  (o)7/8   [ T2 5/6 ]   (o)!10/8            |
|        [Sposi 2/2]            (o)3/6       |
+--------------------------------------------+
! = oltre la capienza
Da posizionare (2): T7 [Posiziona]  T8 [Posiziona]
(barra Sposta)  [<][^][v][>]  [Fatto]
```

## Visual acceptance checks
- [ ] 320, 375, 768, 1024, 1440: nessuno scorrimento orizzontale, tavoli >= 24 px a 320, 40 tavoli leggibili
- [ ] Stati: prima apertura (sposi da posizionare), 1/40/80 tavoli, sala piena, oltre la capienza, Senza posto, sovrapposti
- [ ] Trascinamento libero/occupato/Esc; tastiera (Spazio, frecce, Esc); barra Sposta sul telefono con focus non coperto
- [ ] Posti: mappa, pannello, Cambia posto (libero/scambio), Annulla, testimoni
- [ ] 12 temi chiaro/scuro, contrasto e axe; sola lettura; stampa A4 orizzontale in bianco e nero con nomi ai posti
