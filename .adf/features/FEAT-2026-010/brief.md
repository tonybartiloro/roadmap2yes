# FEAT-2026-010 — Sala: disposizione visuale dei tavoli: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "Procedi con r 06" (roadmap R-06 "Sala: disposizione visuale dei tavoli") | — | M (al limite di L) | in discussion (obiezioni F1 risolte; D1-D14 proposte, da confermare al Gate A) |

## Goal
Oggi i tavoli di R-03 sono un elenco: nome, capienza, persone sedute. Forma e posizione sono già nel database ma nessuno le usa. Con R-06 la coppia vede la sala come una mappa, crea e sposta i tavoli finché la disposizione la convince, e la ritrova uguale dall'altro partner. Tutto si può fare anche da tastiera e senza trascinare. La richiesta dello sviluppatore è del 2026-11-25 (F1 di FEAT-2026-003): tavoli "visuali e riorganizzabili in una stanza virtuale".

## Scope
- **In:** AC1-AC14 in una sola PR: vista "Sala" dentro Invitati > Tavoli, da 768 px (D1, D2); sala astratta fissa a griglia (D3); forma rotonda, rettangolare orizzontale o verticale (D4); creazione dalla mappa (D5); tavoli "Da posizionare" (D12); spostamento a trascinamento, da tastiera e con la barra "Sposta", con Annulla (D9, D10, D13, D14); pannello del tavolo di oggi (D13); stampa (D11); forma e posizione nell'esportazione JSON. Aggiornamento della sezione "Tavoli" di `docs/functional/invitati.md`. Testi e layout in `design.md`.
- **Out:** Sala sul telefono (D2); posti numerati e posto del singolo invitato (D6); elementi della sala che non sono tavoli, come pista, buffet o ingresso (D3); planimetria reale, misure in scala, dimensioni della sala scelte dalla coppia (roadmap, D3); rotazione libera e altre forme (D4); pannello affiancato non modale (D13); zoom; aggiornamento in tempo reale (D8); annullare più passi; PNG/PDF generati dall'app, CSV della sala (D11); avvisi di sovrapposizione (D9); nuova voce nella barra.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner (`guests`: read, write) | tutto: vedere la sala, creare, spostare, modificare, eliminare tavoli, sedere persone, stampare | modificare dati di un altro matrimonio |
| membro con sola lettura su `guests` (oggi solo nei test) | vedere la sala, aprire un tavolo, stampare | spostare o modificare: niente trascinamento né comandi, il database rifiuta |
| family, planner (futuri), `anon`, altri matrimoni | nulla, come oggi per Invitati | — |

## User stories
- Come partner, voglio vedere i tavoli disposti in una sala e spostarli, per provare disposizioni diverse prima di decidere.
- Come partner, voglio che la disposizione resti salvata e uguale per entrambi, per non rifarla.
- Come partner che usa la tastiera o non può trascinare, voglio spostare i tavoli con i tasti o con dei pulsanti.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given la scheda "Tavoli" da 768 px, then in cima c'è la scelta a segmenti "Vista: Elenco · Sala" (gruppo di pulsanti radio, non schede annidate; Elenco predefinito). `?vista=sala` apre Invitati sulla scheda Tavoli con la Sala, anche al ricaricamento e con Indietro. Sotto 768 px la scelta non c'è: si vede l'Elenco con "La sala si vede da tablet o computer", anche con `?vista=sala` (D2). Senza tavoli la Sala mostra lo stato vuoto dell'Elenco con "Crea tavolo" (solo con la scrittura). |
| AC2 | Given dei tavoli posizionati, then la Sala mostra un rettangolo fisso a griglia (D3) e ogni tavolo con la sua forma, il nome (accorciato se serve), "7 / 8 posti" o "7 persone" senza capienza e "Oltre la capienza" in testo; i neonati non occupano posto, come nell'Elenco. Il nome accessibile contiene il testo visibile ("Tavolo degli zii, 7 di 8 posti"). La grandezza cresce con la capienza, a gradini, senza scala reale; ogni tavolo è almeno 24 × 24 px (BR3). |
| AC3 | Given tavoli senza posizione, then compaiono in "Da posizionare (N)", in ordine di nome, sotto la sala (accanto da 1280 px), con "Questi tavoli non hanno ancora una posizione."; con 0 tavoli la sezione non c'è. Con la scrittura "Posiziona" mette un tavolo nella prima casella libera (BR5) e "Posiziona tutti" li mette tutti; quelli che non entrano restano lì e un messaggio dice quanti. Aprire la Sala non sposta né salva mai nulla da sola (D12). |
| AC4 | Given la scrittura, when il partner trascina un tavolo (mouse, penna o dito), then il tavolo segue il puntatore, si aggancia alla griglia, non esce dalla sala e si salva al rilascio; Esc durante il trascinamento lo riporta dov'era senza salvare. Un clic o tocco senza movimento apre il pannello, un trascinamento no (soglia in `design.md`). Dopo il rilascio compare "Tavolo 3 spostato" con Annulla per almeno 8 secondi, che lo rimette dov'era (D10). |
| AC5 | Given la tastiera, then la sala è una sola sosta di Tab; le frecce portano il focus da un tavolo all'altro in ordine di sala e Invio apre il pannello. Con la scrittura, Spazio prende il tavolo, le frecce lo spostano di una casella (Maiusc + freccia di 5, fermo al bordo), Spazio o Invio lo posa ed Esc lo riporta dov'era (D14). Prendere, ogni passo e posare si annunciano in una sola regione ("Tavolo 3: colonna 5, riga 2"); posare salva una volta e dà un solo avviso con Annulla, senza annunci doppi. |
| AC6 | Given un tavolo, when il partner lo sceglie, then si apre il pannello di oggi (foglio modale, a ogni larghezza; D13) con le persone sedute e i comandi di R-03 (Aggiungi persone, Aggiungi un gruppo intero, Rimuovi dal tavolo, Modifica, Elimina) più "Sposta"; i conteggi sulla mappa si aggiornano subito. Chiudendolo il focus torna sul tavolo. |
| AC7 | Given la scrittura, when il partner usa "Sposta", then il pannello si chiude e sotto la sala compare una barra non modale con quattro frecce (≥ 44 × 44 px) e "Fatto"; il tavolo resta visibile ed evidenziato anche senza colore, e ogni passo si annuncia come in AC5. "Fatto" salva una volta, dà un solo avviso con Annulla (che riporta il tavolo dov'era prima della serie) e rimette il focus sul tavolo; Esc annulla la serie. È l'alternativa a un solo puntatore e per chi usa un lettore di schermo. |
| AC8 | Given la scrittura, when il partner usa "Crea tavolo" dalla Sala, then il modulo di R-03 (nome max 60, capienza 1-50 facoltativa) ha in più "Forma": Rotondo (predefinito), Rettangolare orizzontale, Rettangolare verticale; il tavolo nuovo va nella prima casella libera, compare con il focus. La forma si cambia anche da Modifica, nella Sala e nell'Elenco. Sala piena: il tavolo va in "Da posizionare" e un messaggio lo dice. |
| AC9 | Given Elenco e Sala, then mostrano sempre gli stessi tavoli e gli stessi conteggi. Un tavolo eliminato sparisce dalla Sala (con la conferma e l'Annulla di R-03); ripristinato, da Annulla o da "Eliminati di recente", torna nella stessa posizione con le sue persone. Un tavolo eliminato per sempre non lascia traccia. |
| AC10 | Given due partner, when uno sposta un tavolo, then l'altro vede la nuova posizione ricaricando o tornando alla Sala; per gli spostamenti vince l'ultimo, senza dialogo (BR9). Uno spostamento non fa comparire il conflitto a nessuno, nemmeno a chi modifica o elimina lo stesso tavolo subito dopo; tra due modifiche di nome, capienza o forma resta il dialogo di conflitto esistente. Spostare un tavolo eliminato nel frattempo: "Questo tavolo non c'è più" e sparisce dalla Sala. |
| AC11 | Given un membro con sola lettura, then vede Sala, "Da posizionare" e pannelli senza trascinamento, presa da tastiera, "Sposta", "Posiziona" né comandi di modifica. RLS resta quella di `guests`; il database rifiuta una sola coordinata, coordinate non intere o fuori dalla sala e forme non ammesse (pgTAP). |
| AC12 | Given la Sala, when il partner usa "Stampa", then la stampa del browser (anche "Salva come PDF") dà un A4 orizzontale con la sala intera e, dopo, l'elenco dei tavoli con le persone sedute, senza barra né comandi; forma, nome e "Oltre la capienza" si leggono in bianco e nero (D11). |
| AC13 | Given "Esporta", then `guestTables` nel JSON completo ha in più `shape` (`round`, `rect`, `rect_v`), `posX` e `posY` (o null); `schemaVersion` resta 1; i CSV non cambiano. |
| AC14 | Given la Sala, then axe è pulito nei 12 temi chiaro e scuro; tavoli e bordo della sala hanno contrasto ≥ 3:1, focus, tavolo preso e tavolo in spostamento si vedono anche senza colore; il focus non è mai coperto dalla barra o dall'avviso; da 768 px la pagina non scorre in orizzontale. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Posizione = casella in alto a sinistra del tavolo, intera, dentro la sala; entrambe le coordinate o nessuna; nessuna = "Da posizionare". | migrazione R-03, ARC-4 |
| BR2 | Una sola sala per matrimonio, astratta, con griglia fissa: nessuna misura reale; ci stanno almeno circa 40 tavoli rotondi da 10 senza sovrapporsi (misura in `design.md`, fissata al Gate B). | D3, ARC-5 |
| BR3 | La grandezza dipende da forma e capienza (gradini fissi); senza capienza grandezza media. Se un tavolo cresce e non entra più, si disegna fermo al bordo, senza salvare nulla. | ARC-4, DES-6 |
| BR4 | I tavoli possono sovrapporsi: l'ultimo spostato sta sopra; con la tastiera ogni tavolo resta raggiungibile. | D9, DES-7 |
| BR5 | "Prima casella libera": la prima, dall'alto e da sinistra, dove il tavolo non tocca altri tavoli; nessuna = sala piena. | proposta |
| BR6 | Forma e posizione non cambiano capienza, persone sedute né conteggi. | R-03 |
| BR7 | Gli spostamenti entrano nell'audit come cambi strutturali (senza nomi di persone), mai in Novità. | ARC-1, ARC-11 |
| BR8 | Nessun limite nuovo al numero di tavoli; la Sala resta usabile con 80 tavoli, anche se non tutti entrano senza sovrapporsi. | ARC-5 |
| BR9 | Spostare non conta come modifica del tavolo: vince l'ultimo spostamento e la modifica non tocca mai la posizione, così nessuno perde nulla. | ARC-1 |

## Non-functional requirements
- **Accessibilità:** WCAG 2.2 AA, in particolare 2.5.7 (AC7), 2.5.8 (bersagli ≥ 24 px sulla mappa, ≥ 44 px fuori), 2.5.3 (AC2), 2.4.11 (AC14), 4.1.3 (AC5).
- **Prestazioni:** trascinamento fluido con 80 tavoli su un tablet medio; un salvataggio per spostamento o serie di spostamenti.
- **Sicurezza e compatibilità:** RLS unico livello (ADR-0001); migrazione solo additiva (valori ammessi di `shape`, controlli sulle coordinate); nessuna libreria né servizio nuovo; codice vecchio su schema nuovo e codice nuovo su schema vecchio continuano a funzionare (al massimo un messaggio su una scrittura).
- **Test:** unit su griglia, prima casella libera, bordo e grandezze; pgTAP su AC11 e BR9; e2e crea dalla Sala → trascina → tastiera → barra "Sposta" → Annulla → elimina e ripristina → stampa (media print) → esporta, sola lettura, telefono senza Sala, axe.

## Risposte alle obiezioni F1
- **Accettate:** ARC-1 (BR9, AC10), ARC-2 con la variante senza colonna nuova voluta dal coordinatore (`shape` a tre valori, D4), ARC-3 (D13, AC6-AC7), ARC-4 (BR1, AC11), ARC-5 (BR2, BR8), ARC-6 (AC5, AC7), ARC-7 (AC1), ARC-8-ARC-12 (note per il piano); DES-1 (una sola sosta di Tab, D14), DES-2 (AC1), DES-4 (AC5, AC7), DES-5 (D2), DES-6 (AC2, BR3), DES-7 (AC2, BR4), DES-8 (AC4), DES-9 (AC12), DES-10 e DES-11 (AC3, AC5), DES-12 (AC1).
- **Respinte:** DES-3, il pannello affiancato non modale da 1024 px: la sala resterebbe larga 200-400 px (ARC-3) e servirebbe un componente nuovo; la barra "Sposta" lascia vedere il tavolo mentre si muove. La prima opzione di QD-1 (Tab su ogni tavolo e "Salta la sala"): con 80 tavoli sono 80 soste di Tab. ARC-2 a colonna `orientation`: scartata per la variante più economica, che il modello business non distingue.
- **Variante alla posizione del coordinatore (D14):** Invio apre il pannello come il clic, Spazio prende e posa il tavolo. Altrimenti chi usa la tastiera non ha un modo diretto di aprire il pannello (persone, Modifica, Elimina) dalla mappa.

## Decisions
Proposte del team, da confermare dallo sviluppatore al Gate A.
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Dove sta la mappa | proposta: vista "Sala" accanto a "Elenco" dentro Invitati > Tavoli, `?vista=sala` nell'indirizzo; nessuna voce nuova nella barra (ne ha già 7). | — |
| D2 | Telefono | proposta: sotto 768 px solo Elenco, la scelta "Sala" non c'è (nessuna mappa che scorre dentro la pagina). | — |
| D3 | Modello della sala | proposta: rettangolo orizzontale fisso a griglia, che contiene circa 40 tavoli rotondi da 10 senza sovrapporsi; la coppia non ne sceglie misura né forma; il tavolo degli sposi è un tavolo come gli altri; pista, buffet, ingresso in una voce di roadmap successiva. | — |
| D4 | Forme e rotazione | proposta: rotondo, rettangolare orizzontale, rettangolare verticale; niente rotazione libera né altre forme. | — |
| D5 | Creare dalla mappa | proposta: sì, "Crea tavolo" nella Sala; il tavolo va nella prima casella libera. | — |
| D6 | Posti numerati | proposta: no in R-06; il pannello mostra le persone del tavolo, senza posto del singolo. Se serve, voce di roadmap successiva. | — |
| D7 | Nomi degli invitati | proposta: non sulla mappa (troppo fitta), ma nel pannello e nella stampa. | — |
| D8 | Due partner insieme | proposta: per gli spostamenti vince l'ultimo, senza conflitti; l'altro vede la disposizione nuova ricaricando, senza tempo reale. | — |
| D9 | Griglia e sovrapposizioni | proposta: aggancio sempre alla griglia; frecce 1 casella, Maiusc + frecce 5; sovrapposizioni permesse senza avviso. | — |
| D10 | Annulla | proposta: Annulla per almeno 8 secondi sull'ultimo spostamento o sull'ultima serie; Esc durante lo spostamento. Niente cronologia a più passi. | — |
| D11 | Stampa ed esportazione | proposta: "Stampa" con la stampa del browser (A4 orizzontale, anche PDF), gratis e senza librerie; nessun PNG/PDF generato dall'app; forma e posizione nel JSON. | — |
| D12 | Tavoli senza posizione ed eliminati | proposta: "Da posizionare (N)" con "Posiziona" e "Posiziona tutti", mai sistemazione automatica all'apertura; eliminati fuori dalla Sala, ripristinati nella stessa posizione. | — |
| D13 | Pannello del tavolo | proposta: il foglio di oggi a ogni larghezza, più la barra "Sposta" sotto la sala; nessun pannello affiancato. | — |
| D14 | Tastiera | proposta: una sola sosta di Tab, frecce tra i tavoli, Invio apre il pannello, Spazio prende e posa, frecce spostano (Maiusc = 5), Esc annulla; un salvataggio e un Annulla per serie. | — |

## Open questions
D1-D14 in attesa della risposta dello sviluppatore.
