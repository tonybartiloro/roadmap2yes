# FEAT-2026-017 — Costi "a persona" anche per chi viene solo al party: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "Manca costo per party di confettata ecc ..quindi van modificate le voci di costo indicando un costo anche per chi viene solo al party" (2026-12-20, roadmap R-17, da fare prima di R-16) | — | M | in discussion (D1-D7 proposte, da confermare) |

## Goal
Oggi un costo "A persona" (altri costi della location, R-08; costi stimati del Budget, R-11) conta solo le persone "a tutto" (D4 di R-10): confettata, open bar e simili per chi viene solo al party si possono mettere solo nel prezzo party unico della location, che non dice per quale voce. Con R-17 ogni costo "A persona" ha un **importo solo al party** facoltativo e il totale stimato conta anche le persone solo al party.

## Scope
- **In:** AC1-AC13; migrazione solo additiva; `scelte.md` (anche: cambiando tipo l'importo si toglie, come l'importo bambini), `budget.md`, `esportazione.md` e Guida; testi e UI in `design.md`.
- **Out:** importo solo al party per i costi "Una volta sola" e "A quantità" (D5); importo diverso per bambini o neonati solo al party (D2); conversione automatica di prezzo party o costi R-09; prezzi per singolo invitato; operatori (R-14 D5); nuovi avvisi a livello di foglio.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner con `decisions/write` | importo solo al party dei costi di una location | — |
| partner con `budget/write` | importo solo al party dei "Costi stimati"; "Porta nel Budget", "Aggiorna il previsto" | — |
| partner con `decisions/read` / `budget/read` | vedere importi, righe e totali | scrivere: il database rifiuta |
| family, planner (futuri), `anon`, altri matrimoni | nulla | — |

## User stories
- Come partner, voglio dire che la confettata costa € 5 anche per chi viene solo al party, così il totale stimato torna.
- Come partner, voglio vedere in ogni riga del calcolo chi è contato, a tutto e solo al party.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given il foglio di una location con `decisions/write` e un costo "A persona", then dopo "Importo bambini" c'è "Importo solo al party" (facoltativo; importi 0-1e11 centesimi, 0 ≠ vuoto; nome accessibile distinto per riga) con l'aiuto "Per chi viene solo al party, adulti e bambini allo stesso importo. Neonati mai." e un suggerimento passivo che segue il numero (D6): vuoto con persone solo al party "Vuoto: i 30 solo al party non contano"; vuoto con 0 o numero non disponibile "Vuoto: chi viene solo al party non conta"; scritto con 0 solo al party "Nessuno viene solo al party: non cambia il totale". Cambiando tipo l'importo si toglie, come l'importo bambini. L'aiuto del tipo "A persona" diventa "Conta chi viene a tutto; per il party scrivi l'importo solo al party." |
| AC2 | Given il foglio di un costo dei "Costi stimati" con `budget/write`, then stesso campo, aiuto, suggerimento e regole di AC1. |
| AC3 | Given un costo "A persona" con importo solo al party P e il numero per le stime, then importo = oggi + (adulti + bambini solo al party) × P; neonati mai; P vuoto = chi viene solo al party non conta (come oggi); P = 0 = contati, gratis; esatto in centesimi, mai salvato. Vale per i costi contati e per gli extra "Solo se lo vuoi". |
| AC4 | Given persone solo al party > 0 e P scritto, then la riga dice chi conta: "Confettata · 92 persone a tutto + 30 solo al party: 80 adulti × € 5 + 12 bambini × € 3 + 30 solo al party × € 5 = € 586"; "30 solo al party" = adulti + bambini solo al party, lo stesso numero in testa e nella parte, neonati mai; P = 0 "30 solo al party × gratis"; 0 a tutto "Confettata · 0 persone a tutto + 30 solo al party: 30 solo al party × € 5 = € 150"; P vuoto: riga di oggi. La somma delle righe è il totale. |
| AC5 | Given Scelte, then totale stimato, "Con gli extra a scelta", "Costi a confronto" (totali e ordine) usano AC3; "Costi fissi" e stati invariati: con persone solo al party e prezzo party adulti vuoto resta "Incompleta: manca il prezzo party" (D4); se almeno un costo "A persona" ha P, l'aiuto del prezzo party dice "Manca il prezzo party. Se è già tutto nei costi, scrivi 0.". L'aiuto del gruppo "Prezzo party a persona" aggiunge, una volta sola, "Gli importi solo al party dei costi si sommano al prezzo party." |
| AC6 | Given "Costi stimati", then righe, subtotali, totale complessivo e "Totale con ciascuna location" usano AC3; un costo "A persona" con 0 persone a tutto ma persone solo al party > 0 e P scritto ha la sua cifra (non "nessuna persona"). |
| AC7 | Given "Confronta 2" e il riepilogo del dialogo di conflitto, then una sola parentesi: "Confettata € 5 a persona (bambini € 3, solo al party € 5)", solo P "(solo al party € 5)", "(solo se lo vuoi)" in coda come oggi; senza P come oggi. Nel dialogo di conflitto il campo si chiama "Importo solo al party". |
| AC8 | Given "Porta nel Budget" (location o costo), then il previsto include la parte solo al party e, per un costo con P, "per 92 persone + 30 solo al party"; "La stima è cambiata" / "La stima della location è cambiata" scatta quando cambia P o, per i costi con P, il numero solo al party. Senza P nessuna stima cambia (BR2). |
| AC9 | Given persone solo al party = 0 o numero non disponibile, then il campo c'è comunque, righe, totali e stati sono quelli di oggi, nessun avviso nuovo; l'app non cambia mai da sola prezzo party né costi. |
| AC10 | Given due partner, then location: dialogo di conflitto della location con l'importo; costi stimati: dialogo di conflitto dei "Costi stimati". Lo storico della scelta registra i costi come oggi, senza importi; i costi stimati nell'`audit_log` come oggi. |
| AC11 | Given "Esporta" (JSON), then un costo della location ha `partyAmountCents` solo se scritto (assente = vuoto, come `quantity`); ogni costo stimato lo ha sempre (o null); `schemaVersion` 1; CSV invariati. |
| AC12 | Given la migrazione, then tutti i costi esistenti restano senza importo: nessun totale, previsto o stima cambia (BR2). Il database rifiuta importo fuori limite o nullo scritto nella location, importo su un costo che non è "A persona", scritture senza permesso o su un altro matrimonio (pgTAP). |
| AC13 | Given versioni diverse, then codice nuovo su schema vecchio: campo nascosto, Budget e totali come oggi. Dopo un ritorno alla versione precedente (D7): la vecchia versione non mostra i costi della location con importo solo al party e non salva quella location (messaggio esistente "costi che questa pagina non conosce"); nei "Costi stimati" l'importo resta a ogni modifica, e cambiando tipo il salvataggio si ferma con l'errore generico. Nessun dato si perde, mai in silenzio. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Neonati mai nei costi "A persona" (R-11 D6), anche solo al party: non compaiono nella riga. Le persone solo al party sono una parte del numero per le stime (uno per matrimonio). | R-10 AC11, R-11 D6, ARC-5 |
| BR2 | Un costo senza importo solo al party si comporta esattamente come oggi: D4 di R-10 resta la regola predefinita; R-17 aggiunge solo la scelta per costo. | sviluppatore 2026-12-20, R-10 BR6 |
| BR3 | Prezzo party della location e importi solo al party dei costi si sommano: il prezzo party è "il resto del party", non si scala da solo. | D4 |
| BR4 | Tante persone al party (fino a 9999 per parte) e importi alti: somma esatta in `bigint`. | R-08 BR1 |
| BR5 | Senza `guests/read` "Numero non disponibile" come oggi. | R-08 |
| BR6 | Repository pubblico: solo dati finti. | `project.md` |

## Non-functional requirements
- **Accessibilità e mobile:** da 320 px senza scorrimento orizzontale (la riga di AC4 va a capo); tutto da tastiera; etichette, aiuti e suggerimenti in testo, collegati al campo; bersagli ≥ 44 px; axe pulito nei 12 temi.
- **Modello:** un solo calcolo condiviso per location e costi stimati; nessuna dipendenza nuova.
- **Test:** prima di cambiare il calcolo, casi fissati da main con persone solo al party e senza importo (BR2, ARC-4); unit su AC3-AC6 (vuoto, 0, neonati, 0 a tutto, extra); pgTAP su AC12-AC13; e2e importo → riga → totale → Confronta 2 → Porta nel Budget → stima cambiata, schema vecchio, axe.

## Decisions
Proposte del product owner dopo la sfida di architetto e designer: **da confermare dallo sviluppatore** al Gate A.
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Dove vale | Proposta: costi "A persona" della location e "Costi stimati" del Budget (stesso calcolo, R-11 D6). | 2026-12-20 |
| D2 | Forma ed etichetta del campo | Proposta: un solo campo "Importo solo al party", adulti e bambini allo stesso importo, neonati mai. | 2026-12-20 |
| D3 | Campo vuoto | Proposta: vuoto = chi viene solo al party non conta (come oggi); 0 = contati, gratis. | 2026-12-20 |
| D4 | Prezzo party della location | Proposta: si sommano; il prezzo party resta richiesto con persone solo al party ("Se è già tutto nei costi, scrivi 0."); la frase sulla somma una volta sola nel gruppo "Prezzo party a persona"; nessun nuovo avviso, nessuna modifica automatica. | 2026-12-20 |
| D5 | "Una volta sola" e "A quantità" | Proposta: fuori, non dipendono dal numero. | 2026-12-20 |
| D6 | Campo e suggerimento | Proposta: campo sempre visibile nei costi "A persona"; suggerimento passivo che segue il numero (AC1), non un avviso. | 2026-12-20 |
| D7 | Ritorno alla versione precedente | Proposta: accettabile che, finché la nuova versione non torna, le location con importi solo al party siano in sola lettura e quei costi nascosti nella vecchia; nessun dato perso. | 2026-12-20 |

## Open questions
Nessuna oltre alla conferma di D1-D7.
