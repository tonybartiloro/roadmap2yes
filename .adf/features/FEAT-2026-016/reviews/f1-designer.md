# FEAT-2026-016 — F1 challenge del designer

Riferimenti letti: brief, `RsvpShell`, `RsvpClosed`, pagina `rsvp/[token]`, `ItemRow` (R-05). Gravità: blocking / should / note. 18 obiezioni: 3 blocking, 13 should, 2 note.

## Blocking

**DES-1 — Senza JavaScript ogni azione ricarica la pagina e perde posizione e risposte non salvate.** Evidenza: AC2 vuole "anche senza JavaScript"; la pagina ha già il form RSVP lungo (una scheda per persona) e ogni voce sarebbe un form a sé (i form non si annidano). Un POST + ricarica riporta in cima, e le modifiche RSVP non salvate si perdono. Proposta: la sezione è fuori dal form RSVP (fratello, mai figlio); ogni voce ha il proprio `<form>`; dopo il POST redirect 303 a `#voce-<id opaco>` con esito come codice breve nella query (`?e=preso`, nessun dato personale, noindex) letto dal server e reso in una riga `role="status"` dentro la sezione; con JS la stessa azione resta in pagina (server action, nessuna ricarica, focus sulla voce). Sopra la sezione: "Hai risposte non salvate? Salvale prima di scegliere un regalo" solo senza JS non è rilevabile, quindi la frase compare sempre, breve, sotto il titolo "Lista nozze".

**DES-2 — Dove sta la lista: dopo il form, mai prima, e raggiungibile subito.** Evidenza: la pagina ha un solo scopo urgente (rispondere, con scadenza); la lista è secondaria. Mettere la lista prima del form seppellisce il Salva; metterla in fondo la nasconde dietro N schede persona. Proposta: ordine = intestazione, form (o riepilogo se chiusa), **Lista nozze**, footer. Quando la lista è visibile, sotto l'intestazione un link "Vai alla lista nozze" (ancora, funziona senza JS, bersaglio ≥ 44 px). Dopo il salvataggio (schermata di ringraziamento) la lista resta sotto: è il momento naturale per scegliere. Pagina chiusa: dopo `RsvpSummary`, il banner "Le risposte si sono chiuse" resta il primo elemento (anche con `refused`), la sezione dice "Puoi ancora scegliere un regalo".

**DES-3 — "Partecipo" senza importo e senza numeri è ambiguo e contraddice la riga fissa.** Evidenza: AC4/D2: bottone "Partecipo" e subito sotto "Per partecipare mettiti d'accordo con {A} e {B}": l'invitato non capisce se ha già partecipato o deve ancora fare qualcosa, né cosa vede la coppia. Proposta: bottone "Partecipo alla quota" (etichetta accessibile "Partecipo alla quota: {nome}"), testo d'aiuto sotto la voce: "Segnalo agli sposi che partecipi. Per l'importo mettiti d'accordo con {A} e {B}." Stato attivo: icona + "Partecipi" + "Non partecipo più". Nessun prezzo né barra sulle Quote (R-05 `FundProgress` non si riusa lato invitato).

## Should

**DES-4 — Nessuna conferma su "Lo regalo io": ok, ma serve un esito esplicito e l'annullo sempre visibile.** La voce diventa "Lo regali tu" con "Non lo regalo più" persistente (non un toast a tempo): è l'annullo, quindi nessun dialog. Esito in regione live: "Fatto: lo regali tu — {nome}". Con il limite 5, un tocco sbagliato costa un posto finché non annulla: mostrare "Hai scelto 2 regali su 5" in cima alla sezione.

**DES-5 — Ordine stabile durante la visita.** BR6 (disponibili prima, "Già preso" in fondo) fa saltare la voce appena prenotata e perde il focus. Proposta: l'ordine si calcola al caricamento e non cambia dopo un'azione; al caricamento: voci "Lo regali tu" in cima (sotto "Hai scelto…"), poi disponibili e Quote, poi "Già preso". Le voci "Già preso" in un `<details>` nativo "Già presi (N)" chiuso (funziona senza JS, accorcia le 200 voci). Se la lista è tutta presa: "Tutto già preso. Grazie!".

**DES-6 — Conflitto e stato "vecchio".** (a) AC6: il messaggio "Qualcun altro l'ha appena scelto: guarda gli altri regali" va nella riga di stato della sezione E la voce passa a "Già preso" con il focus sulla voce (scompare il bottone sotto il dito). (b) "Non lo regalo più" su una prenotazione che la coppia ha già tolto: esito idempotente "Fatto: è di nuovo disponibile", non errore. (c) "Lo regalo io" su una voce che nel frattempo è mia già (doppia scheda): "Lo regali già tu". (d) Voce eliminata, lista spenta, limite 5 raggiunto da un'altra scheda: tre messaggi distinti, tutti con la sezione ricaricata.

**DES-7 — Limite 5 e rate limit.** Il bottone non è `disabled` (perde il focus, non si legge) ma `aria-disabled` con `aria-describedby` al motivo, come `received-limit-*` in R-05 (`ItemRow`); senza JS è un vero `disabled` con motivo scritto sotto. "Troppi tentativi: riprova tra 15 minuti" in `role="alert"` nella sezione, sopra le voci, senza svuotarla; i bottoni restano ma non spediscono.

**DES-8 — Annunci e focus: non usare i toast sulla pagina pubblica.** Sonner si sposta in alto con i dialog e non esiste senza JS. Proposta: una sola regione `role="status" aria-live="polite"` (sempre montata, vuota all'inizio) in cima alla sezione per gli esiti, `role="alert"` solo per errori e rate limit. Dopo l'azione con JS il focus va sul `<li tabIndex=-1>` della voce (pattern di `ItemRow`); senza JS lo dà l'ancora + `:target` con anello visibile. Doppio tocco: durante la richiesta `aria-disabled`, non `disabled`.

**DES-9 — Etichette e stati in testo+icona, non solo colore.** Disponibile (Gift), Lo regali tu (CheckCircle2), Già preso (Lock o Hourglass? no: `Ban` è aggressivo; proposta `Lock`, neutro), Partecipi (CheckCircle2). Bottoni: "Lo regalo io: Frullatore", "Non lo regalo più: Frullatore", "Partecipo alla quota: Cena di nozze". "Lo regali tu" suona come un ordine: valutare "Lo regali tu ✓" non basta; tenere la frase ma con icona e `<p>` di stato, mai come etichetta del bottone.

**DES-10 — Link al negozio: sicurezza e fiducia.** Riusare il pattern di `ItemRow`: `isHttpUrl`, `target="_blank"`, `rel="noopener noreferrer"`, testo nascosto "(si apre in una nuova scheda)". Il testo visibile non è "Apri il link" ma "Vedi su {host}" (host letto dal server, es. `amazon.it`, tagliato con `break-all`, max ~30 car.) così l'invitato sa dove va (i link li inserisce la coppia, ma la pagina è anche il posto dove si clicca fuori senza login). Nessun prefetch, nessuna richiesta lato server verso il link (AC12). Nel browser di WhatsApp `target=_blank` può aprire in-app: va bene, non servono altri attributi.

**DES-11 — Nomi lunghi, prezzo, caratteri strani.** `break-words` sul nome (come R-05); riga tipo/prezzo "Regalo · circa € 120" con `tabular-nums`; prezzo assente = niente riga, non "—". Nome di 100 caratteri o con emoji non rompe a 320 px (`min-w-0`). Un solo `<h3>` per voce dentro `<ul>`; `<h2>` "Lista nozze" nella sezione; frase privacy ("le scelte le vedono solo {A} e {B}") subito sotto, con fallback "gli sposi" se un nome manca (`couple: [string|null, string|null]`). Meglio dire anche cosa NON si vede: "Gli altri invitati non vedono cosa hai scelto".

**DES-12 — Lato coppia: "Prenotato" distinto da "Promesso" e "Ricevuto".** Icone attuali: Ricevuto = CheckCircle2, Promesso = Hourglass. Proposta: Prenotato = `BookmarkCheck`, testo "Prenotato da Famiglia Verdi" (non troncato, `break-words`); Quota: "Partecipano: 3" + disclosure "Partecipanti (3)" nello stile di "Contributi (N)". "Segna promesso" assente su un regalo prenotato: sotto lo stato, riga "Se qualcuno te lo ha promesso a voce, togli prima la prenotazione" non serve; basta che l'azione manchi e che "Altre azioni" mostri "Togli prenotazione". Mostrare "Promesso da" e "Prenotato da" insieme è impossibile per BR2/AC8: ok.

**DES-13 — "Togli prenotazione": conferma leggera, non solo Annulla.** Togliere la prenotazione di un invitato che non viene avvisato (D7) può causare un doppione se lui compra comunque. Annulla 8 s (AC9) non rimedia. Proposta: dialog di conferma breve, come `PromiseDialog`/`DeleteItemDialog`: "Togliere la prenotazione di Famiglia Verdi? Non riceverà nessun avviso: diglielo tu." + "Togli prenotazione" (distruttivo) / "Annulla"; poi toast con Annulla ≥ 8 s. Le partecipazioni alle Quote: "Togli partecipazione: Famiglia Verdi · Cena" con etichetta completa, senza dialog (basta Annulla; basso impatto).

**DES-14 — Interruttore "Mostra la lista agli invitati": posizione, anteprima, accensione.** In cima a `/regali` sotto il riepilogo, `role="switch"` con etichetta, stato in testo ("Acceso: gli invitati vedono la lista" / "Spento: la pagina degli invitati non mostra la lista") e riga "Le prenotazioni restano salvate anche da spento". Accendere ha un effetto visibile da molti: breve conferma che nomina i fatti ("N voci diventano visibili agli invitati. Note, ricevuti e quote raccolte restano privati.") con "Accendi" / "Annulla"; spegnere è immediato con toast e Annulla. Anteprima: pulsante "Vedi come la vede un invitato" che apre una sheet con gli stessi componenti pubblici alimentati da dati finti/della lista, destinatario fittizio "Famiglia Esempio", comandi non attivi, etichettata "Anteprima". Senza voci: interruttore attivo ma con avviso "Senza voci la sezione non compare". Sola lettura: stato in testo, nessun comando.

**DES-15 — Stati vuoti e sezione assente.** Sezione assente se lista spenta o nessuna voce visibile (AC2): nessun segnaposto per l'invitato. Lato coppia, "Nessuna prenotazione" non serve; vale "Prenotato" solo dove c'è. Voci tutte prese: vedi DES-5.

**DES-16 — Copy: tono "tu", coerente con R-04.** Elenco in `design.md`. Evitare "prenotare" lato invitato dove "scegliere" è più vicino a come parlano ("Lo regalo io" vale), usare "Già preso" come da brief; per errori mai "errore" generico (AC6).

## Note

**DES-17 — Link e identità condivisi.** Chiunque in famiglia con lo stesso link può annullare la scelta di un altro del gruppo: coerente con R-04 BR1, va detto in una riga nella guida e nella frase privacy ("la scelta vale per tutto il gruppo").

**DES-18 — Contrasto e temi.** Le righe di stato usano `text-muted-foreground` per "Disponibile": su alcuni dei 12 temi scuri può scendere sotto 4.5:1 a 18 px? Verificare in F3 con axe su tutti i temi; "Già preso" in `details` chiuso non deve dipendere dall'opacità (non usare `opacity-50` per far sembrare "spento" il testo).

## question-for-developer (con proposta)

- **QD-A** (D3-bis) Il bottone "Lo regalo io" parte senza conferma. *Proposta: sì, senza conferma, annullo = "Non lo regalo più" sempre visibile.*
- **QD-B** "Togli prenotazione" con dialog di conferma (DES-13) invece del solo toast Annulla di AC9? *Proposta: dialog + toast, perché l'invitato non è avvisato.*
- **QD-C** Interruttore: conferma all'accensione e anteprima "Come la vede un invitato" (DES-14) in questa feature o come seguito? *Proposta: conferma sì, anteprima sì se i componenti pubblici sono riusabili con dati statici, altrimenti seguito.*
- **QD-D** Lista dopo il form, con link "Vai alla lista nozze" in alto (DES-2). *Proposta: confermare.*
- **QD-E** "Già presi" ripiegati in `<details>` chiuso (DES-5) e ordine stabile durante la visita. *Proposta: sì.*
- **QD-F** Esiti come regione status/alert in pagina, non toast, sulla pagina pubblica (DES-8). *Proposta: sì.*

## Risposte F1
- DES-1 accettata: AC2 (sezione fuori dal modulo) e AC3 (ricarica che torna alla voce con l'esito, riga di avviso); dettagli in design.md; domanda in D9.
- DES-2 accettata: AC2 (dopo il modulo, link "Vai alla lista nozze"); domanda QD-D in D9.
- DES-3 accettata: AC4 e D2 con "Partecipo alla quota" e il testo d'aiuto proposto.
- DES-4 accettata: AC3 (annullo sempre visibile) e AC7 ("Hai scelto N regali su 5").
- DES-5 accettata: BR5 (ordine fisso, "Già presi" ripiegati, "Tutto già preso"); domanda QD-E in D11.
- DES-6 accettata: AC3 (esiti idempotenti), AC6 e BR4 (tre messaggi distinti).
- DES-7 accettata: AC7 (motivo scritto, blocco solo nella sezione); `aria-disabled` resta in design.md.
- DES-8 accettata: AC14 (esiti in una riga di stato della sezione, focus sulla voce); domanda QD-F in D11.
- DES-9 accettata: icone e testi in design.md; AC14 già chiede testo e icona.
- DES-10 accettata: AC2 (il link mostra il dominio); resto in design.md.
- DES-11 accettata: AC2 (righe di privacy con fallback "gli sposi", "gli altri invitati non le vedono") e AC14 (nomi lunghi).
- DES-12 accettata: icone in design.md; AC8 invariato.
- DES-13 accettata: AC9 (conferma per le prenotazioni, solo Annulla per le partecipazioni); domanda QD-B in D7.
- DES-14 accettata in parte: conferma all'accensione e Annulla allo spegnimento in AC1; **anteprima rimandata a un seguito** (D4, Out): la taglia è già L e la conferma dice già cosa vedono gli invitati.
- DES-15 accettata: già in AC2, nessun cambio.
- DES-16 accettata: copy in design.md.
- DES-17 accettata: riga "valgono per tutto il gruppo" in AC2 e in Users and permissions.
- DES-18 accettata: AC14 "mai solo colore o trasparenza"; verifica in F3.
- QD-A → D8, QD-B → D7, QD-C → D4, QD-D → D9, QD-E e QD-F → D11.
