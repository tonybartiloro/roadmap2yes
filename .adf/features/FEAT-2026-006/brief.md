# FEAT-2026-006 — Location: costi a persona, extra e totale stimato: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "quando inserisco una location, mi chiede il costo indicativo, ma sarebbe il costo a persona? per ogni location posso aggiungere gli extra? e se gli extra sono a persona o una tantum?" — poi "si aggiungila e prevedila gia ora perchè è la prima cosa che mi serve" (roadmap R-08, approvata 2026-11-29) | — | M | draft (F1 round 1 risposto; D1-D15 proposte) |

## Goal
Oggi una location candidata ha un solo "Costo indicativo" senza unità (`decision_options.cost_cents`), gli extra finiscono nelle note e nessun numero viene calcolato. Con R-08 la coppia inserisce i prezzi come li dà la location (a persona per adulti, bambini e neonati, più altri costi a persona o una volta sola) e vede per ogni candidata un **totale stimato** sul proprio numero di persone, sempre visibile, per confrontare le location su quanto costerebbero davvero.

## Scope
- **In:** AC1-AC15, in due PR (D15): sezione "Costi" nel foglio della location; numero per le stime condiviso dal matrimonio; totale e dettaglio su card, foglio e confronto; "Costi a confronto" e righe di costo in "Confronta 2"; conversione del "Costo indicativo"; conflitti, storico, permessi, esportazione JSON. Aggiornamento di `docs/functional/scelte.md`, `esportazione.md` (con la regola di versione, AC14) e Guida. UI e testi in `design.md`.
- **Out:** collegamento al Budget (D12); costi per data × location (D13); minimo di spesa o di persone (D8); IVA, servizio o percentuali calcolate (D9); altri costi a persona solo per alcune categorie; nascondere i comandi di modifica in Scelte a chi ha sola lettura (D14); "Differenza sul totale" in "Confronta 2" (DES-16); anagrafica fornitori, preventivi PDF, allegati, pagamenti e acconti; costi per scelte diverse da "Location"; riordino manuale dei costi; totali nella Home.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner con scrittura su `decisions` | inserire, modificare, eliminare prezzi e altri costi; cambiare il numero per le stime | modificare una location eliminata (rifiutato dal database, AC13) |
| partner con sola lettura su `decisions` | vedere prezzi, costi, totali, numero usato e confronto | scrivere: il database rifiuta (RLS); i comandi restano visibili come nel resto di Scelte (D14) |
| family, planner (futuri), `anon`, altri matrimoni | nulla | — |

## User stories
- Come partner, voglio scrivere i prezzi come me li dà la location (menù adulti, bambini, neonati, affitto della sala, extra), così non devo fare i conti a mano.
- Come partner, voglio sapere cosa si paga a persona e cosa una volta sola, e quali extra sono a scelta, così il totale non mi inganna.
- Come partner, voglio vedere il totale stimato di ogni location sul nostro numero di persone e confrontarle tutte, per scegliere anche in base al costo reale.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given il foglio di una location (nuova o esistente) e la scrittura, then la sezione "Costi" (dopo Link) ha il gruppo "Prezzo a persona" con tre campi facoltativi "Adulti", "Bambini", "Neonati", importi in euro come nel Budget (virgola o punto), salvati in centesimi; un importo non valido mostra il messaggio di oggi e non si salva. Sotto Bambini vuoto: "Vuoto: come gli adulti" (D5); sotto Neonati vuoto: "Vuoto: gratis" (D4). |
| AC2 | Given la sezione "Costi", when il partner usa "Aggiungi un costo", modifica o elimina un costo in "Altri costi", then ogni costo ha nome (obbligatorio, max 80), importo (obbligatorio), "Come si paga": "A persona" o "Una volta sola" (obbligatorio, nessuno preselezionato; con "A persona" la riga "Conta adulti e bambini, non i neonati.") e "Contalo nel totale" (attivo di default, D7). Max 30 costi, nell'ordine di inserimento, con "Hai 12 costi" e, al limite, "Hai raggiunto il massimo di 30 costi". Errori per riga ("Scrivi il nome del costo", "Scegli come si paga", "Inserisci un importo in euro, ad esempio 1.500,00."), focus sul primo errore. Eliminare non chiede conferma (nulla è salvato fino a "Salva"; "Annulla" scarta). Prezzi e costi si salvano con un solo "Salva" insieme al resto della location. |
| AC3 | Given la scelta "Location", then il **numero per le stime** è uno solo per il matrimonio, uguale per entrambi e per tutte le location (D1): "La lista invitati" (adulti, bambini, neonati non eliminati), "Chi ha detto sì" (adulti, bambini, neonati con Sì) o "Scrivo io i numeri" (tre interi 0-9999). Finché la coppia non sceglie vale la predefinita, indicata "(predefinita)" (D2). Un link "Cambia" accanto al numero, ovunque compaia, apre "Per quante persone?" ("Vale per tutte le location e per {partner}") senza perdere il foglio aperto; dopo un cambio si legge "Cambiato da {nome}" (D3). |
| AC4 | Given prezzi, costi e numero, then totale stimato = adulti × prezzo adulti + bambini × (prezzo bambini o, se vuoto, adulti) + neonati × (prezzo neonati o 0) + somma dei costi a persona contati × (adulti + bambini) (D6) + somma dei costi una volta sola contati. Calcolo esatto in centesimi, senza arrotondamenti né perdita di precisione a qualsiasi grandezza (BR2); importi mostrati come nel resto dell'app (`€ 12.345`, `€ 95,50`). |
| AC5 | Given una location con costi, then la card mostra "Totale stimato € X · per 92 persone"; il dettaglio (aperto a richiesta, nella card e nel foglio) dà la composizione e la fonte ("80 adulti, 10 bambini, 2 neonati · dalla lista invitati") e ogni riga con il calcolo ("80 adulti × € 95 = € 7.600", "Open bar · 90 persone (adulti e bambini) × € 10 = € 900", "Affitto sala · una volta sola · € 2.000"); la somma delle righe è uguale al totale. "A persona" e "una volta sola" sono sempre testo, non solo icona o colore. |
| AC6 | Given costi con "Contalo nel totale" spento, then il totale non li conta; sotto compare "Con gli extra a scelta: € Y" (totale + quei costi, stesse regole) e il dettaglio li segna "Solo se lo vuoi". Senza costi spenti la riga non c'è. |
| AC7 | Given una location senza prezzi né costi, then al posto del totale "Costi da inserire" (mai "€ 0") con "Aggiungi i costi" per chi scrive. Given costi ma nessun prezzo adulti con persone > 0, then il totale è etichettato "Incompleta: manca il prezzo a persona". Given 0 persone, then "Nessuna persona nel numero scelto: conta solo ciò che si paga una volta sola." con "Cambia". Given numeri della lista non leggibili per permessi, then "Numero non disponibile", mai "Nessuna persona". |
| AC8 | Given la fonte "La lista invitati" o "Chi ha detto sì", when lista o risposte cambiano (anche dall'altro partner o da un invitato), then all'apertura successiva i totali usano i numeri nuovi: il totale non è mai salvato. |
| AC9 | Given la scelta "Location", then "Costi a confronto", sezione richiudibile sopra le card (aperta se almeno 2 location hanno costi), elenca le location non eliminate, candidate e scelta, con nome (collegato alla card), totale, "con gli extra a scelta" se diverso, prezzo adulti e somma dei costi una volta sola contati: prima le complete "Dal più economico", poi le "Incompleta", poi "Costi da inserire"; le scartate in una parte chiusa, mai nascoste; in testa numero, composizione, fonte e "Cambia". "Confronta 2" sostituisce "Costo indicativo" con "Prezzo adulti", "Prezzo bambini", "Prezzo neonati", "Altri costi" e "Totale stimato" (D11). |
| AC10 | Given location con un "Costo indicativo" salvato, when la migrazione è applicata, then ogni valore diventa un costo "Costo indicativo", una volta sola, contato, con lo stesso importo (totale uguale a prima); il campo "Costo indicativo" sparisce dal foglio; nessun importo perso; nessun evento nello storico; chi aveva il foglio aperto in quel momento riceve il dialogo di conflitto. Finché non viene modificato, il costo mostra "Era il vecchio costo indicativo: è a persona o una volta sola?" (D10). |
| AC11 | Given il foglio aperto, when l'altro partner ha salvato nel frattempo la stessa location e il partner salva, then compare il dialogo di conflitto esistente (FEAT-2026-001 AC40) con "Prezzi a persona" ("Adulti € 95 · Bambini come gli adulti · Neonati gratis") e "Altri costi" ("3 costi: Affitto sala € 2.000 (una volta sola), …") in testo leggibile, differenze indicate a parole; nessuna sovrascrittura silenziosa. Il numero per le stime segue D3. |
| AC12 | Given una modifica di prezzi o costi, then lo storico registra `option_updated` con i soli nomi dei campi, mostrati "Prezzi a persona" e "Altri costi" ("Jessica ha modificato Altri costi di «Villa X»"); gli eventi passati "Costo indicativo" restano leggibili. Il numero per le stime non entra nello storico (D3). |
| AC13 | Given prezzi, costi e numero per le stime, then RLS li legge solo ai membri del proprio matrimonio con lettura su `decisions` e li scrive solo con scrittura su `decisions`; `anon`, altri matrimoni e family/planner negati; il database rifiuta prezzi e costi su scelte diverse da "Location" e qualsiasi modifica di una location eliminata se non il ripristino (pgTAP). |
| AC14 | Given "Esporta" (JSON), then ogni location ha `pricePerPerson` (adulti, bambini, neonati in centesimi) e `costItems` (nome, importo in centesimi, come si paga, contato); il documento ha `locationEstimate` (fonte e numeri scritti); `costCents` resta col valore storico, documentato "non più aggiornato"; `schemaVersion` resta 1 (chiavi aggiunte = stessa versione, tolte o cambiate = +1, regola scritta in `esportazione.md`). |
| AC15 | Given telefono da 320 px, tastiera o lettore di schermo, then "Costi", "Altri costi" (focus sul Nome di un costo nuovo; dopo l'eliminazione sulla riga seguente o su "Aggiungi un costo", annunciato "Costo eliminato"), "Come si paga" come gruppo con etichetta, dettaglio, "Per quante persone?" e "Costi a confronto" si usano senza scorrimento orizzontale (salvo "Confronta 2", come oggi) e senza troncare gli importi; il totale nel foglio è annunciato a pausa di scrittura senza spostare il focus; bersagli ≥ 44 px; axe senza violazioni nei 12 temi. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Importi: interi in centesimi da 0 a 1e11, euro, IVA come la scrive la coppia (D9). 0 è valido e diverso da vuoto ("€ 0" = gratis per scelta). | esistente (`cost_cents`, Budget) |
| BR2 | Il totale non ha tetto (la lista invitati non ne ha): si calcola esatto senza float, solo dove si mostra; mai salvato né esportato. | AC4, AC8; ARC-6 |
| BR3 | Persone: quelle della fonte scelta; eliminate mai contate; per "Chi ha detto sì" solo i Sì. I costi a persona contano adulti + bambini, non i neonati (come i posti di R-07 BR4). | R-03 AC8, R-07 BR4; D6 |
| BR4 | Location scartata: costi e totale restano sulla card e nella parte chiusa del confronto. Scelta: idem, nessun effetto sul Budget. Eliminata: costi fuori da tutto, tornano col ripristino. | `scelte.md`; D12 |
| BR5 | "Scrivo io i numeri" conserva i suoi numeri quando si passa a un'altra fonte. Il precompilato dalla fascia non si salva finché la coppia non conferma. | proposta; ARC-13 |
| BR6 | La sezione "Costi" esiste solo per la scelta "Location". | R-08 Scope |

## Non-functional requirements
- **Compatibilità nei due sensi (ARC-1):** migrazione additiva. Codice nuovo su schema vecchio: "Costi" in sola lettura con il vecchio importo mostrato come costo "Costo indicativo" una volta sola (totale uguale), fonte predefinita, esportazione che funziona. Codice vecchio su schema nuovo: la conversione copia, `cost_cents` resta intatto, un rollback mostra i costi di prima. Ordine di rilascio e test nel piano.
- **Prestazioni e privacy (ARC-2):** il numero per le stime viene da conteggi aggregati letti dal database con RLS (nessuna riga di invitati né preferenze alimentari in Scelte); il totale si calcola nel client; stesse regole di conteggio di Invitati e Presenze (test di parità).
- **Sicurezza:** RLS unico livello (ADR-0001); nessun dato personale nuovo; repository pubblico: solo dati finti.
- **Costi:** nessuna nuova dipendenza o servizio, tutto gratuito.
- **Test:** unit sul calcolo (AC4-AC7, limiti di BR2), pgTAP su RLS, guardie di AC13 e conversione (righe, totali uguali, nessun evento), e2e del flusso inserisci → totale → confronto, caso schema vecchio, axe.

## Risposte alle obiezioni F1
- **Accettate:** ARC-1 (NFR Compatibilità), ARC-2 (NFR Prestazioni, AC7 "Numero non disponibile"), ARC-3 (piano; BR6 anche nel database, AC13), ARC-4 (piano; AC10 dialogo di conflitto per chi ha il foglio aperto), ARC-5 (piano; AC13), ARC-6 (BR2, AC4), ARC-7 (D14), ARC-8 (AC14), ARC-9 (D15), ARC-10 (AC4: formato di `formatEuro`, scelta del designer in `design.md`), ARC-11 (AC11), ARC-12 (AC13: è un permesso, quindi nel database), ARC-13 (D2, BR5); DES-1 (AC1, AC2), DES-2 (testi in tutto il brief), DES-3 (AC1), DES-4 (D3), DES-5 (D2, AC3), DES-6 (AC7, AC9), DES-7 (AC9), DES-8 (AC7), DES-9 (D10), DES-10 (AC11), DES-11 (AC2), DES-12 (AC2, AC5), DES-13, DES-14 (AC5, AC15), DES-15 (AC15).
- **Respinte:** DES-16 ("Differenza sul totale" in "Confronta 2"): i due totali sono già affiancati nella stessa riga e "Costi a confronto" li ordina; aggiunge testo e regole per poco valore e porterebbe un'altra frase da tradurre in tutti i casi (incomplete, uguali). Seguito se serve.

## Decisions
Risposte proposte dal team, da confermare dallo sviluppatore.
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Su quale numero si calcola il totale? (Q1) | (proposta) uno solo per il matrimonio, con tre fonti: "La lista invitati", "Chi ha detto sì", "Scrivo io i numeri" (adulti, bambini, neonati). La fascia è un intervallo: serve solo a precompilare "Scrivo io i numeri" con il bordo alto in adulti (50, 80, 120; oltre 120 → 120 "dalla fascia che avevi indicato (da correggere)"; non lo so → vuoto, "Quante persone pensi di invitare?"). | — |
| D2 | Fonte predefinita e cambi automatici (ARC-13, DES-5, Q-D2) | (proposta) finché la coppia non sceglie: "La lista invitati" se ha almeno una persona, altrimenti "Scrivo io i numeri" dalla fascia, con "(predefinita)"; alla prima scelta esplicita si salva e non cambia più da sola. | — |
| D3 | Dove si cambia il numero e cosa succede se lo cambiano entrambi (DES-4, Q-D1, BR6) | (proposta) "Cambia" ovunque compare il numero; vale per tutte le location e per entrambi; vince l'ultimo salvataggio, con "Cambiato da {nome}"; non entra nello storico. | — |
| D4 | Neonati (Q2) | (proposta) prezzo proprio facoltativo, vuoto = gratis. | — |
| D5 | Bambini (Q3) | (proposta) prezzo facoltativo, vuoto = come gli adulti (evita di sottostimare). | — |
| D6 | Costi fissi ed extra (Q4) | (proposta) un solo modello "Altri costi" con "A persona" / "Una volta sola"; l'affitto è "Una volta sola"; "A persona" conta adulti + bambini, non i neonati. | — |
| D7 | Extra a scelta (Q5) | (proposta) "Contalo nel totale" spento = fuori dal totale, mostrato in "Con gli extra a scelta: € Y". | — |
| D8 | Minimo di spesa o di persone (Q6) | (proposta) Out, nelle note; seguito se serve: le regole variano molto e porterebbero oltre M. | — |
| D9 | IVA e servizio (Q7) | (proposta) importi come li scrive la coppia; percentuali Out; un servizio fisso è un costo "Una volta sola". | — |
| D10 | "Costo indicativo" esistente (Q8, DES-9, Q-D3) | (proposta) diventa un costo "Costo indicativo", una volta sola, contato, senza evento nello storico, con il promemoria "è a persona o una volta sola?" finché non viene modificato. | — |
| D11 | Confronto (Q9, DES-6) | (proposta) "Costi a confronto" con tutte le location, complete dal più economico, poi incomplete, poi senza costi; "Confronta 2" resta con le righe di costo. | — |
| D12 | Collegamento al Budget (Q10) | (proposta) Out, seguito ("Porta il totale nel Budget" a location scelta). | — |
| D13 | Costi per data × location (Q11) | (proposta) Out: fanno parte del confronto data × location già rimandato; nel frattempo note o una location per stagione. | — |
| D14 | Nascondere i comandi a chi ha sola lettura? (ARC-7) | (proposta) Out: oggi Scelte non lo fa per nessun comando e nessun ruolo ha `decisions` in sola lettura; resta il rifiuto del database (AC13); seguito con i ruoli family e planner. | — |
| D15 | Una feature in due PR? (ARC-9) | (proposta) sì: PR1 migrazione e conversione, "Costi", calcolo, totale e dettaglio con la fonte predefinita, storico, conflitto, RLS, esportazione (AC1, AC2, AC4-AC8, AC10-AC14, AC15 per la sua parte); PR2 "Costi a confronto", cambio della fonte, "Confronta 2", Guida e documenti (AC3, AC9, AC15). Il campo "Costo indicativo" sparisce con la PR1. | — |

## Open questions
Nessuna oltre alla conferma di D1-D15.
