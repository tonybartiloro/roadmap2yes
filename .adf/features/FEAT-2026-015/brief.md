# FEAT-2026-015 — Location: operatori nel totale a prezzo agevolato: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "gli operatori (es: fotografo, dj ecc..) devono poter essere conteggiati nel totale del costo della location ma con un prezzo agevolato che va imputato a mano per tutta la categoria (ma non devono risultare invitati)" (2026-11-29, roadmap R-14); risposte del 2026-12-12: lista con ruoli, inserita dalla riga del fornitore di R-11 | — | M | approved 2026-12-12 (D1-D15 confermate) |

## Goal
Oggi i pasti di fotografo, DJ e altri operatori si scrivono solo come costo "A quantità" (R-09), location per location. Con R-14 ogni fornitore dei "Costi stimati" (R-11) indica **gli operatori che porta**, con il ruolo; ogni location ha un **prezzo operatori**; il totale stimato di ogni location li include, ma gli operatori non sono mai invitati.

## Scope
- **In:** AC1-AC15; migrazione solo additiva; `scelte.md`, `budget.md`, `esportazione.md` e Guida; testi e UI in `design.md`.
- **Out:** nomi delle persone e contatti degli operatori; operatori senza fornitore (D9); prezzo per singolo operatore, per bambini o al party (D5); conversione automatica dei costi R-09; operatori in Invitati, conferme di presenza, Sala.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner con `budget/write` | aggiungere, modificare, eliminare gli operatori di un fornitore | — |
| partner con `decisions/write` | prezzo operatori di una location | — |
| partner con `decisions/read` | numero di operatori contati, righe e totali delle location; elenco per fornitore solo con `budget/read` | scrivere: il database rifiuta |
| family, planner (futuri), `anon`, altri matrimoni | nulla | — |

## User stories
- Come partner, voglio indicare per ogni fornitore gli operatori che porta (Fotografo, Aiuto fotografo), così il conto dei pasti torna in ogni location.
- Come partner, voglio che gli operatori non gonfino i numeri degli invitati.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given il foglio di una location con la scrittura, then dopo "Prezzo party a persona" c'è "Prezzo operatori" (un importo, facoltativo, a persona), aiuto "Prezzo agevolato per fotografo, DJ e altri operatori. 0 se non si paga; vuoto se non lo so."; regole e "Salva" come gli altri prezzi (0 ≠ vuoto). |
| AC2 | Given il foglio di un costo dei "Costi stimati" con `budget/write`, then la sezione "Operatori" elenca gli operatori di quel fornitore: aggiungi, modifica, elimina con "Annulla"; ogni operatore ha solo il ruolo (testo libero obbligatorio, max 60, suggerimenti Fotografo, Aiuto fotografo, DJ, Videomaker; nessun nome di persona, D10). Vale per ogni tipo di costo; la sezione c'è subito anche su un costo nuovo e gli operatori scritti lì si salvano insieme al costo al primo "Salva" (D14). Con 99 o più operatori nel limite (D11) «Aggiungi» è disattivato con il motivo «Hai già {n} operatori: il massimo è 99.» |
| AC3 | Given un costo con operatori, then la sua riga mostra "Porta 2 operatori: Fotografo, Aiuto fotografo"; se il costo è "Solo se lo vuoi" aggiunge "· non contati" in testo (D8). |
| AC4 | Given gli operatori, then contano quelli di fornitori vivi e contati. Fornitore eliminato: i suoi operatori non contano e non compaiono da nessuna parte; "Annulla" o ripristino del costo li riporta (D7). Nessun operatore viene riscritto o eliminato a cascata. |
| AC5 | Given Scelte → Location, then accanto a "Per quante persone?" c'è in sola lettura "· 5 operatori" (contati) con, se `budget/read`, l'elenco per fornitore ("Fotografo: Fotografo, Aiuto fotografo · DJ: DJ") e il link ai "Costi stimati"; senza operatori contati la riga non c'è (D3). Dove compare il numero si legge "· 5 operatori". |
| AC6 | Given N operatori contati > 0 e prezzo P, then totale stimato = totale di oggi + N × P, esatto in centesimi, mai salvato; riga "Operatori · 5 × € 35 = € 175" (anche € 0 con P = 0); la somma delle righe è il totale. |
| AC7 | Given N > 0 e prezzo vuoto, then la riga non conta e il totale è "Incompleta: manca il prezzo operatori" (un solo messaggio con prezzo a persona e/o party mancanti, R-10 AC14). Given N = 0, then il prezzo operatori non aggiunge righe né avvisi sugli operatori; una location in cui è scritto solo il prezzo operatori non è più «da inserire» e chiede il prezzo a persona come oggi. Location con il solo prezzo operatori vuoto: resta da inserire (`empty`), nessun avviso. Con 0 persone nel numero scelto "Nessuna persona nel numero scelto" prevale; col prezzo il totale si mostra come per i costi fissi. |
| AC8 | Given "Costi a confronto", then "Prezzo operatori € 35" accanto ai prezzi; totali e ordinamento seguono AC6-AC7; "Costi fissi" invariati; "Confronta 2" ha la riga "Prezzo operatori" ("—" se vuoto). |
| AC9 | Given "Porta nel Budget", then l'importo include la riga operatori ("· 5 operatori"); "La stima della location è cambiata" scatta quando cambia il prezzo o il numero contato (operatori aggiunti o tolti, fornitore eliminato, ripristinato, reso facoltativo o contato); senza operatori nessuna falsa stima cambiata (BR3). |
| AC10 | Given "Costi stimati", then il totale complessivo e "Totale con ciascuna location" usano la stima con la riga operatori. |
| AC11 | Given operatori, then Invitati, Presenze, Sala, pagina pubblica, CSV degli invitati e costi "A persona" restano identici. |
| AC12 | Given il foglio di una location con operatori contati e almeno un costo "A quantità", then un avviso non bloccante "Hai 5 operatori. Se un costo a quantità li conta già, non contarli due volte." (uno solo col party, R-10 AC17); la Guida spiega il passaggio da R-09. |
| AC13 | Given RLS, then operatori solo con `budget/read`/`write` del proprio matrimonio; il numero contato si legge con `decisions/read` da un conteggio aggregato, uguale per tutti; il database rifiuta operatore senza fornitore, su un costo di un altro matrimonio o eliminato, ruolo fuori limite, un nuovo operatore oltre il limite di D11, anche in concorrenza, scritture senza permesso (pgTAP). |
| AC14 | Given due partner, then due operatori aggiunti insieme restano entrambi; modifica o eliminazione concorrente → dialogo di conflitto dei "Costi stimati"; il prezzo → dialogo della location. Operatori nell'`audit_log`, mai nello storico delle decisioni; lo storico registra "Prezzo operatori" senza importi. |
| AC15 | Given "Esporta" (JSON), then `operators` con tutti, eliminati con `deletedAt` (ruolo, id del costo) e ogni location `operatorPriceCents` (o null); `schemaVersion` 1. Codice nuovo su schema vecchio: operatori e prezzo nascosti, totali come oggi; codice vecchio su schema nuovo: nulla si perde. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Prezzo in centesimi 0-1e11; un solo prezzo per location per tutta la categoria. | sviluppatore 2026-11-29, R-08 BR1 |
| BR2 | Ogni operatore ha esattamente un fornitore; un costo in "Senza categoria" resta valido. | D9, R-11 BR5 |
| BR3 | Senza operatori contati ogni stima, totale, confronto e importo per il Budget è identico a oggi. | R-10 BR6 |
| BR4 | Senza `guests/read` il totale resta "Numero non disponibile" come oggi. | R-08 |

## Non-functional requirements
- **Accessibilità e mobile:** da 320 px senza scorrimento orizzontale; tutto da tastiera; stati in testo, non solo col colore; focus dopo aggiunta ed eliminazione su un elemento prevedibile; bersagli ≥ 44 px; axe pulito nei 12 temi.
- **Modello:** calcolo puro con una riga dedicata; ruoli, non dati personali; nessuna dipendenza nuova; solo dati finti.
- **Test:** unit su conteggio (AC4) e stati; pgTAP su AC13; e2e fornitore → operatori → totale → Budget → fornitore facoltativo ed eliminato → stima cambiata, axe.

## Decisions
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Basta R-09? | No: voce dedicata; i costi R-09 restano (AC12). | 2026-12-12 |
| D2 | Prezzo vuoto con operatori | "Incompleta: manca il prezzo operatori"; 0 = gratis. | 2026-12-12 |
| D3 | Lista con ruoli e dove si vede | Lista con ruoli, una riga per operatore, valida per tutte le location; si modifica solo dal fornitore; in Scelte riepilogo in sola lettura (AC5). | 2026-12-12 |
| D4 | Dove si inseriscono | Dalla riga/foglio del fornitore nei "Costi stimati", area `budget`. | 2026-12-12 |
| D5 | Party | Nessun concetto di party per gli operatori; un prezzo per location. | 2026-12-12 |
| D6 | Due partner insieme | Superata (niente numero condiviso): conflitto per operatore (AC14). | 2026-12-12 |
| D7 | Fornitore eliminato | I suoi operatori non contano e non si vedono; col ripristino tornano. | 2026-12-12 |
| D8 | Fornitore "Solo se lo vuoi" | Operatori "non contati". | 2026-12-12 |
| D9 | Operatori senza fornitore | Non ammessi: sempre legati a un fornitore/servizio. | 2026-12-12 |
| D10 | Ruolo | Testo libero con suggerimenti, nessun nome di persona. | 2026-12-12 |
| D11 | Limite | Al massimo 99 operatori per matrimonio. Nel limite contano gli operatori non eliminati dei costi non eliminati, anche «Solo se lo vuoi». Il database rifiuta solo l'inserimento di un nuovo operatore quando ce ne sono già 99 o più, e in quel caso «Aggiungi» è disattivato con il motivo. Il limite non blocca mai modifica, eliminazione, ripristino («Annulla») di un operatore né ripristino di un costo, anche oltre 99. | 2026-12-12 |
| D12 | Limite e ripristino | Il limite vale solo per l'inserimento; ripristini e «Annulla» non sono mai bloccati dal limite. | 2026-12-12 |
| D13 | Cambiare fornitore a un operatore | Non si può; si elimina e si aggiunge dall'altro fornitore (solo il ruolo è modificabile). | 2026-12-12 |
| D14 | Costo nuovo | La sezione "Operatori" compare subito, anche su un costo non ancora salvato; gli operatori si salvano insieme al costo al primo "Salva". | 2026-12-12 |
| D15 | Costo in una categoria eliminata | I suoi operatori restano modificabili e contano come oggi (il costo è vivo, "Senza categoria"). | 2026-12-12 |

## Open questions
Nessuna: D1-D15 confermate il 2026-12-12.
