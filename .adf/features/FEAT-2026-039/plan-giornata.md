# Giorno del matrimonio, foglio per il catering, avvisi sul telefono: piano
Base letta: `feat/velocita-e-animazioni` (e2bcd46f), 2026-12-27. Si parte **dopo** il merge di quel ramo: tocca layout, Home e fogli. I promemoria a chi non ha risposto sono esclusi, come deciso.

## 1. Punti critici
| Tema | Scelta | Perché |
|---|---|---|
| Servizi nuovi, costi | Nessun account, nessun costo. Gli avvisi passano dai servizi di notifica di chi fa il telefono o il browser (Apple, Google, Mozilla, Microsoft), cifrati: quei servizi non leggono il testo | È l'unica strada per un avviso ad app chiusa |
| Dipendenze | Nessuna | Vedi 5.3 |
| Dati | **Una migrazione**, solo per gli avvisi: 3 tabelle, 9 funzioni e 1 trigger nuovi. Nessuna tabella, riga o funzione esistente cambia. Catering e giorno: nessuna migrazione | Il codice vecchio continua a funzionare |
| Dati personali | Sul telefono resta una copia con nomi, tavoli e numeri dei fornitori: solo dopo un tocco, senza diete, soldi, email e note. Le diete escono dall'app solo se la coppia manda il foglio | Minimo necessario |
| Chiave segreta | **Decimo ambito** di `admin.ts` (solo funzioni `push_*`): ADR nuovo e giro di sicurezza | La risposta dell'ospite non ha una sessione |
| Service worker | È il primo dell'app: resta sul telefono anche dopo un rilascio o un ritorno indietro | Per questo agisce su due soli indirizzi (4.4) |
| Irreversibile | Niente. Un foglio mandato non si ritira | Detto prima dell'invio |

## 2. Che cosa esiste già e si riusa
| Cosa | Dove | Uso |
|---|---|---|
| Momenti, "Tutti / Solo matrimonio / Solo party", ordine dopo mezzanotte | `src/domain/programme/index.ts`, `src/features/programme/data.ts` (`loadProgramme`), migrazione `20261229100000` | giorno |
| Data, luogo, "Oggi sposi" | `src/features/home/box-data.ts` (`loadDay`), `home/model.ts` (`heroState`), `home/slots.tsx`; indirizzo in `wedding_page_parts` | giorno |
| Fornitori con persona, telefono; `tel:` e WhatsApp sicuri | `src/features/suppliers/reads.ts` (`loadSuppliers`), `src/domain/suppliers/contacts.ts`, `ContactButtons.tsx` | giorno |
| Tavoli, posti, sposi, solo al party | `src/features/guests/data.ts:364` (`loadGuests`), `src/domain/guests/*` | giorno, catering |
| Risposte, diete, allergie, bambini e neonati | `src/features/rsvp/summary.ts` (`buildRsvpIndex`), `domain/guests/diet.ts`, `types.ts` | catering |
| Stampa A4 in bianco e nero, PDF scritto a mano, condivisione | `guests/RoomPrint.tsx`, `src/lib/pdf/index.ts`, `photos/card/sheet.ts`, `invites/files/share.ts` (`openShare`, `answerInTime`, `copyInTap`) | catering |
| Segreti cifrati con chiave derivata | `src/lib/email/secret-box.ts`, ADR-0010 | avvisi |
| Lavoro dopo la risposta (`after()`), job giornaliero | `src/features/auth/actions.ts:162`, `src/app/api/cron/daily/route.ts` | avvisi |
| Pagine HTML scritte a mano, tema, chiaro/scuro | `rsvp/neutral-html.ts`, `lib/email/escape.ts`, `themes/approved.ts`, `themes/mode.ts` | giorno |
| Manifest e icone per la schermata Home | `src/app/manifest.ts`, `src/app/apple-icon.png` | giorno, avvisi |
| Novità in Home | restano per ciò che fa il partner: le risposte degli ospiti non vi entrano (ADR-0002) | non cambia |
| Permessi | `has_permission(area, azione)`: programma, tavoli e risposte in `guests`, fornitori in `budget`; oggi solo `partner` | tutti |

**La coppia non riscrive niente**: ogni pezzo legge dalla sua pagina, e se manca qualcosa c'è il link per aggiungerlo lì. Oggi non esistono service worker, dati fuori rete, né una funzione per togliere un partner già entrato.

## 3. Foglio per il catering
### 3.1 Che cosa si vede
**Entrate:** Invitati → Tavoli, pulsante **Foglio per il catering** accanto a "Proponi i posti"; link in fondo al Riepilogo alimentare. Pagina `/invitati/catering`. **Telefono:** titolo, riga "42 persone confermate · 12 non hanno ancora risposto", due interruttori, pulsanti **Manda** e **Stampa**, poi il foglio. **Computer:** interruttori e pulsanti a sinistra, foglio a destra com'è stampato.

Interruttori, spenti all'apertura e mai ricordati: **Conta anche chi non ha risposto** (entrano segnati "in attesa", senza diete) e **Scrivi i nomi** (spento, il foglio dice "posto 4"; acceso, "Mario Rossi, posto 4").

**Il foglio** (A4 verticale):
1. Sposi, data, luogo, "Aggiornato al 27 dicembre 2026, 14.32", "Mancano 12 risposte".
2. **Totale a tavola:** adulti, bambini, neonati, diete. Ogni persona conta **una volta sola**: "Vegetariano e senza glutine: 1" è una riga sua, così i conti tornano.
3. **Tavolo per tavolo** (sposi per primi, poi Tavolo 2 prima di Tavolo 10): "Tavolo 3 · 8 persone · 6 adulti, 1 bambino, 1 neonato", diete, "Allergie o altro: noci (posto 4)".
4. **Senza tavolo**, solo se ce ne sono.
5. **Solo al party**, a parte e fuori dal totale a tavola: persone, bambini, diete.

**Stati.** Nessun sì: "Ancora nessuno ha confermato", con l'interruttore per contare chi aspetta. Nessun tavolo: totali e "Senza tavolo". Chi ha detto no ma ha ancora un posto: non conta, e sullo schermo (non sul foglio) si legge "2 persone che hanno detto no hanno ancora un posto", con link ai Tavoli. Senza rete: la pagina aperta resta; stampa e PDF funzionano, perché nascono sul telefono. Lettura fallita: errore con Riprova, mai un foglio a metà.

### 3.2 Mandarlo
**Manda** apre un foglio: "Contiene le diete e le allergie di 14 persone. Mandatelo solo a chi cucina." Intanto il PDF si prepara. Poi **Manda il PDF** (condivisione del telefono: WhatsApp, Mail, AirDrop) e **Copia il testo**. Dove i file non si condividono, **Scarica il PDF**.

- Il PDF è disegnato pagina per pagina su canvas e messo in `writePdf`, esteso a più pagine. Il testo vero in PDF chiederebbe un font incorporato per nomi come "Łukasz"; l'immagine li scrive tutti. Prezzo: testo non selezionabile, per questo c'è "Copia il testo".
- La condivisione parte dal tocco su un file già pronto: iPhone la rifiuta se arriva tardi.
- Nessun link pubblico, nessun invio dal server, nessuna copia salvata. Le **note** private degli invitati non entrano mai.

### 3.3 Struttura, rischi, prove
`src/domain/catering/` (puro: `cateringSheet(ospiti, tavoli, risposte, opzioni)` e `cateringText`) → una vista React per schermo e stampa → `pdf.ts` per il canvas. Permesso `guests/read`; nessun dato nuovo.

**Rischi.** Conti diversi da Presenze: stesso indice (`buildRsvpIndex`) e un test che confronta i totali. Molti tavoli o note lunghe: un tavolo non si spezza se entra in una pagina; prova con 300 persone. `window.print()` muto nell'app installata: dal PDF condiviso si stampa lo stesso.

Prove: unit su combinazioni di diete, bambini, attesa, party, senza tavolo, no seduto, neonati; e2e telefono e computer (condivisione simulata da `e2e/support/chat.ts`), axe, foto della stampa in grigio, nessuna dieta in log o memoria locale.

## 4. Il giorno del matrimonio
### 4.1 Che cosa si vede
**Preparazione**, `/altro/giorno` in Opzioni → Matrimonio, "Il giorno del matrimonio":
- **Pronti?** Tre righe con link: "5 momenti nel programma", "2 fornitori senza numero", "3 persone senza tavolo".
- **Su questo telefono:** interruttore **Tieni una copia per quando non c'è rete**; sotto, "Salvata oggi alle 9.12". Spegnerlo la cancella.
- Su iPhone in Safari: "Aggiungete l'app alla schermata Home: in Safari la copia può sparire dopo 7 giorni senza aprirla."
- **Apri la pagina del giorno** e "Provatela adesso: mettete la modalità aereo e riaprite l'app."

**La pagina**, `/giorno`, dall'alto in basso:
1. **Adesso**, a caratteri grandi: "Aperitivo, dalle 18.30"; sotto "Fra 25 minuti: Cena, 20.00, Sala grande".
2. **Programma:** tutti i momenti; quelli passati attenuati, "Dopo mezzanotte" in fondo, segno "Solo party" dove serve, note comprese.
3. **Numeri:** per ogni fornitore categoria, nome, persona e un pulsante alto almeno 56 px **Chiama**, più WhatsApp. In fondo quelli senza numero.
4. **Tavoli:** campo **Cerca una persona** ("Zia Pina: Tavolo 3, posto 5"), poi i tavoli da aprire, con posti e nomi. Chi ha detto no non c'è; chi non ha risposto è "in attesa".

In fondo allo schermo tre pulsanti fissi: Programma, Numeri, Tavoli. In alto l'età dei dati, **Aggiorna**, **Chiaro/Scuro**, **Tieni acceso lo schermo**, **Torna all'app**. Sul computer tre colonne sotto "Adesso". Nome e indirizzo del luogo, come testo, sotto la data.

| Quando | Che cosa cambia |
|---|---|
| Senza data scelta | "Scegliete la data" e il resto; niente "Adesso" |
| Data provvisoria | come prima del giorno, con "Data provvisoria" |
| Prima | "Mancano 12 giorni" al posto di "Adesso" |
| Il giorno, fino alle 06.00 del dopo | "Adesso" e il prossimo; prima del primo momento, "Si comincia alle 16.00: Cerimonia" |
| Dopo | "Il giorno è passato"; la copia si cancella 3 giorni dopo |
| Un pezzo vuoto | una riga ("Nessun momento scritto") e il link, solo con la rete |
| Senza rete | tutto uguale, con "Copia delle 14.32, 3 ore fa"; oltre 24 ore la riga è evidenziata e dice la data |

**Altre entrate:** pulsante in "Oggi sposi" in Home; riga in Home da 30 giorni prima finché il telefono non ha una copia; pagina del Programma; avviso "Sei offline" e pagina di servizio in pausa, se c'è una copia.

### 4.2 Fuori rete: la scelta
**Una sola pagina, tutta in un file.** `/giorno` è una route che restituisce un documento HTML completo: dati, stile e un piccolo script dentro, nessun file di Next. Il service worker conserva **quel solo documento**. Codice e dati viaggiano insieme: una copia vecchia è vecchia nei dati, ma non può rompersi dopo un rilascio.

**Alternative scartate.** Pagina React con i file di Next in cache: decine di file che cambiano nome a ogni rilascio, da tenere allineati. IndexedDB con una pagina che la legge: due copie da allineare e uno schema da migrare. `experimental.useOffline` di Next: tiene in sospeso le navigazioni, non apre niente ad app chiusa.

**Come si comporta `public/sw.js`** (scritto a mano, circa 150 righe con gli avvisi):
- risponde solo a due aperture di pagina: `/giorno` e `/`. Tutto il resto (pagine degli ospiti, caricamento foto, azioni, file) torna subito al browser;
- `/giorno`: prova la rete per 3 secondi, poi la copia;
- `/`: rete; se manca e c'è una copia, porta a `/giorno`. Serve perché l'icona apre `/`: altrimenti, senza rete, l'app non si aprirebbe. Il giorno stesso aspetta al massimo 4 secondi. Senza copia: "Siete senza rete", con Riprova;
- salva solo se la risposta porta `X-R2Y-Giorno: ok`. Una lettura riuscita a metà, l'app in pausa o un errore non sostituiscono mai una copia intera: si mostra quella;
- salva solo se la persona ha acceso la copia su quel telefono. Da allora la Home la rinnova da sola, al massimo ogni 6 ore, da 30 giorni prima;
- si installa solo quando si accende la copia o gli avvisi: per chi non li usa non cambia niente, e gli ospiti non lo ricevono mai.

**Età dei dati.** Il documento porta l'ora in cui il server l'ha scritto; lo script dice quanto tempo è passato. Non dice "in linea" o "copia": dice l'età, sempre vera. Tornando sulla pagina dopo 10 minuti si ricarica da sola, con lo stesso limite di 3 secondi.

### 4.3 Sicurezza e cancellazione
- Dentro: momenti, luogo, nome, persona, telefono e categoria dei fornitori, tavoli, posti, nomi. **Fuori:** diete, soldi, email, note di invitati e fornitori, link personali.
- Ognuno riceve solo le aree che può leggere (client dell'utente, RLS). Senza nessuna area: 403 con `X-R2Y-Giorno: no`, e la copia si cancella.
- Si cancella: con **Esci** (prima di uscire), aprendo `/accesso` o `/su-invito` (sessione finita, codice temporaneo, account senza matrimonio), spegnendo l'interruttore, dopo 14 giorni senza rinnovo, 3 giorni dopo il matrimonio. Un altro account passa sempre da `/accesso`.
- **Residuo:** un telefono perso e mai più in rete mostra la copia a chi lo sblocca, fino a 14 giorni. Lo protegge il blocco del telefono. La Guida lo dice.
- Testi della coppia con `escapeHtml`; `tel:` solo da `telHref`; lo script è una costante, nessun dato vi è interpolato. CSP e Permissions-Policy non cambiano: `script-src` ammette già lo script in pagina e il service worker dello stesso sito, e lo schermo acceso è permesso in modo predefinito.
- `/sw.js` esce dal proxy (oggi un file `.js` senza sessione finirebbe rimandato all'accesso) e ha `Cache-Control: no-cache`.

### 4.4 Rischi e prove
| Rischio | Rimedio |
|---|---|
| Service worker difettoso che resta sui telefoni | due soli indirizzi; versione vuota che si toglie da sé pronta nel runbook, da pubblicare dopo un eventuale ritorno indietro |
| Apertura più lenta per il service worker | si misura la Home con e senza; oltre 50 ms si aggiungono le regole statiche dove il browser le ha |
| Cancellazione e salvataggio insieme | il messaggio "dimentica" annulla i salvataggi in corso; `/accesso` ricancella |
| Ora sbagliata (fuso, dopo mezzanotte) | gli istanti li calcola il server in ora di Roma; prova sui cambi d'ora e con telefono in altro fuso |
| Schermo acceso che non va | su iPhone nell'app installata serve iOS 18.4: dove non c'è il pulsante non compare |

Unit: modello del giorno, HTML (escape, stati, nessun campo escluso), script in jsdom, service worker con cache finta (rete lenta, risposta a metà, 403, scadenze). Integration: permessi per area. E2e Chromium: salva, stacca la rete, riapre `/` e `/giorno`; chiama; cerca; Esci cancella; altro account; nuova versione; RSVP e caricamento foto intatti con il service worker attivo; axe, 320 px, contrasto nei quattro temi. Acceptance: intestazioni di `/giorno` e `/sw.js`, anche senza sessione.

## 5. Avviso quando un invitato risponde
### 5.1 Che cosa si vede
**Opzioni → Avvisi sul telefono**, `/altro/avvisi`; il gruppo "Email" diventa "Email e avvisi". La pagina riconosce il dispositivo:

| Situazione | Che cosa si legge |
|---|---|
| iPhone in Safari | Guida in tre passi con disegni: Condividi, Aggiungi alla schermata Home, aprite l'app da lì. "Vi chiederà di nuovo il codice: è normale." |
| iPhone prima di iOS 16.4, browser senza avvisi | "Su questo telefono gli avvisi non ci sono", con il motivo |
| Pronto | **Avvisami su questo telefono**, spento. Al tocco il telefono chiede il permesso |
| Permesso negato | Dove riaccenderlo nelle impostazioni (iPhone, Android, computer) |
| Acceso | interruttore, **Scrivi chi ha risposto** (spento), **Manda un avviso di prova**, elenco dei propri dispositivi con **Togli** |
| Guasto | "Gli avvisi non arrivano più su questo telefono", con **Riaccendi** |

In Home, dopo il primo invito mandato e se nessun dispositivo è acceso, una riga "Volete sapere subito chi risponde?", che si chiude per sempre. **Testo a schermo bloccato.** Predefinito: "È arrivata una risposta" o "3 risposte nuove", senza nomi. Con i nomi: "Famiglia Rossi: 2 sì, 1 no" o "Famiglia Rossi e altri 2: 6 sì, 1 no". Mai diete o allergie. Il tocco apre Invitati. **Quando parte.** Per ogni risposta nuova o cambiata da un invitato. Non per quelle scritte dalla coppia, né per un rinvio identico. Vale per persona e per dispositivo.

### 5.2 Come funziona
1. L'ospite invia; `submitRsvp` risponde come oggi. Solo se è salvata, `after()` avvia il resto: l'ospite non aspetta e non vede mai un errore degli avvisi.
2. `push_note` segna quali risposte sono nuove, confrontando la **versione** di ogni riga con l'ultima già considerata. Se nessun dispositivo è acceso, finisce qui.
3. Attesa di **30 secondi**, per raccogliere chi risponde insieme.
4. `push_take` prende, sotto lock, i dispositivi con qualcosa da dire e crea l'incarico: due esecuzioni insieme non prendono lo stesso. Rilegge permesso e appartenenza al matrimonio.
5. Invio in parallelo, 5 secondi al massimo, poi `push_done` scrive l'esito.

| Esito | Che cosa succede |
|---|---|
| accettato (2xx) | detto |
| nessuna risposta in tempo | contato come detto: meglio perderne uno che mandarlo due volte. La risposta è comunque in Invitati |
| 404, 410 | il dispositivo si toglie da solo |
| 429, 5xx, connessione mai aperta | resta da dire: con la prossima risposta, o con il job del mattino |
| 400, 401, 403 | codice nel log e "Riaccendi" nella pagina |

- **Raggruppamento:** il numero conta gli inviti con risposte **non ancora viste**; ogni avviso sostituisce il precedente (stesso `tag`, stesso `Topic`, così un telefono spento ne trova uno solo). Aprire l'app azzera il conto. Al massimo 60 avvisi al giorno per dispositivo.
- **Job:** un passo in fondo a `/api/cron/daily`, isolato: un guasto non tocca le email. Riprova solo ciò che era fallito. Su Vercel Hobby parte una volta al giorno entro l'ora prevista, quindi fra le 6 e le 8 del mattino.
- **Prova:** solo al dispositivo che la chiede, 5 in 10 minuti.
- `/rsvp/[token]/page.tsx` dichiara `maxDuration = 60`, che copre attesa e invio.
- **Service worker condiviso:** a quello del giorno si aggiungono `push` e `notificationclick`. Il messaggio ha il formato "Declarative Web Push": da iOS 18.4 l'avviso compare anche se il service worker è stato cancellato.

### 5.3 Chiavi, libreria, dati
**Chiavi.** L'app crea da sé la coppia di chiavi al primo uso della pagina. La privata è cifrata con `secret-box.ts`, nuova etichetta `r2y-web-push:v1`: servono sia il database sia `RSVP_LINK_SECRET`. Niente su Vercel. Se quel segreto cambia, l'app crea chiavi nuove e ogni telefono si riaggancia alla prossima apertura.

**Scritta a mano, non `web-push`.** Il pacchetto (4.0.0, licenza MPL-2.0) porta 4 dipendenze dirette e le loro. Con `node:crypto` servono circa 150 righe, provate sull'esempio pubblicato nella RFC 8291, appendice A. È la strada già presa per PDF, zip, QR e firme degli archivi. Se la prova sull'iPhone fallisse per la cifratura, il pacchetto resta il ripiego: cambia un solo file.

**Migrazione** `20270108100000_push_alerts.sql` (numero da ricontrollare dopo ogni rebase):

| Oggetto | Contenuto |
|---|---|
| `push_keys` | una riga per matrimonio: chiave pubblica, `secret_box` |
| `push_devices` | persona, indirizzo di invio, due chiavi del browser, tipo ("iPhone"), `show_names`, invitati non ancora visti (id), da dire sì/no, incarico, ultimo esito. Chiave esterna su `memberships` con cancellazione: chi esce dal matrimonio perde gli avvisi |
| `private.push_answers` | ultima versione considerata di ogni risposta; si cancella con la risposta. Il primo dispositivo parte da "tutto già visto" |
| Funzioni per chi è connesso (`guests/read`, solo i propri dispositivi) | `push_device_save`, `push_device_names`, `push_device_remove`, `push_seen` |
| Funzioni solo `service_role` | `push_key_save`, `push_note`, `push_take`, `push_done`, `push_test_take` |
| Trigger su `account_events` | un codice temporaneo toglie i dispositivi di quella persona (telefono perso) |

Nessun nome salvato: si legge al momento dell'invio. Indirizzo e chiavi del browser non sono leggibili da nessuna sessione. Nessun audit sulle tre tabelle. Al massimo 5 dispositivi a persona.

### 5.4 Sicurezza, rischi, prove
- **Indirizzi di invio solo dei servizi noti** (`*.push.apple.com`, `fcm.googleapis.com`, `*.push.services.mozilla.com`, `*.notify.windows.com`), `https`, senza seguire rimandi: il server non può essere spinto a chiamarne altri.
- **Esci** toglie il dispositivo dal server nella stessa azione e lo stacca dal browser; `/accesso` lo stacca se la sessione è finita in altro modo.
- Log: solo codici (`[push] gone`, `[push] http_403`). Mai indirizzi, nomi o testi.
- Chi manda il messaggio si presenta con l'indirizzo del sito, non con un'email.
- CSP e Permissions-Policy non cambiano: invia il server, riceve il browser.

| Rischio | Rimedio |
|---|---|
| iPhone revoca gli avvisi se ne arriva uno che non si mostra | il service worker mostra sempre qualcosa, anche con un testo illeggibile |
| Codice nuovo prima della migrazione | funzione mancante: si tace; la pagina dice "Non è ancora disponibile" |
| Attesa interrotta | le risposte sono già segnate: escono con la prossima o al mattino |
| "Annulla" della coppia riporta una risposta dell'ospite | conta chi ha scritto la riga (`updated_by`), non l'origine dichiarata |
| Più matrimoni nel database | ogni invio resta nel matrimonio del link |

Prove: unit su cifratura (RFC 8291) e firma, testi, riconoscimento del dispositivo. pgTAP: permessi, ambiti, due richieste insieme, versione vista una volta, codice temporaneo, uscita dal matrimonio, matrice del catalogo. Integration con un finto servizio locale: ogni riga della tabella degli esiti; risposta dell'ospite uguale e ugualmente veloce con servizio lento, fermo o migrazione assente. E2e Chromium: consegna simulata al service worker, testo con e senza nomi, tocco, prova, Esci.

## 6. Decisioni prese
| Decisione | Perché |
|---|---|
| Foglio senza nomi, con il posto | chi serve trova la persona dal posto; i nomi sono una scelta |
| Solo confermati, attesa a parte | il numero dato al catering deve essere certo |
| Neonati a parte; operatori dei fornitori fuori dal foglio | i primi occupano un posto, spesso non un pasto; i secondi stanno in Costi stimati, un'altra area di permessi |
| Copia sul telefono con un tocco, non da sola | contiene dati di altri; può essere un computer condiviso |
| 14 giorni, 3 giorni dopo, 30 giorni prima | copre preparazione e giorno senza lasciare dati a lungo |
| Niente diete e soldi nella pagina del giorno | la vede chiunque passi accanto |
| Niente ritardi da scrivere ("siamo in ritardo di 20 minuti") | un'altra cosa da toccare quel giorno |
| Chiaro o scuro come nell'app, con un pulsante | cerimonia al sole, cena al buio |
| Avvisi spenti, discreti, per dispositivo | schermo bloccato visibile ad altri |
| Nessun orario di silenzio; niente avvisi per regali e foto | c'è già "Non disturbare"; è stato chiesto solo per le risposte |

## 7. Ordine di uscita: tre PR
1. **Foglio per il catering**: nessuna migrazione, nessun service worker, rischio minimo.
2. **Giorno del matrimonio**: porta il service worker con il solo uso fuori rete.
3. **Avvisi**: migrazione, chiavi, decimo ambito; aggiunge gli avvisi a un service worker già provato.

Separate perché ogni merge va in produzione: così ognuna si prova sul telefono e si ritira da sola. Gli avvisi servono prima del giorno, quindi la 3 segue subito la 2. Ritorno indietro: Instant Rollback di Vercel; dopo la 2 e la 3 si pubblica anche il service worker vuoto; lo schema resta. Prima del merge: CI con `e2e-full`; il sì al merge resta dello sviluppatore.

## 8. Lavori
Due sviluppatori, **A** e **B**, su file disgiunti. Test accanto al codice, nello stesso lavoro.

| # | Chi | Lavoro | File | Dopo |
|---|---|---|---|---|
| C1 | A | Conti e testo del foglio | `src/domain/catering/**` | — |
| C2 | A | Pagina, stampa, entrate | `src/features/catering/**` (non `pdf.ts`), `app/(app)/invitati/catering/**`, `guests/TablesPane.tsx`, `rsvp/DietSummary.tsx` | C1 |
| C3 | A | PDF a più pagine, Manda | `src/lib/pdf/**`, `src/features/catering/pdf.ts` | C2 |
| C4 | A | Guida, e2e | `docs/functional/foglio-catering.md`, `invitati.md`, `README.md`, `e2e/catering.*` | C3 |
| G1 | A | Modello del giorno (adesso, prossimo, tavoli, numeri) | `src/domain/day/**` | C4 |
| G2 | A | Documento e route | `src/features/day/page/**`, `src/app/giorno/route.ts` | G1 |
| G3 | A | Service worker, registrazione, cancellazione | `public/sw.js`, `src/features/day/device-copy.ts`, `src/proxy.ts`, `next.config.ts`, `auth/SignOutButton.tsx`, `accesso/page.tsx`, `su-invito/page.tsx` | G2 |
| G4 | A | Preparazione ed entrate | `src/features/day/prepare/**`, `altro/giorno/**`, `altro/groups.ts`, `features/home/{slots,sections,Tiles,HomeScreen}.tsx`, `ProgrammeScreen.tsx`, `OfflineBanner.tsx`, `servizio/page.tsx` | G3 |
| G5 | A | ADR-0021, Guida, runbook, e2e | `docs/**` del giorno, `e2e/giorno.*` | G4 |
| V1 | B | Migrazione, pgTAP, tipi | `supabase/**` degli avvisi, `database.types.ts` | — |
| V2 | B | Cifratura, firma, invio | `src/lib/push/**`, `src/lib/email/secret-box.ts` | — |
| V3 | B | Decimo ambito, giro completo, job | `src/features/alerts/{push-store,run,texts}.ts`, `src/lib/supabase/admin.ts`, `eslint.config.mjs`, `rsvp/public-actions.ts`, `rsvp/[token]/page.tsx`, `api/cron/daily/route.ts` | V1, V2 |
| V4 | B | Pagina Avvisi, guida iPhone, prova | `src/features/alerts/settings/**`, `altro/avvisi/**` | V1 |
| V5 | B | Avvisi nel service worker, Esci, voce in Opzioni, riga in Home | `public/sw.js`, `auth/{SignOutButton.tsx,actions.ts}`, `altro/groups.ts`, `home/HomeScreen.tsx`, `accesso/page.tsx` | V3, V4, **PR 2 in main** |
| V6 | B | ADR-0022, Guida, sicurezza, e2e | `docs/**` degli avvisi, `e2e/avvisi.*` | V5 |

- **In parallelo:** tutta la fila A con V1-V4. I file in comune (`sw.js`, `SignOutButton`, `accesso`, `groups.ts`, `HomeScreen`) sono di A fino al merge della PR 2, poi di B.
- **Revisione:** codice su ogni PR; **sicurezza** su G2-G3 e su V1-V3; QA alla fine di ogni PR.
- **Misure:** catering piccola-media, giorno media, avvisi media-grande.
- **Tappe da provare:** foglio sullo schermo (C2), foglio mandato (C4), pagina con la rete (G2), modalità aereo (G4), avviso di prova (V5).
- **ADR:** 0021 service worker e copia sul telefono; 0022 avvisi, chiavi e decimo ambito.

## 9. Da verificare su un telefono vero
Su iPhone, nell'app aggiunta alla schermata Home; poi in breve su Android. I simulatori e WebKit di Playwright non bastano.

1. Manda il PDF su WhatsApp e Mail: foglio intero, leggibile, stampabile in bianco e nero. **Stampa** nell'app installata.
2. Salvata la copia: modalità aereo, app chiusa del tutto, tocco sull'icona. Si apre la pagina del giorno.
3. Lo stesso con rete debolissima: la copia entro 3-4 secondi.
4. La copia c'è ancora dopo una settimana senza aprire l'app, e dopo un nuovo rilascio.
5. Chiama e WhatsApp dalla pagina; si torna alla pagina.
6. Schermo acceso per 10 minuti, e di nuovo dopo una telefonata. Leggibile al sole e al buio.
7. Esci cancella la copia: in modalità aereo non si apre più.
8. Guida per la schermata Home: i passi hanno i nomi del telefono in uso; il codice si chiede una volta.
9. Permesso, avviso di prova a schermo bloccato, testo discreto e con i nomi.
10. Una risposta vera: l'avviso arriva in circa un minuto; tre insieme ne danno uno; quello nuovo sostituisce il vecchio (**su iPhone la sostituzione è da confermare**: se non avviene, il conto resta giusto ma gli avvisi si accumulano).
11. Telefono spento durante due risposte: alla riaccensione un solo avviso.
12. Tocco sull'avviso ad app chiusa e aperta: Invitati. Dopo Esci non arriva più nulla.
13. Un ospite risponde da WhatsApp: stessa velocità di prima.

**Fonti** (lette il 2026-12-27): webkit.org/blog/13878 (avvisi solo dalla schermata Home, da 16.4, con un tocco), /10218 (7 giorni in Safari, esclusa l'app installata), /16535 (Declarative Web Push), /16574 (schermo acceso nell'app installata da 18.4); developer.apple.com, "Sending web push notifications" (host, `Topic`, codici, avvisi sempre visibili); vercel.com/docs/cron-jobs/usage-and-pricing e /functions/limitations (job una volta al giorno, durata fino a 300 s); RFC 8291; registro npm per `web-push`.
