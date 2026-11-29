# FEAT-2026-006 — Location: costi a persona, extra e totale stimato: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "quando inserisco una location, mi chiede il costo indicativo, ma sarebbe il costo a persona? per ogni location posso aggiungere gli extra? e se gli extra sono a persona o una tantum?" — poi "si aggiungila e prevedila gia ora perchè è la prima cosa che mi serve" (roadmap R-08) | — | M | approved (Gate A via roadmap R-08, 2026-11-29) |

## Goal
Oggi una location ha un solo "Costo indicativo" senza unità, gli extra finiscono nelle note e nulla viene calcolato. Con R-08 la coppia inserisce i prezzi come li dà la location (a persona per adulti, bambini e neonati, più altri costi a persona o una volta sola), vede per ogni candidata un **totale stimato** sul proprio numero di persone, le confronta, e porta nel Budget la stima della location scelta.

## Scope
- **In:** AC1-AC16, in una sola PR (D15): sezione "Costi" nel foglio della location; numero per le stime; totale e dettaglio; "Costi a confronto" e righe in "Confronta 2"; collegamento al Budget (D12); conflitti, storico, permessi, esportazione; conversione difensiva di `cost_cents` (BR7). Aggiornamento di `scelte.md`, `budget.md`, `esportazione.md` (regola di versione) e Guida. UI e testi in `design.md`.
- **Out:** prezzi per data o stagione (D13); minimo di spesa o di persone (D8); percentuali calcolate (D9); costi a persona per sole alcune categorie; comandi nascosti alla sola lettura (D14); "Differenza sul totale"; fornitori, preventivi, allegati; aggiornamento automatico del Budget; costi per altre scelte; riordino dei costi; totali nella Home.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner con scrittura su `decisions` | prezzi, altri costi, numero per le stime | modificare una location eliminata (rifiutato dal database) |
| partner con scrittura anche su `budget` | "Porta nel Budget", "Aggiorna il previsto" | — |
| sola lettura su `decisions` o `budget` | vedere costi, totali, confronto, collegamento | scrivere: il database rifiuta; i comandi restano visibili come oggi in Scelte (D14) |
| family, planner (futuri), `anon`, altri matrimoni | nulla | — |

## User stories
- Come partner, voglio scrivere i prezzi come me li dà la location e confrontare le location sul totale con il nostro numero di persone.
- Come partner, voglio portare nel Budget la location scelta, senza che il Budget cambi a mia insaputa.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given il foglio di una location e la scrittura, then la sezione "Costi" (dopo Link) ha "Prezzo a persona" con "Adulti", "Bambini", "Neonati", facoltativi, in euro come nel Budget, salvati in centesimi; importo non valido = messaggio di oggi. Sotto Bambini vuoto "Vuoto: come gli adulti" (D5), sotto Neonati vuoto "Vuoto: gratis" (D4). |
| AC2 | Given "Altri costi", when il partner aggiunge ("Aggiungi un costo"), modifica o elimina un costo, then ogni costo ha nome (obbligatorio, max 80), "Come si paga" ("A persona" / "Una volta sola", obbligatorio, nessuno preselezionato), importo obbligatorio, e per "A persona" un importo "Bambini" facoltativo (vuoto = come gli adulti) con "Conta adulti e bambini, non i neonati." (D6); "Contalo nel totale" attivo di default (D7). Max 30 costi, con contatore e messaggio al limite; errori per riga; eliminare senza conferma (nulla è salvato fino a "Salva"); un solo "Salva" per tutta la location. |
| AC3 | Given la scelta "Location", then il **numero per le stime** è uno per il matrimonio, uguale per entrambi e per tutte le location (D1): "La lista invitati" (persone non eliminate), "Chi ha detto sì" (solo Sì) o "Scrivo io i numeri" (adulti, bambini, neonati, interi 0-9999); la predefinita è segnata "(predefinita)" (D2). "Cambia", accanto al numero ovunque compaia, apre "Per quante persone?" senza perdere il foglio aperto; dopo un cambio "Cambiato da {nome}" (D3). |
| AC4 | Given prezzi, costi e numero, then totale stimato = adulti × prezzo adulti + bambini × (prezzo bambini o adulti) + neonati × (prezzo neonati o 0) + Σ costi a persona contati [adulti × importo + bambini × (importo bambini o importo)] + Σ costi una volta sola contati. Esatto in centesimi a qualsiasi grandezza (BR2); formato dell'app (`€ 12.345`, `€ 95,50`). |
| AC5 | Given una location con costi, then la card mostra "Totale stimato € X · per 92 persone"; il dettaglio (card e foglio) dà composizione e fonte ("80 adulti, 10 bambini, 2 neonati · dalla lista invitati") e ogni riga col calcolo ("80 adulti × € 95 = € 7.600", "Open bar · 80 adulti × € 10 + 10 bambini × € 5 = € 850", "Affitto sala · una volta sola · € 2.000"); la somma delle righe è il totale. "A persona" e "una volta sola" sempre in testo. |
| AC6 | Given costi con "Contalo nel totale" spento, then il totale non li conta; sotto "Con gli extra a scelta: € Y" e nel dettaglio "Solo se lo vuoi". Senza, la riga non c'è. |
| AC7 | Given nessun prezzo né costo, then "Costi da inserire" (mai "€ 0") con "Aggiungi i costi" per chi scrive. Given costi senza prezzo adulti e persone > 0, then "Incompleta: manca il prezzo a persona". Given 0 persone, then "Nessuna persona nel numero scelto: conta solo ciò che si paga una volta sola." con "Cambia". Given conteggi non leggibili per permessi, then "Numero non disponibile", mai "Nessuna persona". |
| AC8 | Given la fonte lista o Sì, when lista o risposte cambiano (anche da altri), then all'apertura successiva i totali usano i numeri nuovi: il totale non è mai salvato. |
| AC9 | Given la scelta "Location", then "Costi a confronto", richiudibile sopra le card (aperta se almeno 2 location hanno costi), elenca le location non eliminate, candidate e scelta, con nome (link alla card), totale, "con gli extra a scelta" se diverso, prezzo adulti, somma una volta sola: complete "Dal più economico", poi "Incompleta", poi "Costi da inserire"; scartate in una parte chiusa; in testa numero, fonte e "Cambia" (D11). "Confronta 2" sostituisce "Costo indicativo" con "Prezzo adulti", "Prezzo bambini", "Prezzo neonati", "Altri costi", "Totale stimato". |
| AC10 | Given la location **scelta** con un totale e `budget/write`, when il partner usa "Porta nel Budget", then una conferma mostra categoria (predefinita "Location", BR8; si può cambiare), descrizione "Location: {nome}", previsto = totale stimato senza gli extra a scelta e "per 92 persone" (con "Incompleta" se lo è); confermando nasce una voce "Previsto" collegata alla location; senza conferma nulla cambia. Poi il comando diventa "Vedi nel Budget". Al massimo una voce per location: due conferme quasi insieme ne creano una, il secondo vede "È già nel Budget". Totale oltre € 1 miliardo: comando disattivato con il motivo. |
| AC11 | Given una voce collegata in stato "Previsto", when la stima attuale è diversa dal previsto (prezzi, costi o numero cambiati), then voce del Budget e card della location mostrano "La stima della location è cambiata: € Y (nel Budget € X)" con "Aggiorna il previsto", che dopo conferma scrive € Y; se la voce è cambiata nel frattempo compare il dialogo di conflitto del Budget. Voce "Concordato" o "Annullata": nessun avviso. |
| AC12 | Given una voce collegata, when la location viene riaperta, scartata o eliminata, then la voce resta com'è con "La location collegata non è più scelta" (o "…è stata eliminata"), senza "Aggiorna"; scegliendo un'altra location, la conferma di AC10 ricorda la voce precedente ("annullala dal Budget se non serve più"). Eliminando la voce, la location si può portare di nuovo; l'Annulla del Budget ripristina anche il collegamento. Previsto, concordato e pagamenti si modificano nel Budget come per ogni voce. |
| AC13 | Given il foglio aperto, when l'altro partner ha salvato la stessa location e il partner salva, then compare il dialogo di conflitto esistente con "Prezzi a persona" ("Adulti € 95 · Bambini come gli adulti · Neonati gratis") e "Altri costi" ("3 costi: Open bar € 10 a persona (bambini € 5), …") in testo leggibile; nessuna sovrascrittura silenziosa. Il numero per le stime segue D3. |
| AC14 | Given una modifica di prezzi o costi, then lo storico della scelta registra `option_updated` con i soli nomi dei campi, mostrati "Prezzi a persona" e "Altri costi"; gli eventi passati "Costo indicativo" restano leggibili; il numero per le stime non entra nello storico. Creazione e aggiornamento della voce nel Budget restano nell'audit come ogni voce. |
| AC15 | Given prezzi, costi, numero e collegamento, then RLS legge e scrive i costi solo con lettura/scrittura su `decisions` del proprio matrimonio, la voce collegata solo con `budget/write`; `anon`, altri matrimoni e family/planner negati; il database rifiuta costi su scelte diverse da "Location", modifiche a location eliminate (salvo ripristino) e una seconda voce collegata alla stessa location (pgTAP). |
| AC16 | Given "Esporta" (JSON), then ogni location ha `pricePerPerson` (adulti, bambini, neonati in centesimi) e `costItems` (nome, come si paga, importo, importo bambini o null, contato), il documento ha `locationEstimate` (fonte, numeri scritti) e la voce del Budget l'id della location collegata; `costCents` resta col valore storico, "non più aggiornato"; `schemaVersion` resta 1 (chiavi aggiunte = stessa versione, tolte o cambiate = +1). |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Importi: interi in centesimi 0-1e11, euro, IVA come la scrive la coppia (D9). 0 è valido e diverso da vuoto. | `cost_cents`, Budget |
| BR2 | Il totale non ha tetto (la lista non ne ha): calcolo esatto senza float, solo dove si mostra; mai salvato né esportato. Nel Budget entra solo se ≤ 1e11 (AC10). | ARC-6 |
| BR3 | Persone della fonte scelta; eliminate mai; per "Chi ha detto sì" solo i Sì. I costi a persona contano adulti e bambini, non i neonati (come i posti di R-07 BR4). | D6 |
| BR4 | Location scartata o scelta: costi e totale restano visibili. Eliminata: costi fuori da tutto, tornano col ripristino; la voce del Budget resta (AC12). | `scelte.md` |
| BR5 | "Scrivo io i numeri" conserva i suoi numeri cambiando fonte; il precompilato dalla fascia non si salva finché la coppia non sceglie. | ARC-13 |
| BR6 | Il Budget non cambia mai da solo: solo "Porta nel Budget" e "Aggiorna il previsto", con conferma e importi visibili. Il previsto salvato è quello del Budget; la stima attuale serve solo all'avviso. | D12 |
| BR7 | Conversione difensiva: un `cost_cents` esistente diventa un costo "Costo indicativo", una volta sola, contato, stesso importo, senza evento nello storico; `cost_cents` resta intatto; il campo sparisce dal foglio. La coppia non ne ha inseriti (D10). | D10 |
| BR8 | Categoria predefinita: quella con chiave `location` se non eliminata, altrimenti la prima categoria della lista; la conferma la mostra sempre e si può cambiare. | `budget-categories.ts` |

## Non-functional requirements
- **Compatibilità nei due sensi:** migrazione additiva. Codice nuovo su schema vecchio: "Costi" e "Porta nel Budget" in sola lettura, eventuale vecchio importo mostrato come "Costo indicativo", fonte predefinita, esportazione funzionante. Codice vecchio su schema nuovo: `cost_cents` intatto, un rollback mostra i costi di prima.
- **Prestazioni e privacy:** il numero viene da conteggi aggregati letti con RLS (nessuna riga di invitati né preferenze alimentari in Scelte o Budget), stesse regole di Invitati e Presenze (test di parità); totale calcolato nel client.
- **Accessibilità e mobile (ex AC15):** da 320 px senza scorrimento orizzontale (salvo "Confronta 2") né importi troncati; focus gestito su aggiunta ed eliminazione dei costi (`design.md`); totale annunciato senza spostare il focus; bersagli ≥ 44 px; axe pulito nei 12 temi.
- **Sicurezza e costi:** RLS unico livello (ADR-0001); solo dati finti; nessuna dipendenza o servizio nuovo.
- **Test:** unit sul calcolo (limiti compresi), pgTAP su AC15 e BR7, e2e costi → totale → confronto → Budget → stima cambiata → Aggiorna, caso schema vecchio, axe.

## Risposte alle obiezioni F1
ARC-1…ARC-13 e DES-1…DES-15 accettate (testi del designer in tutto il brief, ARC-1/ARC-2 nelle NFR, ARC-12 in AC15, ARC-9 superata da D15). DES-16 respinta: i due totali sono già affiancati e "Costi a confronto" li ordina; seguito se serve.

## Decisions
Confermate dallo sviluppatore il 2026-11-29.
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Numero per il totale | uno per il matrimonio, tre fonti (AC3); la fascia precompila "Scrivo io i numeri" col bordo alto in adulti (50, 80, 120; oltre 120 → 120 "da correggere"; non lo so → vuoto). | 2026-11-29 |
| D2 | Fonte predefinita | lista se ha persone, altrimenti la fascia; dalla prima scelta esplicita non cambia più da sola. | 2026-11-29 |
| D3 | Cambio del numero | "Cambia" ovunque; vince l'ultimo, "Cambiato da {nome}"; fuori dallo storico. | 2026-11-29 |
| D4 | Neonati | prezzo facoltativo, vuoto = gratis. | 2026-11-29 |
| D5 | Bambini | prezzo proprio, vuoto = come gli adulti. | 2026-11-29 |
| D6 | Costi fissi ed extra | un modello "Altri costi": "A persona" (adulti e bambini, neonati esclusi) o "Una volta sola" (AC2). | 2026-11-29 |
| D7 | Extra a scelta | fuori dal totale (AC6). | 2026-11-29 |
| D8 | Minimo di spesa o persone | Out. | 2026-11-29 |
| D9 | IVA e servizio | come scritti; percentuali Out. | 2026-11-29 |
| D10 | "Costo indicativo" esistente | la coppia non ne ha: solo BR7. | 2026-11-29 |
| D11 | Confronto | AC9. | 2026-11-29 |
| D12 | Collegamento al Budget | In (AC10-AC12, BR6, BR8), definito dal team su richiesta dello sviluppatore. | 2026-11-29 |
| D13 | Prezzi per data o stagione | Out. | 2026-11-29 |
| D14 | Comandi nascosti alla sola lettura | Out; resta il rifiuto del database. | 2026-11-29 |
| D15 | Una o due PR | una. | 2026-11-29 |
| D16 | Autorizzazione | lo sviluppatore autorizza ad arrivare in produzione senza altre domande per questa feature ("ora vai via dritto fino in produzione"). | 2026-11-29 |

## Open questions
Nessuna.
