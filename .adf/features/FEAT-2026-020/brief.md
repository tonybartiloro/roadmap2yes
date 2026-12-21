# FEAT-2026-020 — Email gestite dall'app, con testi modificabili dagli sposi: brief dei requisiti

| Richiesta | Ticket | Size | Stato |
|---|---|---|---|
| "i template delle mail dovrebbe gestirli l'app e non supabase (possono modificarli gli sposi che sono come degli admin)" (2026-12-12); all'avvio: "Parti con r-16" | roadmap R-16 | L | approvato (Gate A, 2026-12-21) |

## Goal
Tutte le email le compone e le manda l'app, compreso il recupero del codice, che oggi dipende da un modello copiato a mano nella dashboard di Supabase e non ha il logo. I due sposi possono riscrivere i testi con parole loro, vedendo prima il risultato. Un testo sbagliato non può mai rompere un link, nascondere un avviso di sicurezza o bloccare un'email.

## Scope
- **In:**
  - il recupero del codice composto e mandato dall'app, con logo e aspetto delle altre email, e limiti propri contro gli abusi;
  - una pagina in Opzioni, "Testi delle email", con modifica, anteprima e ritorno al testo predefinito;
  - testi modificabili per invito, promemoria, riepilogo del lunedì e recupero del codice;
  - un ADR sull'uso della chiave segreta per il recupero (ARC-4);
  - Guida (`promemoria-email.md`, anche chi riceve le notifiche di sicurezza; `opzioni.md`; `accesso-e-codici.md`) e documentazione tecnica (`email-e-job.md`; `ambienti-e-rilascio.md`: via modello e SMTP di Supabase, durata del link di 3600 secondi nella checklist, nota sul rollback).
- **Out:**
  - accendere le email in produzione (dominio e Resend: passo a parte del runbook, decisione e spesa dello sviluppatore);
  - email agli invitati: i link di conferma restano condivisi a mano dalla coppia (copia, Condividi, WhatsApp), come oggi;
  - un campo "Chiusura" in fondo all'email (possibile seguito: oggi nessuna email ce l'ha);
  - "Mandami una prova" (Q5, possibile seguito);
  - colori, immagini, grassetti, HTML, link scritti dalla coppia, editor grafico, newsletter;
  - testi diversi per ciascun partner, altre lingue, storico delle versioni, anteprima della versione di solo testo;
  - nuove email; permessi per famiglia e wedding planner.

## Utenti e permessi
| Ruolo | Può | Non può |
|---|---|---|
| i due partner, alla pari | leggere, modificare e ripristinare i testi del proprio matrimonio | cambiare le parti fisse; vedere o toccare i testi di altri matrimoni |
| `family`, `planner`, utenti senza matrimonio, `anon` | — | leggere o scrivere i testi |

## Cosa si modifica in ogni email
Tre campi: **Oggetto** (è anche il titolo dentro l'email), **Saluto**, **Testo**. Ogni campo ha un predefinito, mai vuoto.

| Email | Campo | Predefinito esatto | Segnaposto |
|---|---|---|---|
| Invito al partner | Oggetto | `{partner} ti ha invitato su roadmap2yes` | `{nome}` = chi riceve, `{partner}` = chi invita |
| | Saluto | `Ciao {nome},` | |
| | Testo | `{partner} ha iniziato a organizzare il vostro matrimonio e vuole farlo insieme a te. Entra per vedere cosa ha già preparato e dire la tua.` | |
| Promemoria | Oggetto | non si modifica: lo scrive l'app con i compiti in scadenza | `{nome}` |
| | Saluto | `Ciao {nome},` | |
| | Testo | `Ecco cosa scade. Se è già fatto, segnalalo nell'app con un tocco; se non ce la fai, puoi spostare la scadenza dal compito.` | |
| Riepilogo del lunedì | Oggetto | `Il tuo riepilogo della settimana` | `{nome}`, `{partner}` = l'altro partner |
| | Saluto | `Ciao {nome},` | |
| | Testo | `Ecco cosa ti aspetta questa settimana.` | |
| Recupero del codice | Oggetto | `Il tuo accesso a roadmap2yes` | `{nome}` |
| | Saluto | `Ciao,` | |
| | Testo | `Ecco il tuo accesso. Apri il link per scegliere un nuovo codice d'accesso.` | |

**Parti fisse, sempre presenti:** logo, pulsante con la sua scritta e il link, piè di pagina, riga di anteprima nella casella di posta (come oggi). In più:
- Invito: "Il link vale 7 giorni (fino al …) ed è solo per questo indirizzo: lì scegli il tuo codice d'accesso." e "Se non te l'aspettavi, ignora questa email: non succede niente."
- Promemoria e riepilogo: gli elenchi generati dai dati e il link per disattivare.
- Recupero: "Il link vale un'ora. Se non l'hai chiesto tu, ignora questa email: senza il link nessuno può entrare."
- Codice temporaneo ed email di accesso cambiata: tutto (Q1).

**Come si dividono i testi di oggi.** In invito, promemoria e riepilogo saluto, testo e frasi fisse sono già paragrafi separati, quindi dividerli non cambia nulla. Solo nel recupero saluto e testo stanno oggi in un paragrafo ("Ciao, ecco il tuo accesso. …"): diventano due. È l'unica differenza di testo, oltre al logo; AC14 non riguarda il recupero.

## User stories
- Come partner, voglio riscrivere i testi delle email con parole nostre, così suonano come noi.
- Come partner, voglio vedere l'email prima che parta e poter tornare al testo di partenza, così non ho paura di sbagliare.
- Come partner che ha dimenticato il codice, voglio ricevere il link qualunque cosa sia scritta nei testi.

## Criteri di accettazione
| # | Criterio |
|---|---|
| AC1 | Dato un partner in Opzioni, allora dopo "Promemoria email" trova "Testi delle email". La pagina elenca le 6 email in due gruppi (modificabili e fisse) e dice per ognuna quando parte. Le modificabili mostrano "Predefinito" oppure "Modificato da te" o "Modificato da {partner}" con la data; "Modificato" compare solo se almeno un campo è diverso dal predefinito. Le due notifiche di sicurezza si aprono in sola anteprima, con il motivo per cui non si modificano. |
| AC2 | Con le email spente la pagina funziona per intero (modifica, anteprima, ripristino) e un avviso dice che i testi serviranno quando le email si accenderanno. Le altre schermate con le email spente non cambiano. |
| AC3 | Il modulo parte dai testi in uso, predefiniti compresi: si può cambiare una parola senza riscrivere tutto. Salvato, il testo vale per tutto il matrimonio: l'altro partner lo vede al prossimo caricamento e l'email successiva di quel tipo lo usa. Le parti fisse si leggono nel punto in cui compaiono, come testo e non come campi disattivati, con scritto che le aggiunge l'app. |
| AC4 | L'anteprima mostra anche ciò che non è ancora salvato, ed è composta come l'email vera: a parità di testi e dati, oggetto e contenuto coincidono, tranne gli indirizzi dei link. Usa dati di esempio finti e lo dice. Nessun link o pulsante porta altrove e nessuno script gira. Con un campo non valido mostra il predefinito di quel campo e lo segnala. |
| AC5 | Accanto a ogni campo ci sono i segnaposto ammessi, che si inseriscono anche con un tocco. Uno non ammesso per quell'email (per esempio `{link}` o `{nmoe}`) blocca il salvataggio, con un messaggio che lo nomina ed elenca quelli validi. Nessun segnaposto è obbligatorio. |
| AC6 | Limiti: Oggetto 100 caratteri su una riga sola, Saluto 80 su una riga sola, Testo 1000. Un contatore mostra i caratteri usati; un testo incollato troppo lungo non viene tagliato. Oltre il limite, o con un indirizzo web (`://` o `www.`), il salvataggio è rifiutato con il motivo sul campo, il focus va al primo campo sbagliato e ciò che è stato scritto resta. Server e database applicano le stesse regole (B10), provate con gli stessi casi. |
| AC7 | HTML, script e a capo inseriti nei campi o nei nomi non diventano mai codice o intestazioni dell'email: si leggono come testo. Gli a capo del Testo si vedono sia nella versione HTML sia in quella di solo testo. |
| AC8 | Un campo vuoto o di soli spazi usa il testo predefinito: il modulo lo dice e, dopo il salvataggio, lo mostra di nuovo nel campo. Vale per tutti i campi, senza eccezioni. |
| AC9 | "Torna al testo predefinito" ripristina e salva subito tutti i campi di quell'email, comprese le modifiche non ancora salvate, e lo dice prima. Annulla, per almeno 8 secondi, rimette i testi salvati. Se i testi sono già i predefiniti il comando non c'è. |
| AC10 | Se l'altro partner ha salvato la stessa email nel frattempo, compare il dialogo di conflitto già usato nell'app, mai una sovrascrittura silenziosa. Vale anche al primo salvataggio, quando nessuno l'aveva ancora modificata, con il ripristino e con Annulla. Due email diverse non vanno in conflitto. |
| AC11 | Se al momento dell'invio il testo salvato manca, non si legge o non rispetta le regole, l'email parte lo stesso: il campo non valido usa il predefinito e le parti fisse ci sono sempre. Nei log resta solo un codice, senza il testo, e il job giornaliero non lo conta come errore. Un test per ciascuna delle 4 email modificabili. |
| AC12 | Dato un indirizzo che può entrare, le email accese e i limiti non raggiunti, "Hai dimenticato il codice?" manda una sola email composta dall'app, con il logo nel colore del tema e i testi della coppia. Il link porta a `/auth/conferma`, vale un'ora e una volta sola, aprirlo non lo consuma, e una nuova richiesta annulla il link precedente. Funziona senza alcun modello né SMTP impostato in Supabase; `supabase/templates/recovery.html` non esiste più. |
| AC13 | La risposta è sempre la stessa ("Se questo indirizzo può entrare…") per un indirizzo che esiste, uno sconosciuto, uno scritto male, un invio fallito o troppi tentativi. L'app risponde prima di controllare limiti e indirizzo, e non aspetta né la ricerca né l'invio: con ricerca e invio bloccati nel test, la risposta arriva lo stesso. A un indirizzo sconosciuto, oltre i limiti di Q6 o se il conteggio non è disponibile non parte nulla. Un invio fallito lascia nei log solo un codice, senza indirizzo, link né token. |
| AC14 | Con nessun testo modificato, le 5 email che l'app compone già sono identiche a oggi (oggetto, HTML, solo testo, intestazioni). Promemoria e riepilogo mantengono frequenza, tetti e link per disattivare. |
| AC15 | Solo i due partner leggono e scrivono i testi del proprio matrimonio, anche chiamando il database direttamente (test per ogni altro ruolo). La pagina e l'anteprima si usano da 320 px senza scorrimento orizzontale, da tastiera e con lettore di schermo: errori collegati ai campi, esiti annunciati, axe pulito. |

## Regole e casi limite
| # | Regola / caso | Fonte |
|---|---|---|
| B1 | Nome mancante: ogni email tiene i ripieghi di oggi. Invito: `{nome}` sparisce con lo spazio che lo precede ("Ciao,"), `{partner}` diventa "Il tuo partner". Promemoria e riepilogo: "a te" e "chi organizza con te". Recupero: come `{nome}` dell'invito. | codice attuale (ARC-1) |
| B2 | I valori inseriti al posto dei segnaposto non vengono riletti: un nome che contiene `{partner}` resta scritto così. | sicurezza |
| B3 | Recupero chiesto da chi non è membro di un matrimonio (per esempio il partner invitato mai entrato, o il primo utente prima di creare lo spazio): stesso link, testi predefiniti e logo Giardino. | proposta PO |
| B4 | L'invito serve solo finché il partner non è entrato: dopo, un avviso sopra il modulo dice che non partirà più. Il testo resta modificabile. | `accesso-e-codici.md`, DES-10 |
| B5 | Un dominio scritto senza `www.` ("esempio.test"), nei testi o nei nomi, non è bloccato, anche se alcuni programmi di posta lo rendono cliccabile. Rischio accettato: li scrive solo la coppia, per sé stessa. | proposta PO, ARC-11 |
| B6 | L'audit registra chi, quando e quale email, senza il testo. Niente in Novità: basta "Modificato da" nella pagina. | proposta PO |
| B7 | Il recupero non è fermato dai tetti dei promemoria: ha i suoi (Q6), contati a parte dall'accesso. Contano anche le richieste per indirizzi sconosciuti. | comportamento attuale, ARC-3 |
| B8 | Chi conosce il vostro indirizzo può esaurire il limite giornaliero e bloccare il recupero via email per un giorno. Rischio accettato: resta il codice temporaneo impostato dall'altro partner. | ARC-3 |
| B9 | Supabase ha un proprio indirizzo pubblico per chiedere il recupero, che non si può spegnere. Chi lo chiama direttamente, senza passare dall'app, può capire se un account esiste. Succede già oggi e questa modifica non lo peggiora: rischio accettato e scritto nella documentazione. Perché da lì non partano email agli utenti, l'SMTP personalizzato di Supabase resta spento anche dopo l'attivazione di Resend. | ARC-5 |
| B10 | Regole dei testi: gli a capo si uniformano e gli spazi ai bordi si tolgono, poi si conta. Si contano i caratteri Unicode (un'emoji semplice vale 1), segnaposto compresi, prima di sostituirli. È un segnaposto tutto ciò che sta tra `{` e `}` sulla stessa riga; le maiuscole contano (`{Nome}` non è valido) e una graffa sola è testo. `://` e `www.` valgono anche in maiuscolo. I caratteri di controllo sono rifiutati. Chiarimenti F2: un tab diventa uno spazio; un campo che resta vuoto dopo aver sostituito i segnaposto (per esempio Oggetto `{nome}` senza nome) usa il predefinito. | ARC-7; chiarimenti: piano P5 |
| B11 | Il logo dell'anteprima può non caricarsi se l'app è aperta da un indirizzo diverso da quello configurato: al suo posto si legge "roadmap2yes". | ARC-11 |

## Requisiti non funzionali
- **Sicurezza:** giro di sicurezza dedicato su recupero e testi della coppia; token, link e indirizzi mai nei log né nell'audit.
- **Compatibilità:** migrazione solo additiva. Con il codice nuovo sullo schema vecchio partono i testi predefiniti; la pagina mostra elenco e anteprima, e il salvataggio non è disponibile e lo dice; il recupero non manda nulla e risponde come sempre.
- **Costi e privacy:** nessun servizio nuovo né spesa. Repo pubblico: test e seed solo con dati finti (`@example.test`).

## Dove si verifica, finché le email sono spente in produzione
| Dove | Cosa |
|---|---|
| Locale e CI (Mailpit), prima del merge | tutti i criteri, compresi gli invii veri (AC3, AC7, AC11-AC14) e i conflitti tra due partner |
| Preview della PR | solo l'aspetto: elenco, moduli e anteprime con i predefiniti. Lo staging riceve la tabella nuova solo dopo il merge, quindi lì non si salva |
| Produzione, dopo il merge | la pagina: modifica, anteprima, controlli e ripristino, rimettendo il testo di prima dopo la prova. Nessuna email parte e il recupero resta nascosto |
| Dopo l'attivazione di Resend | arrivo reale delle email, recupero compreso, con le verifiche del runbook |

## Decisioni
Confermate dallo sviluppatore il 2026-12-21 ("Confermo").

| # | Domanda | Risposta e perché | Data |
|---|---|---|---|
| Q1 | Quali email si possono modificare? | Invito, promemoria, riepilogo e recupero. Le due notifiche di sicurezza (codice temporaneo, email cambiata) restano fisse: altrimenti chi entra con l'account di un partner potrebbe svuotare proprio l'avviso che protegge l'altro. | 2026-12-21 |
| Q2 | Quali parti? | Oggetto, saluto e testo. Restano fissi l'oggetto dei promemoria (dice cosa scade), la scritta del pulsante (dice dove porta), link, scadenze, avvisi ed elenchi. | 2026-12-21 |
| Q3 | Con che formato? | Solo testo con gli a capo, senza grassetti né link: è il modo più semplice per non rompere l'email né inserire link ingannevoli. | 2026-12-21 |
| Q4 | La pagina si vede anche con le email spente? | Sì, con un avviso: potete preparare i testi ora. | 2026-12-21 |
| Q5 | Serve "Mandami una prova"? | No, per ora: basta l'anteprima, e con le email spente non funzionerebbe. Si può aggiungere dopo l'attivazione di Resend. | 2026-12-21 |
| Q6 | Quante richieste di recupero si accettano? | 5 per indirizzo e 20 per rete ogni 15 minuti, e al massimo 10 per indirizzo in 24 ore. Senza il limite giornaliero un estraneo che conosce il vostro indirizzo potrebbe consumare le 100 email al giorno gratuite di Resend, fermando anche promemoria e inviti. In cambio, può bloccarvi il recupero via email per un giorno: in quel caso l'altro partner vi imposta un codice temporaneo. | 2026-12-21 |

## Obiezioni
Risposte una per una in `reviews/f1-architect.md` e `reviews/f1-designer.md` → "Risposte F1".

## Domande aperte
Nessuna.
