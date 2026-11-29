# FEAT-2026-007 — Location: altri costi "A quantità": requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "i costi aggiuntivi delle location sono solamente a persona o una volta sola, non ho la possibilità pero' di inserire un prezzo base e una quantità (mi serve ad esempio per gli ospiti che arrivano solo al party, che se metto a persona me li conteggia con gli ospiti invitati per tutto il matrimonio)" — poi "si, fino in produzione" (roadmap R-09) | — | S | draft |

## Goal
Con R-08 un altro costo della location è "A persona" (moltiplicato per tutto il numero per le stime) o "Una volta sola". Manca un costo con prezzo e quantità propri, per esempio 30 ospiti solo al party a € 40. R-09 aggiunge il tipo **"A quantità"**: prezzo unitario × una quantità scritta per quel costo, senza toccare il numero per le stime.

## Scope
- **In:** AC1-AC11, in una sola PR (D12): terzo tipo in "Come si paga"; calcolo, dettaglio, stati; "Costi a confronto" e "Confronta 2"; Budget tramite il totale; conflitto, storico, esportazione; migrazione additiva e compatibilità. Aggiornamento di `scelte.md`, `esportazione.md` e Guida; testi in `design.md`.
- **Out:** quantità presa in automatico dagli invitati solo al party (R-10); costi di fornitori fuori dalla location (R-11); qualsiasi cambio al numero per le stime; importo bambini nel costo a quantità (D4); quantità decimali; tutto ciò che è Out in FEAT-2026-006.

## Users and permissions
Come FEAT-2026-006 (AC15 lì): scrive chi scrive su `decisions`, "Porta nel Budget"/"Aggiorna il previsto" chi scrive anche su `budget`; sola lettura vede tutto e il database rifiuta le scritture; family, planner, `anon`, altri matrimoni nulla. Nessuna regola nuova.

## User stories
- Come partner, voglio inserire un costo della location come prezzo × quantità (per esempio gli ospiti solo al party), così il totale stimato è giusto senza gonfiare il numero di persone del pranzo.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given un costo in "Altri costi" con la scrittura, then "Come si paga" offre "A persona", "Una volta sola" e "A quantità", nessuno preselezionato (D3). Con "A quantità" il costo ha "Prezzo unitario" (euro, stesso campo degli altri importi, obbligatorio, 0 valido) e "Quantità" (intero 0-9999, obbligatorio), nessun "Importo bambini"; "Contalo nel totale" attivo di default; un solo "Salva", max 30 costi, contatore come oggi. |
| AC2 | Given "A quantità", when la quantità è vuota, non intera, negativa o oltre 9999, then errore accanto alla riga (testi in `design.md`) e nulla si salva; when il partner cambia tipo, then si salvano solo i campi del tipo scelto (l'importo bambini o la quantità del tipo precedente non restano nei dati). |
| AC3 | Given un costo a quantità contato, then il suo importo = prezzo unitario × quantità, esatto in centesimi, e il totale stimato = formula di FEAT-2026-006 AC4 + Σ costi a quantità contati. Spento: fuori dal totale, "Solo se lo vuoi" nel dettaglio, contato in "Con gli extra a scelta" (D5). Quantità 0 o prezzo 0 = € 0. |
| AC4 | Given un costo a quantità, when il numero per le stime cambia (fonte o numeri), then il suo importo non cambia (D6). Con 0 persone conta come "Una volta sola": la card mostra il totale se > € 0 e il messaggio di 0 persone dice che contano solo i costi che non dipendono dal numero (testo del designer). "Incompleta: manca il prezzo a persona", "Costi da inserire" e "Numero non disponibile" seguono le regole di oggi: solo costi a quantità e/o una volta sola senza prezzo adulti, con persone > 0 = "Incompleta". |
| AC5 | Given il dettaglio ("Mostra il calcolo", card e foglio), then la riga è "Ospiti solo al party · 30 × € 40 = € 1.200" (U+00A0 dopo €, D7); la somma delle righe resta il totale; il tipo si capisce dal testo, non solo da colore o icona. |
| AC6 | Given "Costi a confronto", then la colonna che oggi somma i costi "una volta sola" include anche i costi a quantità, con la stessa regola sui costi contati, e prende un'etichetta che lo dica (es. "costi fissi", testo del designer); ordinamento e gruppi invariati salvo il nuovo importo. "Confronta 2 → Altri costi" elenca il costo come "Ospiti solo al party · 30 × € 40" (D8). |
| AC7 | Given la location scelta, then "Porta nel Budget" propone un previsto che include i costi a quantità contati; given una voce collegata "Previsto", when cambiano prezzo unitario, quantità, tipo o "Contalo nel totale" di un costo a quantità, then compare "La stima della location è cambiata" come oggi. Nessun altro cambiamento nel Budget (D9). |
| AC8 | Given il dialogo di conflitto di FEAT-2026-006 AC13, then un costo a quantità vi appare leggibile, per esempio "Ospiti solo al party 30 × € 40"; lo storico registra "Altri costi" come oggi, senza importi né quantità. |
| AC9 | Given "Esporta" (JSON), then ogni elemento di `costItems` ha la chiave `quantity` (intero per "A quantità", `null` per gli altri tipi), `kind` ha il nuovo valore per "A quantità" e `amountCents` è il prezzo unitario; `schemaVersion` resta 1 (D10); `esportazione.md` documenta valore e chiave. |
| AC10 | Given la migrazione, then il controllo dei costi accetta il nuovo tipo solo con `quantity` intero 0-9999 e importo bambini `null`; accetta i costi dei tipi di oggi con 6 chiavi o con `quantity` `null`; rifiuta "A quantità" senza `quantity` e una `quantity` non nulla sugli altri tipi; max 30 costi, RLS e permessi invariati (pgTAP; tabella di casi condivisa con la validazione del client). |
| AC11 | Given il codice nuovo sullo schema vecchio, when il partner salva una location con un costo a quantità, then il salvataggio fallisce con l'errore chiaro di oggi sui costi non validi e il foglio conserva quanto scritto; i costi dei tipi di oggi si salvano come prima. Given il codice di oggi sullo schema nuovo, then legge e salva i costi dei tipi di oggi come prima (BR2). |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Prezzo unitario come ogni importo (interi in centesimi 0-1e11); quantità intera 0-9999 come i numeri scritti a mano di R-08. Il totale resta esatto e senza tetto (BR2 di FEAT-2026-006); nel Budget solo se ≤ € 1 miliardo, come oggi. | FEAT-2026-006 BR1, BR2 |
| BR2 | **Nessuna perdita silenziosa di dati.** Il codice di oggi (`costItemsFromJson`) scarta in lettura gli elementi con tipo o chiavi che non conosce, e "Salva" riscrive tutta la lista: un client vecchio (finestra di rilascio, scheda aperta da prima, rollback) cancellerebbe senza dirlo i costi a quantità. Il codice nuovo scrive i costi dei tipi di oggi senza la chiave `quantity` (6 chiavi, leggibili dal codice vecchio), e il piano deve impedire o rendere visibile la cancellazione dei costi a quantità da parte di un client vecchio (meccanismo scelto dall'architetto). | `items.ts`, D11 |
| BR3 | Il numero per le stime, le sue fonti e i conteggi non cambiano. | richiesta, R-09 |

## Non-functional requirements
- **Accessibilità e mobile:** da 320 px senza scorrimento orizzontale (salvo "Confronta 2"); "Prezzo unitario" e "Quantità" con etichette per lettore di schermo, tastiera numerica su telefono; focus come per gli altri costi; bersagli ≥ 44 px; axe pulito nei 12 temi.
- **Sicurezza e costi:** RLS unico livello; solo dati finti; nessuna dipendenza o servizio nuovo.
- **Test:** unit sul calcolo e sulla validazione (limiti 0 e 9999, cambio tipo), pgTAP su AC10, e2e costo a quantità → totale → confronto → Budget → stima cambiata, caso schema vecchio, axe.

## Decisions
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Come inserire prezzo × quantità | terzo tipo "A quantità" negli altri costi della location (proposta accettata dallo sviluppatore). | 2026-11-29 |
| D2 | Autorizzazione | lo sviluppatore autorizza ad arrivare in produzione senza altre domande per questa feature ("si, fino in produzione"). | 2026-11-29 |
| D3 | Etichetta e scelta | "A quantità", terza scelta in "Come si paga", nessuna preselezionata — proposta del coordinatore (autorizzazione D2). | 2026-11-29 |
| D4 | Campi | "Prezzo unitario" (0 valido) e "Quantità" (intero 0-9999, obbligatorio); niente importo bambini — proposta del coordinatore (autorizzazione D2). | 2026-11-29 |
| D5 | Calcolo ed extra | prezzo × quantità in centesimi; "Contalo nel totale" come gli altri — proposta del coordinatore (autorizzazione D2). | 2026-11-29 |
| D6 | Numero per le stime | non conta; con 0 persone come "Una volta sola"; regola di "Incompleta" invariata — proposta del coordinatore (autorizzazione D2). | 2026-11-29 |
| D7 | Riga del calcolo | "Nome · 30 × € 40 = € 1.200" — proposta del coordinatore (autorizzazione D2). | 2026-11-29 |
| D8 | Confronto | colonna "una volta sola" → costi fissi (una volta sola + a quantità), testo al designer; "Confronta 2": "Nome · 30 × € 40" — proposta del coordinatore (autorizzazione D2). | 2026-11-29 |
| D9 | Budget | incluso tramite il totale, nessun altro cambiamento — proposta del coordinatore (autorizzazione D2). | 2026-11-29 |
| D10 | Esportazione | chiave `quantity`, `schemaVersion` 1 — proposta del coordinatore (autorizzazione D2). | 2026-11-29 |
| D11 | Dati e compatibilità | migrazione solo additiva; tipi di oggi validi con o senza la nuova chiave; codice nuovo su schema vecchio fallisce in modo chiaro; nessuna perdita silenziosa (BR2); max 30 invariato; storico "Altri costi" — proposta del coordinatore (autorizzazione D2). | 2026-11-29 |
| D12 | Una o più PR | una, dritta in produzione — proposta del coordinatore (autorizzazione D2). | 2026-11-29 |

## Open questions
Nessuna.
