# FEAT-2026-005 — RSVP: strumenti della coppia: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "RSVP: strumenti della coppia (conteggi, filtri, risposta manuale, riepilogo alimentare, scadenza, coda invii)" (roadmap R-07, approvata 2026-11-26; passo 2 di FEAT-2026-004, ex AC15-AC21) | — | L | in discussion (F1 round 1 risposto; D1-D14 proposte) |

## Goal
Con R-04 la coppia raccoglie le risposte, ma le vede solo persona per persona. Con R-07 le usa per organizzarsi: quanti vengono e quanti posti servono (location, catering), chi sollecitare, chi ha risposto a voce, cosa dire al catering sulle preferenze, entro quando chiudere le risposte, e come mandare tanti link senza aprire un foglio per volta.

## Scope
- **In:** AC1-AC15, in due PR (D8): **PR1** AC1-AC3, AC8, AC12, AC13 (solo client, nessuna migrazione); **PR2** AC4-AC7, AC9-AC11, AC14, AC15 (migrazione, funzioni pubbliche, round di sicurezza). Aggiornamento di `docs/functional/conferme-di-presenza.md` (sezione "Non c'è ancora"), `invitati.md`, `esportazione.md` e Guida. UI in `design.md`.
- **Out:** revoca di tutti i link in un colpo (D1, seguito); avvisi di nuove risposte e invio automatico dei link (BR10 di FEAT-2026-004); filtro "Risposte degli ultimi 7 giorni" e "Vedi chi" nell'avviso data (DES-21, seguito); "Copia/stampa per il catering"; scadenza per singolo gruppo; chiusura immediata delle risposte (si chiude al più stasera, D2); presenza al momento della creazione dell'invitato (D13); risposta "forse", +1, menù bambini; promemoria automatici; accesso family/planner.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner con `guests/write` | link, risposte, scadenza e coda (AC1-AC15) | cambiare risposte di invitati eliminati (prima li ripristina) |
| partner con sola lettura `guests/read` | stati, numeri, riepiloghi, filtri, scadenza | azioni di scrittura: nascoste con "Serve il permesso di modifica" (R-04 AC1) |
| invitato con link | rispondere fino alla scadenza delle risposte; dopo, vedere le proprie risposte in sola lettura | quanto già vietato in R-04 |
| family, planner (futuri), `anon` | nulla (come R-03/R-04) | — |

## User stories
- Come partner, voglio vedere in un colpo quanti hanno detto sì e quanti posti servono, per dare i numeri a location e catering.
- Come partner, voglio filtrare chi non ha risposto o non ha ancora il link, per sollecitarli.
- Come partner, voglio segnare le risposte avute a voce, anche per molte persone insieme, senza cancellare per sbaglio quelle date dagli invitati.
- Come partner, voglio il riepilogo delle preferenze di chi viene, da passare al catering.
- Come partner, voglio una data entro cui rispondere, dopo la quale i numeri cambiano solo se li cambio io.
- Come partner, voglio mandare i link uno dopo l'altro da un'unica coda.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given Invitati con almeno una persona viva, then una scheda "Presenze" sotto il riepilogo di R-03 mostra "Sì 30", "No 5", "In attesa 12" e, sotto il Sì, "24 adulti · 4 bambini · 2 neonati · 28 posti" (i neonati contano nei Sì e non occupano posto, D12); Sì + No + In attesa = persone vive; gli eliminati non contano mai; i numeri valgono sull'intera lista anche con filtri attivi (D3). Stati in testo e icona, non solo colore. |
| AC2 | Given la scheda Presenze, then Sì, No e In attesa sono filtri a scelta singola (toccare quello attivo lo toglie; chip e "12 di 42 persone" di R-03); il nome accessibile comincia con il testo visibile; un numero 0 è testo, non pulsante. Given nessun link esistente, then "Non hai ancora mandato nessun link" con "Invia i link" (AC13). |
| AC3 | Given il foglio dei filtri, then una sezione "Risposte" aggiunge "Presenza" (Sì, No, In attesa), "Con preferenze alimentari" (persone Sì con almeno una preferenza) e "Link" (Nessun link, Da condividere, Condiviso, Da rimandare, Scaduto: R-04 AC8; una persona ha lo stato del link del suo destinatario). Si combinano con gli altri filtri, hanno chip rimovibili e contano tra i filtri attivi; tutto usabile da tastiera e lettore di schermo. |
| AC4 | Given il foglio di una persona viva già salvata e `guests/write`, when il partner sceglie la presenza (In attesa, Sì, No) e, per Sì, le preferenze (D9 di FEAT-2026-004, "Allergie o altro" max 200) e salva, then la risposta è salvata con origine "inserita da voi" e la data; il foglio mostra "Ultima risposta: {data}, da voi" o "dall'invitato" secondo l'origine. La risposta si scrive solo se presenza o preferenze sono cambiate: correggere un cognome non la tocca. Se si salva l'anagrafica e non la risposta, il foglio resta aperto e dice cosa è salvato. Vale anche senza link e dopo le scadenze. "In attesa" toglie la risposta (D4). |
| AC5 | Given il foglio aperto, when la risposta di quella persona è cambiata nel frattempo (invitato o altro partner, anche tolta e rimessa) e il partner salva, then compare il dialogo di conflitto esistente (FEAT-2026-001 AC40) con "Presenza" e "Preferenze" salvate e proprie, intestato "L'invitato" o "Il tuo partner" secondo l'origine; la risposta si confronta per intero; nessuna sovrascrittura silenziosa. |
| AC6 | Given una persona Sì con preferenze, when il partner sceglie No o In attesa, then prima del salvataggio una riga avvisa "Le preferenze di {nome} verranno cancellate"; dopo il salvataggio l'avviso con "Annulla" (almeno 10 s) ripristina risposta, preferenze, origine e data (D7). |
| AC7 | Given persone selezionate (fino al massimo di R-03, anche oltre 1000), when il partner sceglie "Segna presenza" → Sì, No o In attesa (D4), then un'unica conferma dice le conseguenze con i numeri ("3 avevano già risposto, 2 dall'invitato; 2 preferenze verranno cancellate; 2 hanno già detto Sì: restano come sono", D10) e, confermando, la risposta vale per tutte le altre con origine "inserita da voi"; Sì mantiene le preferenze di chi era già Sì. "Annulla" (almeno 10 s) ripristina esattamente lo stato precedente, preferenze, origine e data comprese (DES-7, D7); chi è cambiato nel frattempo non viene toccato e l'avviso lo dice; un lotto fallito si segnala come in R-03. Azione rapida: ultimo salvataggio vince. |
| AC8 | Given Invitati, then "Riepilogo alimentare" (chiuso di default, come "Per lato") conta solo le persone vive con Sì, neonati compresi (D12): "9 persone su 30 con preferenze" e il numero per Vegetariano, Vegano, Senza glutine, Senza lattosio (una persona conta in ogni sua voce), con i nomi per voce; "Allergie o altro" elenca nome e testo (D5); "Mostra nell'elenco" applica il filtro di AC3. Le note di R-03 non entrano e una riga lo ricorda. Stati: "Ancora nessun sì", "Nessuna preferenza indicata". |
| AC9 | Given `guests/write`, when il partner imposta, cambia o toglie la "Scadenza delle risposte" (facoltativa, nessuna predefinita, D7 di FEAT-2026-004; punti d'accesso e limiti in D2), then vale fino alle 23:59 (Europe/Rome) di quel giorno, ora legale compresa; una data passata è rifiutata; scegliendo oggi il foglio dice "Le risposte si chiudono stasera alle 23:59"; avviso non bloccante se è dopo la data del matrimonio o dopo la scadenza dei link (vale la prima). La scadenza si vede nella scheda Presenze e nel foglio del link, per entrambi i partner. |
| AC10 | Given una scadenza non passata, then la pagina pubblica mostra "Rispondi entro il {data}" e il messaggio WhatsApp precompilato aggiunge la stessa frase (D2). Given la scadenza passata e il link funzionante, then la pagina mostra le risposte in sola lettura ("Nessuna risposta" per chi manca), senza modulo né "Modifica", con "Le risposte si sono chiuse il {data}. Per cambiare qualcosa scrivi a chi ti ha invitato.", anche senza JavaScript. La funzione pubblica aggiunge all'insieme di chiavi di R-04 AC3 solo la scadenza (data e stato "chiuso", calcolato nel database) (pgTAP). |
| AC11 | Given un modulo aperto prima della scadenza, when l'invitato invia dopo, then nulla viene salvato e la pagina in sola lettura si apre con un avviso in evidenza: "Le risposte si sono chiuse il {data}. Quello che hai appena scelto non è stato salvato. Per cambiare qualcosa scrivi a chi ti ha invitato.", con le risposte salvate (anche senza JavaScript). Given la scadenza spostata in avanti o tolta, then la pagina si riapre subito. Dopo la scadenza dei link (R-04: data + 30 giorni) vale la pagina neutra. |
| AC12 | Given "Esporta CSV" (Invitati e Opzioni), then in fondo alle colonne di R-03 ci sono "presenza" (sì, no, vuoto = in attesa) e "preferenze alimentari" (voci separate da virgola, poi il testo di "Allergie o altro", con le formule neutralizzate come le note); la voce di menu dice "Include presenze e preferenze alimentari: custodiscilo con cura." L'importazione riconosce le due intestazioni, ne ignora i valori e lo dice nell'anteprima (D13 di FEAT-2026-004): reimportare il file, con o senza intestazione, dà la stessa anagrafica e non crea né cambia risposte. |
| AC13 | Given "Invia i link" (da Altro e da AC2), then: se ci sono destinatari senza link funzionante ("Da rimandare" compresi, D11) si propone prima "Crea i link mancanti (N)" (stessa azione di "Crea link per tutti"), facoltativo; poi la coda mostra un destinatario "Da condividere" alla volta, nell'ordine della lista, con i nomi, WhatsApp (messaggio di R-04 AC1, modificabile), Condividi e Copia link a un tocco anche su iOS, "Salta" e "Ne restano N su M" (destinatari, non persone). Il tocco registra "Condiviso il" (D11 di FEAT-2026-004) e passa al successivo; "Appena segnato: {nome} · Annulla" resta visibile fino al segno successivo o alla chiusura (D12). Fine: "Hai mandato tutti i link" o, con saltati, "Ricomincia dai saltati"; riaprendo riparte da chi è ancora "Da condividere". A risposte chiuse resta usabile con avviso (D9); dopo la scadenza dei link è disattivata (R-04 AC12). |
| AC14 | Given la decisione "Data" presa quando esistono risposte anteriori, then Invitati mostra "{N} persone hanno risposto prima che la data fosse scelta: forse non la conoscevano, rimanda il link se serve" (D6 di FEAT-2026-004: solo avviso, nessun reset), con "Ho capito" che lo nasconde per entrambi i partner finché la data non viene scelta di nuovo; sparisce da solo a zero (D6). |
| AC15 | Given risposte inserite dalla coppia, preferenze e scadenza, then: le risposte le scrivono solo le funzioni della coppia con `guests/write` del proprio matrimonio, nessun permesso di scrittura diretto sulle tabelle; RLS nega lettura e scrittura a `anon`, altri matrimoni e family/planner (pgTAP); risposte e preferenze non entrano in audit log, "Novità", log o analytics (la scadenza, che non è un dato personale, sì in audit); l'esportazione JSON include anche la scadenza delle risposte (l'origine c'è già). |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Valgono BR1-BR12 di FEAT-2026-004 (destinatario, link dormienti, "Da rimandare", preferenze solo con Sì, No le cancella, limiti, email spente, repository pubblico). | FEAT-2026-004 |
| BR2 | **Preferenze alimentari = dati sanitari di terzi** (BR11 di FEAT-2026-004, ADR-0002): minime, solo per chi dice Sì; nel riepilogo (chiuso di default), nel CSV (generato nel browser) e nello stato per l'Annulla restano alla coppia; mai in audit, "Novità", log, analytics. La documentazione funzionale avvisa che il CSV le contiene. | D9, ADR-0002 |
| BR3 | Per persona vince l'ultima risposta salvata, di chiunque sia (R-04 AC11): l'invitato che risponde dopo una risposta a mano la sostituisce e l'origine torna "dall'invitato". La pagina pubblica non dice chi ha inserito la risposta. | R-04 AC11; D14 |
| BR4 | Posti = persone Sì esclusi i neonati; i neonati contano nei Sì e nelle preferenze. | D12, BR6 originale |
| BR5 | Persone eliminate: fuori da conteggi, filtri, riepilogo alimentare, coda e CSV; le risposte restano e tornano con il ripristino; "Elimina definitivamente" le cancella. | R-03 AC8, R-04 BR5 |
| BR6 | Scadenza delle risposte: una per matrimonio, facoltativa, anche senza data scelta; senza scadenza si risponde finché il link funziona; dopo, solo la coppia cambia le risposte. Decide l'ora del server all'invio (orologio iniettabile). Cambiarla non cambia i messaggi già mandati: il foglio lo dice. | D7, ARC-6, DES-76 |
| BR7 | Annulla (AC6, AC7): ripristina solo le persone la cui risposta è ancora quella lasciata dall'azione; l'avviso dice quante sono state lasciate. Il ripristino di origine e data è riservato a questo Annulla. | D7, D14, ARC-2 |
| BR8 | "Segna presenza" non tocca chi ha già il valore scelto (origine e data restano). | D10 |
| BR9 | Avviso data (AC14): persone vive con risposta anteriore al momento in cui la data attuale è stata scelta; solo la data, non la location. Riscegliere la stessa data dopo una riapertura segnala di nuovo tutti; chi reinvia una risposta identica resta contato (la riscrittura identica non cambia la data della risposta). | D6, ARC-7 |
| BR10 | Coda: ordine delle sezioni della lista; M fissato all'apertura; "Salta" non cambia lo stato; un link non più funzionante nel frattempo fa saltare il destinatario con un messaggio; un segno fallito non fa avanzare. Lo stato viene sempre dal server. | D14, ARC-9, DES-64, DES-77 |
| BR11 | Grandi liste: conteggi, filtri, riepiloghi, coda, "Segna presenza" e CSV includono tutte le persone (oltre 1000, R-03 AC12), senza troncamenti. | R-03 AC12, ARC-10 |

## Non-functional requirements
- **Accessibilità e mobile:** da 320 px; bersagli ≥ 44 px; filtri, scheda Presenze, conferme e coda da tastiera e lettore di schermo (focus sul destinatario a ogni passo, contatore annunciato); avvisi di Annulla ≥ 10 s con azione da 44 px; axe senza violazioni nei 12 temi; pagina pubblica con i requisiti di R-04 (18 px, senza JavaScript, browser interno di WhatsApp).
- **Sicurezza e privacy:** ADR-0002 e ADR-0003; eccezione motivata a REV-7 per il ripristino dell'origine (D7), scritta in ADR/sicurezza; round di sicurezza in F3 sulle funzioni pubbliche modificate.
- **Test:** pgTAP su RLS, funzioni della coppia, chiavi delle funzioni pubbliche e scadenza; orologio iniettabile (regola `r2y-test-now`); dati finti (`@example.test`).
- **Compatibilità e costi:** una sola migrazione additiva, compatibile con il codice precedente; Invitati entro i limiti di R-03; pagina pubblica < 2 s su 4G; solo servizi gratuiti, nessuna nuova dipendenza.

## Risposte alle obiezioni F1
- **Accettate (34):** ARC-1 (AC15), ARC-2 opzione A (AC6, AC7, BR7, D7), ARC-3 (AC5, per il piano), ARC-4 (AC15, per il piano), ARC-5 (AC10, AC11), ARC-6 (AC9, D2), ARC-7 (BR9, D6), ARC-8 (AC12), ARC-9 (AC13, BR10), ARC-10 (AC7, BR11), ARC-11 (Scope, D8), ARC-13, ARC-14 (piano), ARC-15 (AC10, D2); DES-64 (AC13, D12), DES-65 (AC4), DES-66 (AC5), DES-67 (AC11), DES-68, DES-69 (AC1, AC2), DES-70 (AC4, D13), DES-71 (AC6), DES-72, DES-73 (AC7; con In attesa per D4), DES-74 (BR8, D10), DES-75 (AC8, BR2), DES-77, DES-78 (AC13, D11), DES-79 (AC3), DES-80 (AC12), DES-81, DES-82 (AC10, AC14), DES-83, DES-84 (design).
- **Accettate in parte (1):** DES-76: punti d'accesso e avvisi sì (D2); per le date di oggi o passate vale ARC-6 (passato rifiutato, oggi "si chiude stasera alle 23:59"): una conferma "si chiudono subito" sarebbe falsa, perché la scadenza vale fino a fine giornata.
- **Respinte (1):** ARC-12 (sezione Risposta con un salvataggio suo): vale DES-65, un solo "Salva" che scrive la risposta solo se cambiata e dice cosa è salvato in caso di errore parziale; due pulsanti nello stesso foglio fanno perdere modifiche a chi ne preme uno solo.
- **Ripristinato dagli ex AC15-AC21:** frase dell'invio rifiutato (AC11), neonati nei Sì senza posto (AC1, BR4), "Non hai ancora mandato nessun link" (AC2), "rimanda il link se serve" (AC14), "Da rimandare" nella coda (AC13), "In attesa" nella selezione multipla (D4), scadenza nell'export JSON (AC15).

## Decisions
Valgono D6, D7, D11, D12, D13 di FEAT-2026-004 (2026-11-26) e DES-7. Le risposte qui sotto sono **proposte** del PO, già applicate al brief, da confermare dallo sviluppatore (`question-for-developer`).
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Revoca di tutti i link in un colpo (seguito di R-04)? | proposta: no, Out. Serve solo in emergenza, il runbook di D4 la copre ed è distruttiva (tutti "Da rimandare"); se sì, +1 AC e si supera il limite di 15. | — |
| D2 | Scadenza: dove e con quali limiti? (Q2, Q-D1, ARC-6, ARC-15) | proposta: "Altro > Scadenza delle risposte" e riga nella scheda Presenze, testo nel foglio del link; date da oggi in poi (passato rifiutato, oggi = stasera 23:59: scelta di ARC-6 su DES-76 perché la regola delle 23:59 resta vera); avviso se dopo la data del matrimonio o dei link; WhatsApp aggiunge "Rispondi entro il {data}" finché non è passata. | — |
| D3 | Presenze con filtri attivi: intera lista o filtrate? (Q3) | proposta: intera lista, come "Per lato"; la lista filtrata ha già "12 di 42". | — |
| D4 | "In attesa" scelto dalla coppia? (Q4) | proposta: sì, dal foglio e anche in "Segna presenza" (Sì/No/In attesa, come l'ex AC17), sempre con conferma e Annulla. | — |
| D5 | Nomi nel riepilogo alimentare? (Q5) | proposta: sì, in un riquadro chiuso di default; nessun "Copia per il catering". | — |
| D6 | Avviso "risposte prima della data" (Q6, ARC-7, DES-81) | proposta: solo data; "Ho capito" vale per entrambi finché la data non è scelta di nuovo; regole di BR9. | — |
| D7 | L'Annulla ripristina anche "dall'invitato" e la data originale? (QD-2) | proposta: sì (opzione A), con eccezione motivata a REV-7: il rischio che un partner falsifichi "dall'invitato" nel proprio matrimonio è accettabile tra partner alla pari; con l'opzione B AC14 conterebbe male. | — |
| D8 | Due PR? (QD-1) | proposta: sì: PR1 solo client (AC1-AC3, AC8, AC12, AC13), PR2 scritture e scadenza; ognuna rilasciabile da sola. | — |
| D9 | Coda usabile a risposte chiuse? (QD-3) | proposta: sì, con avviso "Chi apre il link vede solo le risposte". | — |
| D10 | "Segna presenza" su chi ha già quel valore? (Q-D2) | proposta: non toccato (origine e data restano), contato nella conferma. | — |
| D11 | "Da rimandare" nella coda e secondo giro per i saltati? (Q-D3) | proposta: sì, entrambi (come l'ex AC21). | — |
| D12 | Annulla della coda senza timer? (Q-D4) | proposta: sì, "Appena segnato" resta fino al segno successivo o alla chiusura: si torna da WhatsApp dopo più di 10 s. | — |
| D13 | Presenza impostabile creando un invitato? (Q-D5) | proposta: no, solo in modifica. | — |
| D14 | Regole proposte BR3, BR7, BR10 | proposta: accettate (architetto e designer d'accordo). | — |

## Open questions
Nessuna oltre alla conferma di D1-D14.
