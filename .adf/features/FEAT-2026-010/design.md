# FEAT-2026-010 — Sala: disposizione visuale dei tavoli: UX/UI design

Stato: **final** (F2, 2026-12-08). Requisiti: AC1-AC28, BR1-BR16, D1-D26 nel brief; meccanica e griglia nel piano. Qui testi, stati e misure.

## Misure della sala (P2: 48 × 30 caselle, nel check del database)
- Mappa con `aspect-ratio: 8 / 5`, larghezza intera del contenitore, posizioni in %. Cella = larghezza / 48: 320 px (contenitore 288 px, padding 16) → 6,0 px; 768 → ~14,7 px; 1280 → ~22 px.
- Il tavolo occupa un riquadro (sedie comprese) di `w × h` caselle, **interi**:

| Posti (capienza, o posti di AC20) | Lato `s` | Rotondo | Rettangolare orizzontale (`rect`) | Verticale (`rect_v`) |
|---|---|---|---|---|
| 1-4 | 4 | 4 × 4 | 6 × 4 | 4 × 6 |
| 5-8 | 5 | 5 × 5 | 8 × 5 | 5 × 8 |
| 9-12 | 6 | 6 × 6 | 9 × 6 | 6 × 9 |
| 13-20 | 8 | 8 × 8 | 12 × 8 | 8 × 12 |
| 21+ | 10 | 10 × 10 | 15 × 10 | 10 × 15 |

  (`w = ceil(1,5 × s)`: il piano scrive 1,5 × lato, qui i numeri interi, DES-25.) 40 rotondi da 10 posti (6 × 6) entrano in 8 × 5: BR2. Il tavolo degli sposi disegna sempre almeno 2 posti (4 × 4 o 6 × 4); i posti 1 e 2 sono tenuti liberi per gli sposi (P6): l'assegnazione automatica di chi non è sposo parte dal 3, a mano chiunque può sceglierli.
- **Bersaglio (2.5.8, AC15):** il riquadro del tavolo è il bersaglio: a 320 px il minimo (lato 4) misura 24,0 px, quindi il padding della pagina sul telefono non supera 16 px. Tavoli adiacenti sono permessi: il disegno lascia 1 px dentro il riquadro per separarli.
- **Nomi sulla mappa (AC3, D25):** un tavolo mostra i nomi ai posti solo se il suo lato è >= 96 px (circa lato 6 a >= 16 px/cella, quindi >= 800 px di mappa); testo 11 px "Mario R.", troncato a 9 caratteri; fuori dal riquadro del tavolo mai. L'interruttore "Mostra nomi" compare se almeno un tavolo può mostrarli; la scelta sta in `localStorage`.
- **Colori (AC15):** bordo di sala e contorno del tavolo con `border-input` (il token `input` è verificato >= 3:1 su background, card e muted in `contrast.ts`; `border` non lo è), posto occupato `bg-primary`, libero solo contorno `input`. Mai `border-border` per ciò che deve contrastare. Il tavolo si distingue dallo sfondo con `bg-card`.

## Screens and flows
### Vedere la sala (AC1-AC4, AC13, AC15)
1. Invitati > Tavoli: riga con "Vista: Elenco · Sala" (radio a segmenti, `?vista=sala`), "Crea tavolo", "Stampa" (solo Sala), "Mostra nomi" (solo se serve, solo >= 768). Sotto la mappa legenda: "! Oltre la capienza · ○ Posto libero" (+ "⇄ Tocca un altro tavolo (contorno tratteggiato)" solo quando succede).
2. Mappa: tavoli con forma, posti attorno (non interattivi), nome troncato dove entra, "7/8" (compatto a < 96 px; sopra "7 / 8 posti"), "!" se oltre. Tavolo degli sposi con segno "Sposi" (icona cuore + testo dove entra, sempre nel nome accessibile).
3. Roving: Tab entra nella sala, frecce spostano il focus, Invio apre il pannello; chiuso, il focus torna al tavolo.
4. **Da posizionare (N):** sotto la sala, da 1280 px accanto; ogni riga nome + "Posiziona"; "Posiziona tutti"; esito "3 tavoli posizionati" o "2 tavoli posizionati, 1 non entra nella sala."
5. **Prima apertura**: se nulla è posizionato, la mappa vuota ha al centro "Metti il Tavolo degli sposi per cominciare" + "Posiziona" (solo scrittura; in sola lettura: "Nessun tavolo è ancora posizionato."). Mai automatico (D12).
6. **Tavoli che si toccano (AC11, D26):** banner `alert` sopra la mappa "Il Tavolo 3 tocca il Tavolo 5: spostane uno." con "Sposta" (apre la barra su quello dei due scelto: due pulsanti "Sposta il Tavolo 3" / "Sposta il Tavolo 5" se sono due); i due con contorno tratteggiato e segno "⇄" (il "!" resta per l'oltre capienza), non solo colore. Anche dopo "Salva" della modifica che li fa crescere: toast "Il Tavolo 3 ora tocca il Tavolo 5." + "Sposta". Niente si muove da solo.

### Spostare un tavolo (AC5, AC6, AC8)
- Trascinare (>= 768, mouse/penna/dito, soglia 4 px): il tavolo segue il puntatore e si aggancia; su punto occupato etichetta "Occupato" (testo + tratteggio) e al rilascio torna dov'era con "Qui c'è già un altro tavolo". Libero: salva; toast "Tavolo 3 spostato" + Annulla (>= 8 s). Esc riporta indietro. **Annulla verso un punto nel frattempo occupato (P10):** rifiutato, il tavolo resta dov'è, messaggio "Non posso rimetterlo lì: c'è già un altro tavolo".
- Tastiera: Spazio prende ("Tavolo 3 preso: colonna 5, riga 2"), frecce 1 casella (Maiusc 5), Spazio/Invio posa, Esc annulla; punto occupato: "Qui c'è già un altro tavolo" e resta preso.
- "Sposta": pannello > "Sposta" > il pannello si chiude, **barra in flusso sotto la mappa**, `sticky` in fondo alla viewport solo quando il tavolo resta visibile sopra; ad ogni passo il tavolo è portato in vista (`scrollIntoView({block:"nearest"})` con margine pari all'altezza della barra): 4 frecce >= 44 × 44 px (Su, Giù, Sinistra, Destra) e "Fatto"; il tavolo mosso ha contorno spesso + etichetta "In spostamento". "Fatto" su punto libero salva una volta + toast Annulla; su occupato "Qui c'è già un altro tavolo", la barra resta; Esc annulla la serie.
- Sotto 768 niente trascinamento; testo sotto la mappa: "Per spostare un tavolo aprilo e scegli Sposta."

### Posti e pannello (AC7, AC20-AC26)
- Pannello (foglio modale, `TableSheet`): titolo, "7 / 8 posti" + "Oltre la capienza" con icona, **"Posti"**: lista ordinata, una riga per posto: `[maniglia 44 px] 1 · Mario Rossi  [Cambia posto] [Rimuovi dal tavolo]`; libero: `4 · libero  [Aggiungi]` (apre Aggiungi persone). Neonato: riga normale con segno "Neonato". Poi **"Senza posto (N)"** (solo se N > 0) con "Oltre la capienza" e "Cambia posto" per persona. Poi Aggiungi persone, Aggiungi un gruppo intero, Sposta, Modifica (Nome, Capienza, Forma), Elimina.
- **Trascinare nel pannello (D25):** maniglia con `aria-hidden`, la riga d'arrivo dice "Libero" o "Scambia con Anna"; esito "Mario Rossi al posto 4, Anna Bianchi al posto 2" + Annulla (>= 8 s) e annuncio uguale. Alternativa sempre: "Cambia posto".
- **"Cambia posto"** (Drawer su telefono, Dialog da 768): 1) "Tavolo" (select; per uno sposo solo il tavolo degli sposi, con la riga "Gli sposi siedono sempre al loro tavolo."), 2) "Posto": radio "Posto 3 · libero" / "Posto 4 · occupato da Anna: vi scambiate" (un posto già della persona è "il suo posto, disattivo con la ragione"), "Conferma". Raggiungibile dal pannello, da "Senza posto" e dalla scheda della persona (voce "Cambia posto", solo se ha un tavolo o ne sceglie uno).
- **Modifica capienza (AC25):** sopra "Salva" avviso `alert` "Mario Rossi, Anna Bianchi e altri 2 perdono il posto." (non blocca); dopo: toast "2 persone sono senza posto."

### Sposi e testimoni (AC16-AC19, AC28)
- **Tavolo degli sposi:** primo nell'Elenco e in cima a "Da posizionare"; segno "Sposi"; nel pannello senza "Elimina" ("Il tavolo degli sposi non si elimina.") e senza campo Capienza ("Un posto per ogni persona."). Modifica: nome e forma.
- **Matrimonio esistente (AC28):** Nessuno sposo: sul tavolo "Nessuno seduto" e nessun avviso né comando sugli sposi. Pannello: "Nessuno qui: aggiungi persone." con i posti 1 e 2 "libero" (decisione DES-26: il tavolo ha sempre almeno 2 posti disegnati).
- **Matrimonio nuovo:** nomi provvisori finché Opzioni è vuota: **"Partner 1"** e **"Partner 2"** (nome, nessun cognome; sostituiti dal nome vero appena scritto); sul pannello righe "1 · Partner 1 [Sposi]", senza "Rimuovi dal tavolo", con "Cambia posto" solo nel tavolo; nella lista il segno "Sposi" e nelle azioni solo ciò che si può fare, con la frase "Gli sposi siedono sempre al loro tavolo." al posto dei comandi mancanti.
- **"Fai sedere i testimoni qui"** (`WitnessesSwitch`, nel pannello del tavolo degli sposi): interruttore con descrizione viva: "3 testimoni" / "Nessun testimone: segnalo dalla scheda di una persona." / "2 testimoni siedono già ad altri tavoli" / "2 testimoni, senza tavolo" (etichetta dell'interruttore: "Fai sedere i testimoni qui"). Accendendo con testimoni altrove: dialogo "Sposta / Lascia dove sono" (come "Aggiungi un gruppo intero"); spegnendo: toast "I testimoni sono senza tavolo." + Annulla (>= 8 s).
- **Azioni di massa (AC17):** elimina, assegna, "Segna presenza" e "Crea link per tutti" saltano gli sposi e lo dicono nell'esito: "5 persone aggiornate, 2 sposi saltati" (singolare "1 sposo saltato"); se tutti sono sposi: "Gli sposi non si possono includere: nessuna modifica."
- Scheda persona: casella "Testimone" (assente per gli sposi: la riga dice "Gli sposi non sono testimoni."); filtro "Testimoni".

### Creare e modificare (AC9)
Modulo di R-03 + "Forma" (radio con icona e testo: Rotondo · Rettangolare orizzontale · Rettangolare verticale). Dalla Sala: primo spazio libero, focus sul tavolo; sala piena: toast "La sala è piena: il tavolo è in Da posizionare." Elenco: la card mostra la forma ("Rotondo").
### Eliminare e ripristinare (AC10)
Conferma e Annulla di R-03. Ripristino con posizione occupata: "Il tavolo è tornato in Da posizionare: il suo posto è occupato."

### Stampa (AC13)
`Stampa` = `window.print()`. A4 orizzontale: pagina 1 la sala (numeri dei posti, nomi dove entrano, contorni neri 2 px, "!" e "Oltre la capienza" in testo, nessuna ombra né colore), dopo l'elenco per tavolo ("Tavolo 3 · 7 / 8 posti", "1 · Mario Rossi", "Senza posto"), anche per i tavoli in "Da posizionare" ("non posizionato"). Barra, vista, pulsanti e Aiuto nascosti (`print:hidden`).

## States
| Screen / component | Loading | Empty | Error | Success | Permission denied |
|---|---|---|---|---|---|
| Sala | scheletro 8:5 | sposi da posizionare (testo sulla mappa) | ErrorState; spostamento fallito: torna dov'era + toast "Non sono riuscito a spostare il tavolo." | "Tavolo 3 spostato" + Annulla | solo visione: niente maniglia, Spazio, "Sposta", "Posiziona", "Mostra nomi" resta (locale) |
| Da posizionare | — | assente con 0 | "N non entrano nella sala" | "Tavolo 3 posizionato" | elenco + frase |
| Pannello, posti | come il pannello | "Nessuno qui: aggiungi persone." + posti liberi | "Il posto 3 è appena stato occupato" e vista aggiornata; "Questo tavolo non c'è più" | "Mario Rossi al posto 4" + Annulla | righe senza comandi e "Puoi guardare, non modificare." |
| Cambia posto | elenco dei tavoli in attesa | nessun posto libero: "Tutti i posti sono occupati: puoi scambiare." | idem | frase come sopra | assente |
| Tavoli che si toccano | — | — | banner con "Sposta" | sparisce da solo | banner senza "Sposta" |
| Tavolo degli sposi | — | "Nessuno seduto" | "Il tavolo degli sposi non si può eliminare." | — | — |
| Barra "Sposta" | — | — | "Qui c'è già un altro tavolo" | "Tavolo 3 spostato" | assente |
| Elenco | come oggi | tavolo degli sposi sempre presente; sotto: "Ti servono altri tavoli? Creali quando vuoi." | come oggi | come oggi | senza "Crea tavolo" |

Messaggi dei codici del database (T1): `seat_taken` "Il posto 3 è appena stato occupato." · `seat_out_of_range` "Quel posto non c'è più: la capienza è cambiata." · `spouse_locked` "Gli sposi non si possono eliminare, spostare o cambiare di tavolo." · `spouses_table_locked` "Il tavolo degli sposi non si può eliminare." · `spouse_presence_locked` "La presenza degli sposi è sempre Sì." · schema vecchio: "Questa funzione non è ancora pronta. Riprova tra qualche minuto."

Testi aggiunti dal codice, accettati in F3 (review design-1): `not_spouses_table` "I testimoni si fanno sedere solo al tavolo degli sposi." · `partial` "Ho rimesso i testimoni ma non l'interruttore. Ricarica la pagina e controlla." e "N tavoli posizionati, gli altri no. Ricarica la pagina e riprova." · `busy` "C'era un altro cambiamento in corso: riprova tra un attimo." (cambiato: "occupato" è già di posti e tavoli) · scheda dello sposo: "Il nome degli sposi si cambia in Opzioni." · "Gli sposi sono sempre adulti." · "Gli sposi non fanno parte di un gruppo." · "Gli sposi non si possono eliminare." · testimoni: "N testimoni siedono al tavolo degli sposi." (1: "1 testimone siede…") · Posiziona: "Il tavolo non entra nella sala." / "I tavoli non entrano nella sala."

## Components
| Need | Existing (path) | New? |
|---|---|---|
| Vista | `ui/radio-group.tsx` a segmenti | no |
| Pannello | `TableSheet.tsx` + `PanelContent` | esteso (T9) |
| Cambia posto | `ui/drawer.tsx`, `dialog.tsx`, `radio-group`, `select` | `ChangeSeatDialog.tsx` |
| Interruttori | `ui/switch.tsx` | `WitnessesSwitch.tsx` |
| Banner, vuoto, errore | `ui/alert.tsx`, `EmptyState.tsx`, `ErrorState.tsx` | no |
| Toast Annulla | `use-guest-actions.ts`, `sonner` | no |
| Mappa e posti | — | `RoomView`, `RoomMap`, `MapTable`, `SeatMarks`, `MoveBar`, `UnplacedList`, `RoomPrint`, `SeatList` (come nel piano) |

## Accessibility
- Un solo tavolo = un bottone con nome "Tavolo degli zii, 7/8 posti" (+ ", Oltre la capienza", ", tocca il Tavolo 5", ", Sposi"): il nome contiene il testo visibile "7/8" (2.5.3; axe boccia "7 di 8"). Aperto in F3: con il nome visibile accanto ("Tavolo 6 3 / 20 posti") axe segnala ancora la differenza (spazi e virgola): il nome deve iniziare con la stringa visibile identica. I posti sulla mappa sono `aria-hidden`: tutto ciò che fanno è nel pannello.
- **Una sola regione `aria-live="polite"`** per spostamenti, scambi e avvisi; i toast con Annulla non ripetono lo stesso testo (`role="status"` di Sonner senza duplicare).
- Tastiera: Tab unico nella sala (roving), frecce tra tavoli, Invio pannello, Spazio prendi/posa, Esc annulla; nel pannello Tab normale; "Cambia posto" è l'equivalente di ogni trascinamento (2.5.7).
- Focus: anello 2 px + offset, mai coperto da barra o toast (2.4.11; `scroll-padding-bottom` = barra + toast); tavolo preso = contorno 3 px + etichetta; occupato = testo + tratteggio; oltre = icona + testo.
- Bersagli: sulla mappa >= 24 px (misure sopra), fuori >= 44 px. Un tavolo che cresce non scende mai sotto il suo minimo.
- Tema: solo token; verificare `border-input`, `bg-primary`, `bg-card` in 12 temi chiaro/scuro (D3: i 3:1 non li prova axe, vedi DES-29).
- Riduzione del movimento: nessuna animazione oltre il trascinamento.

## Responsive behaviour
- **< 768 (320, 360, 390):** sala intera a tutta larghezza, niente trascinamento, nessun "Mostra nomi", legenda e testo "Per spostare un tavolo aprilo e scegli Sposta."; tavoli solo "7/8" e "!", nomi nel pannello; Cambia posto in Drawer; "Da posizionare" sotto.
- **768-1279:** trascinamento; nomi dove il lato >= 96 px; "Da posizionare" sotto.
- **>= 1280:** "Da posizionare" accanto alla sala (la mappa resta >= 700 px); la mappa non supera `max-w-[1120px]` del layout.
- Con 80 tavoli sul telefono la mappa resta una sola superficie: i tavoli piccoli (24 px) sono vicini, perciò le frecce e la barra "Sposta" sono il modo preciso (AC8).

## Mockup
```
Vista: [Elenco |*Sala*]  [Crea tavolo] [Stampa]   Mostra nomi (o)
+-----------------------------------------------------+
| (o)7/8 [ T2 5/6 ]  (o)! 10/8 |  banner: T3 tocca T5 |
|   [Sposi 2/2]       (o)3/6                          |
+-----------------------------------------------------+
Legenda: ! Oltre la capienza  o Posto libero
Da posizionare (2)  T7 [Posiziona]  T8 [Posiziona]  [Posiziona tutti]
[Sposta] [<][^][v][>] [Fatto]           (barra sotto la mappa)
Panel: 1 · Mario Rossi [Cambia posto][Rimuovi]  4 · libero [Aggiungi]
       Senza posto (1): Anna Bianchi [Cambia posto]
```

## Visual acceptance checks
Eseguiti in F3 su 2 temi (uno chiaro, uno scuro) a mano; axe nei 12 temi (chiaro/scuro) su Sala, pannello e Cambia posto è dell'e2e (`?vista=sala`), non a occhio.
- [ ] Griglia 48 × 30: passi interi del riquadro come in tabella, 40 rotondi da 10 posti entrano, nessuna sovrapposizione
- [ ] Sala aperta da URL `?vista=sala` (anche ricaricando e con Indietro); valore non valido = Elenco
- [ ] Contorni con `border-input` (mai `border-border`), posti occupati `bg-primary`, tavolo `bg-card`, >= 3:1 misurato in 2 temi
- [ ] Soglia nomi (lato >= 96 px) e "Mostra nomi" visibile solo dove almeno un tavolo li mostra; assente a < 768
- [ ] Tavolo degli sposi con almeno 2 posti; 1-2 liberi per gli sposi; nomi provvisori "Partner 1" / "Partner 2"
- [ ] Annulla verso punto occupato: messaggio "Non posso rimetterlo lì: c'è già un altro tavolo"; ripristino con punto preso: tavolo in "Da posizionare" + messaggio
- [ ] Azioni di massa: messaggio dei saltati con il numero; "Cambia posto" dalla scheda della persona (Drawer sul telefono, Dialog da 768)
- [ ] 320, 360, 768, 1024, 1280, 1440: sala intera, nessuno scorrimento orizzontale, tavoli >= 24 px a 320, 40 tavoli leggibili
- [ ] Prima apertura (sposi da posizionare), 1, 40, 80 tavoli, sala piena, oltre la capienza, "Senza posto", tavoli che si toccano
- [ ] Trascinamento libero/occupato/Esc; tastiera (Spazio, frecce, Esc); "Sposta" sul telefono con tavolo e focus non coperti
- [ ] Pannello con posti, trascinamento nel pannello, Cambia posto (libero/scambio/sposo), Annulla, testimoni, matrimonio senza sposi
- [ ] "Mostra nomi" visibile solo dove c'è spazio; stampa A4 orizzontale in bianco e nero con elenco
- [ ] 12 temi chiaro/scuro: bordo tavolo e posti >= 3:1 (misurato), focus visibile; sola lettura
