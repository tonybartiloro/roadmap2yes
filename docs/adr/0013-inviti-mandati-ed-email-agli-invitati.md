# ADR-0013 — Inviti mandati ed email agli invitati: copia dei dati e non dei file, prenotazione prima dell'invio

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| proposed (bozza: la parte sulle email si completa in T26, uscita 4) | 2026-12-23 | architect (proposta, T17); sviluppatore (Gate A e Gate B, 2026-12-22: ogni invito si rivede com'era, senza file e senza scadenza) | FEAT-2026-026 (`.adf/features/FEAT-2026-026/plan.md`, §1, §4 e §5) | — (estende ADR-0002, ADR-0011 e ADR-0012) |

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

### Email agli invitati (uscita 4, da completare in T26)
10. **Prenotazione prima dell'invio.** Ogni email è una riga di `sent_invites`, scritta come `claimed` prima di chiamare il servizio. La prenotazione vale già come segno, conta nel limite delle 24 ore ed evita che due partner mandino due volte alla stessa persona.
11. **L'incerto non si ritenta.** Se l'esito non si conosce, la persona mostra "Non sappiamo se è partita" e solo la coppia può rimandare. Unica eccezione: con Resend un secondo tentativo nella stessa richiesta, con la stessa chiave di idempotenza e lo stesso contenuto.
12. **Registro separato da `notification_log`,** che dopo 15 minuti ritenta: qui sarebbe un doppione.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Conservare video e GIF | si rivede il file esatto | nomi dentro file sul server, spazio del piano gratuito, cancellazione di una sola persona impossibile (ADR-0012) |
| Nessuna copia, solo la data dell'invio | nessun dato in più | non si rivede com'era e non si sa a chi rimandare |
| Nomi scritti dentro i testi | una tabella sola | "Elimina definitivamente" dovrebbe cercarli e riscriverli |
| Stato di prima tenuto dal browser, annullabile solo l'ultimo invio (prima stesura del piano) | riga più corta | si perde chiudendo la pagina; con due partner uno resta bloccato |
| Segno e copia dopo la condivisione | nessun annullamento da gestire | l'invitato che apre subito trova la pagina di prima; a pagina chiusa si perde l'invio |
| Ritentare le email incerte | meno lavoro per la coppia | un invitato può riceverne due |

## Consequences
- **Positive:** ogni invio si rivede com'era; la cancellazione toglie una persona sola e lascia intatte le copie degli altri; annullare non dipende dal dispositivo né dall'ordine.
- **Negative e limiti noti:**
  - **un nome scritto a mano** nella frase salvata o nel messaggio predefinito della chat, al posto di `{nomi}`, resta nelle copie anche dopo "Elimina definitivamente": l'app non può riconoscerlo. Lo stesso vale per un testo ritoccato a mano che nomina qualcuno **fuori da quell'invito**: si cancella solo quando si elimina una persona della copia. La guida lo deve dire;
  - **nessun audit** sulle due tabelle, eccezione ad ADR-0002 §1: chi e quando stanno nella riga, quindi di un invio annullato resta solo il cambio del segno nell'audit del link;
  - la copia dice ciò che il browser dichiara di aver disegnato: il server controlla la forma e che almeno una delle persone disegnate sia dietro il link, non l'immagine. Le altre possono essere qualunque invitato dello stesso matrimonio, con il nome che dice il browser. Chi ha `guests/write` potrebbe quindi alterarla, solo per i propri invitati. Accettato;
  - la regola "in qualunque ordine" non vale fra un invio con copia e un "Condiviso" senza copia (senza nomi degli sposi, o dal codice dell'uscita 2);
  - raggiunto il tetto l'invio non si registra e un link mai mandato apre ancora la pagina di prima: il foglio lo deve dire;
  - ciò che è partito resta nelle chat e nelle caselle, e l'app non può ritirarlo.
- **Più difficile:** una colonna nuova con dati di una persona va aggiunta al trigger `guests_sent_delete`; una lettura o una scrittura nuova passa da una RPC.
- **Da fare con M4 (T25):** `invite_unmark_sent` deve rifiutare le email, perché toglierebbe la prenotazione che evita il doppio invio; `invite_sent_latest` deve comprendere le email inviate; il tetto si controlla prima di prenotare.

## Compliance
- pgTAP `invites_sent.test.sql`: copia immutata dopo ogni cambio, annullamenti in ogni ordine, cancellazione di persona e gruppo, pagine, tetto, privilegi letti dal catalogo, nessun nome nell'audit.
- Acceptance `grants.test.ts` e `rls-api.test.ts`: nessun accesso per `anon`, chiave segreta e altri matrimoni.
- T23: "Elimina definitivamente" di un invitato finto non lascia nome né indirizzo in nessuna tabella.
- T26 e T30 aggiungono qui le prove su prenotazione, limiti ed esito incerto.
- Review: ogni modifica alle due tabelle o al trigger richiede un giro di sicurezza.
