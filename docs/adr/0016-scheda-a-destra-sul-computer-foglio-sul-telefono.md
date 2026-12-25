# ADR-0016 — Scheda a destra sul computer, foglio sul telefono

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-12-24 | sviluppatore (piano approvato, Gate B, 2026-12-24) | FEAT-2026-031 (`.adf/features/FEAT-2026-031/plan.md`, sezioni Punti critici e Soluzione) | — |

## Context
- Su Invitati e Soldi ogni riga apriva un foglio con un modulo, anche per leggere. Il computer ha spazio: il disegno approvato (FEAT-2026-029) vuole la persona, il tavolo o la categoria scelta a destra, sempre visibile mentre si scorre la lista.
- Il telefono non ha spazio per due colonne. Lì la riga deve aprire il foglio o la pagina di oggi, come prima.
- Il disegno è di lettura. Un modulo sempre modificabile a destra perderebbe le modifiche quando si cambia riga.
- Vincoli: un solo `h1` e nessun `id` doppio a ogni larghezza; nessun errore di idratazione; uno spostamento del contenuto sotto 0,02 di CLS all'apertura; nessuna dipendenza nuova; nessuna modifica ai dati; sola lettura e permessi come oggi.

## Decision
1. **Il tocco decide.** Sul computer (da 1024 px) una riga sceglie la persona, il tavolo o la categoria e la mostra a destra. Sotto 1024 px apre il foglio o la pagina di oggi. `onOpen` legge la larghezza al momento del clic (`isWideNow()`), e la riga riceve solo `current: boolean`: cambiando scelta si ridisegnano due righe.
2. **Il posto lo riserva il CSS, il contenuto arriva solo sul computer.** `SideColumn` è una colonna della griglia visibile da `lg`, con uno `Skeleton` finché `useWide()` è falso (server e idratazione). Il telefono non ha mai il contenuto nel documento, l'HTML è uguale per tutti e la pagina non salta.
3. **Un solo contenuto per funzione.** Il salvataggio della presenza è in `useSetResponse`, usato dalla colonna e dal foglio. I posti dei tavoli sono in `TableSeats`, usati dal foglio e dal pannello. Nella colonna le scritture sono solo la presenza; il resto passa dal modulo, che si apre con "Modifica".
4. **Soldi: una lettura, due pagine.** Il layout del gruppo `budget/(soldi)/` fa la lettura una volta. Sul computer la categoria è la colonna di destra; sul telefono è la pagina della categoria. Le righe non ricaricano il layout, quindi lo scorrimento e il fuoco restano.
5. **Regola per una terza superficie.** Una pagina che vuole una colonna di destra la può avere solo se: lo spazio lo riserva il CSS; il contenuto si monta solo con `useWide()` dopo l'idratazione; il telefono ha la sua pagina o il suo foglio, con la stessa scelta del computer; il clic usa `isWideNow()`; se la finestra si stringe la colonna si smonta e la scelta resta.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Moduli di oggi dentro la colonna, sempre modificabili | Nessuna scheda nuova, nessun modulo di sola lettura | Il disegno approvato è di lettura; cambiando riga si perderebbero le modifiche |
| Disegnare foglio e colonna insieme e nasconderne uno con il CSS | Nessuna attesa dopo l'idratazione | Id e testi doppi, più righe nell'HTML, doppia lettura dei dati; contro la regola "un solo contenuto" |
| Soldi con due pagine che ridisegnano tutto | Nessun layout da gestire | A ogni categoria si perdono fuoco e scorrimento, e lampeggia lo scheletro |

## Consequences
- **Positive.** Un solo `h1` visibile e nessun `id` doppio. HTML del server uguale per tutti. Sul telefono il comportamento è quello di prima. Sul computer la scelta resta visibile mentre si scorre, e il fuoco resta sulla riga.
- **Negative.**
  - Il tocco legge `matchMedia` al momento del clic: un test deve simulare la larghezza, o il clic sceglie la pagina sbagliata.
  - Su un tablet che ruota attraverso 1024 px la colonna si smonta: per non perdere il testo digitato, `use-steady-wide.ts` tiene la larghezza mentre un foglio è aperto.
  - Soldi rilegge i dati con `router.refresh()` a ogni cambio d'indirizzo interno: una lettura in più, ma la modifica dell'altro partner arriva come prima.
  - La colonna è di sola lettura, salvo la presenza. Chi vuole cambiare altro deve aprire il modulo.
- **Più difficile.** Ogni nuova pagina con colonna deve rispettare la regola 5. Cambiare `WIDE` o il nome di `SideColumn` tocca tutte le pagine che lo usano, e i test che simulano la larghezza.

## Compliance
Prove previste dal piano di FEAT-2026-031 (`plan.md`, piano dei test):
- Unit, in `src/components/SideColumn.test.tsx`: colonna assente se lo schermo è stretto, presente se è largo (con `matchMedia` finto).
- Componenti: `src/features/guests/person-column.test.tsx` (scelta iniziale, filtro, elimina e Annulla, presenza che salva, annulla, conflitto ed errore); `tables.test.tsx` e `shell-tables.test.tsx` (`TableSeats` uguale nel foglio e nel pannello); `src/features/budget/components.test.tsx` e `layout.test.tsx` (categoria più alta tenuta, sola lettura, `seedMissing` legato al permesso).

## Nota del 2026-12-25 (FEAT-2026-032, uscita 3)

Dove vale la regola 5, dopo l'uscita 3:
- **Percorso.** Sul computer la colonna di destra mostra l'attività scelta, con **Fatto** e **Riapri**. Dopo "Fatto" la colonna resta su quell'attività (non passa alla successiva), per la stessa regola di Persone.
- **Data e location.** Variante: l'elenco delle due scelte sta a sinistra da 1280 px e le opzioni a destra. La card della location monta il suo contenuto solo sul computer, dopo l'idratazione, con `useSteadyWide`.
- **Opzioni e Guida.** L'indice dei gruppi sta a lato (`SideIndex`), non una colonna di dati. Il telefono non ha l'indice nel documento.
- **Regali non ha colonna.** Nessuna riga apre un dettaglio: Lista e Ricevuti restano due pannelli montati, affiancati da 1024 px, con le linguette solo sotto quella soglia. Una colonna senza nulla da mostrare sarebbe solo spazio vuoto.