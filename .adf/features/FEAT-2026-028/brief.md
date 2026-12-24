# Save the date animato: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| "Save the date animato: stesso motore degli inviti, una cartolina con data e nomi da mandare in chat o per email" | — | S (uscita 1) | approved 2026-12-24 |

<!-- Il repo è pubblico: date, luoghi, nomi e numeri di questo brief sono esempi. -->

## Goal
La tappa "Mandare il save the date" del Percorso scade a giorni e oggi l'app dà solo un consiglio. Con questa feature la coppia prepara una cartolina animata con i propri nomi e la data, e la manda in chat in pochi tocchi. Serve a far tenere libera la data: non è l'invito e non chiede risposte. **È facoltativo**: chi non lo vuole manda direttamente l'invito, e l'app non insiste.

## Scope
- **In (uscita 1):** una cartolina uguale per tutti, in due versioni, **Matrimonio** e **Party**; stile, colori e testi; anteprima; video con il messaggio in chat; copia di ciò che è partito; avviso se la data cambia; collegamento con la tappa. Guida: `inviti.md`, `percorso.md`.
- **Dopo, uscita 2:** nomi degli invitati e link personale (BR8), coda e segno "Save the date mandato" per destinatario, invio per email dall'app.
- **Dopo, da valutare:** chiedere email o indirizzo di casa; "Aggiungi al calendario".
- **Out:** risposte o "ci sarò"; stili nuovi; foto, musica, stampa; ora; testi diversi per singolo invitato; invii automatici o programmati; pagina di prova; interruttori.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner con `guests/write` | preparare, mandare, annullare, rivedere | — |
| membro con sola `guests/read` | vedere anteprima e cartoline mandate | creare il video, mandare |
| invitato | ricevere video e messaggio in chat | aprire pagine dell'app o rispondere da qui |
| `anon`, altri matrimoni | nulla | — |

## User stories
- Come partner, voglio mandare in pochi minuti una cartolina bella con la data, così chi viene da lontano si organizza.
- Come partner, voglio parole diverse per chi è solo al party, così nessuno crede di essere invitato alla cerimonia.
- Come partner, voglio rivedere che cosa ho mandato e sapere se non è più vero.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given la scheda Inviti, o il dettaglio della tappa `save-the-date` ("Prepara il save the date"), when il partner lo apre, then vede il foglio "Save the date" con le versioni **Matrimonio** e **Party**. Party c'è solo se almeno una persona è "Solo al party", Matrimonio solo se almeno una è "Tutto"; senza invitati c'è Matrimonio. |
| AC2 | Given una versione, then la cartolina mostra "Save the date", la frase, gli sposi nell'ordine scelto negli inviti, il giorno ("sabato 12 giugno 2027") e il comune della location ("Fiesole"). **Nessun** nome di invitato, ora o link. Senza comune la riga non c'è, e nemmeno "Luogo da confermare". |
| AC3 | Given il foglio, then si sceglie uno dei 3 stili dell'evento e una delle sue 4 varianti; si parte da quelli scelti per l'invito. La scelta **non cambia** l'aspetto degli inviti. |
| AC4 | Given la frase (90 caratteri) e il messaggio (500), then sono già scritti (BR1), si modificano nel foglio e hanno "Torna al testo predefinito". Un segnaposto sconosciuto, un dato mancante o un testo troppo lungo blocca l'invio e dice quale. Dopo un invio il foglio riparte da stile e testi dell'ultima cartolina mandata di quella versione. |
| AC5 | Given il foglio, then prima di mandare si vedono la cartolina animata, con "Rivedi", e il messaggio esatto. Con "riduci movimento" o senza WebGL si vede la cartolina ferma con gli stessi contenuti. |
| AC6 | Given il video pronto (regole di AC9 di FEAT-2026-026), when il partner tocca "Manda in chat", then si apre la condivisione del telefono con **un messaggio solo**, video e testo, e il testo è già copiato. Lo stesso video si rimanda quante volte si vuole senza rifarlo finché il foglio è aperto. Dove i file non si condividono: "Scarica il video", poi "L'ho mandato". Se il video non si può fare resta "Manda solo il messaggio". |
| AC7 | Given "A chi mandarlo", then ogni versione elenca con nome e gruppo le persone a cui è rivolta, e il numero ("Party: 12 persone"). Ognuna sta in una sola versione; in un gruppo misto ciascuno sta nella propria. Chi è nel cestino e gli sposi non ci sono. È solo un elenco: l'app **non sa** a chi è arrivata e lo dice. |
| AC8 | Given un invio, then nulla cambia negli inviti: nessun link creato, aperto o segnato; "Mandati", "Da mandare", "Da rimandare", "Inviti mandati" e coda restano uguali (test: `rsvp_links` e `sent_invites` identici prima e dopo). |
| AC9 | Given una condivisione completata o incerta, o "L'ho mandato", then "Save the date mandati" ha una riga con versione, quando e da chi, con "Annulla"; aprendola si rivede **com'era**, cartolina e testo, anche se dopo è cambiato qualcosa. Rimandare la stessa identica cartolina aggiorna la riga ("dal 3 al 5 marzo"). Condivisione annullata o sola copia del testo: nessuna riga. |
| AC10 | Given una cartolina mandata, when cambiano data o comune, then foglio e Riepilogo degli Inviti dicono "Il save the date che avete mandato diceva 12 giugno 2027" e propongono di mandarne uno nuovo; il messaggio predefinito inizia con "Attenzione, è cambiato qualcosa: ". L'avviso sparisce rimandandolo o riportando il dato com'era. Nulla parte da solo. |
| AC11 | Given almeno un invio e la tappa ancora da fare, then il foglio propone "Hai finito? Segna la tappa come fatta", con Annulla. Mandare **non** la completa da solo. Se la tappa è già fatta o eliminata la proposta non c'è; se il salvataggio fallisce, lo dice e l'invio resta. |
| AC12 | Given nessun save the date mandato, then **nulla lo richiede**: gli inviti si preparano e si mandano come prima, senza avvisi, conferme o passaggi in più, e nessun numero o elenco dice che manca. Il punto d'ingresso dice "Facoltativo". |
| AC13 | Given la tappa `save-the-date` ancora da fare, then il suo dettaglio ha "Non lo mandiamo": toglie la tappa dal Percorso (stesso effetto di Elimina, con "Annulla"), e con lei scadenza e promemoria. Il foglio "Save the date" resta raggiungibile dalla scheda Inviti se si cambia idea. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Testi predefiniti nella tabella sotto; vanno bene per una o più persone. Segnaposto ammessi: `{sposi}`, `{data}`, `{luogo}` (qui il solo comune). Se il comune manca, il messaggio predefinito lo omette. | proposta |
| BR2 | Data non scelta o scelta come periodo: niente video né messaggio, con il motivo e "Vai a Scelte". Senza il nome di almeno uno sposo: lo stesso, con "Vai a Opzioni". | FEAT-2026-026 BR4 |
| BR3 | La cartolina è uguale per tutti: può andare a più chat insieme, se l'app di chat lo permette, e nelle chat di gruppo. Il foglio avvisa: "Non mandare quella del matrimonio in una chat dove c'è chi è solo al party". | proposta |
| BR4 | Se un dato cambia a foglio aperto, anche dall'altro partner, il video vecchio non parte: si rifà e l'anteprima si aggiorna. | FEAT-2026-026 AC14 |
| BR5 | La copia contiene dati, non file: versione, stile, colori, sposi, data, comune, testi. Nessun dato di invitati. La legge solo chi ha `guests/read`; mai in log, audit o Novità. | ADR-0002 |
| BR6 | Ciò che è partito non si ritira: "Annulla" toglie solo la riga. | FEAT-2026-026 |
| BR7 | Prova: la coppia manda la cartolina a se stessa in chat, poi "Annulla". | sviluppatore |
| BR8 | Perché **senza link** nell'uscita 1: prima dell'invito il link personale apre la pagina delle risposte, dove si può già rispondere e, se la lista è accesa, scegliere regali. Nell'uscita 2 il link sarà **lo stesso** dell'invito: finché l'invito non è mandato aprirà una pagina "Save the date" con data e "L'invito arriva più avanti", senza risposte né lista nozze, con un segno proprio, distinto da "invito mandato". | comportamento attuale, proposta |

**Testi predefiniti (BR1)**
| Testo | Matrimonio | Party |
|---|---|---|
| Frase | Una data da segnare: ci sposiamo! | Una sera da segnare: si festeggia insieme! |
| Messaggio | Ci sposiamo! La data da segnare: {data}, {luogo}. L'invito con tutti i dettagli arriva più avanti. {sposi} | Ci sposiamo, e la sera si festeggia! La data da segnare per il party: {data}, {luogo}. L'invito al party arriva più avanti. {sposi} |

## Non-functional requirements
- **Dati veri:** migrazione solo additiva; nessuna riga esistente modificata; prove solo in locale con dati finti.
- **Tempi:** in produzione prima della scadenza della tappa, lasciando alla coppia il tempo per la prova BR7 sul proprio telefono. Se il tempo stringe si rimanda per primo AC10, poi AC7; mai AC5, AC8 o AC9.
- **Costi e privacy:** zero spese; il video nasce sul telefono e non passa dal server.
- **Qualità:** limiti di video, leggibilità, contrasto e animazione di FEAT-2026-026; da 320 px senza scorrimento orizzontale, bersagli ≥ 44 px, axe pulito.

## Decisions
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Obbligatorio? | **No.** "non deve essere un passaggio obbligatorio nell'app posso anche decidere di non mandarlo e mandare direttamente l'invito" (AC12, AC13) | 2026-12-24 |
| D2 | Q1-Q7 qui sotto | Risposte proposte confermate ("confermo tutto") | 2026-12-24 |
| — | Testi automatici e modificabili, anteprima, copia di ciò che parte, un messaggio solo, stesso stile per tutti, niente interruttori né pagine di prova | valgono anche qui | 2026-12-22 |

## Questions (chiuse, D2)

| # | Question | Proposed answer and why |
|---|---|---|
| Q1 | Cartolina **uguale per tutti e senza link**, oppure una per invito, con i nomi e il link personale? | **Uguale per tutti.** È un'eccezione alle tue regole "tutti i nomi" e "video con il link", che restano per l'invito. Si fa un video solo e si manda a molti; non si apre la pagina delle risposte troppo presto (BR8). Si perde: i nomi sulla cartolina e il sapere chi l'ha ricevuta. La versione personale tocca pagina pubblica, link e coda: è l'uscita 2. |
| Q2 | La mandiamo anche a chi è solo al party? | **Sì, con parole sue**: dice "party" e non fa pensare alla cerimonia. |
| Q3 | Quale luogo si vede? | **Solo il comune**: basta per organizzare il viaggio; il nome della location arriva con l'invito. |
| Q4 | Quale aspetto? | **Uno dei sei stili di oggi**, scelto apposta per il save the date. Prenderne uno diverso dall'invito lascia la sorpresa. Uno stile nuovo e più leggero ritarda l'uscita. |
| Q5 | Per email subito? | **No, solo chat nell'uscita 1.** Chi ha solo l'email può riceverlo a mano: "Scarica il video" e lo si allega da Gmail. L'invio dall'app richiede esiti, limiti e ripresa separati da quelli degli inviti. |
| Q6 | Il save the date chiede qualcosa indietro? | **No.** La risposta si dà una volta sola, dall'invito; email e indirizzi si possono chiedere più avanti. |
| Q7 | Come si completa la tappa? | **La segni tu**, con un tocco proposto dopo l'invio: l'app non sa quando hai finito con tutti. |
