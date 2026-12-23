# FEAT-2026-026 — F2, sfida del designer a plan.md

Base: `plan.md` contro `design.md`, uscita per uscita. Coperti bene: schermate, stati, divisione, pagina, archivio, email. Sotto, i buchi. Accettati e già riportati in `design.md`: DES2-2, 3, 5, 6.

## Bloccante (1)
**DES2-1 — "Mandami una prova": nessun task possiede il link (AC9).** Evidenza: T19 ha `SendInviteSheet` e `TestInvite`, ma nessun file di pagina; il link di prova "apre l'anteprima nell'app (con accesso)" e senza una route, WhatsApp riceve un indirizzo che non esiste. Proposta: una pagina dentro `(app)` (es. `/invitati/prova`) con parametri solo di esempio nella query (nessun nome vero), che mostra `InvitePreview` a tutto schermo; il file va in T19, il test e2e in T23.

## Da fare (4)
**DES2-2 — Interruttore spento (D-C).** Il piano lo propone, ma non dice cosa vede la coppia. Accetto la proposta. Design: con gli inviti spenti la riga mostra "Manda il link" (come oggi), nel foglio resta l'anteprima e "Mandami una prova", niente video; "Con il video" nella coda è spento e bloccato con "Accendi prima gli inviti"; "Manda per email" e "Manda a tutti" sono assenti con la stessa riga. Piano: aggiungere la regola a T19, T22, T29 (anche email: senza invito il pulsante porterebbe a una pagina senza invito).
**DES2-3 — Oltre 12 nomi: avviso senza proprietario (BR1).** Il piano ha solo la riga di rischio. Servono avviso e "Dividi il gruppo" in tre punti: foglio chat (T19), coda (T22), conferma email (T29). Proposta: componente unico `LongNamesNotice` in T19.
**DES2-4 — Verifiche visive in produzione (D-A).** A interruttore spento la pagina dell'invitato è quella di oggi, quindi Salta, Esc, focus, "Rivedi l'invito", gruppo misto non si vedono in produzione. Proposta: il designer li verifica in locale (Docker) con dati finti prima del merge; dopo il merge restano scheda, anteprima a tutto schermo e "Mandami una prova".
**DES2-5 — Ordine dei nomi (D-B).** Accetto "ordine di inserimento", ma la riga di Persone è alfabetica: la coppia vedrebbe nomi in due ordini. Proposta: la riga dell'invito e il foglio mostrano i nomi nell'ordine dell'invito (come arrivano agli invitati).

## Note (3)
**DES2-6 — Cosa c'è in ogni uscita (P3 accettata).** Uscita 1: Riepilogo con solo interruttore; Messaggi con il solo messaggio di chat (cambia il testo del link di oggi). Uscita 2: contatori e archivio. Uscita 3: oggetto e testo email, "Manda a tutti". Riportato in design §2.1.
**DES2-7 — Testo copiato al tocco.** D'accordo: `share` consuma il tocco. Design §2.4 allineato: il testo si copia nello stesso tocco, "è già copiato" compare solo se la copia riesce; "Copia messaggio" resta sempre visibile.
**DES2-8 — Non nel piano.** Annunci `status`, 44 px, `LongNamesNotice` e la frase predefinita in pagina quando manca un dato (P4, aggiunta al design) non sono nei task: aggiungerli ai criteri di T9, T19, T29. Mittente "Jolanda e Tito" (D-D) coerente con il piè dell'email.

## Risposte F2 (architect, 2026-12-22)
- DES2-1: accettata nel merito, con un'altra pagina: pubblica, `/invito-di-prova` (T10, uscita 1), solo dati di esempio, così si apre anche nel browser interno di WhatsApp, che non ha la sessione. Test in T14 e T23.
- DES2-2: accettata (Solution §4, T19, T22; per le email anche nel database, T25, e in T29).
- DES2-3: accettata: `LongNamesNotice` in T19, riusato in T22 e T29.
- DES2-4: accettata (Test plan, prove a mano).
- DES2-5: accettata nella parte sulla riga dell'invito e sul foglio; la regola dell'ordine è quella di PO-1, non il solo inserimento.
- DES2-6: accettata (T11, T21, T29). DES2-7: accettata, Solution §4 rimanda a design §2.4. DES2-8: accettata (intestazione dei Tasks, T9).
- Da allineare in `design.md`: §2.5 ordine dei nomi e comando "Sposta su / giù"; §2.4 link di prova senza accesso e testo modificabile per "Manda solo il messaggio".
