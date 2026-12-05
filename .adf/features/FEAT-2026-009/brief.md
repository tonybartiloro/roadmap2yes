# FEAT-2026-009 — Lista nozze: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "Procedi con r 05" (roadmap R-05 "Lista nozze") | — | M | approved (Gate A via roadmap R-05; D1-D12 confermate il 2026-12-05: "Confermo") |

## Goal
Oggi la lista nozze esiste solo come tappa del Percorso ("Aprire la lista nozze"), senza strumenti. Con R-05 la coppia scrive nell'app i regali che desidera (oggetti con link e prezzo indicativo, quote in denaro come il viaggio di nozze), segna cosa è promesso e cosa è arrivato e da chi, anche i regali fuori lista (le buste), e sa a chi deve ancora un ringraziamento. L'app non gestisce pagamenti né negozi.

## Scope
- **In:** AC1-AC14 in una sola PR (D12): nuova sezione "Lista nozze" con schede "Lista" e "Ricevuti" (D8, D9); voci "Regalo" e "Quota" (D2); stati dei regali (D3); regali ricevuti, dalla lista o fuori lista, con "Da chi" (D4); ringraziamenti (D5); riepilogo (D6); permessi, conflitti, eliminazione con Annulla; esportazione (D10). Nuova pagina `docs/functional/lista-nozze.md` nella Guida; aggiornamento di `panoramica.md` ed `esportazione.md` (anche il paragrafo "Dati di terzi"). Testi e layout in `design.md`.
- **Out:** visibilità agli invitati e prenotazione dalla pagina personale di R-04 (D1, voce di roadmap successiva); "Eliminati di recente" ed eliminazione definitiva (D11); pagamenti online, IBAN o raccolta di denaro; integrazione con negozi o lettura dei link (titolo, foto, prezzo, anteprime); collegamento al Budget (D7); quantità desiderata per voce ("6 bicchieri"); foto delle voci; riordino a mano; ringraziamento multiplo, promemoria o email di ringraziamento; biglietti stampabili; regali nella Home e in Novità; collegamento dalla tappa del Percorso; importazione da CSV.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner (nuova area `gifts`: read, write, come `budget`) | tutto: voci, stati, ricevuti, ringraziamenti, eliminazione con Annulla, esportazione | modificare dati di un altro matrimonio; eliminare per sempre (D11) |
| membro con sola lettura su `gifts` (oggi solo nei test) | vedere lista, ricevuti e riepilogo | scrivere: comandi nascosti con il testo di Invitati, il database rifiuta |
| family, planner (futuri), `anon`, altri matrimoni | nulla (chi ha regalato quanto è un dato delicato) | — |

## User stories
- Come partner, voglio tenere in un posto la lista dei regali che desideriamo, con link e prezzo, per sapere cosa suggerire a chi ce lo chiede.
- Come partner, voglio segnare cosa è promesso e cosa è arrivato e da chi, compresi i contributi al viaggio e le buste.
- Come partner, voglio sapere chi devo ancora ringraziare, per non dimenticare nessuno.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given un partner con `gifts/read`, then la barra ha la settima voce "Regali" (icona regalo) che apre "Lista nozze" con il link Aiuto alla sua pagina della Guida (D8); senza `gifts/read` la voce non c'è, come Invitati. Da 320 px nessuna etichetta della barra è spezzata o con ellissi e ogni bersaglio è ≥ 44 × 44 px (sotto 360 px testo a 11 px se serve, mai meno). |
| AC2 | Given la pagina, then il riepilogo sta sopra le schede "Lista" e "Ricevuti" (da 1024 px due colonne affiancate, D9). Stati vuoti con una frase e il comando (solo con la scrittura): nulla di nulla ("Aggiungi un regalo", "Segna un regalo ricevuto"); voci senza ricevuti ("Quando arriva un regalo, segnalo qui"); ricevuti senza voci ("Lista: nessuna voce", mai "€ 0"); filtro senza risultati. |
| AC3 | Given la scrittura, when il partner aggiunge o modifica una voce, then sceglie il tipo "Regalo" o "Quota" (obbligatorio, nessuno preselezionato) e scrive: nome (obbligatorio, max 80), link (facoltativo, solo `http`/`https`, max 2000), prezzo indicativo per il Regalo oppure obiettivo per la Quota (facoltativi, in euro come nel Budget, salvati in centesimi), note (facoltative, max 500). Errori per campo, focus sul primo. Al limite di 200 voci il comando resta visibile, disattivato con il motivo. Il link si apre in una nuova scheda. |
| AC4 | Given una voce Regalo, then lo stato in testo e icona è calcolato: "Ricevuto" (da {chi}, il {data}, con "Vedi il regalo ricevuto") se ha un ricevuto non eliminato, altrimenti "Promesso" (con "da {chi}" se scritto), altrimenti "Da regalare". "Segna promesso" chiede "Da chi" facoltativo; "Togli promesso" lo toglie. Il promesso resta salvato anche quando il regalo arriva: eliminando il ricevuto la voce torna allo stato di prima. |
| AC5 | Given una voce Quota, then mostra "€ 1.200 raccolti di € 3.000" con barra e testo "40%"; senza obiettivo "€ 1.200 raccolti" senza barra; con 0 raccolto "Nessun contributo ancora"; oltre l'obiettivo "Obiettivo raggiunto · € 3.400 di € 3.000". Un pannello apribile elenca i contributi (da chi, importo, data). Raccolto = somma esatta dei ricevuti collegati non eliminati, mai salvata. |
| AC6 | Given la scrittura, when il partner usa "Segna ricevuto" su una voce (voce già scelta) o "Segna un regalo ricevuto" (nessuna preselezione), then compila: per quale voce ("Fuori lista" o una voce; i Regali già ricevuti non compaiono, BR3), "Da chi" (obbligatorio, max 120, suggerimenti dai nomi di Invitati se li può leggere, D4), "Cosa" (solo e obbligatorio se Fuori lista, max 80, es. "Busta"), importo in denaro (> 0, obbligatorio per una Quota e l'etichetta lo dice, facoltativo altrimenti), data (obbligatoria, predefinita oggi, non nel futuro), note (max 500). Al limite di 1.000 ricevuti il comando è disattivato con il motivo. |
| AC7 | Given dei ricevuti, then la scheda "Ricevuti" li elenca dal più recente, a blocchi con "Mostra altri", con da chi, cosa (nome della voce o "Cosa"), importo se c'è, data e stato del ringraziamento in testo e icona; il filtro "Da ringraziare (N)" mostra solo quelli senza ringraziamento; con 0 risultati "Hai ringraziato tutti" e "Mostra tutti". Modificare un ricevuto usa il modulo di AC6. |
| AC8 | Given un ricevuto, when il partner tocca "Segna ringraziato", then con un solo tocco si salva la data di oggi e la riga mostra "Ringraziato il {data}" con Annulla per almeno 8 secondi; "Cambia data" la corregge (non prima della data del regalo, non nel futuro); "Togli ringraziato" lo riporta "Da ringraziare". Spostare la data del regalo dopo quella del ringraziamento dà un errore sul campo. Nel filtro la riga sparisce e il focus va alla successiva. |
| AC9 | Given voci e ricevuti, then il riepilogo mostra: "Lista: N voci · € X" (prezzi dei Regali + obiettivi delle Quote; "M senza prezzo", o "prezzi non indicati" se nessuno ne ha), "Ricevuti: N (M fuori lista)", "Denaro ricevuto: € Y" (importi dei ricevuti), "Da ringraziare: N", che apre "Ricevuti" con il filtro, lo annuncia e porta il focus sul titolo. Eliminati mai contati; importi esatti nel formato dell'app. |
| AC10 | Given una voce, when il partner la elimina, then sparisce con Annulla per almeno 8 secondi; se ha ricevuti, prima una conferma (focus su "Annulla") dice "I 3 regali ricevuti restano, come fuori lista" e i ricevuti si mostrano fuori lista con il nome della voce (BR4); l'Annulla ripristina tutto com'era. Eliminare un ricevuto: Annulla per almeno 8 secondi, senza conferma. |
| AC11 | Given un modulo aperto, when l'altro partner ha salvato la stessa voce o lo stesso ricevuto, then al salvataggio compare il dialogo di conflitto esistente con i valori leggibili ("Promesso da Anna", "€ 95,50"); nessuna sovrascrittura silenziosa. Voce eliminata nel frattempo: "Questa voce non c'è più", il modulo resta aperto. Secondo "Segna ricevuto" sullo stesso Regalo (anche con un ripristino): messaggio chiaro "È già segnato come ricevuto", mai un errore generico. |
| AC12 | Given voci e ricevuti, then RLS legge e scrive solo con `gifts/read` e `gifts/write` del proprio matrimonio; `anon`, altri matrimoni, family e planner negati; il database rifiuta un ricevuto per una Quota senza importo, un secondo ricevuto non eliminato sullo stesso Regalo, un collegamento a una voce eliminata o di un altro matrimonio, il cambio di tipo di una voce con ricevuti, il promesso su una Quota, link non `http`/`https`, ringraziato prima del regalo e importi fuori dai limiti (pgTAP). |
| AC13 | Given "Esporta", then il JSON completo ha `giftItems` (id, tipo `item`/`fund`, nome, link, prezzo o obiettivo in centesimi o null, note, promesso con da chi, `deleted`/`deletedAt`) e `giftsReceived` (id, voce collegata o null, da chi, data, importo in centesimi o null, cosa, note, data del ringraziamento o null, `deleted`/`deletedAt`); senza tabelle, array vuoti; `schemaVersion` resta 1. Opzioni > Esporta ha un quinto file "Regali (CSV)": un ricevuto non eliminato per riga, punto e virgola, protetto dalle formule, nessuna importazione (D10). |
| AC14 | Given le modifiche, then l'audit registra chi, quando e l'operazione senza nome, link, note e "promesso da" delle voci né "Da chi", "Cosa" e note dei ricevuti (dati di terzi, come Invitati; test sulle colonne ammesse); nessun dato della lista arriva alla pagina pubblica di R-04 né ad `anon`; nessuna richiesta verso i link inseriti (né anteprime né prefetch). |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Importi interi in centesimi da 0 a 1e11 come il Budget; prezzo e obiettivo 0 validi e diversi da vuoto; importo di un ricevuto > 0. Somme esatte, solo dove si mostrano. | Budget, ARC-9 |
| BR2 | Date (ricevuto, ringraziato) = giorni di calendario in Europe/Rome; "non nel futuro" lo controlla l'app con l'orologio iniettabile, il database solo ringraziato ≥ ricevuto. | ARC-4 |
| BR3 | Un Regalo ha al massimo un ricevuto non eliminato; un doppione si segna "Fuori lista". Una Quota ne ha quanti servono. | D3 |
| BR4 | Eliminare una voce non tocca i ricevuti: restano collegati e si mostrano fuori lista con il nome della voce, finché l'Annulla non la ripristina. | ARC-1 |
| BR5 | Il tipo di una voce con ricevuti non si cambia (messaggio con il motivo); senza ricevuti sì, e passando a Quota il promesso si toglie. | D2, ARC-10 |
| BR6 | "Da chi" è testo: nessun legame con Invitati; un invitato eliminato o rinominato non cambia i regali. | D4 |
| BR7 | Il Budget non cambia mai per un regalo. | D7 |
| BR8 | I limiti 200/1.000 li controlla l'app: due partner insieme possono superarli di uno, senza danni. | ARC-5 |
| BR9 | Dati solo finti nel seed e nei test (repo pubblico); le voci e i ricevuti eliminati restano nel database e nel JSON, marcati eliminati (D11). | `project.md`, D11 |

## Non-functional requirements
- **Accessibilità e mobile:** da 320 px senza scorrimento orizzontale né importi troncati; bersagli ≥ 44 px; stati e barre mai solo col colore (barra con `progressbar` solo con obiettivo); focus gestito su aggiunta, eliminazione, Annulla e filtro; axe pulito nei 12 temi.
- **Sicurezza e privacy:** RLS unico livello (ADR-0001); migrazione solo additiva; nessuna dipendenza o servizio nuovo, tutto gratuito.
- **Dati e prestazioni:** letture dei ricevuti a pagine (pagina, riepilogo ed esportazione), così oltre 1.000 righe nulla manca in silenzio.
- **Compatibilità:** codice vecchio su schema nuovo continua a funzionare; codice nuovo su schema vecchio o permesso negato (la voce in barra può comparire per errore) mostra un messaggio, senza errori.
- **Test:** unit su somme e riepilogo (limiti compresi), pgTAP su AC12 e AC14, e2e voce → promesso → ricevuto → ringraziato → riepilogo → esportazione, sola lettura, axe.

## Risposte alle obiezioni F1
ARC-1…ARC-11 e DES-1…DES-8 accettate (dettagli nelle rispettive review); ARC-2 e DES-1 diventano D11 e D8, le domande Q1-Q3 del designer D9, D8 e D5.

## Decisions
Proposte del team, da confermare dallo sviluppatore al Gate A.
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Visibilità agli invitati | confermata dallo sviluppatore il 2026-12-05: solo la coppia; la lista sulla pagina personale di R-04 con "Lo regalo io" in una voce di roadmap nuova (R-15, dopo R-05). | — |
| D2 | Quote | confermata dallo sviluppatore il 2026-12-05: voce "Quota" con obiettivo facoltativo; i contributi sono regali ricevuti collegati (da chi, importo, data). | — |
| D3 | Stati e regali fuori lista | confermata dallo sviluppatore il 2026-12-05: Da regalare → Promesso (da chi facoltativo) → Ricevuto; buste e regali non in lista si segnano come ricevuti "Fuori lista". | — |
| D4 | "Da chi" | confermata dallo sviluppatore il 2026-12-05: testo libero con suggerimenti dai nomi di Invitati, senza legame. | — |
| D5 | Ringraziamenti | confermata dallo sviluppatore il 2026-12-05: "Segna ringraziato" con un tocco = oggi, data cambiabile dopo; filtro "Da ringraziare". | — |
| D6 | Riepilogo | confermata dallo sviluppatore il 2026-12-05: valore della lista, ricevuti (di cui fuori lista), denaro ricevuto, da ringraziare. | — |
| D7 | Budget | confermata dallo sviluppatore il 2026-12-05: nessun collegamento; chi vuole alza il totale con un motivo. | — |
| D8 | Navigazione | confermata dallo sviluppatore il 2026-12-05: settima voce "Regali"; se "Percorso" non entra a 320 px, testo a 11 px sotto 360 px; ultima alternativa una scheda dentro Invitati. | — |
| D9 | Pagina | confermata dallo sviluppatore il 2026-12-05: schede "Lista" e "Ricevuti" su telefono, due colonne da 1024 px. | — |
| D10 | Esportazione | confermata dallo sviluppatore il 2026-12-05: JSON completo più "Regali (CSV)" dei ricevuti, senza importazione. | — |
| D11 | Eliminazione definitiva | confermata dallo sviluppatore il 2026-12-05: no; si elimina con Annulla, gli eliminati restano nel database e nel JSON. | — |
| D12 | Limiti e PR | confermata dallo sviluppatore il 2026-12-05: 200 voci, 1.000 ricevuti, una PR; se serve tagliare, prima il CSV e i suggerimenti da Invitati. | — |

## Open questions
D1-D12 in attesa della risposta dello sviluppatore.
