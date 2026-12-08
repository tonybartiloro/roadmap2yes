# FEAT-2026-010 — Sala: disposizione visuale dei tavoli: UX/UI design

<!-- DRAFT F1: bozza dopo la sfida; la versione finale (F2) risolve le DES-n di reviews/f1-designer.md. Riferimenti ad AC/BR/D: vedi brief. -->

## Screens and flows
### Vedere la sala
1. Invitati > Tavoli: in cima il selettore "Elenco · Sala" (Tabs/radio a segmenti, `?vista=sala`). Elenco predefinito.
2. Sala: riquadro fisso a griglia (30 × 20) con i tavoli; a lato "Da posizionare (N)" (sotto la sala sotto 1024 px).
3. Clic/tocco/Invio su un tavolo: lo seleziona e apre il pannello (da 1024 px affiancato, non modale; sotto, foglio come oggi). Chiusura: il focus torna sul tavolo.

### Spostare (scrittura)
- Trascinare (>= 768 px): il tavolo segue il puntatore, si aggancia, Esc annulla; al rilascio salva e compare il toast "Tavolo 3 spostato" + Annulla (>= 8 s).
- Tastiera: focus sul tavolo, frecce (Maiusc = 5); annuncio "Tavolo 3: colonna 5, riga 2". Un spostamento da tastiera salva dopo una breve pausa (DES-4), non a ogni freccia.
- Pulsanti: "Sposta" nel pannello apre 4 direzioni (>= 44 px) + "Fatto".

### Creare e posizionare
"Crea tavolo" (Sala e Elenco) apre il modulo con Forma/Orientamento; il tavolo nuovo va nella prima casella libera, selezionato con focus. "Da posizionare": "Posiziona" per riga, "Posiziona tutti".

## States
| Screen / component | Loading | Empty | Error | Success | Permission denied |
|---|---|---|---|---|---|
| Sala | scheletro del riquadro (come Elenco) | stesso EmptyState dell'Elenco | ErrorState esistente; spostamento fallito: tavolo torna dov'era + toast errore | toast "Tavolo 3 spostato" + Annulla | sola visione: niente comandi, nessun cursore "grab" |
| Da posizionare | — | sezione assente (nessun "(0)") | toast errore, tavolo resta in lista | "Tavolo 3 posizionato" | comandi assenti, elenco visibile |
| Sala piena | — | — | messaggio "La sala e' piena: il tavolo e' in Da posizionare." | — | — |
| Tavolo eliminato altrove | — | — | "Questo tavolo non c'è più", sparisce | — | — |

## Components
| Need | Existing (path) | New? |
|---|---|---|
| Selettore Elenco/Sala | `src/components/ui/tabs.tsx` o `radio-group.tsx` | no |
| Pannello tavolo | `TableSheet.tsx` (+ sezione Forma/Sposta) | variante affiancata non modale da >= 1024 px: nuova, il `Sheet` e' modale (DES-3) |
| Vuoto/Errore | `EmptyState.tsx`, `ErrorState.tsx` | no |
| Toast con Annulla | `use-guest-actions.ts` (>= 8 s) | no |
| Mappa e tavolo sulla mappa | — | `RoomMap.tsx`, `MapTable.tsx`: nuovi, nessun equivalente |
| Contenuto del tavolo | `TableCard.tsx` (testi `seatsText`, `overText`) | riuso dei testi, non del markup |

## Copy
| Place | Text |
|---|---|
| Selettore | Elenco · Sala |
| Sezione | Da posizionare (3) · Posiziona · Posiziona tutti |
| Menu tavolo | Sposta · Fatto · Su / Giù / Sinistra / Destra |
| Toast | Tavolo 3 spostato · Annulla |
| Annuncio | Tavolo 3: colonna 5, riga 2 |
| Telefono | Per trascinare i tavoli usa un tablet o un computer. |
| Forma | Forma: Rotondo / Rettangolare; Orientamento: Orizzontale / Verticale |
| Stampa | Stampa |
| Descrizione mappa | Sala con 12 tavoli. Frecce per spostare il tavolo scelto. |

## Accessibility
- Ogni tavolo: `button`, nome accessibile "Tavolo 3, 7 di 8 posti" (il nome intero, visibile troncato: 2.5.3 Label in Name, il nome visibile deve essere contenuto).
- Frecce sul tavolo con focus; Esc annulla il trascinamento; regione `aria-live="polite"` per gli annunci (non per ogni passo continuo: DES-4).
- Bersagli >= 44 px sui comandi fuori mappa; sulla mappa un tavolo piccolo (<24 px) viola 2.5.8: dimensione minima del tavolo 44 px o alternativa equivalente (DES-6).
- Focus visibile con anello 2 px + bordo spesso; tavolo scelto con bordo doppio e segno (non solo colore); "Oltre la capienza" con icona e testo.
- Il pannello affiancato non deve coprire il tavolo col focus (2.4.11).
- Dark mode e 12 temi: solo token (`bg-card`, `border-border`, `ring-ring`), niente colori fissi.

## Responsive behaviour
>= 1024 sala + pannello affiancati; 768-1023 sala a tutta larghezza, pannello come foglio, trascinamento attivo; < 768 sola visione in riquadro scorrevole (DES-5).

## Mockup
```
[ Elenco | *Sala* ]  [Crea tavolo] [Stampa]
+------------------------------+  Da posizionare (2)
|  (T1)     [ T2 ]    (T3)     |  T7 [Posiziona]
|      [T4]      (T5)          |  T8 [Posiziona]
+------------------------------+  [Posiziona tutti]
```

## Visual acceptance checks
- [ ] Sala a 768, 1024, 1440 e 375 px, senza scorrimento orizzontale della pagina
- [ ] Stati: vuota, 1 tavolo, 80 tavoli, tutti "Da posizionare", sala piena, oltre la capienza
- [ ] Trascinamento, Esc, tastiera, pulsanti "Sposta", toast + Annulla
- [ ] 12 temi chiaro/scuro: contrasto bordi >= 3:1, focus visibile
- [ ] Sola lettura senza comandi; stampa A4 orizzontale in bianco e nero
