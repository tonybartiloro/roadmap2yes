# FEAT-2026-017 — Costi "a persona" anche per chi viene solo al party: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "Manca costo per party di confettata ecc ..quindi van modificate le voci di costo indicando un costo anche per chi viene solo al party" (2026-12-20, roadmap R-17, prima di R-16); correzione al Gate A, 2026-12-20: "io intendevo che nei costi della location se seleziono "a persona" ci deve essere la possibilità di indicare se il costo va moltiplicato anche per quelli che vengono al party o se conta solo per gli invitati al ristorante" | — | M | approved (Gate A via roadmap R-17, 2026-12-20) |

## Goal
Oggi un costo "A persona" della location (R-08) conta solo le persone "a tutto" (D4 di R-10): la confettata o l'open bar, che valgono anche per chi viene solo al party, si possono mettere solo nel prezzo party unico della location. Con R-17 ogni costo "A persona" della location ha una scelta sì/no: conta solo chi viene a tutto (come oggi) **oppure anche chi viene solo al party, allo stesso importo**.

## Scope
- **In:** AC1-AC12; costi "A persona" degli "Altri costi" di una location; migrazione solo additiva; `scelte.md` (anche: cambiando tipo la scelta si toglie, come l'importo bambini), `budget.md` (stima della location), `esportazione.md` e Guida; testi e UI in `design.md` (da rifare in F2).
- **Out:** costi "A persona" dei "Costi stimati" del Budget (D1, possibile seguito); costi "Una volta sola" e "A quantità" (D4); un importo diverso per chi viene solo al party (correzione del 2026-12-20); conversione automatica di prezzo party o costi R-09; operatori (R-14 D5); nuovi avvisi a livello di foglio.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner con `decisions/write` | accendere o spegnere la scelta su un costo "A persona" della location | — |
| partner con `budget/write` | "Porta nel Budget", "Aggiorna il previsto" come oggi | — |
| partner con `decisions/read` | vedere la scelta, le righe e i totali | scrivere: il database rifiuta |
| family, planner (futuri), `anon`, altri matrimoni | nulla | — |

## User stories
- Come partner, voglio dire che la confettata vale anche per chi viene solo al party, così il totale stimato della location torna.
- Come partner, voglio vedere nella riga del calcolo chi è contato, a tutto e solo al party.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given il foglio di una location con `decisions/write` e un costo "A persona", then sotto "Importo bambini" c'è l'interruttore "Conta anche chi viene solo al party" (D2), **spento** di default e su ogni costo esistente, con aiuto "Stesso importo, anche per i bambini. Neonati mai."; etichetta visibile, nome accessibile distinto per riga, tastiera, 44 px. Cambiando tipo la scelta si toglie, come l'importo bambini. L'aiuto del tipo "A persona" diventa "Conta chi viene a tutto; con l'interruttore anche chi viene solo al party." |
| AC2 | Given un costo "A persona" acceso e il numero per le stime, then importo = oggi + adulti solo al party × importo + bambini solo al party × (importo bambini o, se vuoto, importo); neonati mai; spento = come oggi; esatto in centesimi, mai salvato. Vale anche per gli extra "Solo se lo vuoi". |
| AC3 | Given persone solo al party > 0 e costo acceso, then la riga: "Confettata · 92 persone a tutto + 30 solo al party: 80 adulti × € 5 + 12 bambini × € 3 + 25 adulti party × € 5 + 5 bambini party × € 3 = € 576" ("30 solo al party" conta le persone solo al party, neonati compresi, come "a tutto"; i neonati non hanno mai una parte di prezzo; parti a 0 non mostrate); con 0 a tutto "Confettata · 0 persone a tutto + 30 solo al party: 25 adulti party × € 5 + 5 bambini party × € 3 = € 140"; spento: riga di oggi. La somma delle righe è il totale. |
| AC4 | Given Scelte, then totale stimato, "Con gli extra a scelta", "Costi a confronto" (totali e ordine) usano AC2; "Costi fissi" e stati invariati: con persone solo al party e prezzo party adulti vuoto resta "Incompleta: manca il prezzo party" (D3); se almeno un costo è acceso il suggerimento dice "Manca il prezzo party. Se è già tutto nei costi, scrivi 0."; l'aiuto del gruppo "Prezzo party a persona" aggiunge una volta sola "I costi a persona che contano anche chi viene solo al party si sommano al prezzo party." |
| AC5 | Given "Confronta 2" e il riepilogo del dialogo di conflitto, then una sola parentesi: "Confettata € 5 a persona (bambini € 3, anche solo al party)", senza bambini "(anche solo al party)", "(solo se lo vuoi)" in coda come oggi; spento come oggi. Nel dialogo di conflitto la scelta si legge nella stessa parentesi del riepilogo dei costi (primi 3 costi, poi "…", come oggi). |
| AC6 | Given "Porta nel Budget" della location, then il previsto include la parte solo al party dei costi accesi; "La stima della location è cambiata" scatta quando si accende o spegne la scelta o, con costi accesi, cambia il numero solo al party. In "Costi stimati" il "Totale con ciascuna location" usa la stima nuova; i costi stimati del Budget non cambiano. Nessun costo spento cambia una stima (BR2). |
| AC7 | Given persone solo al party = 0 o numero non disponibile, then l'interruttore c'è comunque, righe, totali e stati sono quelli di oggi, nessun avviso nuovo; l'app non cambia mai da sola prezzo party né costi. |
| AC8 | Given due partner, then dialogo di conflitto della location con la scelta (AC5); lo storico della scelta registra i costi come oggi, senza importi. |
| AC9 | Given "Esporta" (JSON), then un costo della location ha la chiave della scelta solo se acceso (assente = spento, come `quantity`); `schemaVersion` 1; CSV invariati. |
| AC10 | Given la migrazione, then tutti i costi esistenti restano spenti: nessun totale, previsto o stima cambia (BR2). Il database rifiuta la scelta su un costo che non è "A persona", un valore diverso da "acceso" (spento = assente), scritture senza permesso o su un altro matrimonio (pgTAP). |
| AC11 | Given versioni diverse, then codice nuovo su schema vecchio: interruttore nascosto, totali come oggi. Dopo un ritorno alla versione precedente (D6): la vecchia versione non mostra i costi accesi e non salva quella location (messaggio esistente, reso neutro: "costi che questa pagina non conosce"); nessun dato si perde, mai in silenzio. |
| AC12 | Given il foglio, then da 320 px senza scorrimento orizzontale (la riga di AC3 va a capo), stati in testo, axe pulito nei 12 temi. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Chi viene solo al party, se contato, segue le stesse regole di chi viene a tutto: stesso importo, importo bambini vuoto = come gli adulti, neonati mai (R-11 D6). | sviluppatore 2026-12-20 |
| BR2 | Un costo spento si comporta esattamente come oggi: D4 di R-10 resta la regola predefinita; R-17 aggiunge solo la scelta per costo. | sviluppatore 2026-12-20, R-10 BR6 |
| BR3 | Prezzo party della location e costi accesi si sommano: il prezzo party è "il resto del party", non si scala da solo. | D3 |
| BR4 | Tante persone al party (fino a 9999 per parte) e importi alti: somma esatta in `bigint`. | R-08 BR1 |
| BR5 | Senza `guests/read` "Numero non disponibile" come oggi. | R-08 |
| BR6 | Repository pubblico: solo dati finti. | `project.md` |

## Non-functional requirements
- **Modello:** un solo calcolo per la riga (lo stesso dei costi stimati, che passano sempre "spento"); nessuna dipendenza nuova.
- **Test:** prima di cambiare il calcolo, casi fissati da main con persone solo al party e costi spenti (BR2, ARC-4); unit su AC2-AC4 (spento, acceso, importo bambini vuoto, neonati, 0 a tutto, extra); pgTAP su AC10-AC11; e2e interruttore → riga → totale → Confronta 2 → Porta nel Budget → stima cambiata, schema vecchio, axe.

## Decisions
Correzione dello sviluppatore al Gate A (2026-12-20): non un importo a parte, ma una scelta sì/no sul costo "A persona" della location, allo stesso importo. Le risposte sotto, prima proposte, sono state confermate dallo sviluppatore il 2026-12-20 ("Sì, confermo").
| # | Question | Answer | Date |
|---|---|---|---|
| D0 | Importo separato o scelta? | Scelta sì/no, stesso importo (sviluppatore). | 2026-12-20 |
| D1 | Dove vale | **Confermata:** solo costi "A persona" della location; "Costi stimati" del Budget fuori, possibile seguito. | 2026-12-20 |
| D2 | Controllo | **Confermata:** interruttore "Conta anche chi viene solo al party", spento di default. | 2026-12-20 |
| D3 | Prezzo party della location | **Confermata:** si sommano; resta richiesto con persone solo al party ("Se è già tutto nei costi, scrivi 0."); la frase sulla somma una volta sola nel gruppo "Prezzo party a persona"; nessun avviso nuovo, nessuna modifica automatica. | 2026-12-20 |
| D4 | "Una volta sola" e "A quantità" | **Confermata:** fuori, non dipendono dal numero. | 2026-12-20 |
| D5 | Interruttore senza persone solo al party | **Confermata:** sempre visibile nei costi "A persona"; non cambia nulla finché nessuno viene solo al party. | 2026-12-20 |
| D6 | Ritorno alla versione precedente | **Confermata:** accettabile che, finché la nuova versione non torna, le location con costi accesi siano in sola lettura e quei costi nascosti nella vecchia; nessun dato perso. | 2026-12-20 |

## Open questions
Nessuna oltre alla conferma di D1-D6.
