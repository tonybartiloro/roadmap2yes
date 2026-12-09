# FEAT-2026-010 — Sala: disposizione visuale dei tavoli: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "Procedi con r 06" (roadmap R-06 "Sala: disposizione visuale dei tavoli") | — | L (una feature, una PR, sviluppatore 2026-12-08) | in discussion (D1-D26 decise dallo sviluppatore il 2026-12-08) |

## Goal
Oggi i tavoli di R-03 sono un elenco: nome, capienza, persone sedute. Forma e posizione sono già nel database ma nessuno le usa. Con R-06 la coppia vede la sala come una mappa, anche sul telefono. Crea e sposta i tavoli e ritrova la disposizione uguale dall'altro partner. Ogni invitato ha il suo posto al tavolo, come il segnaposto vero. Il tavolo degli sposi c'è sempre, con gli sposi, che sono invitati perché pagano anche loro, e, se la coppia vuole, con i testimoni. Tutto si può fare anche da tastiera e senza trascinare. La richiesta dello sviluppatore è del 2026-11-25 (F1 di FEAT-2026-003), con le aggiunte del 2026-12-08.

## Scope
- **In (AC1-AC28):** una feature, una sola PR e un solo rilascio (D24):
  - **Sala** (AC1-AC2, AC4-AC15): vista "Sala" a ogni larghezza (D1, D2), griglia fissa (D3), forma alla creazione (D3, D4), creazione dalla mappa (D5), tavoli mai sovrapposti per mano della coppia (D9, D26), "Da posizionare" (D12), spostamento a trascinamento, da tastiera e con "Sposta", con Annulla (D10, D13, D14), stampa (D11).
  - **Posti e neonati** (AC3, AC20-AC26): posti numerati, cambio e scambio di posto (D18, D20, D25), i neonati occupano un posto (D19), "Mostra nomi" (D7, D25).
  - **Sposi e testimoni** (AC16-AC19, AC28): tavolo degli sposi (D16), i due sposi come invitati (D22), matrimoni esistenti senza sposi (D23), segno "Testimone" (D17).
- **Insieme:** stampa (AC13), esportazione (AC14) e audit (AC27). La Guida si aggiorna: `invitati.md` (Tavoli, Presenze, sposi), `conferme-di-presenza.md` (sposi senza link), `scelte.md` (sposi nella stima). Testi e layout sono in `design.md`.
- **Out:**
  - pista, buffet, ingresso ("non servirà", sviluppatore);
  - planimetria reale, misure in scala, sala scelta dalla coppia (roadmap, D3);
  - rotazione libera e altre forme (D4);
  - pannello affiancato (D13);
  - zoom dell'app;
  - tempo reale (D8);
  - annullare più passi;
  - trascinare persone sulla mappa (D25);
  - spostamenti automatici dei tavoli (D26);
  - cartoncini segnaposto, PNG/PDF generati dall'app (D11, D21);
  - posto e tavolo nel CSV;
  - qualsiasi collegamento o creazione degli sposi nei matrimoni esistenti: niente comandi né riconoscimento per nome (D23);
  - nuova voce nella barra.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner (`guests`: read, write) | tutto: sala, tavoli, posti, testimoni, preferenze alimentari e note degli sposi, stampa | eliminare il tavolo degli sposi o gli sposi, spostarli ad altri tavoli, cambiarne nome o presenza da Invitati; dati di altri matrimoni |
| membro con sola lettura su `guests` (oggi solo nei test) | vedere sala, posti e nomi, aprire un tavolo, stampare | spostare o modificare: niente trascinamento né comandi, il database rifiuta |
| family, planner (futuri), `anon`, altri matrimoni | nulla, come oggi per Invitati | — |

## User stories
- Come partner, voglio vedere i tavoli disposti in una sala e spostarli, per provare disposizioni diverse prima di decidere.
- Come partner, voglio dare a ogni invitato il suo posto al tavolo, per preparare i segnaposto veri.
- Come partner, voglio il nostro tavolo con noi due e, se vogliamo, con i testimoni.
- Come partner che usa la tastiera o non può trascinare, voglio fare tutto con i tasti o con dei pulsanti.

## Acceptance criteria
### Sala
| # | Criterion |
|---|---|
| AC1 | Given la scheda "Tavoli", then in cima c'è la scelta a segmenti "Vista: Elenco · Sala" (pulsanti radio, non schede annidate), a ogni larghezza; Elenco è la vista predefinita. `?vista=sala` apre Invitati sulla scheda Tavoli con la Sala, anche al ricaricamento e con Indietro. Se la mappa è vuota e c'è solo il tavolo degli sposi da posizionare, la mappa dice "Metti il Tavolo degli sposi per cominciare", con "Posiziona" se c'è la scrittura. |
| AC2 | Given dei tavoli posizionati, then la Sala mostra un rettangolo fisso a griglia (D3), intero nella larghezza dello schermo e senza scorrimento in due direzioni. Ogni tavolo mostra la sua forma, i posti, il nome (accorciato se serve) e "7 / 8 posti", oppure "7 persone" senza capienza. Sul telefono il testo è compatto ("7/8"). "Oltre la capienza" è un segno "!" con la legenda. Il nome accessibile è sempre intero e contiene il testo visibile ("Tavolo degli zii, 7 di 8 posti, 2 senza posto"). La grandezza cresce con la capienza, a gradini, senza scala reale. |
| AC4 | Given tavoli senza posizione, then compaiono in "Da posizionare (N)", in ordine di nome, con "Questi tavoli non hanno ancora una posizione.": sotto la sala, accanto da 1280 px; con 0 tavoli la sezione non c'è. Con la scrittura "Posiziona" mette un tavolo nel primo spazio libero (BR5) e "Posiziona tutti" li mette tutti; per quelli che non entrano un messaggio dice quanti. Aprire la Sala non sposta né salva mai nulla da sola (D12). |
| AC5 | Given la scrittura e uno schermo da 768 px, when il partner trascina un tavolo (mouse, penna o dito), then il tavolo segue il puntatore, si aggancia alla griglia e non esce dalla sala. Sopra un altro tavolo il punto è segnato "Occupato" (non solo col colore): rilasciando lì, il tavolo torna dov'era con "Qui c'è già un altro tavolo" (D9). Su un punto libero si salva al rilascio, con "Tavolo 3 spostato" e Annulla per almeno 8 secondi (D10). Esc lo riporta dov'era. Un clic o un tocco senza movimento apre il pannello. Sotto 768 px non si trascina: si usa "Sposta" (AC8). |
| AC6 | Given la tastiera, then la sala è una sola sosta di Tab: le frecce portano il focus da un tavolo all'altro in ordine di sala e Invio apre il pannello. Con la scrittura, Spazio prende il tavolo. Le frecce lo spostano di una casella (Maiusc + freccia di 5): si ferma al bordo e può passare sopra altri tavoli. Spazio o Invio lo posa, Esc lo riporta dov'era. Sopra un altro tavolo non si posa: compare "Qui c'è già un altro tavolo" e il tavolo resta preso (D9, D14). Ogni passo si annuncia in una sola regione ("Tavolo 3: colonna 5, riga 2", "occupato"). Posare salva una volta e dà un solo avviso con Annulla. |
| AC7 | Given un tavolo, when il partner lo sceglie, then si apre il pannello di oggi (foglio modale a ogni larghezza, D13) con i posti e le persone (AC20) e i comandi di R-03 (Aggiungi persone, Aggiungi un gruppo intero, Rimuovi dal tavolo, Modifica, Elimina) più "Sposta". Dove un comando manca c'è una frase breve che dice perché, mai un pulsante disattivato senza spiegazione. Mappa e conteggi si aggiornano subito. Chiudendo il pannello il focus torna sul tavolo. |
| AC8 | Given la scrittura, when il partner usa "Sposta", then il pannello si chiude e sotto la sala compare una barra non modale con quattro frecce (≥ 44 × 44 px) e "Fatto". Il tavolo resta visibile, mai coperto dalla barra, ed evidenziato anche senza colore; ogni passo si annuncia come in AC6. Con "Fatto" su un punto libero il tavolo si salva una volta, compare un solo avviso con Annulla (che lo riporta dov'era prima della serie) e il focus torna sul tavolo. Su un punto occupato compare "Qui c'è già un altro tavolo" e la barra resta. Esc annulla la serie. |
| AC9 | Given la scrittura, when il partner crea un tavolo, dalla Sala o dall'Elenco, then il modulo di R-03 (nome max 60, capienza 1-50 facoltativa) chiede anche la "Forma": Rotondo (predefinito), Rettangolare orizzontale o Rettangolare verticale (D3). Creato dalla Sala, il tavolo va nel primo spazio libero e riceve il focus; se la sala è piena va in "Da posizionare" e un messaggio lo dice. Forma e capienza si cambiano anche dopo, da Modifica (D26 se il tavolo cresce). |
| AC10 | Given Elenco e Sala, then mostrano sempre gli stessi tavoli, posti, conteggi e persone. Un tavolo eliminato sparisce dalla Sala, con la conferma e l'Annulla di R-03. Ripristinato (da Annulla o da "Eliminati di recente"), torna nella stessa posizione se è libera, altrimenti in "Da posizionare", e le persone tornano ai loro posti (BR11). Un tavolo eliminato per sempre non lascia traccia. |
| AC11 | Given due partner, when uno sposta un tavolo, then l'altro vede la nuova posizione ricaricando o tornando alla Sala; vince l'ultimo spostamento, senza dialogo e senza conflitti con le modifiche (BR9). Tra due modifiche di nome, capienza o forma resta il dialogo di conflitto esistente. Spostare un tavolo eliminato nel frattempo dà "Questo tavolo non c'è più" e il tavolo sparisce dalla Sala. Tavoli che si toccano per un salvataggio contemporaneo o perché un tavolo è cresciuto restano dove sono: la Sala mostra "Il Tavolo 3 tocca il Tavolo 5: spostane uno" con "Sposta" (D26). |
| AC12 | Given un membro con sola lettura, then vede Sala, posti, nomi, "Da posizionare" e pannelli, ma senza trascinamento, presa da tastiera, "Sposta", "Posiziona", "Cambia posto", interruttori dei testimoni né comandi di modifica. RLS resta quella di `guests`. Il database rifiuta (pgTAP): una sola coordinata; coordinate non intere o fuori dalla sala; forme non ammesse. |
| AC13 | Given la Sala, when il partner usa "Stampa", then la stampa del browser (anche "Salva come PDF") dà un A4 orizzontale, leggibile in bianco e nero (D11, D21). Prima viene la sala intera, con nomi e numeri dei tavoli e i numeri dei posti. Poi l'elenco tavolo per tavolo e posto per posto ("1 · Mario Rossi"), con "Senza posto" in fondo a ogni tavolo. Barra e comandi non si stampano. |
| AC14 | Given "Esporta", then il JSON completo ha in più, in `guestTables`: `shape` (`round`, `rect`, `rect_v`), `posX` e `posY` (o null), `spouses` (true solo per il tavolo degli sposi), `seatWitnesses`. In `guests`: `seat` (o null), `witness` e `spouse` (`A`, `B` o null). `schemaVersion` resta 1. Il CSV degli invitati non cambia e non contiene i due sposi. |
| AC15 | Given Sala e posti, da 320 px in su, then axe è pulito nei 12 temi, chiari e scuri, e tavoli, posti e bordo della sala hanno contrasto ≥ 3:1. Focus, tavolo preso, posto scelto, punto occupato, "Senza posto" e "Sposi" si vedono anche senza colore. Il focus non è mai coperto da barra o avvisi e la pagina non scorre in orizzontale. Ogni tavolo si sceglie con il dito anche a 320 px (lato ≥ 24 px; griglia e gradini in `design.md`, fissati al Gate B). |

### Sposi e testimoni
| # | Criterion |
|---|---|
| AC16 | Given un matrimonio, nuovo o esistente, then c'è sempre un solo "Tavolo degli sposi", rettangolare orizzontale, primo nell'Elenco, all'inizio in "Da posizionare" (AC1). Nome, forma e posizione si cambiano. Non si elimina: c'è la frase "Il tavolo degli sposi non si elimina." e anche il database lo rifiuta. Non ha il campo Capienza: c'è un posto per ogni persona seduta (D16). |
| AC17 | Given un matrimonio creato dopo il rilascio, then Invitati ha da subito i due sposi con il segno "Sposi": adulti, ognuno dal lato del proprio partner, seduti al tavolo degli sposi ai posti 1 e 2 (D22). Le regole sotto valgono per ogni sposo che esiste, anche se è stato impostato a mano (D23).<br>**Nomi:** sono quelli dei partner in Opzioni. Se un nome manca c'è un nome provvisorio (testo in `design.md`) finché non si scrive; vale anche se il partner B non esiste ancora (BR12).<br>**Conteggi:** contano come tutti gli invitati nei totali, tra i "Sì" di Presenze e nella stima della location. La lista è "vuota" quando non c'è nessuno oltre agli sposi: in quel caso lo stato vuoto di Invitati e la fascia di invitati di Opzioni e della stima restano come oggi (BR13).<br>**Presenza e link:** la presenza è sempre "Sì". Non hanno link e restano fuori da "Crea link per tutti", dalla coda "Invia i link" e da "Segna presenza"; le azioni di massa li saltano e dicono quanti.<br>**Limiti:** non si eliminano, non entrano in un gruppo e non cambiano tavolo, e il posto cambia solo al loro tavolo. Preferenze alimentari e note si scrivono come per gli altri. |
| AC18 | Given la scheda di una persona, when il partner spunta "Testimone", then la persona mostra il segno "Testimone" in testo. I testimoni possono essere quanti si vuole e il filtro "Testimoni" mostra solo loro. Agli sposi il segno non si mette. |
| AC19 | Given il tavolo degli sposi, then l'interruttore "Fai sedere i testimoni qui" ha sotto una descrizione aggiornata ("3 testimoni, 1 siede altrove"; con 0: "Nessun testimone: segnalo dalla scheda di una persona.").<br>**Acceso:** quando il partner lo accende, tutti i testimoni si siedono qui; se qualcuno siede altrove l'app chiede "Sposta / Lascia dove sono". Con la scelta attiva, chi viene segnato testimone dopo si siede qui; chi non è più testimone resta dov'è.<br>**Spento:** quando lo spegne, i testimoni seduti qui passano in "Senza tavolo", con Annulla per almeno 8 secondi che rimette anche i posti (D17). |
| AC28 | Given un matrimonio che esiste già al rilascio, then dopo la migrazione c'è il tavolo degli sposi, ma l'app non crea nessuno sposo: invitati, totali, Presenze e stima della location restano uguali, e nessuna riga ha il segno "Sposi" (D23).<br>**Tavolo degli sposi:** ha i posti 1 e 2 "liberi" (BR16) e, come gli altri tavoli, si può posizionare, ci si possono sedere persone e si può accendere "Fai sedere i testimoni qui"; chi ci viene seduto in automatico parte dal posto 3.<br>**Niente richieste:** nessun avviso, passo o comando chiede di indicare gli sposi.<br>**Senza errori:** Sala, posti, stampa ed esportazione funzionano anche senza sposi (`spouse` sempre null). |

### Posti
| # | Criterion |
|---|---|
| AC3 | Given la Sala da 768 px in su, when il partner attiva "Mostra nomi" (spento all'inizio; la scelta resta sul dispositivo), then i posti occupati mostrano il nome (nome e iniziale del cognome) dove entra senza coprire altro. Dove non entra resta il numero del posto. L'interruttore c'è solo se almeno un tavolo può mostrare i nomi. Sul telefono i nomi sono nel pannello (D7, D25). |
| AC20 | Given un tavolo, then i posti sono numerati da 1 e disegnati attorno al tavolo (sulla mappa come segni, nel pannello come elenco "1 · Mario Rossi", "4 · libero"). Ci sono tanti posti quanti la capienza. Senza capienza, e al tavolo degli sposi, ci sono tanti posti quanto il più alto tra il numero di posto usato e le persone sedute; i buchi sono "libero". Il tavolo degli sposi ha sempre almeno 2 posti (BR16). Chi siede oltre la capienza è nella sezione "Senza posto (N)" del pannello, con "Oltre la capienza"; sulla mappa c'è il segno "!" (D18). |
| AC21 | Given la scrittura, when una persona viene seduta a un tavolo (Aggiungi persone, gruppo intero, Assegna a tavolo, testimoni, importazione, ripristino), then prende il primo posto libero, cioè quello con il numero più basso; un gruppo intero occupa i posti in ordine di lista. Quando una persona lascia il tavolo (rimossa, spostata, eliminata), il suo posto si libera e gli altri non si spostano (D20). |
| AC22 | Given la scrittura e il pannello di un tavolo, when il partner trascina una persona per la maniglia (≥ 44 px) su un altro posto dello stesso tavolo, then durante il trascinamento il posto dice "Libero" o "Scambia con Anna" (in testo). Al rilascio la persona va lì o le due si scambiano. Poi compare "Mario Rossi al posto 4, Anna Bianchi al posto 2" con Annulla per almeno 8 secondi, che rimette tutti e due; la stessa frase si annuncia. Sulla mappa le persone non si trascinano (D25). |
| AC23 | Given la scrittura, when il partner usa "Cambia posto" su una persona (nel pannello, anche in "Senza posto", o nella sua scheda), then sceglie tavolo e posto da un elenco che dice per ogni posto "libero" o "occupato da Anna: vi scambiate". Il risultato e l'Annulla sono come in AC22. Funziona a ogni larghezza, da tastiera e con un lettore di schermo; è l'unico modo per cambiare posto tra due tavoli. |
| AC24 | Given un neonato seduto a un tavolo, then occupa un posto come tutti: conta nei posti occupati, in "Oltre la capienza" e nel riepilogo dei tavoli. La riga "Neonati: 1 (non occupano posto)" sparisce. Anche in Presenze i "posti" contano i neonati. Il prezzo della location per i neonati non cambia. Con i dati di oggi un tavolo può passare oltre la capienza: lo dice come sempre, senza spostare nessuno (D19). |
| AC25 | Given la scrittura, when il partner abbassa la capienza e qualcuno siede nei posti tolti, then sopra "Salva" un avviso, che non blocca, li nomina ("Mario Rossi, Anna Bianchi e altri 2 perdono il posto"). Dopo il salvataggio compare "2 persone sono senza posto" e quelle persone restano al tavolo "Senza posto". Alzando la capienza i posti nuovi sono liberi e nessuno si sposta. Cambiare forma non cambia i numeri dei posti (D20). |
| AC26 | Given due partner, when scelgono lo stesso posto insieme o il posto è cambiato da quando l'hanno visto, then vince il primo. L'altro vede "Il posto 3 è appena stato occupato" e la vista si aggiorna, senza errori generici. Cambiare posto non fa comparire il conflitto a chi sta modificando quella persona. Il database rifiuta (pgTAP): due persone sullo stesso posto; un posto senza tavolo o oltre la capienza; un secondo tavolo degli sposi; l'eliminazione del tavolo degli sposi o di uno sposo; uno sposo in un gruppo, a un altro tavolo o con presenza diversa da "Sì"; il segno testimone su uno sposo. |
| AC27 | Given le modifiche, then l'audit registra posizione, forma, posto, testimone e sposo come dati strutturali, come oggi tavolo, gruppo e categoria, senza nomi, note né preferenze (test sulle colonne ammesse). Niente di tutto questo entra in Novità. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Posizione = casella intera in alto a sinistra del tavolo, dentro la sala. Ci sono entrambe le coordinate o nessuna; se non ce n'è nessuna, il tavolo è "Da posizionare". | ARC-4 |
| BR2 | Una sola sala per matrimonio, astratta, a griglia fissa, dove entrano almeno circa 40 tavoli rotondi da 10 (griglia in `design.md`, fissata al Gate B). | D3, ARC-5, DES-13 |
| BR3 | La grandezza dipende da forma e capienza, a gradini, sedie comprese; senza capienza dipende dai posti di AC20. | D3 |
| BR4 | La coppia non sovrappone mai due tavoli con un'azione di posizione: trascinamento, frecce, "Sposta", "Posiziona", "Posiziona tutti" e creazione rifiutano un punto occupato. Restano solo due casi: salvataggi contemporanei e un tavolo che cresce. In tutti e due l'avviso di AC11 dice quali tavoli si toccano e il tavolo si disegna fermo al bordo. L'app non sposta mai un tavolo da sola e il database non controlla le sovrapposizioni. | D9, D26 |
| BR5 | "Primo spazio libero" = il primo, dall'alto e da sinistra, dove il tavolo entra senza toccarne altri; se non ce n'è, la sala è piena. | proposta |
| BR6 | Forma e posizione non cambiano capienza, persone sedute né conteggi. | R-03 |
| BR7 | Una persona ha al massimo un tavolo e un posto, e il posto c'è solo se c'è il tavolo. "Senza posto" vuol dire seduta al tavolo ma oltre i posti. | R-03, D18 |
| BR8 | Nessun limite nuovo al numero di tavoli: quelli che non entrano restano in "Da posizionare". La Sala resta fluida con 80 tavoli e 800 posti. | ARC-5 |
| BR9 | Cambiare posizione o posto non conta come modifica del tavolo o della persona: vince l'ultimo e nessun dialogo di conflitto. Cambiare tavolo resta una modifica, come oggi. | ARC-1, ARC-20 |
| BR10 | I neonati occupano un posto al tavolo (cambia R-03); i conteggi per categoria e i prezzi della location non cambiano. | D19 |
| BR11 | Ripristinando una persona o un tavolo, la persona torna al suo posto se è libero, altrimenti va al primo libero, altrimenti resta "Senza posto". | D20 |
| BR12 | Ogni partner ha al più uno sposo, anche senza account del partner B. Il nome segue quello di Opzioni e si cambia solo lì. | D22, ARC-15 |
| BR15 | Nei matrimoni esistenti l'app non crea mai sposi, quindi nessun doppione. Uno sposo vi si imposta solo con un'operazione sui dati fatta una volta sola, fuori dall'app. Nessun nome reale in codice, migrazioni o seed (repo pubblico). | D23, `project.md` |
| BR16 | Il tavolo degli sposi ha sempre almeno 2 posti; l'1 e il 2 restano agli sposi, anche quando non ci sono ancora. Chi non è sposo, seduto in automatico, parte dal 3; a mano ("Cambia posto") chiunque può scegliere l'1 o il 2. Uno sposo prende l'1 (partner A) o il 2 (partner B) se è libero, altrimenti il primo libero; nessun altro si sposta. | D20, plan P6 (F2, PO-1) |
| BR13 | Dove oggi conta "lista vuota" (stato vuoto di Invitati, fascia di invitati in Opzioni e nella stima della location), vuota vuol dire nessun invitato oltre agli sposi. | ARC-17 |
| BR14 | Prima assegnazione dei posti a chi è già seduto: in ordine di cognome e nome, fino alla capienza; gli altri restano "Senza posto". | ARC-22 |

## Non-functional requirements
- **Accessibilità:** WCAG 2.2 AA, in particolare 2.5.7 (AC8, AC23), 2.5.8 (AC15; ≥ 44 px fuori dalla mappa), 2.5.3 (AC2), 2.4.11 (AC8, AC15), 4.1.3 (AC6, AC22).
- **Prestazioni:** trascinamento fluido con 80 tavoli su un tablet medio; un salvataggio per spostamento o per serie.
- **Sicurezza e compatibilità:**
  - RLS resta l'unico livello di autorizzazione (ADR-0001). Serve un ADR nuovo per le righe create dal sistema e non eliminabili e per i posti assegnati dal database (ARC-25).
  - Migrazioni solo additive. Quella degli sposi va solo in avanti: annullarla a mano cancellerebbe sposi, risposte, posti e preferenze, quindi va decisa al Gate B.
  - Le regole sugli sposi valgono anche per il codice vecchio, durante il rilascio o un ritorno indietro: gli sposi non ricevono mai un link e le azioni di massa non falliscono per colpa loro.
  - Il codice nuovo su schema vecchio continua a funzionare (Invitati, Presenze, Esporta).
  - Nessuna libreria né servizio nuovo; nel seed e nei test solo dati finti.
- **Test:** unit su griglia, spazio libero, contatto tra tavoli, grandezze, posti e scambi. pgTAP su AC12, AC26, AC27, BR9 e ARC-13. e2e:
  - Sala: crea → trascina su occupato e su libero → tastiera → "Sposta" al telefono → Annulla;
  - posti: siedi → cambia posto e scambia → riduci la capienza;
  - matrimonio esistente senza sposi (AC28); testimoni al tavolo degli sposi; sposi nei conteggi e nella stima;
  - stampa (media print) ed esportazione;
  - sola lettura, axe.
  - Budget dei test: tutti i test che contano invitati o tavoli vanno aggiornati, perché il seed avrà gli sposi (ARC-22).

## Risposte alle obiezioni F1
- **Primo giro, accettate:** ARC-1-ARC-12 (ARC-2 nella variante `shape` a tre valori); DES-1, DES-2, DES-4, DES-6-DES-12.
- **Primo giro, superate dallo sviluppatore:** DES-5 e QD-2, la Sala solo sull'Elenco sul telefono (D2).
- **Primo giro, respinte:** DES-3, il pannello affiancato (la sala resterebbe larga 200-400 px); la prima opzione di QD-1 (80 soste di Tab).
- **Secondo giro, accettate:**
  - ARC-13, ARC-14, ARC-15 (meccanismo per il piano; nel brief: AC17, AC26, BR12, NFR);
  - ARC-16 (il "Sì" degli sposi è una risposta salvata, AC17);
  - ARC-17 (BR13);
  - ARC-18, ARC-19 (AC21, AC26; l'Annulla rimette anche i posti);
  - ARC-20 (BR9);
  - ARC-21 (D26);
  - ARC-22 (BR14, NFR);
  - ARC-23 (AC27, che cambia: i dati nuovi sono strutturali);
  - ARC-24 (AC20);
  - ARC-25 solo in parte: lo sviluppatore vuole una sola PR (D24) e AC22 resta, solo nel pannello (D25);
  - DES-13 (AC2, AC15, BR2), DES-14 (AC3), DES-15 (AC22, D25), DES-16 (AC22), DES-17 (AC20), DES-18 (AC1), DES-20 (AC8), DES-21 (AC19), DES-22 (AC7), DES-23 (AC25), DES-24 (AC13).
- **Secondo giro, respinta:** DES-19 / QD-5, cioè spostare da solo al punto libero più vicino un tavolo che cresce. Contraddice "nulla si sposta da solo" (D12, confermata) e BR9: scriverebbe una posizione decisa su dati che possono essere vecchi. Basta un solo meccanismo, l'avviso di AC11 con "Sposta" (D26).
- **Secondo giro, non applicato:** il taglio della regola di AC19 "chi viene segnato testimone dopo si siede qui" proposto in ARC-25. Si tiene, perché è la scelta che lo sviluppatore ha chiesto; è il primo taglio se la PR cresce troppo.

## Allineamenti F2 (2026-12-08)
Nessun cambio di scope rispetto al Gate A; sono solo allineamenti con il piano, dopo la review `reviews/f2-product-owner.md`:
- **PO-1:** AC20, AC28 e BR16 seguono il piano (P6). Al tavolo degli sposi i posti 1-2 sono degli sposi e l'assegnazione automatica parte dal 3.
- **PO-6:** in D23 lo script una tantum generico sta nel repository, senza nomi né id.

## Decisions
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Dove sta la mappa | confermata dallo sviluppatore il 2026-12-08 ("ok"): vista "Sala" accanto a "Elenco" in Invitati > Tavoli, `?vista=sala`. | 2026-12-08 |
| D2 | Telefono | sviluppatore: "no, se puoi fallo anche per mobile". Sala a ogni larghezza; sotto 768 px senza trascinamento. | 2026-12-08 |
| D3 | Modello della sala | sviluppatore: "la forma del tavolo e il numero max si decide quando si crea un tavolo, il tavolo degli sposi è di default ma si puo' scegliere se far sedere al tavolo anche i testimoni o meno (che non necessariamente devono essere per forza uno a testa ma anche di piu) - Pista, buffet e ingresso [...] -> questo non servirà". Applicata in AC9, AC16, AC19, BR2. | 2026-12-08 |
| D4 | Forme | confermata dallo sviluppatore il 2026-12-08 ("ok"): rotondo, rettangolare orizzontale, rettangolare verticale. | 2026-12-08 |
| D5 | Creare dalla mappa | confermata dallo sviluppatore il 2026-12-08 ("non ho capito ma mi sembra ok"). | 2026-12-08 |
| D6 | Posti numerati | sviluppatore: "ognuno avrà il proprio posto al tavolo perchè poi ci sarà il suo nome sul posto fisicamente quindi l'app deve riproporre lo stesso comportamento". Applicata in AC20-AC26. | 2026-12-08 |
| D7 | Nomi sulla mappa | confermata dallo sviluppatore il 2026-12-08: "Mostra nomi", spento all'inizio (dove entrano: D25). | 2026-12-08 |
| D8 | Due partner insieme | confermata dallo sviluppatore il 2026-12-08 ("ok"). | 2026-12-08 |
| D9 | Sovrapposizioni | sviluppatore: "ok ma i tavoli non si possono sovrapporre". Applicata in AC5, AC6, AC8, BR4 (vedi D26). | 2026-12-08 |
| D10-D14 | Annulla, stampa, Da posizionare, pannello, tastiera | confermate dallo sviluppatore il 2026-12-08 ("ok"). | 2026-12-08 |
| D15 | Dividere | sviluppatore: "ok solo una feature". Nessuna voce nuova di roadmap. | 2026-12-08 |
| D16 | Tavolo degli sposi | confermata dallo sviluppatore il 2026-12-08: creato da solo, non eliminabile, capienza che si adatta. | 2026-12-08 |
| D17 | Testimoni | confermata dallo sviluppatore il 2026-12-08: segno "Testimone", quanti si vuole; "Fai sedere i testimoni qui" sì/no. | 2026-12-08 |
| D18 | Posti | confermata dallo sviluppatore il 2026-12-08. | 2026-12-08 |
| D19 | Neonati | sviluppatore: "in realtà al tavolo occupano comunque un posto". Applicata in AC24, BR10. | 2026-12-08 |
| D20 | Posti che cambiano | confermata dallo sviluppatore il 2026-12-08. | 2026-12-08 |
| D21 | Segnaposto | confermata dallo sviluppatore il 2026-12-08: la stampa dice chi siede dove; niente cartoncini. | 2026-12-08 |
| D22 | Gli sposi come invitati | sviluppatore: "in realtà gli sposi sono anche invitati perche pagano anche loro"; poi "il resto confermo". Confermata dallo sviluppatore il 2026-12-08: non si eliminano, siedono sempre al tavolo degli sposi, presenza sempre "Sì", senza link, fuori dal CSV (AC17). | 2026-12-08 |
| D23 | Sposi già inseriti a mano | sviluppatore, alla domanda "Vi siete già aggiunti voi due come invitati?": "si, siamo tony e jessica". Poi: "puoi gia farlo tu perche ti ho detto che siamo tony e jessica" e "non fare nulla in automatico, ti chiedevo di farlo da solo visto che hai accesso al database ma non deve essere una 'feature' dell'app.. era una cosa oneshoot". Confermata dallo sviluppatore il 2026-12-08: nei matrimoni esistenti l'app non crea sposi e non ha comandi per collegarli (AC28, BR15). Lavoro di rilascio, non un AC: subito dopo la migrazione in produzione il coordinatore trasforma le due righe che lo sviluppatore ha già in lista nei due sposi, con un'operazione sui dati fatta una volta sola, solo con l'OK esplicito dello sviluppatore in quel momento. Lo script nel repository è generico, senza nomi né id; gli id e i valori di ripristino restano fuori dal repository (F2, PO-6). | 2026-12-08 |
| D24 | Rilasci | sviluppatore: "no tutto uno". Una PR e un rilascio. | 2026-12-08 |
| D25 | Nomi e trascinamento sui posti piccoli | confermata dallo sviluppatore il 2026-12-08 ("il resto confermo"): nomi sulla mappa solo dove entrano; persone trascinabili solo nel pannello; tra tavoli e sul telefono "Cambia posto". | 2026-12-08 |
| D26 | Tavolo che cresce e tocca un altro | confermata dallo sviluppatore il 2026-12-08 ("il resto confermo"): nessuno spostamento automatico, avviso con "Sposta". | 2026-12-08 |

## Open questions
Nessuna.
