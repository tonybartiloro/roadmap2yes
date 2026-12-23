# FEAT-2026-026 — Inviti digitali animati per matrimonio e party: requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| `/adf:feature R-19` (richiesta in `roadmap.md`, R-19) | — | L | approved 2026-12-22 (Gate A), corretto al Gate B |

## Goal
Oggi il link personale (FEAT-2026-004) arriva con un messaggio di solo testo e apre subito il modulo delle risposte. Con R-19 l'invitato riceve in chat o via email un invito animato con i nomi, elegante per il matrimonio e di festa per il party, e da lì risponde. La coppia sceglie stile, colori e frasi; il resto si scrive da solo.

## Scope
- **In**, in quattro uscite, ognuna utile da sola:
  - **1, servizio email:** in Opzioni si sceglie da dove partono le email dell'app, Gmail o Resend, senza toccare Vercel.
  - **2, pagina:** prima la divisione di un gruppo in più inviti, perché decide a chi vale ogni link; poi scheda "Inviti", anteprima, invito nella pagina di chi lo riceve.
  - **3, chat:** messaggio unico con video, testo e link; archivio degli inviti mandati (poi anche per le email); inviti da rimandare.
  - **4, email:** prime email dell'app agli invitati, con l'animazione dentro.
  - Guida: `servizio-email.md` e `inviti.md` (nuove) e pagine collegate. Layout in `design.md`.
- **Out:** editor grafico libero, altri stili o colori, caratteri o foto propri; musica; stampa; sito del matrimonio; invii automatici, programmati o solleciti; SMS e WhatsApp Business; sapere se l'email è stata aperta o è tornata indietro; stile, colori o frasi diversi per singolo invito (Q8); nomi riscritti a mano; una persona in due inviti del suo gruppo; un secondo luogo; pagine o invii di prova; altre lingue; calendario, mappa.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| partner con `guests/write` | scelte, divisione dei gruppi, ordine dei nomi, video, invio | mandare email senza conferma |
| partner | scegliere e provare il servizio email (AC20) | rivedere la password o la chiave salvata |
| membro con sola `guests/read` | vedere scelte, anteprima, stato degli invii, inviti mandati | cambiare, creare file, inviare (comandi nascosti) |
| invitato con link funzionante | vedere e rivedere l'invito del proprio destinatario, rispondere come oggi | vedere nomi, invii o inviti di altri |
| `anon` senza link valido, altri matrimoni | nulla (pagina neutra di R-04) | — |

**Destinatario** = le persone dietro un link: come in R-04 un gruppo "insieme", una persona di un gruppo "ognuno per sé" o una persona senza gruppo; in più, ogni invito di un gruppo "Scegli tu" (AC17). Gli sposi non lo sono.

## User stories
- Come partner, voglio decidere aspetto e persone di ogni invito, vederlo, mandarlo con pochi tocchi e rivederlo com'è partito.
- Come invitato, voglio aprire un invito fatto per me e rispondere da lì.

## Acceptance criteria
| # | Criterion |
|---|---|
| | **Uscita 1 — servizio email** |
| AC20 | Given Opzioni → "Servizio email", then la coppia legge se le email sono accese e da dove partono, e sceglie **Gmail** (indirizzo, password per le app, nome del mittente) o **Resend** (chiave, indirizzo sul dominio, indirizzo di risposta, nome). **Si accende solo dopo una prova riuscita**, mandata all'indirizzo di chi la chiede; fino ad allora resta in uso ciò che c'era. Cambiare servizio conserva i dati dell'altro; "Spegni le email" e "Togli la password" chiedono conferma. Da acceso funzionano subito promemoria, invito al partner e recupero del codice. |
| AC21 | Given una password o una chiave salvata, then nessuno la rivede: la pagina dice solo "Salvata il {data}". Per scriverne una nuova serve il proprio codice d'accesso. Regole: BR19. |
| | **Uscita 2 — pagina** |
| AC1 | Given Invitati, then accanto a Persone e Tavoli c'è la scheda "Inviti" (il menu principale resta di 7 voci), con tre blocchi in colonna: **Riepilogo** (quanti inviti mandati e quanti no; dall'uscita 3 anche da rimandare; che cosa manca: nomi degli sposi, data, luogo), **Aspetto** (scelta Matrimonio/Party) e **Messaggi**, chiuso. Nessun interruttore: una riga dice "Gli invitati vedono l'invito quando lo mandi." e, in Aspetto, "Le modifiche valgono subito anche nella pagina degli inviti già mandati." |
| AC19 | Given un destinatario, when il partner lo manda (Copia link, Condividi, WhatsApp, coda; poi video ed email), then **prima vede l'anteprima esatta** con i suoi nomi e il messaggio, e da quell'invio il link apre l'invito animato. Un link mai mandato, o mandato solo prima di questa funzione, apre la pagina di oggi; in elenco il secondo dice "Condiviso il {data}, senza invito" e si può rimandare. Regole: BR16. |
| AC2 | Given Aspetto, then per ogni evento la coppia sceglie uno dei 3 stili (Matrimonio: Ceralacca, Fioritura, Fedi; Party: Nero e oro, Champagne, Luci in giardino) e una delle sue 4 varianti, con nome scritto; all'inizio Ceralacca e Nero e oro, prima variante. L'anteprima mostra l'animazione con i dati veri e i nomi di un destinatario a scelta, con "Rivedi"; senza destinatari usa nomi di esempio, dichiarati. |
| AC3 | Given le frasi di BR5, then la frase dell'invito sta in Aspetto, oggetto, testo email e messaggio in chat in Messaggi. Si modificano con pulsanti che inseriscono i dati ("Nomi", "Data"…) e ognuna ha "Torna al testo predefinito". Un segnaposto sconosciuto o un testo oltre il limite non si salva e dice quale; un testo vuoto vale come predefinito. Nomi, sposi, data, luogo e ora hanno righe proprie nell'invito, sempre automatiche. |
| AC4 | Given Aspetto, then la coppia può indicare "Ora della cerimonia" e "Ora del party", facoltative e indipendenti, e "Chi viene per primo". L'ora compare come "ore 16.30" e "dalle 21.30"; se manca, la riga non c'è. L'ordine degli sposi vale nei messaggi, nelle email e nella pagina di chi ha un invito mandato; dentro l'app non cambia nulla. |
| AC5 | Given un destinatario, then le persone "Tutto" hanno l'invito al matrimonio e quelle "Solo al party" l'invito al party, ognuno con i soli nomi delle persone a cui è rivolto. Un gruppo misto ha **due inviti dietro lo stesso link**: si apre quello del matrimonio, con il pulsante "Vedi anche l'invito al party"; `?invito=party` (usato dall'email del party) apre per primo l'altro, e un valore non valido o non adatto al destinatario è ignorato. |
| AC17 | Given un gruppo, then "Come rispondono" offre **Insieme**, **Ognuno per sé** e **Scegli tu**: la coppia divide le persone in due o più inviti, ognuna in uno solo. Ogni invito ha il proprio link, che mostra e fa rispondere solo le sue persone, e la propria riga con i loro nomi, stato e "Manda l'invito". Prima di cambiare modo una conferma dice quanti link già mandati smettono di funzionare e quanti ne servono; le risposte date restano alle persone. Effetti sui link: BR15. |
| AC6 | Given un invito mandato (AC19) e nessuna risposta data, when l'invitato apre il link, then vede a tutto schermo l'invito chiuso con i nomi, "Apri" e "Salta"; "Apri" avvia l'animazione (circa 10 s), che si ferma sull'invito leggibile con "Rispondi". "Salta", "Rispondi" ed Esc portano alle risposte, con il focus sul titolo; Indietro esce dalla pagina come oggi. Con almeno una risposta (anche scritta dalla coppia), risposte chiuse, o tornando da un'azione sulla lista nozze, si apre la pagina di oggi con "Rivedi l'invito" in alto. Se l'invito **non è stato mandato** la pagina è identica a oggi. |
| AC7 | Given "riduci movimento", nessun WebGL (o perso a metà), JavaScript assente o animazione non partita entro 5 s dal tocco su "Apri", then l'invitato vede l'invito **fermo**: una carta nello stile e nei colori scelti, con testo vero e gli stessi contenuti, senza errori; senza JavaScript le risposte sono sotto. Contrasto del testo ≥ 4,5:1 verificato da un test sulle 24 combinazioni. Il lettore di schermo legge l'invito una volta, come testo; dopo "Apri" il focus va lì. |
| AC8 | Given la pagina pubblica, then riceve solo i dati di oggi più, se l'invito è stato mandato, stile, colori, frase, orari e ordine dei nomi: nulla di altri destinatari, nessun contatto, nessuno stato di invio (test sull'insieme delle chiavi). Restano `noindex`, `no-store`, titolo e anteprima del link senza nomi, nessuna risorsa di terzi. Link non funzionante → pagina neutra di oggi. |
| | **Uscita 3 — chat** |
| AC9 | Given un destinatario, when si apre "Manda l'invito", then sotto l'anteprima (AC19) il browser crea il video verticale, senza audio, fermo alla fine sull'invito leggibile, al massimo 8 MB, con percentuale, "Annulla" e "Tieni aperta questa pagina"; dopo 60 s propone il solo messaggio. Se il browser non ci riesce lo dice e resta il messaggio con il link, che apre comunque l'invito animato. |
| AC10 | Given il video pronto, then **un solo tocco** su "Manda l'invito" apre la condivisione del telefono con un messaggio unico: il video e, come didascalia, il testo con il link. Il foglio dice "Se sotto il video manca il testo, incollalo: è già copiato", con "Copia messaggio" sempre visibile. Condivisione completata → "Condiviso il {data}" con Annulla; annullata → stato di prima. Dove i file non si condividono: "Scarica il video", testo copiato, e "Condiviso" solo con "L'ho mandato". Resta "Manda solo il messaggio". In un gruppo misto il video è quello del matrimonio; l'invito al party si apre dal link. |
| AC11 | Given la coda "Invia i link", then all'inizio c'è "Con il video", acceso: acceso segue AC10 per ogni destinatario, spento manda il solo messaggio con il link. Il video successivo si prepara in anticipo solo con la pagina in primo piano; se il telefono lo perde, si rifà senza errori. Interrotta, la coda riparte da chi manca. |
| AC12 | Given un invito già mandato come video o email, when cambiano data, luogo, ora o nomi che conteneva, then il destinatario diventa "Da rimandare" con il motivo ("Aveva la data 12 giugno 2027", "I nomi sono cambiati"), distinto da "Il link non funziona più". Qui il link **resta valido e non si ricrea**. Chi ha avuto solo il link, o stile e frasi cambiati, non sono da rimandare. Rimandarlo, o riportare il dato com'era, toglie il segno. Nulla riparte da solo; la pagina mostra sempre i dati attuali. |
| AC18 | Given un invito mandato in chat o per email, then il foglio del destinatario ha **"Inviti mandati"**: per ogni invio quando, con quale canale, a chi e da chi; aprendolo si rivede **com'era**, animazione e testo, anche se dopo è cambiato qualcosa. Un invio del solo messaggio mostra il testo e lo dice. Dopo una nuova divisione l'invio resta nel foglio di ogni invito con almeno una di quelle persone. "Annulla" toglie la copia; un'email incerta è segnata come tale (BR12). |
| | **Uscita 4 — email agli invitati** |
| AC13 | Given le email accese, when il partner sceglie "Manda per email" per un destinatario o "Manda a tutti", then la conferma dice quanti gruppi ed email partono, quante oggi e quando le altre, chi resta fuori per motivo (senza indirizzo, già inviata, tutti No, esito incerto, link revocato) e, con "Vedi chi riceve", persone e indirizzi da poter togliere e l'anteprima esatta di ogni email; il pulsante dice il numero ("Manda 112 email"). Con le email spente i comandi non ci sono e una riga lo spiega. |
| AC14 | Given l'invio, then ogni persona con un indirizzo riceve una email propria con l'invito che le spetta (AC5; stesso indirizzo due volte per lo stesso invito = una sola; nessuno vede gli altri indirizzi): l'animazione dentro il messaggio, con i nomi già nel primo fotogramma, che gira una volta e si ferma sull'invito leggibile (obiettivo ≤ 1,5 MB, massimo 3); sotto, in testo vero, tutti i contenuti e "Apri l'invito", che porta al link personale, con la riga fissa "Per accettare o rifiutare usa il pulsante: non serve rispondere a questa email". Mittente: i nomi degli sposi. Senza immagini il messaggio resta completo. Se un dato cambia prima della partenza, l'animazione vecchia non parte: si rifà. |
| AC15 | Given "Manda a tutti", then procede un destinatario alla volta con "12 di 58", nome in corso, "Interrompi" e l'avviso di tenere la pagina aperta in primo piano. Interruzione o rete caduta non perdono il fatto: "Riprendi (N rimasti)". Un errore non ferma gli altri. Due partner insieme non mandano mai due volte alla stessa persona. Raggiunto il limite (BR8) si ferma, dice quanti restano e da che ora si può riprendere, e non riparte da solo. |
| AC16 | Given ogni email, then la persona mostra "Inviata il {data}", "Non partita" con motivo e "Riprova", o "Non sappiamo se è partita", che vale anche per un invio interrotto a metà. L'esito incerto **non è mai ritentato dall'app**: solo "Manda di nuovo" su quella persona, con la conferma che potrebbe riceverla due volte. In elenco ogni destinatario ha **un solo segno**, nell'ordine: Da rimandare, Non partita, Non sappiamo se è partita, Condiviso il {data} (basta una email inviata), con il motivo scritto sotto. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Nomi: **mai il nome del gruppo**, sempre i nomi di battesimo di tutte le persone di quell'invito, prima gli adulti, poi i bambini, poi i neonati ("Marta, Luca, Sofia, Leo e Nina"), su più righe. In ogni invito si spostano su e giù; il solo ordine cambiato non lo rende "Da rimandare". Fino a **12 nomi** restano sopra la misura minima di `design.md` in pagina, video ed email. Oltre ci sono tutti, più piccoli, e prima dell'invio l'app propone di dividere il gruppo. | sviluppatore |
| BR2 | "ti/vi" segue il numero di persone di quell'invito. | prototipo |
| BR3 | Luogo = nome e comune della location scelta, per matrimonio e party. | sviluppatore |
| BR4 | Data non scelta, o scelta come periodo: anteprima e pagina dicono "Data da confermare", ma **niente** video né email, con il motivo e "Vai a Scelte"; il messaggio con il link si manda dopo un avviso. Luogo non scelto: "Luogo da confermare", ogni invio permesso dopo un avviso. Senza il nome di almeno uno sposo l'invito non c'è: link, messaggio e pagina restano quelli di oggi e il foglio lo dice. | R-04 |
| BR5 | Frasi per evento nella tabella sotto. Segnaposto: `{nomi}`, `{vi}`, `{sposi}`, `{data}`, `{ora}`, `{luogo}`. Se una frase usa un dato che manca, l'app lo dice e blocca l'invio di quella frase finché non si toglie o si aggiunge il dato. | sviluppatore |
| BR6 | Link in chat e pulsante nell'email li mette sempre l'app. Con una scadenza delle risposte non passata aggiunge "Risposte entro il 12 giugno.". | R-04, R-07 |
| BR7 | Con l'invito mandato e l'ora del party indicata, per chi è solo al party "Ora e luogo te li dicono gli sposi." diventa ora e luogo veri. | FEAT-2026-012 |
| BR8 | Limite di email agli invitati in 24 ore, secondo il servizio in uso: **Gmail 300** (blocca oltre 500), **Resend 80** (il piano gratuito ne dà 100 al giorno, promemoria compresi); si cambia in "Servizio email", fino a 400 e 1000. Si riprende 24 ore dopo il più vecchio invio contato. Il limite segnalato dal servizio ferma tutto; un indirizzo rifiutato è "Non partita" solo per quella persona. Prima del primo "Manda a tutti" l'app consiglia di provare con pochi. | ADR-0009 |
| BR9 | "Inviata" = accettata dal servizio di posta, non ricevuta né letta: lo spiega la guida. | FEAT-2026-025 |
| BR10 | Inviare crea il link se manca; con i link scaduti l'invio è disattivato. Dopo revoca o "Nuovo link" il pulsante delle email già mandate porta alla pagina neutra. | R-04 |
| BR11 | Indirizzo cambiato dopo l'invio: la persona lo mostra e si può rimandare. Persona aggiunta a un gruppo "insieme" già invitato: il gruppo è "Da rimandare" per i nomi. L'oggetto di un'email rimandata per dati cambiati inizia con "Aggiornato: ". | proposta |
| BR12 | **Copia di un invito mandato** = i dati (nomi, indirizzo usato, testi, stile, colori, data, ora, luogo), non il file: l'animazione si ridisegna. Non contiene il link. La legge solo chi ha `guests/read`, mai la pagina pubblica; non si modifica; mai in audit, Novità o log. I nomi stanno a parte dalle frasi: "Elimina definitivamente" toglie nome e indirizzo da ogni copia ("1 persona eliminata") e il testo ritoccato a mano; tolta l'ultima persona, sparisce la copia. Nessuna scadenza automatica. Chi è nel cestino è escluso da nuovi invii e nomi. Ciò che è partito non si ritira: lo dicono conferma e guida. | sviluppatore, ADR-0002 |
| BR13 | Due partner modificano insieme: nessuna sovrascrittura silenziosa. | R-07 |
| BR15 | **Link e divisione.** Senza cambi i link già mandati valgono. Cambiare modo spegne i link del modo precedente, come oggi: "Da rimandare", serve un link nuovo; tornando al modo di prima si riaccendono, se non revocati o scaduti. Dentro "Scegli tu", spostare una persona lascia validi i link dei due inviti, che da subito valgono per le persone attuali; se già mandati, "Da rimandare" per i nomi. Togliere un invito spegne il suo link. Chi si aggiunge al gruppo ha un invito a sé finché la coppia non lo sposta. Regali prenotati e limite di 5 seguono il destinatario, con le regole di oggi. | R-04, FEAT-2026-016 |
| BR16 | **Mandato = visibile.** Il segno si scrive **prima** che si apra la condivisione o parta l'email, perché l'invitato può aprire subito. Condivisione annullata, "Annulla" ed email "Non partita" riportano allo stato di prima (se era già mandato, resta mandato); esito incerto o pagina chiusa a metà lasciano il segno. Il segno è del link: "Nuovo link" o un invito nuovo del gruppo partono come non mandati. | sviluppatore |
| BR17 | **Servizio email**: Gmail, oppure Resend con il dominio degli sposi; uno alla volta, **scelto nell'app** (AC20). Contenuto, animazione, esiti e regole sono uguali. Chi risponde scrive alla casella Gmail; con Resend all'indirizzo di risposta, obbligatorio perché quello del dominio può non avere una casella. | sviluppatore |
| BR19 | **Password delle email**: cifrata nel database, la legge solo il server; mai in risposte, log, audit o Novità. Se il servizio la rifiuta o non si legge più, le email si fermano e l'app lo dice in Home e nella pagina. Accesso e codice temporaneo dell'altro partner funzionano comunque. | sviluppatore, proposta |
| BR18 | **Prove**: un invitato finto con la propria email e il proprio telefono, a cui si manda davvero. Finché c'è conta come gli altri; "Elimina definitivamente" lo toglie da conteggi, costi e archivio. Lo spiega la guida. | sviluppatore |

**Frasi predefinite (BR5)**
| Frase (limite) | Matrimonio | Party |
|---|---|---|
| Invito (90) | Con gioia {vi} invitiamo al nostro matrimonio | {vi} aspettiamo per brindare e ballare fino a tardi |
| Oggetto email (100) | {sposi} si sposano: l'invito per {nomi} | Party di {sposi}: l'invito per {nomi} |
| Testo email (500) | Ciao {nomi}, questo è il nostro invito. Per vederlo a tutto schermo e rispondere, tocca il pulsante. | Ciao {nomi}, si festeggia! Per vedere l'invito a tutto schermo e rispondere, tocca il pulsante. |
| Chat (500) | Ciao {nomi}, questo è il nostro invito! Per aprirlo e rispondere: | Ciao {nomi}, si festeggia! Per aprire l'invito e rispondere: |

`{vi}` a inizio frase prende la maiuscola. Con un solo nome l'oggetto diventa "{sposi} si sposa: …". In un gruppo misto il messaggio di chat è quello del matrimonio, rivolto a tutti, più "C'è anche un invito al party per {nomi}.".

## Non-functional requirements
- **Verifica dello sviluppatore, in produzione dopo ogni rilascio e prima di mandare a invitati veri**, con un invitato finto (BR18) e il suo telefono: 1, servizio email acceso e recupero del codice; 2, pagina, e un link già mandato che apre ancora la pagina di oggi; 3, WhatsApp e Telegram: il video parte con un tocco e il testo con il link c'è o si incolla; 4, Gmail e Apple Mail, da rifare se si cambia servizio.
- **Costi e privacy:** zero spese (il dominio per Resend è una scelta degli sposi); nessun file con i nomi creato sul server, conservato o a un indirizzo pubblico. Nomi, indirizzi e link mai in log, audit o Novità. Round di sicurezza in F3.
- **Prestazioni:** entro 2 s su 4G si vede la busta con i nomi e "Salta" funziona, con le risposte già pronte sotto. L'animazione si carica subito dopo, mai con "riduci movimento", senza un invito mandato o nelle altre pagine. Almeno 30 fps medi su un telefono recente; se non regge riduce la qualità, poi passa alla versione ferma. Nessun lampeggio oltre 3 al secondo.
- **Leggibilità:** "Zoë", "D'Amico", "Łukasz" senza caratteri mancanti; nomi e luoghi lunghi mai tagliati in pagina, video ed email. Da 320 px senza scorrimento orizzontale, bersagli ≥ 44 px, axe pulito.
- **Compatibilità:** Safari iOS, Chrome Android, browser interni di WhatsApp e Telegram; Outlook può mostrare solo il primo fotogramma. Codice nuovo su schema vecchio: tutto resta come oggi.

## Decisions
| # | Question | Answer | Date |
|---|---|---|---|
| Q1-Q7 | Luogo, famiglie miste, archivio, chat, email, nomi, risposte | BR3, AC5, AC18, AC10, AC14, BR1 | 2026-12-22 |
| Q8 | Stile diverso per singolo invito | no, uguali per tutti | 2026-12-22 |
| D-A…D-D | Prove, ordine dei nomi, interruttore (nessuno), servizio email | BR18, BR1, AC19 e BR16, BR17 | 2026-12-22 |
| D-E | Dove si sceglie il servizio | nell'app, non su Vercel | 2026-12-22 |

## Open questions
Nessuna.
