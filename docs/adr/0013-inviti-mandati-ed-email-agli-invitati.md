# ADR-0013 — Inviti mandati ed email agli invitati: copia dei dati e non dei file, prenotazione prima dell'invio

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| proposed (completa; uscita 4 costruita, in revisione) | 2026-12-23 | architect (proposta, T17 e T26); sviluppatore (Gate A e Gate B, 2026-12-22: ogni invito si rivede com'era, senza file e senza scadenza) | FEAT-2026-026 (`.adf/features/FEAT-2026-026/plan.md`, §1, §4 e §5) | — (estende ADR-0002, ADR-0011 e ADR-0012) |

## Context
- La coppia manda l'invito in chat, come video o solo messaggio, e dall'uscita 4 per email. Vuole rivedere ogni invio **com'era**, anche se dopo sono cambiati nomi, data, luogo o stile, e sapere a chi va rimandato.
- Nomi e indirizzi sono di persone che non usano l'app: "Elimina definitivamente" deve toglierli davvero (ADR-0002). Nessun file con i nomi sta sul server (ADR-0012).
- L'invitato può aprire il link appena lo riceve: il segno "mandato" (ADR-0011) va scritto **prima** che il messaggio parta. Una condivisione si può annullare, la pagina si può chiudere a metà e i due partner possono mandare insieme.
- Un'email accettata dal servizio non si ritira. Se la connessione cade a metà, nessuno sa se è partita.

## Decision
### Copia di un invio (uscita 3, migrazione `20261224100000_invites_sent.sql`)
1. **Dati, non file.** `sent_invites` conserva canale, evento, chi e quando, stile, colori, sposi, data, ora, luogo, frase e messaggio. L'animazione si ridisegna da lì, con gli id di stile stabili di ADR-0012. La copia non si modifica e non contiene mai il link: al suo posto c'è `{link}`, e un testo con l'indirizzo dentro è rifiutato.
2. **I nomi stanno a parte.** `sent_invite_people` ha una riga per persona; frasi e messaggi usano i segnaposto. Solo `message_text`, il testo di un invio ritoccato a mano, può contenere nomi. "Elimina definitivamente" svuota la riga della persona in ogni copia e cancella il `message_text` di quelle copie; senza più persone la copia sparisce. Un vincolo vieta un nome senza la sua persona.
3. **Si conserva ciò che è stato disegnato.** `invite_prepare` dà i dati e la loro impronta; il browser disegna solo da lì e li riporta a `invite_mark_sent`. Se nel frattempo un dato è cambiato, la copia dice quello che è partito, non quello di adesso.
4. **Una sola transazione, prima dell'uscita.** `invite_mark_sent` scrive segno, "Condiviso" e copia, oppure niente. Parte prima della condivisione, nello stesso tocco.
5. **L'annullamento sta nella riga.** La copia ricorda lo stato di prima, quindi `invite_unmark_sent` vuole solo il suo id: funziona anche a pagina chiusa e su un invio qualunque. Toglie la propria copia e il proprio segno; l'invio seguente eredita lo stato di prima. In qualunque ordine si annullino gli invii con copia, si torna a prima del primo.
6. **"L'ho mandato".** Dove i file non si condividono, il link si apre prima con `rsvp_open_invite`; `p_opened` fa assorbire quel segno all'invio, così basta un solo annullamento.
7. **Letture dal database.** `invite_sent_list` dà gli invii di alcune persone, a pagine; `invite_sent_latest` dà in una sola risposta l'ultimo invio di ogni persona, video o solo messaggio, per "Da rimandare".
8. **Accesso.** Lettura con `guests/read`, scritture solo dalle RPC con `guests/write`; `anon` e `service_role` non ricevono nulla. La pagina pubblica non vede mai l'archivio.
9. **Durata.** Nessuna scadenza. Un tetto di 5000 copie per matrimonio (`too_many_sent`), di 100 persone al massimo ciascuna, fa da protezione, non da limite d'uso.

### Email agli invitati (uscita 4, migrazione `20261225100000_invite_emails.sql`)
10. **Prenotazione prima dell'invio.** Ogni email è una riga di `sent_invites`, `claimed` prima di chiamare il servizio e chiusa una volta sola da chi l'ha prenotata: `sent`, `failed` o `uncertain`. Vale già come segno; se non parte, il link torna da solo com'era. Una richiesta = un indirizzo, letto dal database. Un'email non si annulla: togliere la riga toglierebbe ciò che evita la seconda.
11. **L'incerto non si ritenta.** Una prenotazione ferma da 2 minuti si legge come incerta; l'esito vero, se arriva dopo, vince. Unica eccezione: con Resend un secondo tentativo nella stessa richiesta, con stessa chiave e stesso contenuto; dopo un dubbio solo un'accettazione lo scioglie. `notification_log` dopo 15 minuti ritenta: per questo il registro è un altro.
12. **Mai due volte senza saperlo.** Le prenotazioni di un matrimonio vanno una alla volta. `p_after` è l'ultima email che il partner ha visto **per quella persona**, di qualunque evento: se ce n'è una più recente si rifiuta. Rimandare un'incerta, o lo stesso invito allo stesso indirizzo, vuole `p_confirmed`: il sì a "Potrebbe riceverla due volte", mai da "Manda a tutti".
13. **Limite in 24 ore mobili, per servizio,** con l'orologio del database. Le "Non partita" non contano. Il numero salvato vince sempre: chi chiama può solo abbassare quel numero, non il conto (nota del 2026-12-23). Resend riparte a mezzanotte UTC ([documentazione](https://resend.com/docs/knowledge-base/account-quotas-and-limits), 2026-12-23): la finestra mobile è più stretta.
14. **Esiti a insieme chiuso,** uguali per i servizi: inviata, ferma tutto (limite o configurazione), non partita per quella persona, incerta. Si leggono i codici, mai i testi. Un accesso rifiutato segna anche il guasto (ADR-0010 §9), ma solo se lo dice davvero il servizio (nota del 2026-12-23).
15. **Lettura in chiavi proprie** (`emails`, `email_latest`, `email_received`), solo se ci sono email: il codice dell'uscita 3 rifiuta l'intera risposta per un canale che non conosce, e dopo un ritorno indietro l'archivio della chat deve funzionare.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Conservare video e GIF | si rivede il file esatto | nomi dentro file sul server, spazio del piano gratuito, cancellazione di una sola persona impossibile (ADR-0012) |
| Nessuna copia, solo la data dell'invio | nessun dato in più | non si rivede com'era e non si sa a chi rimandare |
| Nomi scritti dentro i testi | una tabella sola | "Elimina definitivamente" dovrebbe cercarli e riscriverli |
| Stato di prima tenuto dal browser, annullabile solo l'ultimo invio (prima stesura del piano) | riga più corta | si perde chiudendo la pagina; con due partner uno resta bloccato |
| Segno e copia dopo la condivisione | nessun annullamento da gestire | l'invitato che apre subito trova la pagina di prima; a pagina chiusa si perde l'invio |
| Ritentare le email incerte | meno lavoro per la coppia | un invitato può riceverne due |
| Email in una tabella propria | uscita 3 intatta | archivio, cancellazione e ordine degli annullamenti scritti due volte |
| Contatore delle 24 ore a parte | una cancellazione non lo cambia | un secondo registro. **Adottato dopo la revisione di sicurezza** (nota del 2026-12-23): lo scarto, ripetuto apposta, non aveva fine |

## Consequences
- **Positive:** ogni invio si rivede com'era; la cancellazione toglie una persona sola e lascia intatte le copie degli altri; annullare non dipende dal dispositivo né dall'ordine.
- **Negative e limiti noti:**
  - **un nome scritto a mano** nella frase o nei testi predefiniti (chat, oggetto, email), al posto di `{nomi}`, resta nelle copie anche dopo "Elimina definitivamente": l'app non può riconoscerlo. Così pure un testo ritoccato a mano che nomina qualcuno **fuori da quell'invito**, finché non si elimina una persona della copia. La guida lo deve dire;
  - **nessun audit** sulle due tabelle, eccezione ad ADR-0002 §1: chi e quando stanno nella riga, quindi di un invio annullato resta solo il cambio del segno nell'audit del link;
  - la copia dice ciò che il browser dichiara di aver disegnato: il server controlla la forma e che almeno una delle persone disegnate sia dietro il link, non l'immagine. Le altre possono essere qualunque invitato dello stesso matrimonio, con il nome che dice il browser. Chi ha `guests/write` potrebbe quindi alterarla, solo per i propri invitati. Accettato;
  - la regola "in qualunque ordine" non vale fra un invio con copia e un "Condiviso" senza copia (senza nomi degli sposi, o dal codice dell'uscita 2);
  - raggiunto il tetto l'invio non si registra e un link mai mandato apre ancora la pagina di prima: il foglio lo deve dire;
  - ciò che è partito resta nelle chat e nelle caselle, e l'app non può ritirarlo. Di ogni email, con nomi, indirizzo e link personale, resta una copia anche nella posta inviata di Gmail o, per 30 giorni, nell'archivio di Resend, pure dopo "Elimina definitivamente";
  - "Inviata" vuol dire accettata dal servizio: se poi torna indietro, l'app non lo sa;
  - "Elimina definitivamente" dell'ultima persona di un'email toglie la copia, non il posto nel conto delle 24 ore, che sta in una tabella senza dati personali;
  - tornando al codice dell'uscita 3 le email non si vedono e "Da rimandare" guarda solo la chat; i link restano aperti;
  - `p_after` e `p_confirmed` li dichiara il browser: proteggono da un errore, non da chi ha `guests/write`.
- **Più difficile:** una colonna nuova con dati di una persona va aggiunta al trigger `guests_sent_delete`; una lettura o una scrittura nuova passa da una RPC; un canale nuovo vuole chiavi proprie.

## Nota (2026-12-23, revisione di sicurezza dell'uscita 4)
La prima stesura diceva due cose non vere sul limite: che chi chiama poteva solo abbassarlo, e che una cancellazione lo spostava di poche email. Una sessione della coppia poteva chiudere da sé un'email come "Non partita" mentre partiva, liberando posto e controllo dei doppioni (SEC4-1), e cancellare e ricreare un invitato svuotava il conto (SEC4-4). Corretto prima del rilascio, nella stessa migrazione:
- **Chiave monouso.** `invite_email_claim` risponde con una chiave; nel database resta solo il suo sha256. `invite_email_settle` la vuole, una volta sola. Resta nella route: mai in una risposta al browser, nei log o in un errore.
- **Conto a parte.** `private.invite_email_slots` ha prenotazione, matrimonio, servizio, istante e impronta della chiave: nessun nome, indirizzo o invitato. Una cancellazione non lo tocca; "Non partita" restituisce il posto; le righe spariscono alla prima prenotazione dopo 24 ore. `invite_email_usage` dice agli schermi lo stesso conto.
- **Che cosa può ancora fare chi ha `guests/write`** (un partner, o la sua sessione rubata): chiamare da sé la prenotazione, senza che parta alcuna email, e così scrivere una propria "Inviata" o "Non partita" falsa, o riempire il limite del proprio matrimonio per 24 ore. Mandare un proprio testo a un indirizzo qualunque, aggiungendo un invitato, entro il limite. Non può liberare il posto di un'email vera né cambiarne l'esito.
- **Guasto segnato solo da un vero rifiuto (SEC4-2, SEC4-6).** Di Resend contano solo i 401 e 403 con i nomi dei suoi errori; un altro 401 o 403 vale "Non partita" per quella persona. Per Gmail, 534 5.7.14 ("entra dal browser") ferma l'invio ma non segna la password: Home non avvisa, e la Guida dice che cosa fare.

## Compliance
- pgTAP `invites_sent.test.sql`: copia immutata dopo ogni cambio, annullamenti in ogni ordine, cancellazione di persona e gruppo, pagine, tetto, privilegi letti dal catalogo, nessun nome nell'audit.
- Acceptance `grants.test.ts` e `rls-api.test.ts`: nessun accesso per `anon`, chiave segreta e altri matrimoni.
- T23: "Elimina definitivamente" di un invitato finto non lascia nome né indirizzo in nessuna tabella.
- pgTAP `invite_emails.test.sql` e acceptance `invite-emails.concurrency.test.ts`: prenotazione, doppioni, limite, esito dopo 2 minuti, annullamenti attorno a un'email, risposte dell'uscita 3, cancellazione.
- Unit `deliver.test.ts`: esiti e secondo tentativo. T30: percorso intero, abusi della route, cambio di servizio.
- Review: ogni modifica alle due tabelle o al trigger richiede un giro di sicurezza.
