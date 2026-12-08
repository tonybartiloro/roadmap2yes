# FEAT-2026-010 — Sala: disposizione visuale dei tavoli: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "Procedi con r 06" (roadmap R-06 "Sala: disposizione visuale dei tavoli") | — | L (una sola feature, sviluppatore 2026-12-08) | in discussion (D1-D21 decise il 2026-12-08; D22 da confermare) |

## Goal
Oggi i tavoli di R-03 sono un elenco: nome, capienza, persone sedute. Forma e posizione sono già nel database ma nessuno le usa. Con R-06 la coppia vede la sala come una mappa, anche sul telefono, crea e sposta i tavoli e la ritrova uguale dall'altro partner. Ogni invitato ha il suo posto al tavolo, come il segnaposto vero. Il tavolo degli sposi c'è sempre, con gli sposi (che sono invitati: pagano anche loro) e, se la coppia vuole, i testimoni. Tutto si può fare anche da tastiera e senza trascinare. La richiesta dello sviluppatore è del 2026-11-25 (F1 di FEAT-2026-003), con le aggiunte del 2026-12-08.

## Scope
- **In (AC1-AC27, una feature):**
  - Sala: vista "Sala" in Invitati > Tavoli a ogni larghezza (D1, D2); sala fissa a griglia (D3); forma scelta alla creazione (D3, D4); creazione dalla mappa (D5); tavoli che non si sovrappongono (D9); "Da posizionare" (D12); spostamento a trascinamento, da tastiera e con la barra "Sposta", con Annulla (D10, D13, D14); stampa (D11).
  - Sposi e testimoni: tavolo degli sposi (D16); i due sposi come invitati (D22); segno "Testimone" (D17).
  - Posti: posti numerati e cambio di posto (D18, D20); i neonati occupano un posto (D19, cambia R-03); nomi ai posti con "Mostra nomi" (D7).
  - Esportazione JSON. Aggiornamento di `docs/functional/invitati.md` (Tavoli, Presenze), `conferme-di-presenza.md` (sposi senza link) e `scelte.md` (gli sposi nel numero per le stime). Testi e layout in `design.md`.
- **Out:**
  - pista, buffet, ingresso e altri elementi della sala ("non servirà", sviluppatore);
  - planimetria reale, misure in scala, dimensioni della sala scelte dalla coppia (roadmap, D3);
  - rotazione libera e altre forme (D4);
  - pannello affiancato (D13);
  - zoom dell'app;
  - tempo reale (D8);
  - annullare più passi;
  - cartoncini segnaposto stampabili, PNG/PDF generati dall'app (D11, D21);
  - posto e tavolo nel CSV degli invitati;
  - nuova voce nella barra.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner (`guests`: read, write) | tutto: sala, tavoli, posti, testimoni, dati alimentari degli sposi, stampa | eliminare il tavolo degli sposi o gli sposi; modificare dati di un altro matrimonio |
| membro con sola lettura su `guests` (oggi solo nei test) | vedere sala, posti e nomi, aprire un tavolo, stampare | spostare o modificare: niente trascinamento né comandi, il database rifiuta |
| family, planner (futuri), `anon`, altri matrimoni | nulla, come oggi per Invitati | — |

## User stories
- Come partner, voglio vedere i tavoli disposti in una sala e spostarli, per provare disposizioni diverse prima di decidere.
- Come partner, voglio dare a ogni invitato il suo posto al tavolo, per preparare i segnaposto veri.
- Come partner, voglio il nostro tavolo con noi due e, se vogliamo, i testimoni.
- Come partner che usa la tastiera o non può trascinare, voglio fare tutto con i tasti o con dei pulsanti.

## Acceptance criteria
### Sala
| # | Criterion |
|---|---|
| AC1 | Given la scheda "Tavoli", then in cima c'è la scelta a segmenti "Vista: Elenco · Sala" (gruppo di pulsanti radio, non schede annidate; Elenco predefinito), a ogni larghezza. `?vista=sala` apre Invitati sulla scheda Tavoli con la Sala, anche al ricaricamento e con Indietro. Il tavolo degli sposi c'è sempre (AC16), quindi la Sala non è mai vuota. |
| AC2 | Given dei tavoli posizionati, then la Sala mostra un rettangolo fisso a griglia (D3), intero nella larghezza dello schermo e senza scorrimento in due direzioni. Ogni tavolo mostra: la forma, i posti (AC20), il nome (accorciato se serve), "7 / 8 posti" o "7 persone" se non ha capienza, e "Oltre la capienza" in testo. Il nome accessibile contiene il testo visibile ("Tavolo degli zii, 7 di 8 posti"). La grandezza cresce con la capienza a gradini, senza scala reale (BR3). |
| AC3 | Given la Sala, when il partner attiva "Mostra nomi" (spento all'inizio, la scelta resta sul dispositivo), then ogni posto occupato mostra il nome della persona (nome e iniziale del cognome, testo piccolo), senza coprire altri tavoli. Dove non c'è spazio resta il numero del posto; i nomi interi sono nel pannello (D7). |
| AC4 | Given tavoli senza posizione, then compaiono in "Da posizionare (N)", in ordine di nome, con "Questi tavoli non hanno ancora una posizione.". La sezione sta sotto la sala, accanto da 1280 px; con 0 tavoli non c'è. Con la scrittura, "Posiziona" mette un tavolo nel primo spazio libero (BR5) e "Posiziona tutti" li mette tutti; quelli che non entrano restano lì e un messaggio dice quanti. Aprire la Sala non sposta né salva mai nulla da sola (D12). |
| AC5 | Given la scrittura e uno schermo da 768 px, when il partner trascina un tavolo (mouse, penna o dito), then il tavolo segue il puntatore, si aggancia alla griglia e non esce dalla sala. Sopra un altro tavolo il punto è segnato "Occupato" (non solo col colore); rilasciando lì il tavolo torna dov'era con "Qui c'è già un altro tavolo" (D9). Su un punto libero si salva al rilascio: compare "Tavolo 3 spostato" con Annulla per almeno 8 secondi (D10). Esc riporta il tavolo dov'era. Un clic o un tocco senza movimento apre il pannello. Sotto 768 px non si trascina: si sposta con "Sposta" (AC8). |
| AC6 | Given la tastiera, then la sala è una sola sosta di Tab; le frecce portano il focus da un tavolo all'altro in ordine di sala e Invio apre il pannello. Con la scrittura: Spazio prende il tavolo; le frecce lo spostano di una casella (Maiusc + freccia di 5), si fermano al bordo e possono passare sopra altri tavoli; Spazio o Invio lo posa; Esc lo riporta dov'era. Non si può posare sopra un altro tavolo: compare "Qui c'è già un altro tavolo" e il tavolo resta preso (D9, D14). Ogni passo si annuncia in una sola regione ("Tavolo 3: colonna 5, riga 2", "occupato"). Posare salva una volta e dà un solo avviso con Annulla. |
| AC7 | Given un tavolo, when il partner lo sceglie, then si apre il pannello di oggi (foglio modale a ogni larghezza; D13). Il pannello ha i posti con le persone (AC20) e i comandi di R-03 (Aggiungi persone, Aggiungi un gruppo intero, Rimuovi dal tavolo, Modifica, Elimina) più "Sposta". I conteggi e i nomi sulla mappa si aggiornano subito. Chiudendolo il focus torna sul tavolo. |
| AC8 | Given la scrittura, when il partner usa "Sposta", then il pannello si chiude e sotto la sala compare una barra non modale con quattro frecce (≥ 44 × 44 px) e "Fatto". Il tavolo resta visibile ed evidenziato anche senza colore, e ogni passo si annuncia come in AC6. "Fatto" su un punto libero salva una volta, dà un solo avviso con Annulla (che riporta il tavolo dov'era prima della serie) e rimette il focus sul tavolo. Su un punto occupato dice "Qui c'è già un altro tavolo" e la barra resta. Esc annulla la serie. È il modo di spostare sul telefono, con un solo puntatore e con un lettore di schermo. |
| AC9 | Given la scrittura, when il partner crea un tavolo (dalla Sala o dall'Elenco), then il modulo di R-03 (nome max 60, capienza 1-50 facoltativa) chiede anche "Forma": Rotondo (predefinito), Rettangolare orizzontale, Rettangolare verticale (D3). Dalla Sala il tavolo va nel primo spazio libero e riceve il focus. Se la sala è piena va in "Da posizionare" e un messaggio lo dice. Forma e capienza si cambiano anche dopo, da Modifica: se il tavolo così non entra più dove sta, passa in "Da posizionare" e il messaggio lo dice (BR3). |
| AC10 | Given Elenco e Sala, then mostrano sempre gli stessi tavoli, posti, conteggi e persone. Un tavolo eliminato sparisce dalla Sala (con la conferma e l'Annulla di R-03). Ripristinato, da Annulla o da "Eliminati di recente", torna nella stessa posizione se è ancora libera, altrimenti in "Da posizionare"; le persone tornano ai loro posti (BR11). Un tavolo eliminato per sempre non lascia traccia. |
| AC11 | Given due partner, when uno sposta un tavolo, then l'altro vede la nuova posizione ricaricando o tornando alla Sala. Per gli spostamenti vince l'ultimo, senza dialogo (BR9): uno spostamento non fa mai comparire il conflitto, nemmeno a chi modifica o elimina lo stesso tavolo subito dopo. Tra due modifiche di nome, capienza o forma resta il dialogo di conflitto esistente. Spostare un tavolo eliminato nel frattempo dà "Questo tavolo non c'è più" e il tavolo sparisce dalla Sala. Se i due partner mettono due tavoli nello stesso punto nello stesso momento, la Sala mostra "Tavoli sovrapposti: spostane uno" finché uno dei due non si sposta (BR4). |
| AC12 | Given un membro con sola lettura, then vede Sala, posti, nomi, "Da posizionare" e pannelli, ma senza trascinamento, presa da tastiera, "Sposta", "Posiziona", "Cambia posto", testimoni né comandi di modifica. RLS resta quella di `guests`. Il database rifiuta (pgTAP): una sola coordinata; coordinate non intere o fuori dalla sala; forme non ammesse. |
| AC13 | Given la Sala, when il partner usa "Stampa", then la stampa del browser (anche "Salva come PDF") dà un A4 orizzontale: prima la sala intera con i nomi ai posti, poi l'elenco tavolo per tavolo, posto per posto ("1 · Mario Rossi"), con "Senza posto" in fondo a ogni tavolo. Barra e comandi non si stampano. Forma, nomi e "Oltre la capienza" si leggono in bianco e nero (D11, D21). |
| AC14 | Given "Esporta", then il JSON completo ha in più: in `guestTables` `shape` (`round`, `rect`, `rect_v`), `posX` e `posY` (o null), `spouses` (true solo per il tavolo degli sposi) e `seatWitnesses`; in `guests` `seat` (o null), `witness` e `spouse` (`A`, `B` o null). `schemaVersion` resta 1. Il CSV degli invitati non cambia e non contiene i due sposi (D22). |
| AC15 | Given Sala e posti da 320 px in su, then axe è pulito nei 12 temi chiaro e scuro, e tavoli, posti e bordo della sala hanno contrasto ≥ 3:1. Focus, tavolo preso, posto scelto e punto occupato si vedono anche senza colore. Il focus non è mai coperto dalla barra o dall'avviso, e la pagina non scorre in orizzontale. Ogni tavolo si sceglie con il dito anche sul telefono (bersaglio o spaziatura ≥ 24 px, misure in `design.md`). |

### Sposi e testimoni
| # | Criterion |
|---|---|
| AC16 | Given un matrimonio, nuovo o già esistente, then c'è sempre un solo "Tavolo degli sposi": rettangolare orizzontale, primo nell'Elenco, all'inizio in "Da posizionare". Nome, forma e posizione si cambiano. Non ha "Elimina" (al suo posto c'è il motivo) e il database ne rifiuta l'eliminazione. La capienza non si scrive: c'è un posto per ogni persona seduta, quindi non è mai "oltre la capienza" (D16). |
| AC17 | Given un matrimonio, then in Invitati ci sono sempre i due sposi, con i nomi dei partner e il segno "Sposi": adulti, lato del proprio partner, seduti al tavolo degli sposi ai posti 1 e 2 (D22). Contano come tutti gli altri invitati: nei totali, tra i "Sì" di Presenze e nel numero per le stime della location (da entrambe le fonti, "La lista invitati" e "Chi ha detto sì"). La loro presenza è sempre "Sì" e non si cambia. Non hanno link e non entrano in "Crea link per tutti" né nella coda "Invia i link". Non si eliminano e non si spostano a un altro tavolo; il posto si cambia solo al tavolo degli sposi. Preferenze alimentari e note si scrivono come per gli altri. |
| AC18 | Given la scheda di una persona, when il partner spunta "Testimone", then la persona mostra il segno "Testimone" in testo. I testimoni possono essere quanti si vuole. Il filtro "Testimoni" mostra solo loro. Agli sposi il segno non si mette. |
| AC19 | Given il tavolo degli sposi, when il partner attiva "Fai sedere i testimoni qui", then tutti i testimoni si siedono al tavolo degli sposi; se qualcuno siede già a un altro tavolo l'app lo chiede, come per "Aggiungi un gruppo intero" (Sposta / Lascia dove sono). Chi viene segnato testimone dopo, con la scelta attiva, si siede lì; chi non è più testimone resta dov'è. Quando il partner la spegne, i testimoni seduti lì passano in "Senza tavolo", con Annulla per almeno 8 secondi (D17). |

### Posti
| # | Criterion |
|---|---|
| AC20 | Given un tavolo, then i posti sono numerati da 1 e disegnati attorno al tavolo, sulla mappa e nel pannello: tanti quanti la capienza; senza capienza (e al tavolo degli sposi) uno per ogni persona seduta. Un posto vuoto dice "libero". Chi siede oltre la capienza è elencato "Senza posto" sotto il tavolo, insieme a "Oltre la capienza" (D18). |
| AC21 | Given la scrittura, when una persona viene seduta a un tavolo (Aggiungi persone, gruppo intero, Assegna a tavolo, testimoni), then prende il primo posto libero (numero più basso); un gruppo intero occupa i posti in ordine di lista. Quando una persona lascia il tavolo (rimossa, spostata, eliminata), il suo posto si libera e gli altri non si spostano (D20). |
| AC22 | Given la scrittura e uno schermo da 768 px, when il partner trascina una persona da un posto a un altro (anche di un altro tavolo), then su un posto libero la persona si sposta lì (e cambia tavolo se serve); su un posto occupato le due persone si scambiano. Un trascinamento corto o un clic non sposta nessuno. Dopo, "Mario Rossi al posto 4" con Annulla per almeno 8 secondi, che rimette tutto com'era. |
| AC23 | Given la scrittura, when il partner usa "Cambia posto" su una persona, nel pannello o nella sua scheda, then sceglie il tavolo e il posto da un elenco che dice per ogni posto "libero" o "occupato da Anna: vi scambiate". Il risultato e l'Annulla sono gli stessi di AC22. Funziona a ogni larghezza, da tastiera e con un lettore di schermo: nessuna azione sui posti richiede il trascinamento. |
| AC24 | Given un neonato seduto a un tavolo, then occupa un posto come tutti: conta nei posti occupati, in "Oltre la capienza" e nel riepilogo dei tavoli. La riga "Neonati: 1 (non occupano posto)" non c'è più (D19). In Presenze "posti" conta anche i neonati. Il prezzo della location per i neonati non cambia. Con i dati di oggi un tavolo può passare "oltre la capienza": lo dice come sempre, senza spostare nessuno. |
| AC25 | Given la scrittura, when il partner abbassa la capienza di un tavolo e qualcuno siede nei posti tolti, then prima di salvare il modulo lo dice ("Mario Rossi e Anna Bianchi perdono il posto"). Dopo il salvataggio restano al tavolo "Senza posto". Alzando la capienza i posti nuovi sono liberi e nessuno si sposta. Cambiare forma non cambia i numeri dei posti (D20). |
| AC26 | Given due partner, when tutti e due mettono una persona sullo stesso posto, then vince il primo; l'altro vede "Il posto 3 è appena stato occupato" e la vista si aggiorna, senza errori generici. Il database rifiuta (pgTAP): due persone sullo stesso posto dello stesso tavolo; un posto senza tavolo o oltre la capienza; un secondo tavolo degli sposi; l'eliminazione del tavolo degli sposi o di uno sposo; uno sposo a un altro tavolo o con presenza diversa da "Sì"; il segno testimone su uno sposo. |
| AC27 | Given le modifiche, then l'audit registra gli spostamenti dei tavoli come cambi strutturali. Posti, testimoni e sposi non entrano né nell'audit né in Novità, come i dati degli invitati (test sulle colonne ammesse). I nomi sulla mappa e nella stampa sono quelli già visibili in Invitati. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Posizione = casella in alto a sinistra del tavolo, intera, dentro la sala; ci sono entrambe le coordinate o nessuna; nessuna = "Da posizionare". | migrazione R-03, ARC-4 |
| BR2 | Una sola sala per matrimonio, astratta, con griglia fissa: nessuna misura reale. Ci stanno almeno circa 40 tavoli rotondi da 10 (misura in `design.md`, fissata al Gate B). | D3, ARC-5 |
| BR3 | La grandezza dipende da forma e capienza (gradini fissi) e comprende le sedie; senza capienza dipende dalle persone sedute. Se cambiando forma, capienza o persone il tavolo esce dalla sala o tocca un altro tavolo, passa in "Da posizionare" con un messaggio; altrimenti resta dov'è. | D9 |
| BR4 | Un partner non può mai sovrapporre due tavoli: trascinamento, frecce, "Sposta", "Posiziona", "Posiziona tutti" e creazione rifiutano un punto occupato. Solo due salvataggi contemporanei dei due partner possono sovrapporli: la Sala lo dice (AC11), il database non lo controlla. | D9 |
| BR5 | "Primo spazio libero" = il primo, dall'alto e da sinistra, dove il tavolo entra senza toccarne altri; se non ce n'è, la sala è piena. | proposta |
| BR6 | Forma e posizione non cambiano capienza, persone sedute né conteggi. | R-03 |
| BR7 | Una persona ha al massimo un tavolo e al massimo un posto, e il posto c'è solo se c'è il tavolo. "Senza posto" = seduta al tavolo ma oltre i posti. | R-03, D18 |
| BR8 | Nessun limite nuovo al numero di tavoli: quelli che non entrano restano in "Da posizionare"; la Sala resta fluida con 80 tavoli. | ARC-5 |
| BR9 | Spostare un tavolo non conta come modifica: vince l'ultimo spostamento e la modifica non tocca mai la posizione. | ARC-1 |
| BR10 | Neonati: occupano un posto al tavolo come chiunque (cambia la regola di R-03). Non cambiano né i conteggi per categoria né i prezzi della location. | D19 |
| BR11 | Persona o tavolo ripristinati: la persona torna al suo posto se è libero, altrimenti al primo libero, altrimenti "Senza posto". | D20 |
| BR12 | I due sposi esistono per ogni matrimonio, anche se il partner B non ha ancora un account; il nome segue quello scritto in Opzioni, che si cambia solo lì. | D22 |

## Non-functional requirements
- **Accessibilità:** WCAG 2.2 AA, in particolare 2.5.7 (AC8, AC23), 2.5.8 (AC15; ≥ 44 px fuori dalla mappa), 2.5.3 (AC2), 2.4.11 (AC15), 4.1.3 (AC6).
- **Prestazioni:** trascinamento fluido con 80 tavoli e 800 posti su un tablet medio; un salvataggio per spostamento o serie.
- **Sicurezza e compatibilità:** RLS unico livello (ADR-0001); migrazione solo additiva. La migrazione crea per i matrimoni esistenti il tavolo degli sposi e i due sposi, e dà un posto a chi è già seduto. Nessuna libreria né servizio nuovo. Codice vecchio su schema nuovo e codice nuovo su schema vecchio continuano a funzionare (al massimo un messaggio su una scrittura). Dati solo finti nel seed e nei test.
- **Test:** unit su griglia, spazio libero, sovrapposizione, grandezze, posti e scambi; pgTAP su AC12, AC26, AC27 e BR9. e2e:
  - crea dalla Sala → trascina su occupato e su libero → tastiera → "Sposta" al telefono → Annulla;
  - posti: siedi → cambia posto e scambia → riduci la capienza;
  - testimoni al tavolo degli sposi; sposi nei conteggi e nella stima della location;
  - stampa (media print) ed esportazione;
  - sola lettura, axe.

## Risposte alle obiezioni F1
- **Accettate:**
  - Architetto: ARC-1 (BR9, AC11); ARC-2 nella variante senza colonna nuova (`shape` a tre valori, D4); ARC-3 (D13, AC7-AC8); ARC-4 (BR1, AC12); ARC-5 (BR2, BR8); ARC-6 (AC6, AC8); ARC-7 (AC1); ARC-8-ARC-12 come note per il piano.
  - Designer: DES-1 (D14), DES-2 (AC1), DES-4 (AC6, AC8), DES-6 (AC15, BR3), DES-7 (AC2), DES-8 (AC5), DES-9 (AC13), DES-10 e DES-11 (AC4, AC6), DES-12 (AC1).
- **Superate dallo sviluppatore:** DES-5 e QD-2 (solo Elenco sul telefono): lo sviluppatore vuole la Sala anche sul telefono (D2). Resta il "niente scorrimento in due direzioni" (AC2).
- **Respinte:**
  - DES-3, il pannello affiancato: a 1024 px la sala resterebbe larga 200-400 px (ARC-3).
  - La prima opzione di QD-1: con 80 tavoli sarebbero 80 soste di Tab.
  - La colonna `orientation` di ARC-2: si usa la variante più economica, che per la coppia è uguale.
- **Da rivedere:** la review F1 ha visto la Sala, non i posti, gli sposi e i testimoni (AC16-AC27). Serve un secondo passaggio di architetto e designer.

## Decisions
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Dove sta la mappa | confermata dallo sviluppatore il 2026-12-08 ("ok"): vista "Sala" accanto a "Elenco" in Invitati > Tavoli, con `?vista=sala`. | 2026-12-08 |
| D2 | Telefono | sviluppatore: "no, se puoi fallo anche per mobile". Sala a ogni larghezza; sotto 768 px senza trascinamento (AC5, AC8, AC23). | 2026-12-08 |
| D3 | Modello della sala | sviluppatore: "la forma del tavolo e il numero max si decide quando si crea un tavolo, il tavolo degli sposi è di default ma si puo' scegliere se far sedere al tavolo anche i testimoni o meno (che non necessariamente devono essere per forza uno a testa ma anche di piu) - Pista, buffet e ingresso [...] -> questo non servirà". Applicata in AC9, AC16, AC19 e BR2. | 2026-12-08 |
| D4 | Forme e rotazione | confermata dallo sviluppatore il 2026-12-08 ("ok"): rotondo, rettangolare orizzontale, rettangolare verticale. | 2026-12-08 |
| D5 | Creare dalla mappa | confermata dallo sviluppatore il 2026-12-08 ("non ho capito ma mi sembra ok"): crei il tavolo dalla mappa, compare nel primo spazio libero e lo sposti dove vuoi. | 2026-12-08 |
| D6 | Posti numerati | sviluppatore: "ognuno avrà il proprio posto al tavolo perchè poi ci sarà il suo nome sul posto fisicamente quindi l'app deve riproporre lo stesso comportamento". Applicata in AC20-AC26. | 2026-12-08 |
| D7 | Nomi sulla mappa | sviluppatore: "si potrebbe fare anche sulla mappa (in maniera non troppo invasiva)". Confermata dallo sviluppatore il 2026-12-08: interruttore "Mostra nomi", spento all'inizio, con i nomi ai posti (AC3). | 2026-12-08 |
| D8 | Due partner insieme | confermata dallo sviluppatore il 2026-12-08 ("ok"): per gli spostamenti vince l'ultimo, senza tempo reale. | 2026-12-08 |
| D9 | Sovrapposizioni | sviluppatore: "ok ma i tavoli non si possono sovrapporre". Applicata in AC5, AC6, AC8, BR3 e BR4. | 2026-12-08 |
| D10-D14 | Annulla, stampa, Da posizionare, pannello, tastiera | confermate dallo sviluppatore il 2026-12-08 ("ok"). | 2026-12-08 |
| D15 | Dividere | sviluppatore: "ok solo una feature". Nessuna R-16: tutto in FEAT-2026-010, taglia L. | 2026-12-08 |
| D16 | Tavolo degli sposi | confermata dallo sviluppatore il 2026-12-08, salvo gli sposi (vedi D22): creato da solo, nome modificabile, non eliminabile, capienza che si adatta. | 2026-12-08 |
| D17 | Testimoni | confermata dallo sviluppatore il 2026-12-08: segno "Testimone", quanti si vuole; "Fai sedere i testimoni qui" sì/no. | 2026-12-08 |
| D18 | Posti | confermata dallo sviluppatore il 2026-12-08: un posto per unità di capienza (senza capienza, uno per persona); primo posto libero; oltre la capienza "Senza posto". | 2026-12-08 |
| D19 | Neonati | sviluppatore: "in realtà al tavolo occupano comunque un posto". Applicata in AC24 e BR10: cambia la regola di R-03 in Tavoli e Presenze. | 2026-12-08 |
| D20 | Posti che cambiano | confermata dallo sviluppatore il 2026-12-08 (AC21, AC25). | 2026-12-08 |
| D21 | Segnaposto | confermata dallo sviluppatore il 2026-12-08: la stampa dice chi siede dove; niente cartoncini. | 2026-12-08 |
| D22 | Gli sposi come invitati | sviluppatore: "in realtà gli sposi sono anche invitati perche pagano anche loro". Proposta (AC17, BR12): due persone create da sole, con il nome dei partner, adulte, presenza sempre "Sì", senza link, non eliminabili, sempre al tavolo degli sposi; contano nei totali e nella stima della location; fuori dal CSV degli invitati, che serve a reimportare. | — |

## Open questions
D22 in attesa della risposta dello sviluppatore.
