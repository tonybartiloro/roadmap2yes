# FEAT-2026-015 — Location: operatori nel totale a prezzo agevolato: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "gli operatori (es: fotografo, dj ecc..) devono poter essere conteggiati nel totale del costo della location ma con un prezzo agevolato che va imputato a mano per tutta la categoria (ma non devono risultare invitati)" (2026-11-29, roadmap R-14) | — | S | draft (D1-D5 proposte) |

## Goal
Oggi i pasti di fotografo, DJ e altri operatori si possono solo scrivere come costo "A quantità" (R-09), location per location, ripetendo a mano quanti sono. Con R-14 ogni location ha un **prezzo operatori** (uno per tutta la categoria) e il matrimonio un **numero di operatori** condiviso: il totale stimato li include, ma gli operatori non sono mai invitati né persone nei conteggi.

## Scope
- **In:** AC1-AC12; migrazione solo additiva; aggiornamento di `scelte.md`, `esportazione.md` e Guida; testi e UI in `design.md`.
- **Out:** prezzi diversi per singolo operatore o per bambini; nomi o elenco degli operatori; numero preso dai fornitori di R-11 (D4, proposta di voce successiva); prezzo operatori diverso al party; conversione automatica dei costi R-09 già scritti; operatori nella Sala, in Invitati, nelle conferme di presenza.

## Users and permissions
Come per i costi della location (area `decisions`).
| Role | Can | Cannot |
|---|---|---|
| partner con `decisions/write` | prezzo operatori di una location, numero di operatori | — |
| partner con `decisions/read` | vedere prezzo, numero, righe e totali | scrivere: il database rifiuta, comandi come in Scelte (R-08 D14) |
| family, planner (futuri), `anon`, altri matrimoni | nulla | — |

## User stories
- Come partner, voglio scrivere una volta quanti operatori ci saranno e per ogni location quanto le paghiamo il loro pasto, così confronto le location su un totale vero.
- Come partner, voglio che gli operatori non gonfino i numeri degli invitati.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given il foglio di una location con la scrittura, then dopo "Prezzo party a persona" c'è "Prezzo operatori" (un solo importo, facoltativo, a persona), con aiuto "Prezzo agevolato per fotografo, DJ e altri operatori. 0 se non si paga; vuoto se non lo so."; importi, errori e "Salva" come gli altri prezzi (0 ≠ vuoto). |
| AC2 | Given "Per quante persone?", then c'è il campo "Operatori" (intero 0-99, vuoto = 0, tastiera numerica, etichetta accessibile completa), valido con qualunque fonte (lista, Sì, numeri scritti) e mai preso dagli invitati; è uno per il matrimonio: cambiarlo lo cambia per tutte le location e nei "Costi stimati" (D3). Dove compare il numero si legge "· 4 operatori" separato dalle persone ("per 92 persone + 30 solo al party · 4 operatori"); con 0 operatori si legge come oggi. |
| AC3 | Given numero di operatori N > 0 e prezzo operatori P, then totale stimato = totale di oggi + N × P, esatto in centesimi, mai salvato; il dettaglio ha la riga "Operatori · 4 × € 35 = € 140" e la somma delle righe è il totale. Con P = 0 la riga c'è con € 0. |
| AC4 | Given N > 0 e prezzo operatori vuoto, then la riga non conta e il totale è "Incompleta: manca il prezzo operatori" (combinato in un solo messaggio con prezzo a persona e/o prezzo party mancanti, come R-10 AC14), ordinato tra le incomplete (D2). Given N = 0, then prezzo vuoto o pieno non cambia nulla: niente riga, niente avviso. |
| AC5 | Given 0 persone nel numero scelto e N > 0, then lo stato resta "Nessuna persona nel numero scelto" (gli operatori non sono persone), anche col prezzo operatori vuoto (prevale sull'incompleta); con il prezzo il totale si mostra come per i costi fissi (`hasTotal`). |
| AC6 | Given "Costi a confronto", then accanto ai prezzi c'è "Prezzo operatori € 35" quando il prezzo esiste; totali, ordinamento e gruppi seguono AC3-AC4; "Costi fissi" resta solo "Una volta sola" e "A quantità". "Confronta 2" ha la riga "Prezzo operatori" ("—" se vuoto). |
| AC7 | Given "Porta nel Budget", then l'importo proposto include la riga operatori e il testo dice "· 4 operatori"; "La stima della location è cambiata" (`EstimateChangedHint`) scatta anche quando cambiano prezzo operatori o numero di operatori; con N = 0 e dopo la migrazione nessuna falsa stima cambiata (BR3). |
| AC8 | Given "Costi stimati" (R-11), then il totale complessivo e "Totale con ciascuna location" usano la stima della location con la riga operatori, senza altri cambi. |
| AC9 | Given N > 0, then Invitati, Presenze, Sala, pagina pubblica, CSV degli invitati e costi "A persona" restano identici: gli operatori non sono mai persone. |
| AC10 | Given il foglio di una location con N > 0 e almeno un costo "A quantità", then un avviso informativo non bloccante: "Hai 4 operatori. Se un costo a quantità li conta già, non contarli due volte." (un solo avviso col party, R-10 AC17); la Guida spiega il passaggio da R-09. Nessun costo cambia da solo. |
| AC11 | Given il partner che salva il foglio mentre l'altro ha cambiato lo stesso prezzo, then il dialogo di conflitto della location mostra "Prezzo operatori" in testo; nessuna sovrascrittura silenziosa. "Operatori" segue il numero per le stime di oggi: vale l'ultimo salvataggio (D6), si invia solo se cambiato e mostra "Cambiato da {nome}". Lo storico delle decisioni registra il campo "Prezzo operatori" senza importi; il numero di operatori resta fuori dallo storico come il numero per le stime (D3 di FEAT-2026-006). |
| AC12 | Given "Esporta" (JSON), then ogni location ha `operatorPriceCents` (o null) e `locationEstimate` ha `operators` (intero o null = 0, come i numeri party); `schemaVersion` resta 1. Given la migrazione, then colonne nuove solo additive con RLS e permessi di oggi (pgTAP: valori fuori limite e scritture senza permesso rifiutati); codice nuovo su schema vecchio: campi nascosti, totali come oggi; codice vecchio su schema nuovo: prezzo e numero non si perdono. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Prezzo operatori in centesimi 0-1e11 come gli altri prezzi; numero 0-99 (D3). | R-08 BR1 |
| BR2 | Un solo prezzo per tutta la categoria per location; nessun importo per bambini o per singolo operatore. | sviluppatore 2026-11-29 |
| BR3 | Con 0 operatori ogni stima, totale, confronto e importo per il Budget è identico a oggi. | R-10 BR6 |
| BR4 | Senza `guests/read` il totale resta "Numero non disponibile" come oggi, anche se il numero di operatori è leggibile. | R-08 |
| BR5 | Location senza prezzi né costi, con il solo prezzo operatori vuoto: resta "da inserire" (stato `empty`), nessun avviso. | ARC |

## Non-functional requirements
- **Accessibilità e mobile:** da 320 px senza scorrimento orizzontale né importi troncati; tutto da tastiera; riga e stato in testo, non solo col colore; bersagli ≥ 44 px; axe pulito nei 12 temi.
- **Modello:** calcolo puro con una riga dedicata; nessuna dipendenza nuova; solo dati finti.
- **Test:** unit su riga e stati (N = 0, P = 0, P vuoto, 0 persone); pgTAP su AC12; e2e prezzo → numero → totale → Budget → stima cambiata, axe.

## Decisions
Proposte dal PO, da confermare dallo sviluppatore.
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Basta R-09 (costo "A quantità")? | No: voce dedicata. Con R-09 il numero va riscritto e allineato in ogni location e il confronto non mostra il prezzo; la richiesta dice "per tutta la categoria". I costi R-09 restano (AC10). | proposta |
| D2 | Prezzo vuoto con operatori > 0 | Riga non contata e "Incompleta: manca il prezzo operatori", come il prezzo party (R-10); 0 = operatori gratis. | proposta |
| D3 | Dove si scrive il numero | Campo "Operatori" in "Per quante persone?", uno per il matrimonio, 0-99, indipendente dalla fonte. | proposta |
| D4 | Numero dai fornitori di R-11 | Out: i "Costi stimati" non hanno un numero di persone; eventuale voce di roadmap successiva. | proposta |
| D5 | Operatori al party | Un solo prezzo, nessun prezzo party per gli operatori. | proposta |
| D6 | Due partner cambiano il numero di operatori | Vale l'ultimo salvataggio, come il numero per le stime oggi (nessun dialogo di conflitto), con "Cambiato da {nome}". | proposta |

## Open questions
D1-D6 da confermare dallo sviluppatore insieme al piano (size S).
