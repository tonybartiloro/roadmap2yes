# FEAT-2026-013 — Costi oltre la location: fornitori inclusi o facoltativi: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "Procedi con R-11" — roadmap R-11, nata da "mi servirà anche inserire i costi che esulano dalla location, come fotografo ecc." ("probabilmente una sezione apposta") | — | M | in discussion (Gate A via roadmap R-11, approvata 2026-12-05; proposte D1-D11 da confermare) |

## Goal
Oggi solo la location ha costi calcolati (R-08/R-09/R-10); fotografo, musica, fiori, abiti sono voci "Previsto" scritte a mano nel Budget, senza calcolo né facoltativi. Con R-11 la coppia scrive in un posto i costi degli altri fornitori, con gli stessi tipi della location, e vede un **totale complessivo** (location + altri costi) sul proprio numero di persone; ogni costo si può portare nel Budget come la location.

## Scope
- **In:** AC1-AC15 in una PR, in due step (D11): **A** pagina "Costi stimati" in Budget (D1), costi, totali, permessi, conflitti, esportazione; **B** collegamento al Budget per costo (AC11-AC12, colonna sulle voci, lato Budget compreso). Migrazioni solo additive. Conferma di eliminazione di una categoria del Budget con i costi interessati (D7). Aggiornamento di `budget.md`, `scelte.md` (link D1), `esportazione.md` e Guida; testi e UI in `design.md`.
- **Out:** candidati alternativi per lo stesso fornitore (D2); anagrafica dei fornitori (contatti, contratti, allegati, note); pagamenti e acconti (nel Budget); pasti degli operatori (R-14); collegare un costo a una voce già esistente; Budget aggiornato da solo; confronto col totale del Budget; Home e Novità; riordino a mano; prezzi per data; percentuali; voce di menu nuova.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner con `budget/write` | aggiungere, modificare, eliminare costi; "Porta nel Budget", "Aggiorna il previsto" | cambiare il numero per le stime senza `decisions/write` (D5) |
| partner con `budget/read` | vedere costi e totale; location e persone solo con `decisions/read` (D5) | scrivere: il database rifiuta; comandi come in Scelte (R-08 D14) |
| family, planner (futuri), `anon`, altri matrimoni | nulla | — |

## User stories
- Come partner, voglio scrivere i costi di fotografo, musica, fiori… come me li danno i fornitori, distinguendo cosa contiamo e cosa è facoltativo.
- Come partner, voglio vedere quanto spendiamo in tutto, location compresa, sul nostro numero di persone.
- Come partner, voglio portare un costo nel Budget senza creare doppioni e senza che il Budget cambi a mia insaputa.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given `budget/read`, then in Budget, subito sotto l'intestazione e anche con "Budget da definire", una riga-card intera "Costi stimati" mostra il totale complessivo (o "Da inserire") e "N stime cambiate" se ce ne sono (D9), e apre `/budget/costi` ("← Budget", Budget attivo nel menu; sottotitolo in `design.md`). In Scelte il riepilogo della location scelta ha il link "Altri costi della coppia" (D1). La barra resta a 7 voci. |
| AC2 | Given `budget/write`, when il partner aggiunge ("Aggiungi un costo", accanto al titolo "Costi") o modifica un costo (tocco sulla riga), then il foglio chiede nome (obbligatorio, max 80), categoria tra quelle non eliminate del Budget (obbligatoria, nessuna preselezionata), "Come si paga" (A persona / Una volta sola / A quantità, nessuno preselezionato, una riga d'aiuto ciascuno) e poi solo i campi del tipo: importo; per "A persona" "Bambini" facoltativo (vuoto = come gli adulti); per "A quantità" prezzo unitario e quantità (intero 0-9999). "Contalo nel totale" attivo di default. Importi, errori per campo e testi come nella location; ogni costo si salva da solo. |
| AC3 | Given un costo, when il partner lo elimina dal foglio, then serve una conferma, il costo esce da lista e totali e compare "Annulla" (come le voci del Budget) che lo ripristina. Al 100° costo vivo "Aggiungi" è disattivato con "Hai raggiunto i 100 costi." e anche "Annulla" viene rifiutato con lo stesso motivo (D7). |
| AC4 | Given dei costi, then la pagina ha ordine fisso totale → persone → location (AC8) → costi, raggruppati per categoria nell'ordine del Budget (dentro, in ordine di inserimento) con il subtotale contato; ogni costo mostra la riga del calcolo ("Fotografo · una volta sola · € 2.500", "Bomboniere · 80 adulti × € 6 + 10 bambini × € 4 = € 520", "Fiori ai tavoli · 12 × € 40 = € 480"); i facoltativi hanno "Solo se lo vuoi" in testo, non solo col colore. |
| AC5 | Given i costi e il numero per le stime, then "A persona" = adulti × importo + bambini × (importo bambini o importo), neonati e persone solo al party esclusi (D6); "Una volta sola" = importo; "A quantità" = quantità × prezzo unitario; esatto in centesimi a qualsiasi grandezza, mai salvato. |
| AC6 | Given la pagina, then compaiono il numero per le stime della location (composizione e fonte, "Cambia" che apre lo stesso "Per quante persone?") e "Cambiato da {nome}": è uno per il matrimonio, cambiarlo qui lo cambia per le location e viceversa (R-08 D1, D3). Cambiarlo richiede `decisions/write` (D5). |
| AC7 | Given una location **scelta**, then il totale complessivo = stima della location senza i suoi extra a scelta (come il previsto di R-08/R-10) + Σ costi contati, con il dettaglio "Location {nome} € A · Altri costi € B" e il link alla card della location. |
| AC8 | Given nessuna location scelta (D3), then "Totale con ciascuna location": una riga per ogni candidata non scartata né eliminata, "{nome} € T" / "location € A + altri costi € B", prima le complete dal più economico, poi "Incompleta", poi "Costi da inserire" (solo altri costi). Senza candidate: "Nessuna location ancora: conta solo gli altri costi". |
| AC9 | Given costi facoltativi (anche gli extra a scelta della location), then sotto il totale "Con gli extra a scelta: € Y"; senza facoltativi la riga non c'è. |
| AC10 | Given nessun costo, then la pagina spiega a cosa serve con esempi (fotografo, musica, fiori, abiti) e "Aggiungi un costo"; il totale mostra la parte location. Given location incompleta, numero non leggibile con costi "A persona", o senza `decisions/read`, then nessuna cifra totale grande: il motivo ("Incompleta: manca il prezzo a persona della location", "Numero non disponibile", "Location non disponibile") e le parti note separate ed etichettate (per esempio "Una volta sola e a quantità € C"); mai "€ 0" e mai un numero di persone di ripiego (D8). |
| AC11 | Given un costo **contato** e `budget/write`, when il partner usa "Porta nel Budget", then una conferma mostra categoria del costo (si può cambiare), descrizione "{nome}", previsto = importo calcolato (con "per N persone" se a persona) e le voci già in quella categoria ("In Foto e video c'è già: Fotografo € 2.000"); confermando nasce una voce "Previsto" collegata al costo e la riga mostra "È nel Budget: € X previsti" con "Vedi nel Budget". Al massimo una voce viva per costo: due conferme quasi insieme ne creano una, il secondo vede "È già nel Budget". I facoltativi non hanno il comando, solo testo di stato (D4). Importo oltre € 1 miliardo: disattivato con il motivo. |
| AC12 | Given una voce collegata in "Previsto", when l'importo calcolato cambia (importi, tipo, quantità o numero), then voce del Budget e costo mostrano "La stima è cambiata: € Y (nel Budget € X)" con "Aggiorna il previsto" e conferma; voce cambiata nel frattempo → dialogo di conflitto del Budget; "Concordato" o "Annullata" → nessun avviso. La voce collegata porta al costo. Costo eliminato o reso facoltativo: la voce resta con "Il costo collegato è stato eliminato" (o "…non è più contato"), senza "Aggiorna"; eliminata la voce, il costo si può riportare. |
| AC13 | Given il foglio di un costo aperto, when l'altro partner ha salvato o eliminato lo stesso costo e il partner salva, then compare il dialogo di conflitto esistente con i campi in testo ("Una volta sola € 2.500 · contato"); nessuna sovrascrittura silenziosa. Due costi aggiunti insieme restano entrambi. |
| AC14 | Given costi e collegamenti, then RLS dà costi e voce collegata solo con `budget/read`/`budget/write` del proprio matrimonio; `anon`, altri matrimoni e family/planner negati; il database rifiuta valori fuori limite, categorie altrui o eliminate (salvo eliminare e ripristinare), il 101° costo vivo anche in concorrenza, una seconda voce viva sullo stesso costo, una voce su costo facoltativo o eliminato, una voce collegata sia a location sia a costo (pgTAP). |
| AC15 | Given "Esporta" (JSON), then il documento ha `otherCosts` con tutti i costi, eliminati compresi con `deletedAt` (nome, id della categoria, come si paga, importo, importo bambini o null, quantità o null, contato) e ogni voce del Budget l'id del costo collegato o null; totali mai esportati; schema vecchio senza la tabella: esportazione funzionante senza `otherCosts`; `schemaVersion` resta 1 (D10). |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Importi interi in centesimi 0-1e11, 0 valido e diverso da vuoto; quantità 0-9999; importo bambini solo "A persona", quantità solo "A quantità"; IVA come la scrive la coppia. | R-08 BR1, R-09 |
| BR2 | Totali senza tetto, calcolati solo dove si mostrano, mai salvati né esportati; nel Budget entra solo un importo ≤ 1e11. | R-08 BR2 |
| BR3 | Il numero per le stime è quello della location (uno per matrimonio): lista, Sì o numeri scritti; eliminati mai contati; i totali cambiano all'apertura successiva. | R-08 AC3, AC8 |
| BR4 | Il Budget non cambia mai da solo: solo "Porta nel Budget" e "Aggiorna il previsto", con conferma e importi visibili; previsto, concordato e pagamenti si modificano nel Budget. | R-08 BR6 |
| BR5 | Categoria del Budget eliminata: la sua conferma dice "N costi stimati andranno in Senza categoria"; i costi restano nel gruppo "Senza categoria" e il foglio chiede "Scegli una nuova categoria" prima di salvare. | D7 |
| BR6 | Location scartata, riaperta o eliminata: il totale usa la nuova situazione (AC7/AC8); i costi non cambiano. | R-08 BR4 |
| BR7 | Un costo eliminato esce dai totali; la voce collegata resta (AC12); "Annulla" ripristina anche il collegamento; nell'esportazione resta con `deletedAt`. | R-08 AC12, D10 |

## Non-functional requirements
- **Accessibilità e mobile:** da 320 px senza scorrimento orizzontale né importi troncati; tutto da tastiera; totale in un'area di stato cortese ("Totale € X") annunciato senza spostare il focus; focus al ritorno dal foglio sull'elemento che l'ha aperto, dopo l'eliminazione al gruppo successivo o ad "Aggiungi un costo", dopo "Porta" su "Vedi nel Budget"; tipo e "Solo se lo vuoi" in testo; bersagli ≥ 44 px; axe pulito nei 12 temi.
- **Compatibilità nei due sensi:** codice nuovo su schema vecchio: riga-card assente, Budget ed esportazione funzionanti; codice vecchio su schema nuovo: Budget invariato. Ogni step si può rilasciare da solo.
- **Modello:** calcolo puro per costo e per il totale con stati espliciti ("Una volta sola" e "A quantità" non dipendono dalle persone), riusando la riga di calcolo della location (ARC-1); persone solo da conteggi aggregati letti con RLS.
- **Sicurezza e costi:** RLS unico livello (ADR-0001); solo dati finti; nessuna dipendenza o servizio nuovo.
- **Test:** unit su calcolo e totale (limiti, stati), pgTAP su AC14, e2e costo → totale → Budget → stima cambiata → Aggiorna, conflitto, `/budget/costi` accanto a `/budget/{id}`, schema vecchio, axe.

## Risposte alle obiezioni F1
Tutte accettate, ARC-7 in parte (D11): dettaglio in `log.md → F1 round 1`.

## Decisions
Proposte del product owner, applicate al brief: da confermare dallo sviluppatore.
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Dove vive la sezione | proposta: pagina "Costi stimati" in Budget, più un link dalla location scelta in Scelte (AC1); non nel menu (8 voci non stanno in 320 px), non nella Home. | — |
| D2 | Candidati alternativi per lo stesso fornitore | proposta: Out, un costo per fornitore; eventuale voce di roadmap successiva. | — |
| D3 | Totale senza location scelta | proposta: una riga per ogni candidata (AC8); con la location scelta, solo quella. | — |
| D4 | Rapporto col Budget | proposta: "Porta nel Budget", "stima cambiata" e "Aggiorna il previsto" per singolo costo, solo per i contati, con le voci già nella categoria in conferma (AC11-AC12). | — |
| D5 | Permessi e numero per le stime | proposta: costi nell'area `budget`; location e persone con `decisions/read` (senza: "Numero non disponibile"); "Cambia" il numero solo con `decisions/write`. | — |
| D6 | Chi conta un costo "A persona" | proposta: come nella location, adulti e bambini "a tutto", non neonati né solo al party; per il resto "A quantità". | — |
| D7 | Categoria e limiti | proposta: categoria del Budget obbligatoria; massimo 100 costi vivi; categoria eliminata → BR5 (non blocco dell'eliminazione). | — |
| D8 | Totale incompleto o senza numero | proposta: nessuna cifra grande; motivo e parti note separate (AC10). | — |
| D9 | Stime cambiate visibili dal Budget | proposta: sì, "N stime cambiate" in testo sulla riga-card (non una Novità). | — |
| D10 | Esportazione | proposta: tutti i costi, eliminati con `deletedAt`; `schemaVersion` 1. | — |
| D11 | Una o due PR | proposta: una PR in due step (A costi, totali, esportazione; B collegamento al Budget), come per R-10. Alternativa dell'architetto: due PR rilasciabili da sole. | — |

## Open questions
D1-D11 sono proposte: Gate A passa dalla roadmap, ma lo sviluppatore le conferma o corregge prima del piano.
