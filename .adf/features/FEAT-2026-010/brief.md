# FEAT-2026-010 — Sala: disposizione visuale dei tavoli: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "Procedi con r 06" (roadmap R-06 "Sala: disposizione visuale dei tavoli") | — | M | draft (D1-D12 proposte, da confermare al Gate A) |

## Goal
Oggi i tavoli di R-03 sono un elenco: nome, capienza, persone sedute. Forma e posizione sono già nel database ma nessuno le usa. Con R-06 la coppia vede la sala come una mappa, crea e sposta i tavoli finché la disposizione la convince, e la ritrova uguale dall'altro partner. Tutto si può fare anche da tastiera e senza trascinare. La richiesta dello sviluppatore è del 2026-11-25 (F1 di FEAT-2026-003): tavoli "visuali e riorganizzabili in una stanza virtuale".

## Scope
- **In:** AC1-AC14 in una sola PR: vista "Sala" dentro Invitati > Tavoli (D1, D2); sala astratta fissa a griglia (D3); forma e orientamento dei tavoli (D4); creazione dalla mappa (D5); tavoli "Da posizionare" (D12); spostamento a trascinamento, da tastiera e con pulsanti, con Annulla (D9, D10); pannello del tavolo con le persone (D7); stampa (D11); forma e posizione nell'esportazione JSON. Aggiornamento della sezione "Tavoli" di `docs/functional/invitati.md`. Testi e layout in `design.md`.
- **Out:** posti numerati e posto del singolo invitato (D6); elementi della sala che non sono tavoli, come pista, buffet o ingresso (D3); planimetria reale, misure in scala, dimensioni della sala scelte dalla coppia (roadmap, D3); rotazione libera e forme diverse da rotondo e rettangolare (D4); zoom; aggiornamento in tempo reale mentre l'altro partner sposta (D8); annullare più passi; esportazione PNG/PDF nell'app, CSV della sala (D11); avvisi di sovrapposizione (D9); nuova voce nella barra.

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
| AC1 | Given la scheda "Tavoli", then in cima c'è la scelta "Elenco · Sala" (Elenco predefinito); la scelta resta nell'indirizzo (`?vista=sala`), così Indietro e il ricaricamento la mantengono. Senza tavoli la Sala mostra lo stesso stato vuoto dell'Elenco con "Crea tavolo" (solo con la scrittura). L'Elenco resta com'è oggi, più la forma del tavolo. |
| AC2 | Given dei tavoli posizionati, then la Sala mostra un rettangolo fisso a griglia (D3) e ogni tavolo con la sua forma e orientamento, il nome (accorciato con il nome intero nel nome accessibile), "7 / 8 posti" o "7 persone" senza capienza e "Oltre la capienza" scritto in testo; i neonati non occupano posto, come nell'Elenco. La grandezza del tavolo cresce con la capienza, a gradini, senza scala reale (BR3). |
| AC3 | Given tavoli senza posizione (creati dall'Elenco o prima di R-06), then compaiono in "Da posizionare (N)" accanto alla sala, in ordine di nome; con la scrittura "Posiziona" mette un tavolo nella prima casella libera e "Posiziona tutti" li mette tutti, in ordine di nome. Aprire la Sala non sposta né salva mai nulla da solo (D12). |
| AC4 | Given la scrittura e uno schermo da 768 px, when il partner trascina un tavolo (mouse, penna o dito), then il tavolo segue il puntatore, si aggancia alla griglia, non esce dalla sala e si salva al rilascio; Esc durante il trascinamento lo riporta dov'era senza salvare. Dopo il rilascio compare "Tavolo 3 spostato" con Annulla per almeno 8 secondi, che lo rimette dov'era (D10). |
| AC5 | Given la scrittura, when il partner porta il focus su un tavolo, then le frecce lo spostano di una casella (Maiusc + freccia di 5), al bordo della sala si ferma, e un annuncio dice la nuova posizione ("Tavolo 3: colonna 5, riga 2"). "Sposta" nel pannello del tavolo apre quattro pulsanti di direzione (≥ 44 × 44 px) con lo stesso effetto: nessuna azione richiede il trascinamento. L'ordine di tabulazione tra i tavoli segue la sala (dall'alto, da sinistra). |
| AC6 | Given un tavolo, when il partner lo sceglie (clic, tocco, Invio), then si apre il suo pannello: da 1024 px accanto alla sala, sotto come foglio come oggi. Il pannello ha le persone sedute e i comandi di R-03 (Aggiungi persone, Aggiungi un gruppo intero, Rimuovi dal tavolo, Modifica, Elimina) più "Sposta"; i conteggi sulla mappa si aggiornano subito. Chiudendolo il focus torna sul tavolo. |
| AC7 | Given la scrittura, when il partner usa "Crea tavolo" dalla Sala, then il modulo di R-03 (nome max 60, capienza 1-50 facoltativa) ha in più "Forma" (Rotondo predefinito, Rettangolare) e, per il rettangolare, "Orientamento" (Orizzontale predefinito, Verticale); il tavolo nuovo va nella prima casella libera, compare selezionato e con il focus. Forma e orientamento si cambiano anche da Modifica, nella Sala e nell'Elenco. Sala piena: il tavolo va in "Da posizionare" e un messaggio lo dice. |
| AC8 | Given Elenco e Sala, then mostrano sempre gli stessi tavoli e gli stessi conteggi. Un tavolo eliminato sparisce dalla Sala (con la conferma e l'Annulla di R-03); ripristinato, da Annulla o da "Eliminati di recente", torna nella stessa posizione con le sue persone. Un tavolo eliminato per sempre non lascia traccia nella Sala. |
| AC9 | Given due partner, when uno sposta un tavolo, then l'altro vede la nuova posizione quando ricarica la Sala o ci torna; per gli spostamenti vince l'ultimo salvataggio, senza dialogo (come le assegnazioni rapide di R-03). Uno spostamento non fa comparire il conflitto a chi sta modificando nome, capienza o forma dello stesso tavolo, e viceversa; tra due modifiche resta il dialogo di conflitto esistente. Spostare un tavolo eliminato nel frattempo: "Questo tavolo non c'è più" e sparisce dalla Sala. |
| AC10 | Given un membro con sola lettura, then vede la Sala, "Da posizionare" e i pannelli senza trascinamento, frecce, "Sposta", "Posiziona" né comandi di modifica; RLS resta quella di `guests` e il database rifiuta posizioni fuori dalla sala o con una sola coordinata, forme e orientamenti non ammessi (pgTAP). |
| AC11 | Given uno schermo sotto 768 px, then la Sala si vede intera in sola visione dentro un riquadro che scorre (contenuto 2D, D2); toccare un tavolo apre il suo pannello con i comandi di AC6, compreso "Sposta" con i pulsanti; il trascinamento non c'è. Un testo dice "Per trascinare i tavoli usa un tablet o un computer". |
| AC12 | Given la Sala, when il partner usa "Stampa", then la stampa del browser (anche "Salva come PDF") dà un A4 orizzontale con la sala intera e, dopo, l'elenco dei tavoli con le persone sedute, senza barra né comandi; leggibile in bianco e nero (D11). |
| AC13 | Given "Esporta", then `guestTables` nel JSON completo ha in più `shape` (`round`/`rect`), `orientation` (`horizontal`/`vertical`) e `posX`, `posY` (o null); `schemaVersion` resta 1; i CSV non cambiano. |
| AC14 | Given la Sala, then axe è pulito nei 12 temi chiaro e scuro; tavoli e bordo della sala hanno contrasto ≥ 3:1, il focus e il tavolo scelto si vedono anche senza colore; da 1024 px sala e pannello stanno affiancati senza scorrimento orizzontale della pagina. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Posizione = casella della griglia della sala; senza posizione = "Da posizionare". Entrambe le coordinate o nessuna. | migrazione R-03, D12 |
| BR2 | La sala è una sola per matrimonio, astratta, con dimensioni fisse: nessuna misura reale. | roadmap Out, D3 |
| BR3 | La grandezza sulla mappa dipende da forma, orientamento e capienza (gradini fissi); senza capienza grandezza media. Cambiare la capienza non sposta il tavolo; se non entra più, si ferma al bordo. | proposta |
| BR4 | I tavoli possono sovrapporsi: l'app non lo impedisce; l'ultimo spostato sta sopra. Con la tastiera si raggiunge sempre ogni tavolo. | D9 |
| BR5 | "Prima casella libera": la prima, dall'alto e da sinistra, dove il tavolo non tocca altri tavoli; nessuna = sala piena (AC7). | proposta |
| BR6 | Forma, orientamento e posizione non cambiano capienza, persone sedute né conteggi. | R-03 |
| BR7 | Gli spostamenti non entrano in Novità; nessun dato nuovo nell'audit oltre a quelli dei tavoli di oggi. | `invitati.md` Privacy |
| BR8 | Nessun limite nuovo al numero di tavoli; la Sala deve restare usabile con 80 tavoli. | proposta |

## Non-functional requirements
- **Accessibilità:** WCAG 2.2 AA, in particolare 2.5.7 (alternativa al trascinamento con un solo puntatore, AC5), 2.4.11 (focus non coperto dal pannello), 4.1.3 (annunci degli spostamenti); bersagli ≥ 44 px fuori dalla mappa.
- **Prestazioni:** trascinamento fluido con 80 tavoli su un tablet medio; un solo salvataggio per spostamento, al rilascio.
- **Sicurezza e compatibilità:** RLS unico livello (ADR-0001); migrazione solo additiva (orientamento e controlli sulle coordinate); nessuna libreria a pagamento né servizio nuovo; codice vecchio su schema nuovo continua a funzionare.
- **Test:** unit su griglia, prima casella libera, limiti al bordo e grandezze; pgTAP su AC10; e2e crea dalla Sala → sposta col mouse → sposta da tastiera → Annulla → elimina e ripristina → esporta, sola lettura, telefono, axe.

## Decisions
Proposte del team, da confermare dallo sviluppatore al Gate A.
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Dove sta la mappa | proposta: vista "Sala" accanto a "Elenco" dentro Invitati > Tavoli, nessuna voce nuova nella barra (ne ha già 7). Alternativa: pagina propria raggiunta da Tavoli. | — |
| D2 | Telefono | proposta: sotto 768 px Sala in sola visione con spostamento solo dai pulsanti "Sposta"; Elenco predefinito. Alternativa più semplice: sul telefono solo Elenco. | — |
| D3 | Modello della sala | proposta: rettangolo orizzontale fisso a griglia (circa 30 × 20 caselle, misura finale in `design.md`), senza dimensioni né forma scelte dalla coppia; il tavolo degli sposi è un tavolo come gli altri; pista, buffet, ingresso in una voce di roadmap successiva. | — |
| D4 | Forme e rotazione | proposta: rotondo e rettangolare (quelli già nel database), il rettangolare orizzontale o verticale; niente rotazione libera né altre forme. | — |
| D5 | Creare dalla mappa | proposta: sì, "Crea tavolo" nella Sala, il tavolo va nella prima casella libera (roadmap: "creare e spostare i tavoli sulla mappa"). | — |
| D6 | Posti numerati | proposta: no in R-06; la mappa mostra il tavolo e il pannello le persone, senza posto del singolo. Se serve, voce di roadmap successiva. | — |
| D7 | Nomi degli invitati | proposta: non sulla mappa (troppo fitta), ma nel pannello del tavolo e nella stampa. | — |
| D8 | Due partner insieme | proposta: per gli spostamenti vince l'ultimo salvataggio; l'altro vede la disposizione nuova ricaricando, senza tempo reale. | — |
| D9 | Griglia e sovrapposizioni | proposta: aggancio sempre alla griglia; frecce 1 casella, Maiusc + frecce 5; sovrapposizioni permesse senza avviso. | — |
| D10 | Annulla | proposta: Annulla per almeno 8 secondi sull'ultimo spostamento, come per le eliminazioni; Esc durante il trascinamento. Niente cronologia a più passi. | — |
| D11 | Stampa ed esportazione | proposta: "Stampa" con la stampa del browser (A4 orizzontale, anche PDF), gratis e senza librerie; nessun PNG/PDF generato dall'app; forma e posizione nel JSON. | — |
| D12 | Tavoli senza posizione ed eliminati | proposta: "Da posizionare (N)" con "Posiziona" e "Posiziona tutti", mai sistemazione automatica all'apertura; eliminati fuori dalla Sala, ripristinati nella stessa posizione. | — |

## Open questions
D1-D12 in attesa della risposta dello sviluppatore.
