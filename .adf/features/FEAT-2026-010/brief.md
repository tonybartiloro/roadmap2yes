# FEAT-2026-010 — Sala: disposizione visuale dei tavoli: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "Procedi con r 06" (roadmap R-06 "Sala: disposizione visuale dei tavoli") | — | M (al limite di L) | in discussion (risposte dello sviluppatore del 2026-12-08 applicate; D7, D15-D21 da confermare) |

## Goal
Oggi i tavoli di R-03 sono un elenco: nome, capienza, persone sedute. Forma e posizione sono già nel database ma nessuno le usa. Con R-06 la coppia vede la sala come una mappa, anche sul telefono, crea e sposta i tavoli finché la disposizione la convince, e la ritrova uguale dall'altro partner. Tutto si può fare anche da tastiera e senza trascinare. La richiesta dello sviluppatore è del 2026-11-25 (F1 di FEAT-2026-003): tavoli "visuali e riorganizzabili in una stanza virtuale". Il 2026-12-08 lo sviluppatore ha aggiunto il tavolo degli sposi con i testimoni e un posto per ogni invitato, come i segnaposto veri. Si propone di farli in una voce di roadmap a sé, R-16 (D15).

## Scope
- **In (R-06, AC1-AC15, una PR):** vista "Sala" in Invitati > Tavoli a ogni larghezza (D1, D2); sala astratta fissa a griglia (D3); forma scelta alla creazione: rotondo, rettangolare orizzontale o verticale (D3, D4); creazione dalla mappa (D5); nomi sulla mappa con "Mostra nomi" (D7); tavoli che non si sovrappongono (D9); "Da posizionare" (D12); spostamento a trascinamento, da tastiera e con la barra "Sposta", con Annulla (D10, D13, D14); pannello del tavolo di oggi (D13); stampa (D11); forma e posizione nel JSON. Aggiornamento della sezione "Tavoli" di `docs/functional/invitati.md`. Testi e layout in `design.md`.
- **Proposta R-16 (D15), sezione sotto:** tavolo degli sposi, testimoni, posti al tavolo.
- **Out:** pista, buffet, ingresso e altri elementi che non sono tavoli ("non servirà", sviluppatore); planimetria reale, misure in scala, dimensioni della sala scelte dalla coppia (roadmap, D3); rotazione libera e altre forme (D4); pannello affiancato (D13); zoom dell'app; tempo reale (D8); annullare più passi; PNG/PDF generati dall'app, CSV della sala (D11); nuova voce nella barra.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner (`guests`: read, write) | tutto: vedere la sala, creare, spostare, modificare, eliminare tavoli, sedere persone, stampare | modificare dati di un altro matrimonio |
| membro con sola lettura su `guests` (oggi solo nei test) | vedere la sala e i nomi, aprire un tavolo, stampare | spostare o modificare: niente trascinamento né comandi, il database rifiuta |
| family, planner (futuri), `anon`, altri matrimoni | nulla, come oggi per Invitati | — |

## User stories
- Come partner, voglio vedere i tavoli disposti in una sala e spostarli, per provare disposizioni diverse prima di decidere.
- Come partner, voglio che la disposizione resti salvata e uguale per entrambi, anche dal telefono.
- Come partner che usa la tastiera o non può trascinare, voglio spostare i tavoli con i tasti o con dei pulsanti.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given la scheda "Tavoli", then in cima c'è la scelta a segmenti "Vista: Elenco · Sala" (gruppo di pulsanti radio, non schede annidate; Elenco predefinito), a ogni larghezza. `?vista=sala` apre Invitati sulla scheda Tavoli con la Sala, anche al ricaricamento e con Indietro. Senza tavoli la Sala mostra lo stato vuoto dell'Elenco con "Crea tavolo" (solo con la scrittura). |
| AC2 | Given dei tavoli posizionati, then la Sala mostra un rettangolo fisso a griglia (D3), intero nella larghezza dello schermo e senza scorrimento in due direzioni, e ogni tavolo con la sua forma, il nome (accorciato se serve), "7 / 8 posti" o "7 persone" senza capienza e "Oltre la capienza" in testo; i neonati non occupano posto, come nell'Elenco. Il nome accessibile contiene il testo visibile ("Tavolo degli zii, 7 di 8 posti"). La grandezza cresce con la capienza, a gradini, senza scala reale (BR3). |
| AC3 | Given la Sala, when il partner attiva "Mostra nomi" (spento all'inizio, la scelta resta sul dispositivo), then accanto a ogni tavolo compaiono i nomi delle persone sedute (nome e iniziale del cognome, testo piccolo), senza coprire altri tavoli; dove non c'è spazio, "+3" e i nomi interi nel pannello (D7). |
| AC4 | Given tavoli senza posizione, then compaiono in "Da posizionare (N)", in ordine di nome, sotto la sala (accanto da 1280 px), con "Questi tavoli non hanno ancora una posizione."; con 0 tavoli la sezione non c'è. Con la scrittura "Posiziona" mette un tavolo nel primo spazio libero (BR5) e "Posiziona tutti" li mette tutti; quelli che non entrano restano lì e un messaggio dice quanti. Aprire la Sala non sposta né salva mai nulla da sola (D12). |
| AC5 | Given la scrittura e uno schermo da 768 px, when il partner trascina un tavolo (mouse, penna o dito), then il tavolo segue il puntatore, si aggancia alla griglia, non esce dalla sala; sopra un altro tavolo il punto è segnato "Occupato" (non solo col colore) e rilasciando lì il tavolo torna dov'era con "Qui c'è già un altro tavolo" (D9). Su un punto libero si salva al rilascio, con "Tavolo 3 spostato" e Annulla per almeno 8 secondi (D10); Esc riporta il tavolo dov'era. Un clic o tocco senza movimento apre il pannello. Sotto 768 px niente trascinamento: si sposta con "Sposta" (AC8). |
| AC6 | Given la tastiera, then la sala è una sola sosta di Tab; le frecce portano il focus da un tavolo all'altro in ordine di sala e Invio apre il pannello. Con la scrittura, Spazio prende il tavolo, le frecce lo spostano di una casella (Maiusc + freccia di 5, fermo al bordo, può passare sopra altri tavoli), Spazio o Invio lo posa ed Esc lo riporta dov'era. Posarlo sopra un altro tavolo non si può: "Qui c'è già un altro tavolo", il tavolo resta preso (D9, D14). Ogni passo si annuncia in una sola regione ("Tavolo 3: colonna 5, riga 2", "occupato"); posare salva una volta e dà un solo avviso con Annulla. |
| AC7 | Given un tavolo, when il partner lo sceglie, then si apre il pannello di oggi (foglio modale, a ogni larghezza; D13) con le persone sedute e i comandi di R-03 (Aggiungi persone, Aggiungi un gruppo intero, Rimuovi dal tavolo, Modifica, Elimina) più "Sposta"; i conteggi e i nomi sulla mappa si aggiornano subito. Chiudendolo il focus torna sul tavolo. |
| AC8 | Given la scrittura, when il partner usa "Sposta", then il pannello si chiude e sotto la sala compare una barra non modale con quattro frecce (≥ 44 × 44 px) e "Fatto"; il tavolo resta visibile ed evidenziato anche senza colore e ogni passo si annuncia come in AC6. "Fatto" su un punto libero salva una volta, dà un solo avviso con Annulla (che riporta il tavolo dove era prima della serie) e rimette il focus sul tavolo; su un punto occupato dice "Qui c'è già un altro tavolo" e la barra resta. Esc annulla la serie. È il modo di spostare sul telefono, per chi usa un solo puntatore e per chi usa un lettore di schermo. |
| AC9 | Given la scrittura, when il partner crea un tavolo (dalla Sala o dall'Elenco), then il modulo di R-03 (nome max 60, capienza 1-50 facoltativa) chiede anche "Forma": Rotondo (predefinito), Rettangolare orizzontale, Rettangolare verticale (D3). Dalla Sala il tavolo va nel primo spazio libero e riceve il focus; sala piena: va in "Da posizionare" e un messaggio lo dice. Forma e capienza si cambiano anche dopo, da Modifica; se il tavolo così non entra più dove sta, passa in "Da posizionare" e il messaggio lo dice (BR3). |
| AC10 | Given Elenco e Sala, then mostrano sempre gli stessi tavoli, conteggi e persone. Un tavolo eliminato sparisce dalla Sala (con la conferma e l'Annulla di R-03); ripristinato, da Annulla o da "Eliminati di recente", torna nella stessa posizione con le sue persone se il posto è ancora libero, altrimenti in "Da posizionare". Un tavolo eliminato per sempre non lascia traccia. |
| AC11 | Given due partner, when uno sposta un tavolo, then l'altro vede la nuova posizione ricaricando o tornando alla Sala; per gli spostamenti vince l'ultimo, senza dialogo (BR9). Uno spostamento non fa mai comparire il conflitto, nemmeno a chi modifica o elimina lo stesso tavolo subito dopo; tra due modifiche di nome, capienza o forma resta il dialogo di conflitto esistente. Spostare un tavolo eliminato nel frattempo: "Questo tavolo non c'è più" e sparisce dalla Sala. Se due partner mettono insieme due tavoli nello stesso punto, la Sala li mostra con "Tavoli sovrapposti: spostane uno" finché uno non si sposta (BR4). |
| AC12 | Given un membro con sola lettura, then vede Sala, nomi, "Da posizionare" e pannelli senza trascinamento, presa da tastiera, "Sposta", "Posiziona" né comandi di modifica. RLS resta quella di `guests`; il database rifiuta una sola coordinata, coordinate non intere o fuori dalla sala e forme non ammesse (pgTAP). |
| AC13 | Given la Sala, when il partner usa "Stampa", then la stampa del browser (anche "Salva come PDF") dà un A4 orizzontale con la sala intera con i nomi e, dopo, l'elenco dei tavoli con le persone sedute, senza barra né comandi; forma, nome e "Oltre la capienza" si leggono in bianco e nero (D11). |
| AC14 | Given "Esporta", then `guestTables` nel JSON completo ha in più `shape` (`round`, `rect`, `rect_v`), `posX` e `posY` (o null); `schemaVersion` resta 1; i CSV non cambiano. |
| AC15 | Given la Sala da 320 px in su, then axe è pulito nei 12 temi chiaro e scuro; tavoli e bordo della sala hanno contrasto ≥ 3:1; focus, tavolo preso e punto occupato si vedono anche senza colore; il focus non è mai coperto dalla barra o dall'avviso; la pagina non scorre in orizzontale. Ogni tavolo si sceglie con il dito anche sul telefono (bersaglio o spaziatura ≥ 24 px, misure in `design.md`). |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Posizione = casella in alto a sinistra del tavolo, intera, dentro la sala; entrambe le coordinate o nessuna; nessuna = "Da posizionare". | migrazione R-03, ARC-4 |
| BR2 | Una sola sala per matrimonio, astratta, con griglia fissa: nessuna misura reale; ci stanno almeno circa 40 tavoli rotondi da 10 (misura in `design.md`, fissata al Gate B). | D3, ARC-5 |
| BR3 | La grandezza dipende da forma e capienza (gradini fissi) e comprende lo spazio delle sedie; senza capienza grandezza media. Se cambiando forma o capienza il tavolo esce dalla sala o tocca un altro tavolo, passa in "Da posizionare" con un messaggio; altrimenti resta dov'è. | D9, sviluppatore 2026-12-08 |
| BR4 | Due tavoli non si sovrappongono mai per azione di un partner: trascinamento, frecce, "Sposta", "Posiziona", "Posiziona tutti" e creazione rifiutano un punto occupato. Solo due salvataggi contemporanei dei due partner possono sovrapporli: la Sala lo dice (AC11), il database non lo controlla. | D9, sviluppatore 2026-12-08 |
| BR5 | "Primo spazio libero": il primo, dall'alto e da sinistra, dove il tavolo entra senza toccarne altri; nessuno = sala piena. | proposta |
| BR6 | Forma e posizione non cambiano capienza, persone sedute né conteggi. | R-03 |
| BR7 | Gli spostamenti entrano nell'audit come cambi strutturali (senza nomi di persone), mai in Novità. I nomi sulla mappa sono quelli già visibili in Invitati. | ARC-1, ARC-11 |
| BR8 | Nessun limite nuovo al numero di tavoli: quelli che non entrano restano in "Da posizionare"; la Sala resta fluida con 80 tavoli. | ARC-5, D9 |
| BR9 | Spostare non conta come modifica del tavolo: vince l'ultimo spostamento e la modifica non tocca mai la posizione, così nessuno perde nulla. | ARC-1 |

## Non-functional requirements
- **Accessibilità:** WCAG 2.2 AA, in particolare 2.5.7 (AC8), 2.5.8 (AC15; ≥ 44 px fuori dalla mappa), 2.5.3 (AC2), 2.4.11 (AC15), 4.1.3 (AC6).
- **Prestazioni:** trascinamento fluido con 80 tavoli su un tablet medio; un salvataggio per spostamento o serie di spostamenti.
- **Sicurezza e compatibilità:** RLS unico livello (ADR-0001); migrazione solo additiva (valori ammessi di `shape`, controlli sulle coordinate); nessuna libreria né servizio nuovo; codice vecchio su schema nuovo e codice nuovo su schema vecchio continuano a funzionare (al massimo un messaggio su una scrittura).
- **Test:** unit su griglia, spazio libero, sovrapposizione, bordo e grandezze; pgTAP su AC12 e BR9; e2e crea dalla Sala → trascina su occupato e su libero → tastiera → barra "Sposta" al telefono → Annulla → Mostra nomi → elimina e ripristina → stampa (media print) → esporta, sola lettura, axe.

## Proposta R-16 — Tavolo degli sposi, testimoni e posti al tavolo (D15)
Dalle risposte dello sviluppatore del 2026-12-08 (D3, D6). Se D15 è "no", questi AC entrano in R-06 e la feature passa a L (26 AC).
- **Goal:** ogni invitato ha il suo posto al tavolo, come il segnaposto vero; il tavolo degli sposi c'è sempre, con i testimoni se la coppia lo vuole.
- **AC di massima:** S1 il "Tavolo degli sposi" esiste da subito in ogni matrimonio, con i due sposi seduti (posti con i nomi dei partner, non invitati, fuori dai conteggi degli invitati), non si elimina (D16). S2 una persona si segna "Testimone", quante si vuole; sul tavolo degli sposi "Fai sedere i testimoni qui" sì/no (D17). S3 ogni tavolo mostra i suoi posti numerati attorno, con il nome di chi ci siede (con "Mostra nomi" al posto dei nomi accanto al tavolo). S4 chi viene seduto a un tavolo prende il primo posto libero (D18). S5 spostare una persona su un altro posto, anche di un altro tavolo; su un posto occupato le due persone si scambiano; Annulla. S6 lo stesso dal pannello e da tastiera, senza trascinare ("Cambia posto"). S7 neonati senza posto (D19). S8 capienza ridotta o persona tolta dal tavolo (D20). S9 due partner sullo stesso posto: "Il posto 3 è appena stato occupato", il database ne impedisce due. S10 stampa con chi siede dove, tavolo per tavolo e posto per posto (D21). S11 posto, testimone e tavolo degli sposi nell'esportazione; accessibilità come AC15.
- **Dipende da:** R-06.

## Risposte alle obiezioni F1
- **Accettate:** ARC-1 (BR9, AC11), ARC-2 con la variante senza colonna nuova (`shape` a tre valori, D4), ARC-3 (D13, AC7-AC8), ARC-4 (BR1, AC12), ARC-5 (BR2, BR8), ARC-6 (AC6, AC8), ARC-7 (AC1), ARC-8-ARC-12 (note per il piano); DES-1 (D14), DES-2 (AC1), DES-4 (AC6, AC8), DES-6 (AC15, BR3), DES-7 (AC2), DES-8 (AC5), DES-9 (AC13), DES-10 e DES-11 (AC4, AC6), DES-12 (AC1).
- **Superate dallo sviluppatore:** DES-5 e QD-2 (solo Elenco al telefono): lo sviluppatore vuole la Sala anche sul telefono (D2); resta valido il "niente scorrimento in due direzioni" (AC2). BR4 di prima (sovrapposizioni permesse): ora vietate (D9).
- **Respinte:** DES-3, il pannello affiancato non modale da 1024 px: la sala resterebbe larga 200-400 px (ARC-3) e servirebbe un componente nuovo. Prima opzione di QD-1 (Tab su ogni tavolo): con 80 tavoli sono 80 soste di Tab. Colonna `orientation` di ARC-2: scartata per la variante più economica, uguale per la coppia.

## Decisions
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Dove sta la mappa | confermata dallo sviluppatore il 2026-12-08 ("ok"): vista "Sala" accanto a "Elenco" in Invitati > Tavoli, `?vista=sala`, nessuna voce nuova nella barra. | 2026-12-08 |
| D2 | Telefono | sviluppatore: "no, se puoi fallo anche per mobile". Applicata: Sala a ogni larghezza; sotto 768 px sala intera nella larghezza, spostamento con "Sposta", senza trascinamento (AC2, AC5, AC8). | 2026-12-08 |
| D3 | Modello della sala | sviluppatore: "la forma del tavolo e il numero max si decide quando si crea un tavolo, il tavolo degli sposi è di default ma si puo' scegliere se far sedere al tavolo anche i testimoni o meno (che non necessariamente devono essere per forza uno a testa ma anche di piu) - Pista, buffet e ingresso [...] -> questo non servirà". Applicata: forma e capienza nel modulo di creazione (AC9); sala fissa a griglia per circa 40 tavoli da 10 (BR2); pista, buffet, ingresso fuori; tavolo degli sposi e testimoni in R-16 (D15-D17). | 2026-12-08 |
| D4 | Forme e rotazione | confermata dallo sviluppatore il 2026-12-08 ("ok"): rotondo, rettangolare orizzontale, rettangolare verticale; niente rotazione libera. | 2026-12-08 |
| D5 | Creare dalla mappa | confermata dallo sviluppatore il 2026-12-08 ("non ho capito ma mi sembra ok"). In breve: "Puoi creare un tavolo direttamente dalla mappa: compare nel primo spazio libero e poi lo trascini dove vuoi." | 2026-12-08 |
| D6 | Posti numerati | sviluppatore: "ognuno avrà il proprio posto al tavolo perchè poi ci sarà il suo nome sul posto fisicamente quindi l'app deve riproporre lo stesso comportamento". Applicata: posti per ogni invitato, proposti in R-16 (D15, D18-D21). | 2026-12-08 |
| D7 | Nomi degli invitati | sviluppatore: "non ho capito la differenza, ma si potrebbe fare anche sulla mappa (in maniera non troppo invasiva)". Proposta: interruttore "Mostra nomi", spento all'inizio, che mette i nomi accanto a ogni tavolo (in R-16 accanto a ogni posto); la stampa ha sempre i nomi (AC3). | — |
| D8 | Due partner insieme | confermata dallo sviluppatore il 2026-12-08 ("ok"): vince l'ultimo spostamento, senza conflitti né tempo reale. | 2026-12-08 |
| D9 | Griglia e sovrapposizioni | sviluppatore: "ok ma i tavoli non si possono sovrapporre". Applicata: aggancio alla griglia, frecce 1 casella e Maiusc 5; un punto occupato si rifiuta sempre (AC5, AC6, AC8, BR3, BR4). | 2026-12-08 |
| D10 | Annulla | confermata dallo sviluppatore il 2026-12-08 ("ok"): Annulla per almeno 8 secondi sull'ultimo spostamento o serie; Esc durante lo spostamento. | 2026-12-08 |
| D11 | Stampa ed esportazione | confermata dallo sviluppatore il 2026-12-08 ("ok"): stampa del browser A4 orizzontale, forma e posizione nel JSON. | 2026-12-08 |
| D12 | Tavoli senza posizione | confermata dallo sviluppatore il 2026-12-08 ("ok"): "Da posizionare (N)", "Posiziona", "Posiziona tutti", nessuna sistemazione automatica. | 2026-12-08 |
| D13 | Pannello del tavolo | confermata dallo sviluppatore il 2026-12-08 ("ok"): foglio di oggi più barra "Sposta" sotto la sala. | 2026-12-08 |
| D14 | Tastiera | confermata dallo sviluppatore il 2026-12-08 ("ok"): una sosta di Tab, frecce tra i tavoli, Invio apre, Spazio prende e posa, Esc annulla. | 2026-12-08 |
| D15 | Dividere | proposta: R-06 = la Sala (AC1-AC15, taglia M); nuova voce R-16 "Tavolo degli sposi, testimoni e posti al tavolo" (circa 11 AC, M) subito dopo R-06. Insieme sarebbero 26 AC, taglia L, una PR molto grande. | — |
| D16 | Tavolo degli sposi | proposta: creato da solo in ogni matrimonio, rettangolare orizzontale, nome modificabile, non eliminabile; i due sposi hanno sempre un posto (con i nomi dei partner) e non contano tra gli invitati; la capienza si adatta da sola (sposi + persone sedute), così non è mai "oltre la capienza". | — |
| D17 | Testimoni | proposta: una casella "Testimone" nella scheda della persona (quanti si vuole, filtro "Testimoni"); sul tavolo degli sposi "Fai sedere i testimoni qui" sì/no: sì li siede tutti, anche quelli segnati dopo (chiedendo se qualcuno è già a un altro tavolo, come per i gruppi); no li toglie e restano "Senza tavolo". Alternativa più semplice: nessuna casella, si siedono a mano. | — |
| D18 | Posti | proposta: un tavolo ha tanti posti quanto la capienza, numerati da 1; senza capienza, un posto per ogni persona seduta. Chi viene seduto prende il primo posto libero; chi va oltre la capienza resta "Senza posto" al tavolo. | — |
| D19 | Neonati | proposta: come oggi non occupano posto; si vedono vicino al tavolo ("in braccio"). Per dargli un posto (seggiolone) si registra come bambino. | — |
| D20 | Posti che cambiano | proposta: se la capienza scende, chi era nei posti tolti resta al tavolo "Senza posto" e il modulo lo dice prima di salvare ("2 persone perdono il posto"); chi lascia il tavolo libera il suo posto e gli altri non si spostano. | — |
| D21 | Segnaposto | proposta: la stampa dà chi siede dove (tavolo e posto), utile per preparare i segnaposto; i cartoncini stampabili con i nomi restano fuori. | — |

## Open questions
D7 e D15-D21 in attesa della risposta dello sviluppatore.
