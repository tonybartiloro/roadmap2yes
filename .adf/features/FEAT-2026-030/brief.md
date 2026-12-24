# FEAT-2026-030 — Pagina Inviti rifatta e "Manda una prova": requisiti

| Richiesta | Ticket | Taglia | Stato |
|---|---|---|---|
| "in generale la pagina inviti è da rifare, ci sono pesi dei testi errati, disordine ecc.. […] la possibilità di mandare ad un indirizzo di mail di test un test dell'invito (stessa cosa per wa, telegram ecc..)" | — | M | approvato con il design (vedi `log.md`, 2026-12-24) |

## Obiettivo
La coppia apre **Inviti** e capisce subito a che punto è, che cosa può fare e come sarà l'invito. Prima di mandarlo agli invitati lo prova su di sé, per email o in chat, con ciò che ha scelto in quel momento, senza invitati finti e senza cambiare nulla.

## Ambito
- **Dentro:** linguetta Inviti in Invitati (`design.md` §1-3, 5-7); foglio "Manda una prova" (§4); pagina pubblica della prova; Guida e documenti.
- **Fuori:** prova del save the date; revoca di un singolo link di prova; elenco delle prove mandate; nuovi stili o colori; modifiche a foglio "Manda l'invito", coda "Invia i link", finestra "Mandare le email?" (salvo due frasi che nominano l'invitato finto e "sotto Aspetto") e foglio del save the date; un solo "Salva" per più testi.

## Utenti e permessi
| Ruolo | Può | Non può |
|---|---|---|
| Partner (`guests/write`) | tutto | – |
| Chi può solo leggere gli invitati | vedere scelte, anteprima, messaggi finiti | cambiare, mandare, provare |
| Chi riceve un link di prova | vedere l'invito e compilare il modulo per finta | salvare una risposta, vedere altri dati |

## Criteri di accettazione
| # | Criterio |
|---|---|
| AC1 | Dato il pannello, quando si apre, allora l'ordine è Riepilogo, Matrimonio e Party, Aspetto, Cosa c'è scritto, Messaggi, Save the date. Da 1024 px l'anteprima è a destra e resta in vista; sotto 1024 px viene subito dopo Matrimonio e Party. |
| AC2 | A 320, 390, 768, 1024, 1280 e 1920 px, chiaro e scuro, nei quattro temi: nessuno scorrimento laterale, taglio o sovrapposizione; solo pesi 400 e 600; titoli Cormorant mai sotto 20 px; bersagli di almeno 44 px; colonne allineate in alto; scegliere uno stile o un colore non sposta nulla. |
| AC3 | Il Riepilogo mostra mandati, da mandare e da rimandare, e una frase. "Da rimandare" porta in Persone con quel filtro. Data, luogo o sposi mancanti, email spente o non leggibili, link scaduti e save the date superato danno ognuno un avviso, solo quando serve, con il suo collegamento se c'è qualcosa da fare. |
| AC4 | "Manda gli inviti" apre un menu con "Manda a tutti per email" (e quanti hanno l'indirizzo) e "In chat, uno alla volta", che va in Persone e apre "Invia i link". Con un invio email interrotto la prima voce è "Riprendi (n rimasti)". Con email spente, non leggibili o nessun indirizzo c'è solo "Manda in chat". Se non c'è nessuno da mandare, o si può solo leggere, il pulsante non c'è. |
| AC5 | Matrimonio e Party comandano stile, colori, frase, ora, messaggi e anteprima; si vede solo l'ora dell'evento scelto. Stile, colori, ora e "Chi viene per primo" si salvano al tocco, con "Annulla", come oggi. |
| AC6 | Messaggi mostra il messaggio finito, Chat o Email (mittente, oggetto, testo, pulsante), con i nomi di "Per chi". "Modifica il messaggio" apre i campi. "Inserisci" compare solo sotto il campo che ha il focus; "Salva" solo se il testo è cambiato; "Torna al testo predefinito" solo se è diverso da quello. |
| AC7 | Un testo non salvato ha l'etichetta "Non salvato" e un punto su Chat o Email e sull'evento. Cambiando evento, canale o linguetta (Persone, Tavoli) e tornando, bozze e "Per chi" ci sono ancora, e ciò che era salvato si vede salvato. Chiudendo o ricaricando la pagina con una bozza, il browser avvisa. |
| AC8 | Se chi è scelto in "Per chi" non viene all'evento mostrato, la pagina lo dice con i nomi e mostra un altro destinatario; tornando all'altro evento riappare la prima scelta. Senza invitati i nomi sono dichiarati di esempio. |
| AC9 | Una sola animazione viva. Con il foglio della prova o l'invio delle email aperto l'anteprima si ferma. "A tutto schermo" copre menu, barra e miniature. Se l'animazione non si può fare: carta ferma e frase di oggi. |
| AC10 | Un salvataggio fallito si vede nella scheda toccata, con "Riprova". Se il partner ha cambiato la stessa cosa c'è il dialogo di oggi. Caricamento con la forma nuova; errore di lettura con "Riprova". Chi può solo leggere vede "Potete vedere gli inviti, non cambiarli." e nessun comando di salvataggio, invio o prova. |
| AC11 | "Manda una prova" apre un foglio con miniatura, evento, nomi, stile e colori presi dallo schermo, bozze comprese; evento e nomi si cambiano lì senza cambiare la pagina. Ciò che si legge in "Che cosa arriva" è ciò che parte. Dal foglio non si salva niente; con testi non salvati il foglio lo dice. |
| AC12 | La prova parte per **email** a un solo indirizzo (proposto il proprio, modificabile), con "[Prova]" nell'oggetto, invito animato e pulsante; come **video in chat** (condivisione sul telefono, "Scarica il video" sul computer); con **Copia**, **WhatsApp**, **Telegram** (testo e link, "Senza video"). Il foglio dice com'è andata, anche "Non so se è partita", e non riprova mai da solo. |
| AC13 | Provare in ogni canale, aprire il link e rispondere per finta non cambia nulla in invitati, gruppi, link, risposte, inviti mandati, conteggi, posti delle email agli invitati, tappe e testi salvati. |
| AC14 | Il link di prova mostra la pagina dell'invitato, con la stessa animazione e lo stesso modulo, e una fascia sempre visibile "È una prova: le risposte non vengono salvate.". Rispondendo si legge che nulla è stato salvato. Dopo 72 ore: "Questa prova è scaduta". Link alterato: la pagina neutra di oggi. Nell'indirizzo non si leggono nomi. |
| AC15 | La prova per email è rifiutata senza sessione, senza permesso, da un altro sito, con più di un indirizzo o uno non valido, e oltre 5 prove in 10 minuti o 20 in 24 ore per matrimonio (conto condiviso con "Servizio email"). Oltre il limite il foglio spiega i due limiti e propone la chat. |
| AC16 | Email spente o non leggibili: Email spenta con il motivo e si parte da Video in chat. Senza data: niente email né video, con "Vai a Data e location", restano testo e link. Senza nomi degli sposi: "Manda una prova" spento, con "Vai a Opzioni". Testo non valido o con un dato mancante: il canale che lo usa è spento, con lo stesso motivo dell'invio vero. |
| AC17 | Tutto si usa da tastiera e con lettore di schermo: gruppi radio, linguette, menu e foglio con Esc e ritorno del focus, esiti annunciati; axe senza errori sul pannello, sul foglio e sulla pagina di prova. |
| AC18 | Foglio "Manda l'invito", coda, "Mandare le email?", save the date, pagina vera dell'invitato e database con schemi precedenti si comportano come prima. |

## Regole e casi limite
| # | Regola | Fonte |
|---|---|---|
| BR1 | Nessun invitato finto, né visibile né nascosto | utente |
| BR2 | La prova usa i testi sullo schermo e non li salva: salvare la frase cambierebbe subito la pagina di chi ha già l'invito | `prova-tecnica.md` §2 |
| BR3 | Una prova riguarda un evento alla volta; la lista nozze non compare | `prova-tecnica.md` §2 |
| BR4 | Un link di prova vale 72 ore e non si revoca da solo | approvato dall'utente |
| BR5 | Troppi nomi: "Troppi nomi per una prova: scegli un altro destinatario." | `prova-tecnica.md` §3 |
| BR6 | Ogni testo si salva da solo, con la sua versione | comportamento di oggi |
| BR7 | "Da rimandare" senza "Da mandare": "Manda gli inviti" resta, perché c'è qualcosa da mandare | architetto, da `use-guest-emails.ts` |

## Requisiti non funzionali
- Nessun nome, indirizzo o biglietto nei log, negli errori o in `localStorage`. Dati inventati in test ed esempi (`@example.test`).
- Nessuna migrazione, variabile, dipendenza o servizio nuovo; piani gratuiti.
- Il codice del foglio e del video si scarica solo quando si apre il foglio.

## Decisioni
| # | Domanda | Risposta | Data |
|---|---|---|---|
| 1 | Un solo "Manda gli inviti", con email o chat? | Sì | 2026-12-24 |
| 2 | Messaggi mostrati finiti, campi su "Modifica"? | Sì | 2026-12-24 |
| 3 | Chi può solo leggere non manda prove? | Sì | 2026-12-24 |
| 4 | Link di 72 ore, lungo e non revocabile singolarmente; "[Prova]" nell'oggetto; 20 prove email al giorno condivise; save the date escluso; guida sostituita? | Sì | 2026-12-24 |

## Domande aperte
Nessuna che blocchi. Il testo unico per i due limiti (AC15) cambia una frase del design: vedi `plan.md`, "Scostamenti dal design".
