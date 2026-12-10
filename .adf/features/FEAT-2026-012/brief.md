# FEAT-2026-012 — Invitati solo al party: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "mi servirà una funzionalità per invitati solo al party" (2026-11-29), poi "Procedi con R-10" (roadmap R-10) | — | L | approved 2026-12-10 |

## Goal
Oggi ogni invitato è invitato a tutto: chi viene solo al party gonfia i numeri del pranzo/cena, i posti a tavola e il prezzo a persona, e la coppia corregge a mano con un costo "A quantità" (R-09). Con questa feature la coppia segna chi viene **solo al party**; l'app li conta a parte in Invitati e Presenze, non li fa sedere in Sala, lo dice all'invitato sulla sua pagina, e ogni location ha un **prezzo party a persona** incluso nel totale stimato.

## Scope
- **In:** un'unica feature e una PR, costruita a passi (D6). Parte 1, AC1-AC10: campo "Viene a" per persona (modulo, Nuovo gruppo, azione di massa, CSV); conteggi e filtro; Presenze e riepilogo alimentare; Sala; pagina pubblica; esportazione JSON del campo; migrazione additiva. Parte 2, AC11-AC18: numero per le stime diviso, prezzo party per location, totale e dettaglio, confronto, Budget, conflitto, storico, esportazione, avviso sui costi R-09, compatibilità. Aggiornamento di `invitati.md`, `conferme-di-presenza.md`, `sala-e-posti.md`, `scelte.md`, `budget.md`, `esportazione.md` e Guida; testi in `design.md`.
- **Out:** inviti, link o pagine pubbliche separate per il party; ora e luogo del party (non esistono nei dati); altri momenti (solo cerimonia, solo pranzo…); quantità di un costo "A quantità" presa in automatico dagli invitati e conversione dei costi R-09 (D5); scelta per singolo costo "A persona" se vale anche al party (D4); prezzo party per data o stagione; operatori (R-14).

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner con scrittura su `guests` | cambiare "Viene a", vedere conteggi e filtri | segnare uno sposo; far sedere una persona solo al party (il database rifiuta) |
| sola lettura su `guests` | vedere campo (come testo), conteggi, filtri | scrivere (il database rifiuta) |
| partner con scrittura su `decisions` | prezzo party di una location, numeri party scritti a mano | — |
| partner con `budget/write` | "Porta nel Budget" / "Aggiorna il previsto" come oggi | — |
| sola lettura su `decisions` o `budget` | vedere prezzi, numeri, totali | scrivere (comandi visibili come oggi, D14 di FEAT-2026-006) |
| invitato con link (funzioni pubbliche) | vedere il segno delle persone del proprio link | vedere altri gruppi o conteggi |
| family, planner, altri matrimoni | nulla | — |

## User stories
- Come partner, voglio segnare chi viene solo al party, così i numeri del pranzo e i posti a tavola sono giusti.
- Come partner, voglio un prezzo party per ogni location, così confronto le location su un totale vero.
- Come invitato solo al party, voglio capire dal mio link a cosa sono invitato.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given il modulo di una persona con la scrittura, then c'è "Viene a" con "Tutto" (predefinito) e "Solo al party", con l'aiuto "Chi viene solo al party non ha posto a tavola."; "Salva e aggiungi un altro" conserva la scelta come tipo e lato; il dialogo di conflitto mostra il campo. La riga in lista ha il segno "Solo al party" in testo accanto al nome (mai solo colore; a 320 px va a capo; ordine nome → segno → risposta). Lo sposo non ha il campo (BR2); in sola lettura il campo è testo. |
| AC2 | Given "Nuovo gruppo", then in cima "Viene a" (Tutto / Solo al party) vale per tutte le righe, con la stessa regola del lato, e ogni riga ha l'interruttore "Solo al party" con etichetta visibile; il gruppo può essere misto; il titolo del gruppo aggiunge "· 3 solo al party" quando > 0. |
| AC3 | Given una selezione, when il partner usa "Assegna… > Viene a", then un foglio come "Assegna a gruppo" offre le due scelte e l'esito prima di confermare ("12 cambiano, 3 hanno già questo valore, 2 sposi saltati"); "Segna" disabilitato con "Nessuno cambia." se nessuno cambia; dopo, "Annulla" per almeno 8 s ripristina valore, tavolo e posto (AC6). Nessuna conferma separata, tranne quella di AC6 fusa nello stesso passo. |
| AC4 | Given la lista, then il riepilogo dice "42 persone, di cui 10 solo al party" quando > 0 (numeri per tipo e per lato restano su tutte le persone vive); "Filtri" ha "Viene a: Tutti / Tutto / Solo al party", combinabile, con chip "Viene a: solo al party" e "12 di 42"; senza risultati "Nessuno viene solo al party." con "Togli il filtro". Eliminati mai contati. |
| AC5 | Given Presenze, then il Sì dice "Sì 30, di cui 8 solo al party" e una riga "Posti a tavola 22" conta solo i Sì "Tutto" (BR4); il dettaglio adulti/bambini/neonati resta su tutti i Sì; con 0 al party la scheda è come oggi. Il riepilogo alimentare conta tutti i Sì, aggiunge "(2 al party)" accanto a una dieta quando > 0 e il segno accanto ai nomi. Scadenza, coda "Invia i link", "Segna presenza" e link invariati. |
| AC6 | Given Sala o un tavolo, then chi è solo al party non compare tra le persone da far sedere ("Aggiungi persone", "Assegna a tavolo", "Fai sedere i testimoni qui") e il filtro "Senza tavolo" non lo mostra, con la riga "2 persone solo al party non hanno tavolo."; "Aggiungi un gruppo intero" con un gruppo tutto al party resta disabilitato con "Sono tutti solo al party.", con un gruppo misto l'esito dice "Aggiunte 3 persone; 2 solo al party non hanno posto.". Given persone sedute (testimoni compresi), when diventano solo al party (AC1 o AC3), then la conferma dice chi lascia il tavolo (al massimo 5 nomi, poi "e altri 12"); dopo, posti liberi; "Annulla" rimette ognuno al suo posto se libero, altrimenti lo dice ("Ho rimesso 3 persone; 1 posto era già occupato.", BR11 di FEAT-2026-010). |
| AC7 | Given la pagina pubblica di un link con almeno una persona solo al party, then la sua scheda dice "Invito: solo al party" e "Ti aspettano al party.", con la riga fissa "Ora e luogo te li dicono gli sposi."; le altre persone del link mostrano "Invito: tutto"; data e luogo in testa restano come oggi anche se tutti sono al party (D3); titolo e introduzione non parlano di pranzo o cerimonia per chi è solo al party (da verificare in F2). Senza persone al party la pagina è identica a oggi. Risposta, preferenze, scadenza e "Vengono tutti" invariati. |
| AC8 | Given "Esporta CSV", then la colonna `invito` (`tutto` / `party`) sta dopo `note` e prima delle colonne delle risposte; l'importazione la legge per nome o come nona colonna posizionale, senza distinzione di maiuscole e spazi attorno; vuota o assente = tutto; un altro valore è un errore della riga ("Riga 5: «invito» deve essere «tutto» o «party»."); il modello la include; andata e ritorno invariati. Una copia senza intestazione di un export con le risposte fallisce in modo visibile sulla nona colonna (ARC-7). |
| AC9 | Given "Esporta" (JSON), then ogni invitato ha `partyOnly` (booleano; gli sposi `false`); `schemaVersion` resta 1. |
| AC10 | Given la migrazione, then tutte le persone esistenti sono "Tutto" e nessun numero cambia finché la coppia non segna qualcuno; il database rifiuta il segno su uno sposo, **un tavolo o un posto per una persona solo al party** (da qualsiasi percorso: modulo, azioni di massa, Annulla, testimoni, codice vecchio) e scritture senza permesso; le azioni di massa saltano le persone al party invece di fallire; le funzioni pubbliche espongono il segno solo per le persone del link (pgTAP). Codice nuovo su schema vecchio: campo, filtro e azione nascosti, il resto funziona; una riga importata con `party` è un errore dell'anteprima ("non disponibile ora"), mai salvata come "tutto". Codice vecchio su schema nuovo: il segno non si perde (BR8). |
| AC11 | Given il numero per le stime, then ogni fonte ha due parti, "Tutto" e "Solo al party", con adulti, bambini, neonati: "La lista invitati" e "Chi ha detto sì" dividono le persone vive secondo il segno; "Scrivo io i numeri" ha due gruppi di campi con legenda "Tutto" e "Solo al party", tre numeri interi 0-9999 ciascuno (i tre di oggi sono "Tutto"; party vuoti = 0, aiuto "Lascia vuoto se non ci sono."), etichette accessibili complete ("Adulti, solo al party"), tastiera numerica. Ovunque compare il numero, e nelle opzioni delle fonti, si legge "per 92 persone + 30 solo al party"; con 0 al party si legge come oggi. Fascia e predefinita come D1-D2 di FEAT-2026-006, con 0 al party. |
| AC12 | Given il foglio di una location con la scrittura, then subito dopo "Prezzo a persona" c'è "Prezzo party a persona" con Adulti, Bambini, Neonati facoltativi, stesse regole (Bambini vuoto = come gli adulti, Neonati vuoto = gratis, 0 ≠ vuoto, importi BR1 di FEAT-2026-006), nomi accessibili distinti ("Prezzo party, adulti") e aiuto "0 se il party non costa; vuoto se non lo so."; con persone al party > 0 e adulti vuoto il campo mostra l'avviso. L'aiuto del tipo "A persona" dice "Conta solo chi viene a tutto." (D4). Un solo "Salva". |
| AC13 | Given prezzi e numero, then totale stimato = prezzo a persona e costi "A persona" contati calcolati sulle sole persone "Tutto" (D4) + party adulti × prezzo party adulti + party bambini × (prezzo party bambini o adulti) + party neonati × (prezzo party neonati o 0) + costi "Una volta sola" e "A quantità" contati come oggi; esatto in centesimi, mai salvato. Il dettaglio dice quante persone conta ogni riga a persona ("Open bar · 92 persone a tutto: …") e ha le righe party ("Party · 30 adulti × € 40 = € 1.200"; bambini e neonati solo se > 0); la somma delle righe è il totale. |
| AC14 | Given gli stati del totale, then "Incompleta: manca il prezzo a persona" vale con persone "Tutto" > 0 senza prezzo adulti, "Incompleta: manca il prezzo party" con persone al party > 0 senza prezzo party adulti, e con entrambe un solo messaggio "Incompleta: mancano il prezzo a persona e il prezzo party"; "Nessuna persona nel numero scelto" solo se entrambe le parti sono 0; "Costi da inserire" e "Numero non disponibile" come oggi. |
| AC15 | Given "Costi a confronto", then compare il prezzo party adulti accanto al prezzo adulti e totali, ordinamento e gruppi seguono AC13-AC14; "Confronta 2" ha la riga "Prezzo party" ("Adulti € 40 · Bambini come gli adulti · Neonati gratis"). "Porta nel Budget" propone il totale con la parte party e "per 92 persone + 30 solo al party"; "La stima della location è cambiata" scatta anche per prezzo party, segni e numeri party (BR6). |
| AC16 | Given il dialogo di conflitto della location, then "Prezzo party a persona" vi appare leggibile come i prezzi di oggi; lo storico registra il campo "Prezzo party a persona" senza importi (anche un client vecchio lo mostra senza errore); il numero per le stime resta fuori dallo storico (D3 di FEAT-2026-006). |
| AC17 | Given il foglio di una location con persone al party > 0 e almeno un costo "A quantità", then un solo avviso informativo, non bloccante, a livello di foglio: "Hai N persone solo al party. Se un costo a quantità le conta già, non contarle due volte." (D5); la Guida ha una riga su come passare da un costo R-09 al prezzo party. Nessun costo cambia da solo. |
| AC18 | Given "Esporta" (JSON), then ogni location ha `partyPricePerPerson` (adulti, bambini, neonati in centesimi o null) e `locationEstimate` i tre numeri party scritti a mano; `schemaVersion` resta 1. Given la migrazione, then colonne nuove solo additive con RLS e permessi di oggi (pgTAP: prezzi fuori limite, location eliminate, scritture senza permesso rifiutati); codice nuovo su schema vecchio: prezzo party e numeri party nascosti, totali come oggi; codice vecchio su schema nuovo: prezzo e numeri party non si perdono (BR8). |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | "Solo al party" è un attributo della persona, indipendente da tipo, lato, gruppo e presenza; non è un tipo nuovo. Nessun valore "del gruppo". | D1, R-03 BR1 |
| BR2 | Gli sposi sono sempre "Tutto": nessun campo, saltati nelle azioni di massa, rifiutati dal database. | D22 di FEAT-2026-010 |
| BR3 | Cambiare "Viene a" non cambia risposta, preferenze, link né gruppo; il link resta quello del destinatario (BR1 di FEAT-2026-004) e copre anche chi è al party. | R-04 |
| BR4 | Una persona solo al party non ha mai tavolo né posto (regola del database). Posti a tavola = Sì "Tutto". Un testimone può essere al party ma non siede. | D2, ARC-2, ARC-10 |
| BR5 | Persone al party eliminate: fuori da tutto; col ripristino tornano col loro segno e senza tavolo. | R-07 BR5 |
| BR6 | Con 0 persone al party (in ogni fonte) ogni stima, totale e confronto è identico a oggi: dopo la migrazione nessuna falsa "La stima della location è cambiata". | ARC-4 |
| BR7 | `party_only` è un dato strutturale come il tipo: entra nell'`audit_log` del database, mai nello storico delle decisioni né in "Novità". | ARC-8 |
| BR8 | Nessuna perdita silenziosa: il codice vecchio scrive solo colonne con nome e non tocca segno, prezzo party né numeri party (nessun handshake necessario, ARC-1); test con le liste di campi vecchie sullo schema nuovo. | ARC-1, FEAT-2026-007 BR2 |
| BR9 | Repository pubblico: solo nomi finti in seed, test ed esempi. | `project.md` |
| BR10 | I conteggi per le stime restano aggregati (nessuna riga di invitati in Scelte o Budget) e tornano con Invitati e Presenze (test di parità). | FEAT-2026-006 NFR |

## Non-functional requirements
- **Accessibilità e mobile:** da 320 px; segno, filtro, interruttori con etichette in testo (non solo colore); bersagli ≥ 44 px; axe pulito nei 12 temi; pagina pubblica con i requisiti di R-04 (senza JavaScript, browser di WhatsApp, 18 px).
- **Sicurezza:** RLS unico livello; round di sicurezza in F3 sulle funzioni pubbliche modificate (test delle chiavi esatte aggiornato).
- **Compatibilità:** migrazione solo additiva; livello di schema come `GUEST_COLUMNS` (ARC-6).
- **Test:** unit su conteggi, filtri, formula e stati (limiti, BR6); pgTAP su AC10 (vincoli, salti, Annulla, funzioni pubbliche) e AC18; e2e segna → conteggi → Presenze → Sala e Annulla → pagina pubblica → CSV, poi stime → prezzo party → totale → confronto → Budget → stima cambiata, schema vecchio, axe; solo dati finti.

## Decisions
Gate A, sviluppatore 2026-12-10: "Confermo , ma tutto un'unica feature".
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Come si segna | Per persona, campo "Viene a: Tutto / Solo al party"; in Nuovo gruppo scelta in cima e interruttore per riga; azione "Assegna… > Viene a"; colonna CSV `invito` (`tutto`/`party`); gruppi misti, nessun valore del gruppo. | 2026-12-10 |
| D2 | Sala | Chi è solo al party non siede mai, regola del database; segnare una persona seduta libera il posto con conferma e Annulla; i testimoni seguono la stessa regola; "Posti a tavola" conta solo i Sì "Tutto". | 2026-12-10 |
| D3 | Pagina pubblica | "Invito: solo al party" + "Ti aspettano al party." + "Ora e luogo te li dicono gli sposi."; luogo in testa come oggi anche se tutti sono al party; preferenze come oggi; inviti e pagine separate Out. | 2026-12-10 |
| D4 | Altri costi "A persona" | Contano solo le persone "Tutto"; ciò che vale anche al party va nel prezzo party. | 2026-12-10 |
| D5 | Costi R-09 già scritti | Restano come sono; un solo avviso informativo per foglio sul doppio conteggio, nessuna conversione automatica. | 2026-12-10 |
| D6 | Divisione | Un'unica feature e una PR, costruita a passi: parte 1 invitati/presenze/sala/pagina/CSV (AC1-AC10), parte 2 stime e prezzo party (AC11-AC18). Proposta di divisione in due voci respinta dallo sviluppatore. | 2026-12-10 |

## Open questions
Nessuna.
