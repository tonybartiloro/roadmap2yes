# Difetti di layout su telefono e computer: brief

| Request | Size | Status |
|---|---|---|
| Analisi dell'app su tutti gli schermi, chiesta dallo sviluppatore il 2026-12-23: "guarda l'app da tutte le viewport… che non sbordi nulla". Correzioni approvate lo stesso giorno ("Sì partiamo") | S | approved |

## Goal
Correggere gli otto difetti trovati su 25 pagine a 10 larghezze (320-1920 px) e sulle pagine vere della coppia, guardate in sola lettura.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Un indirizzo web lungo della location va a capo nella scheda: nessuno scorrimento laterale a 320 e 390 px. |
| AC2 | Con il telefono in orizzontale ogni voce del menu si raggiunge, "Opzioni" compresa. |
| AC3 | Il pulsante tondo "+" sta nell'intestazione di Percorso, Budget e Invitati e non copre nulla. Nella pagina di una categoria resta "Aggiungi voce". |
| AC4 | Aprendo `/invitati?vista=sala` risulta scelta "Sala", a vista e per chi usa un lettore di schermo. |
| AC5 | "Altri costi della coppia" e "Riapri la scelta" non si toccano. |
| AC6 | Dove c'è posto, le colonne Tavolo e Gruppo si allargano invece di andare a capo su cinque righe. |
| AC7 | "€" non si separa dalla cifra nelle barre del Budget e nel riepilogo della Lista nozze. |
| AC8 | Nella Sala, un tavolo troppo piccolo per il nome mostra il suo numero o due lettere; quello degli sposi un cuore. |

## Out
La nuova grafica, che è una feature a parte.
