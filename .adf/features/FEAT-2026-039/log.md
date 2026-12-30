# FEAT-2026-039 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-26

- Request: rivedere app, inviti, party, email e save the date con i colori della foto del matrimonio (parole dello sviluppatore nel brief)
- Size: S — colori e modelli delle email, niente dati né migrazioni
- Team: coordinatore (costruzione), revisore

## F1-F2 — 2026-12-26

- Nessun tema nuovo: cambia Velluto, il più vicino alla foto. Per gli inviti cambiano le due combinazioni più vicine; le altre restano.
- Lo sviluppatore ha aggiunto email (testata e piè di pagina) e save the date. Prima della pubblicazione vede le immagini, telefono e computer, e dà il sì.

## F3 costruzione — 2026-12-26

- Testata delle email: prima prova con sfondo bianco e sfumatura, scartata perché il fondo diventava grigio; ora fondo avorio del tema.
- File di confronto delle email rifatti una volta: su 43 file cambia solo l'HTML; oggetti, testi e intestazioni uguali (controllo con uno script che confronta le parole).
- Rose della Home e delle email, quattro temi: fondo uguale al `paper` e ombra più leggera. Prima l'ombra disegnava una chiazza con un bordo, visibile sul computer.
- Prove: unit 6165 su 6165, tipi e lint puliti; `check:flashes` di fioritura e champagne entro il limite. Primo gruppo nel browser: 78 passate e 5 fallite con il computer sotto carico; le 5 passano rilanciate (le ultime due da sole).
- Revisione: due giri, approvata, nessun punto aperto. Dopo il centro più scuro dello Champagne `check:flashes champagne` è stato rilanciato: massimo 2 lampeggi al secondo.
- Immagini mandate allo sviluppatore (telefono e computer). Si aspetta il suo sì prima della richiesta di merge.
- Prove nel browser con carico leggero (3 insieme): 208 passate, 2 fallite per attese troppo lunghe sul database locale molto pieno, passate rilanciate da sole. Lo sviluppatore ha approvato colori e pubblicazione a prove verdi (2026-12-26), e chiede di impostare "Papavero e cachi" negli inviti.

## F5 pubblicazione e seguito — 2026-12-26

- PR 60 pubblicata il 2026-12-26 con il sì dello sviluppatore.
- Seguito 1, prova notturna di "Foto": `photos-screen` trovato due volte. Causa riprodotta: se l'ultimo pezzo della pagina arriva in ritardo e nel frattempo lo stato cambia, React tiene per poco la copia nascosta del server (`<div hidden id="S:n">`). Copie visibili: mai più di una. La prova ora guarda dentro `<main>`. Revisione: `reviews/code-2.md`.
- Seguito 2, chiesto dallo sviluppatore con una foto dello schermo: in Persone, sul telefono, l'ultima persona di una famiglia aperta si confondeva con la famiglia sotto. Fascia sul nome, fondo leggero sulle persone, striscia prima della famiglia chiusa successiva; liste larghe invariate. Revisione: `reviews/code-3.md`.
- Seguito 3, chiesto dallo sviluppatore con una foto dello schermo: l'invito animato delle email era poco nitido. Era 360×450 con 63-255 colori in tutto, mostrato su telefoni che ne disegnano circa 1080. Ora 600×750, colori scelti ogni 7 immagini, compressione che accetta colori quasi uguali, immagine finale in 10 strisce da 256 colori. Peso da 1,4-2,4 MB a 2,7-4 MB, limite da 3 a 4 MB (il servizio che ospita l'app accetta 4,5 MB per richiesta). Scartato 640×800 con 63 colori: petali e ombre a fasce nel movimento. Controllo di tutti e sei gli stili in Chrome e WebKit: lampeggi entro il limite; il lettore di immagini di Apple apre il file. Non provato in Gmail e Outlook veri. Revisione: `reviews/code-4.md`.
- Seguito 4, chiesto dallo sviluppatore ("dovresti aggiungerlo come variante di tutte le tipologie"): "Papavero e cachi" è la quinta variante di Ceralacca, Fedi, Nero e oro, Champagne e Luci in giardino; in Fioritura c'era già (seconda). Nessuna variante tolta o cambiata: gli inviti mandati restano uguali. Il database accettava solo 1-4: migrazione `20270103100000_invite_palettes`, solo controlli più larghi, nessuna riga letta o scritta. Rossi ritoccati dopo il primo foglio di immagini: viravano al rosso Natale. Sul telefono i cinque cerchi stanno in tre colonne, sotto le immagini degli stili. Prove: pgTAP 7103 su 7103 su un database locale vuoto, lampeggi e peso dell'animazione nei limiti per le cinque varianti.
- Prove nel browser del seguito 4: 110 passate, 3 cadute. Due ("a change made meanwhile…") passano rilanciate. "send from the sheet" cadeva spesso: misurato, il server risponde in 0,3 s ma il browser delle prove disegna il 3D senza scheda grafica e resta occupato 4,98 s contro i 5 di attesa; stesso margine di 20 s già dato al campo accanto.
- CI della PR 61, primo giro: una prova di integrazione caduta su 2755 (`invite-email.route.test.ts`): mandava 3,4 MB e si aspettava 413, ma il limite è salito a 4,3 MB con il seguito 3. In locale il file non era stato rilanciato. Ora la prova usa `MAX_EMAIL_BODY_BYTES + 1`; codice dell'app invariato; 183 prove di integrazione degli inviti passate in locale.
- Seguito 5 (ramo `fix/guida-google-drive`), nato dal primo collegamento vero di Google Drive e approvato dallo sviluppatore ("Sì, correggi"). Tre cause: guida aperta da prima di un redeploy (Next non riconosce più la scrittura e l'app dava la colpa alla connessione); app aperta da un altro nome `*.vercel.app` (cookie del consenso su un indirizzo, ritorno di Google sull'altro: `D1-SESSIONE`); guida poco chiara su dove si fanno i passi. Correzioni: `src/lib/one-address.ts` nel proxy, avviso di pagina vecchia in `lost-write.ts`, guida riscritta con i nomi italiani, chiavi nascoste che si possono mostrare. Revisione `code-6.md`: due bloccanti trovati e chiusi. Il collegamento di Drive è riuscito con un account vero, invio diretto: "Personal mode" funziona.
- CI della PR 62, primo giro: caduta due volte per tempo scaduto la prova "Inviti: nothing of the page covers the invitation at full screen" (`nuova-grafica.spec.ts`), su una pagina che il seguito 5 non tocca. Nel giro verde della PR 61 durava 1,5 minuti su un limite di 2: disegna l'invito a sei larghezze senza scheda grafica. Divisa in tre prove con gli stessi controlli, circa 40 secondi l'una in locale; limite invariato.
- Seguito 6 (ramo `feature/liquid-glass`), chiesto dallo sviluppatore ("puoi rivedere l'intera app sia desktop che mobile in stile liquid glass?"). Prima una prova con immagini in due intensità; scelta la versione "Piena". Tre pubblicazioni separate, ognuna con il suo sì: app, poi inviti e save the date, poi email. Per inviti ed email la regola è "senza snaturarli": cambia il materiale, non il disegno.
- Uscita 1, app: luci del tema dietro la pagina, riquadri in vetro senza sfocatura (dietro è già morbido, e sul telefono costa), sfocatura vera solo su menu, barre e fogli. Grigi, bordi e oro dei temi scuriti dell'1-11% per restare leggibili dove la luce è più forte; il rosso papavero di Velluto e gli altri colori principali non cambiano. File di confronto delle email aggiornati: cambiano solo quei valori (sostituzione valore per valore, poi prove verdi).
- Difetti trovati e corretti in costruzione: lo sfondo sporgeva ai lati e il telefono scorreva in orizzontale; in scuro le parole di "Presenza" sulla linguetta chiara stavano a 3:1; il ripiego per chi riduce la trasparenza perdeva contro i colori dei temi.
- Cambio di piano, chiesto dallo sviluppatore ("vai avanti con tutto non farlo a step"): app, inviti, save the date, animazione, video ed email in una sola pubblicazione, con un solo sì alla fine. Il ramo comprende anche il seguito 5 (PR 62).
- Inviti e save the date: confrontato l'HTML della cartolina prima e dopo, nei sei stili, cambiano solo le variabili di colore. Nell'animazione le parole stanno su una lastra smerigliata; nei due stili con la busta la busta resta di carta e la cartolina è di vetro. Misurati i lampeggi in tutte le varianti, orizzontale e verticale: Fioritura "Bianco e verde" superava il limite (3 al secondo contro 2,5) perché la lastra compariva mentre passavano i petali; ora compare dopo.
- Peso dell'animazione: 231,1 KB contro un tetto di 230, per una funzione di colore che portava con sé altro codice. Spostata in un file suo: 228,7. Tetto invariato.
- Email: confrontati i 43 file di riferimento prima e dopo, tolti gli attributi di stile: identici. Cambia l'aspetto, non una parola.
- Anteprime nella scheda Inviti: la riga del luogo era tagliata a metà già prima del vetro; ora la cartolina ci sta intera.
- Revisione del seguito 6: `reviews/code-8.md`, due giri, approvata. Bloccante trovato e corretto: luci, alberi e bollicine sparivano dietro la lastra invece di vedersi sfocati.
- Le prove nel browser hanno trovato una perdita di memoria grafica: three.js non libera la superficie su cui disegna ciò che si vede attraverso il vetro. Ora la libera lo stage, a ogni invito mostrato e alla chiusura.
- Rifiniture viste guardando le immagini: margine sotto la lastra di Fedi nel formato 4:5; in Foto il rametto dell'anteprima passava sulla prima lettera dei nomi (difetto precedente: misurava la finestra e non la copertina).
- Prove di integrazione e browser: il database locale aveva accumulato più di 20.000 matrimoni finti e una lettura costava oltre un secondo; tre prove cadevano per questo anche sul codice già verificato della PR 62. Rifatte su un secondo database locale, nuovo e vuoto (altre porte, stesse migrazioni); quello di sempre non è stato toccato.

## Seguito 7 — Qualità del video e dell'animazione (2026-12-26)

**Richiesta.** Il video mandato in chat sembra sgranato; "in generale la qualità deve essere molto buona".

**Cause trovate.** (1) Video 720 × 900, più stretto dello schermo di un telefono: il telefono lo ingrandisce. (2) Il tessuto della tavola (Ceralacca, Nero e oro) era fatto di fili di 2 pixel su 1024: a quella misura diventano righe da schermo, e la chat, che ricomprime a circa 1,8 Mbit/s, ci spende i suoi dati. (3) Petali con la punta tagliata dritta e petali delle rose con il bordo spigoloso.

**Scelte.**

- Video 1080 × 1350, H.264 High livello 4.0, 8 Mbit/s (5 se il file è troppo grande). Misurato rispetto al disegno, nei momenti di movimento il segnale migliora da 1 a 4 dB rispetto a 5 Mbit/s.
- Limite del file da 8 a 15 MB (**cambia AC9 di FEAT-2026-026**, che diceva 8): i file veri pesano da 8 a 10,5 MB, le chat accettano 16 MB. Da dire all'utente alla pubblicazione.
- Rete di sicurezza: un telefono che perde il lavoro a pagina in vista, o che per il video intero ci metterebbe più di 40 secondi, passa da solo al formato leggero di prima (720 × 900, 4 Mbit/s), con tempo e tentativi da capo, e ci resta fino a che la pagina è aperta. Un errore di altro tipo (file troppo grande, un pezzo che non si carica) fa usare il formato leggero solo per quel video.
- Disegnare a densità doppia e poi ridurre: provato, differenza non visibile, costo 4 volte: scartato.
- Tessuto intrecciato con fili di 8, petali e rose con la punta tonda. Valgono anche per l'animazione dal vivo e per la GIF delle email, che resta 600 × 750 e sotto 4 MB.

**Prove.** `check-invite-files`: 6 stili, Chrome e WebKit, tutto a posto. Simulazione della ricompressione di una chat, vecchio e nuovo: righe e aloni spariti. Non provato: un vero passaggio da WhatsApp e il tempo su un telefono vero.

- Fioritura: con i petali tondi due varianti misuravano 3 lampeggi al secondo nello schermo alto (limite 2,5). I petali della rosa grande volano via 0,25 s più lenti: tutte entro 2,5.
- Revisione: `reviews/code-9.md`, due giri, approvata. Dopo il secondo giro è stato accolto il suo suggerimento (a) sugli errori di passaggio, con prova. Rischio accettato: non provato su un iPhone vecchio vero.
- Nuova richiesta dello sviluppatore, a parte: un sottofondo musicale da scegliere per invito, party e save the date. Proposta fatta, in attesa di risposta.

## Seguito 8 — Musica dell'apertura (2026-12-26)

**Richiesta.** Un sottofondo musicale per inviti, party e save the date, lungo quanto l'apertura, da scegliere nell'app. Poi: "qualcosa più da matrimonio", "se puoi non mettere musiche cattoliche". Sei brani ascoltati e accettati: "Sì, mettili nell'app".

**Scelte.**

- Sei brani di 11,5 secondi (AAC, circa 230 KB l'uno) in `public/musica`, suonati per l'app con campioni CC0 (VSCO 2 CE). Più **Nessuna musica**, che è la partenza: chi non sceglie non vede cambiare nulla.
- Tre scelte separate in `invite_settings` (migrazione `20270104100000`, additiva).
- Pagina dell'invitato: suono solo dal tocco su Apri, con l'apertura; pulsante per spegnere in alto a sinistra. Senza animazione niente musica.
- Video: i pacchetti del brano entrano nel file senza ricodifica. Un brano che non si carica (dopo un secondo tentativo) fa fallire il video con "Riprova": mai un video muto non detto. **Cambia AC9 di FEAT-2026-026**, che diceva "senza audio".
- Email: niente suono, un'immagine animata non può averne.
- Cambiare brano non rende gli inviti "Da rimandare": il contenuto dell'invito è lo stesso.
- `/musica/*.m4a` esce dal `proxy`: altrimenti un invitato, senza sessione, riceverebbe la pagina di accesso.
- `check:invite` contava anche video, GIF e fogli della coppia. Ora parte dalla pagina dell'invitato: 163 KB, limite 180 (era 230 con il conto vecchio).

**Limiti.** Su iPhone la musica si sente anche con la suoneria silenziata, come per i video. Non provato: un telefono vero (anche "Rivedi l'invito" su iPhone: se il telefono rifiuta il suono, il pulsante dice "Accendi la musica" e basta un tocco), un vero invio in chat.

- Revisione: `reviews/code-10.md`.

**Prove.** pgTAP 7116 su uno stack vuoto; unit; e2e di inviti e save the date su telefono, computer e WebKit, con cinque prove nuove (`inviti.musica.mobile.spec.ts`), fino al suono dentro il file condiviso; `check-invite-files` in Chrome e WebKit: ogni brano parte tra 0,74 e 0,80 s, dura quanto il video e finisce in silenzio.

- Seguiti 7 e 8 pubblicati con la PR 67 il 2026-12-27, con il sì dello sviluppatore. PR 64 chiusa: era compresa.

## Seguito 9 — La pagina del matrimonio (2026-12-27)

**Richiesta.** Dopo aver visto un invito digitale di un altro servizio: il link dell'invito deve essere quello con cui si arriva sempre alle informazioni del matrimonio, con la mappa del luogo.

**Com'era.** Il link è già fisso e personale, ma riaprendolo si trovano soprattutto le risposte: del luogo solo il nome, nessuna mappa. Si spegne 30 giorni dopo il matrimonio.

**Decisioni dello sviluppatore, dopo le immagini (telefono, computer, lato coppia).**

1. Mappa disegnata nei colori dell'app con i dati di OpenStreetMap, non quella di Google.
2. Luogo, storia e vestiti visibili a tutti da subito; il programma solo a chi ha detto sì, come oggi.
3. Il party è nello stesso luogo del matrimonio: una mappa sola.
4. Proposto e non contestato: link attivo un anno dopo il matrimonio, pulsante per il calendario, ogni parte si accende da sola.

**Chi viene solo al party.** Immagini mandate su richiesta: stessa pagina con "Ti aspettiamo al party", l'ora del party e solo i suoi momenti. Niente deve far capire che ci sia altro.

**Piano.** `plan-pagina.md`. La pubblicazione chiede un sì a parte.

- 2026-12-27, ricerca dell'indirizzo: mostrate le condizioni di Nominatim (una ricerca al secondo, solo quando si preme Cerca, citazione, risultati conservati, nessun dato personale, può essere sospeso senza preavviso). Lo sviluppatore ha risposto "Sì, attiva la ricerca dell'indirizzo". Si spegne con `MAP_GEOCODER_URL=off`; resta sempre l'alternativa del link di Google Maps incollato.
- Dette allo sviluppatore, senza obiezioni finora: un anno il link e 30 giorni risposte, regali e invio foto; due foto della coppia nel database; se cambia il luogo la mappa si riconferma; "Invito al party" al posto di "solo al party".
- Mappa: in aperta campagna l'inquadratura passa da 1600 a 3200 metri, altrimenti non si leggeva nessun paese.
- Costruzione: contratto comune, poi database, pagina degli ospiti e mappa insieme; poi collegamento ai dati, schermata della coppia, anteprima, documenti.
- Trovati guardando le immagini: vuoti nei riquadri sul computer, regali non allineati, strade blu come i fiumi, cornice intorno ai nomi e riga dietro la testata in WebKit. Trovato usando la pagina: il luogo senza nota non si salvava (le prove usavano una risposta finta).
- Revisione: `reviews/code-11.md`, tre giri, approvata. Bloccante corretto: dopo un cambio di luogo un indirizzo nuovo restava con la mappa vecchia.
- Scelta fatta in corso d'opera e detta allo sviluppatore: dal giorno dopo il matrimonio il link apre la pagina e non l'invito, senza calendario.
- Immagini vere mandate allo sviluppatore il 2026-12-27 (matrimonio finto, link veri): invitato a tutto e solo al party, prima e dopo la risposta, schermata della coppia, link senza novità; telefono e computer.
- Trovati guardandole e corretti: vuoti nei riquadri del party sul computer; invito sul computer con "Rispondi" sotto il bordo, petali tagliati dritti e doppia busta nel passaggio (i primi due già presenti su `main`).
- Revisione delle rifiniture: `reviews/code-12.md`, due giri, approvata. Bloccante corretto: senza JavaScript, sul computer, l'invito copriva le risposte.
- Prove nel browser (codice `9a1dfd61`): 1029 passate, una fallita per tempo sotto carico ("500 guests: list ready in under 1 s", da sola 5/5). Schemi vecchi: tutti verdi, compreso quello senza la pagina.
- pgTAP 7314, unit 6457, server ed email 2785 passate; 14 non eseguibili sullo stack separato (porta della posta fissa 54425, due caselle distinte): codice non toccato da questo seguito, le ripete la CI.
- Cambia un criterio di prima: AC14 di FEAT-2026-016 chiedeva testo a 18 px nella lista della pagina pubblica; la pagina mostrata allo sviluppatore usa 17 px per i nomi e 15 px per le righe secondarie. Da dire al momento della pubblicazione.
- Seguito 9 pubblicato con la PR 69 il 2026-12-27 (squash 658895df), con il sì dello sviluppatore ("Si pubblica"), dopo aver detto dei testi a 17 e 15 px. CI verde, compreso il giro completo prima dell'unione. Migrazione `20270106100000` applicata; tabelle nuove vuote, RLS attiva; nessun errore a runtime nei primi minuti.
- Aperto, a cura della coppia: telefono vero, link aperto da WhatsApp, file del calendario.
- `.adf/project.md` corretto con il sì dello sviluppatore: archivio esterno delle foto (ADR-0017) e 4 temi invece di 12.

## Seguito 10 — Caricamento dell'invito e prova completa (2026-12-27)

**Richieste dello sviluppatore, provando dal telefono.**

1. "Perché quando carico un invito vedo prima un placeholder e poi l'invito animato? Non mi piace così, piuttosto metti un caricamento carino a tema." → al posto della busta ferma, un caricamento disegnato per ognuno dei sei stili; la busta ferma resta solo se l'animazione non può partire.
2. "Una volta che ho risposto sì come faccio a vedere mappa, programma e tutto quello che abbiamo appena fatto?" → il link di "Manda una prova" non mostrava la pagina del matrimonio. Ora la prova mostra ciò che vede un ospite, senza salvare niente. Cambia la regola di FEAT-2026-030 "la pagina di prova non legge il database".

**Fatto.**

- Caricamento: un disegno per stile nei colori scelti, al posto della busta ferma, all'arrivo, in "Rivedi l'invito", nel secondo invito e nell'anteprima della coppia. Almeno 700 ms, dissolvenza di 200 ms, poi l'invito animato con "Apri". Dopo 10 s senza animazione resta la busta ferma. Movimento ridotto e pagina senza JavaScript come prima.
- L'attesa non è più corta: motore pronto in circa 1,9 s (4G) e 1,3 s (5G) con processore rallentato 4 volte, qualche decimo in più di prima per la dissolvenza.
- Prova: il biglietto porta anche il matrimonio; la pagina legge ciò che la coppia ha acceso con due funzioni di sola lettura (`20270107100000_test_page.sql`, solo `service_role`). Niente si salva. I link di prova già mandati restano come prima. ADR-0020, proposto: si accetta con il sì alla pubblicazione.
- "Manda una prova" dice quali parti non si vedono, con il link alla pagina del matrimonio.
- Revisione: `reviews/code-13.md`, tre giri, approvata.
- Prove: pgTAP 7352 su base dati nuova; unit, lint, tipi e build con `adf verify`; server 2779 passate, 26 di posta ripetute con la casella accesa: 16 passate, 10 di `auth.recovery` non eseguibili sullo stack separato (due caselle distinte): le esegue la CI.
- Difetto trovato nell'ultimo giro nel browser e corretto (`d2e72ec4`): la scena nascosta disegnava ogni fotogramma durante il caricamento e su un computer sotto sforzo il passaggio restava bloccato. Ora resta ferma finché non si vede. Le due prove che fallivano: da 4 su 10 a 10 su 10, come main.
- Browser, dopo la correzione: 121 prove dell'invito, email e prova comprese, tutte passate.
- Non provato: iPhone vero, lettore di schermo ascoltato.

Seguito 10 pubblicato con la PR 71 il 2026-12-27 (squash 21c17a38), con il sì dello sviluppatore, che vale anche per ADR-0020.

## Seguito 11 — Velocità e animazioni delicate (2026-12-27)

**Richiesta dello sviluppatore.** "Possiamo ottimizzare le performance dell'app e aggiungere qualche animazione delicata in giro e tra una pagina e l'altra?" Proposta accettata ("Si"): le due cose insieme.

- Velocità: pagine appena viste pronte per poco (30 secondi) e pagina successiva preparata al tocco; finestre di Invitati, Scelte e Soldi caricate all'apertura; il controllo di appartenenza a ogni cambio pagina si alleggerisce solo se la sicurezza resta identica. Tempi misurati prima e dopo su dati finti.
- Animazioni: dissolvenza breve tra le pagine con la barra ferma, scheda che si apre nel dettaglio, contenuti al posto dei riquadri grigi senza scatti, piccoli momenti (spunta, conto alla rovescia, barre del budget, un sì che arriva). Circa 200 ms, spente con "riduci movimento", nessuna libreria in più.

**Fatto: velocità.**

- Le pagine appena viste restano pronte 30 secondi; la pagina successiva si prepara al tocco di una voce del menu; tornando nell'app dopo una pausa si rilegge. Ogni scrittura svuota le pagine tenute.
- Fogli, vista Tavoli e calendario scaricati quando servono; i controlli dei moduli non pesano più sul primo caricamento. Restano pesanti due editor, pagina del matrimonio e programma (nota nel limite di peso).
- Primo caricamento, KB compressi, prima → dopo: Invitati 405 → 283, Scelte 328 → 277, Soldi 321 → 269, Percorso 302 → 249, Regali 295 → 244, Home 237 → 208. Un limite nella CI (`npm run check:app`) lo tiene.
- Ritorno su una scheda appena vista, in locale: da circa 330 ms a 30 ms, nessuna richiesta. Le prime aperture di Soldi e Scelte non cambiano: Next 16.4.6 scarta la preparazione completa sotto quel layout.
- Prezzo: ciò che scrive il partner può comparire con 30 secondi di ritardo, un minuto nel caso peggiore.

**Fatto: animazioni.**

- Dissolvenza di 200 ms tra le pagine con la barra ferma, scheda che si apre nel dettaglio sul telefono, spunta disegnata, conto alla rovescia, barre, un piccolo scoppio nei colori della coppia per un sì nuovo. Niente View Transitions: bloccano i tocchi e appiattiscono il vetro. Niente si muove con "riduci movimento".

**Revisione.** `reviews/code-14.md` (velocità) e `reviews/code-15.md` (animazioni). Trovato e corretto prima dell'uscita: con un foglio aperto, uscendo e tornando nell'app, "Salva" copriva senza avviso una modifica del partner.

**Non provato:** tempi in produzione, fluidità e gesto "indietro" su un iPhone vero.

Seguito 11 pubblicato con la PR 72 il 2026-12-27 (squash ea1d344c), con il sì dello sviluppatore. In produzione, su un computer: Soldi 607 → 8 ms e Invitati 779 → 32 ms, prima apertura e ritorno.

## Seguiti 12, 13 e 14 — Foglio per il catering, giorno del matrimonio, avvisi sul telefono (2026-12-27)

**Richiesta dello sviluppatore.** Dalla lista di idee: "Poi procedi senza fermarti né chiedermi con i punti 2-3-4 il punto 1 non lo voglio". 2 = giorno del matrimonio, 3 = foglio per il catering, 4 = avviso quando un invitato risponde. **Il punto 1, i solleciti a chi non ha risposto, è rifiutato: non si costruisce.** Dettagli scelti dal team, in `plan-giornata.md` sezione 6.

**12. Foglio per il catering** (`/invitati/catering`). Numeri dei confermati, diete e allergie per tavolo e posto, in attesa a parte; stampa e PDF da mandare. Senza nomi, che sono una scelta. Nessuna migrazione. Limite noto: nella stampa dal browser un blocco più alto di una pagina lascia la prima quasi vuota; il PDF no.

**13. Il giorno del matrimonio** (`/giorno`, si prepara in `/altro/giorno`). Adesso e dopo, programma, numeri da chiamare, tavoli; una copia sul telefono, salvata con un tocco, si apre anche senza rete. È il primo service worker dell'app: risponde solo all'apertura di `/` e `/giorno`. Ritiro: `docs/technical/sw-vuoto.js`. ADR-0021.

**14. Avvisi sul telefono** (`/altro/avvisi`). Web Push senza nuovi fornitori né dipendenze; spenti all'inizio, per dispositivo, testo discreto a scelta. La risposta dell'invitato non aspetta mai l'avviso. Uscire o cambiare il codice ferma gli avvisi degli altri dispositivi. Migrazione `20270108100000_push_alerts.sql`. ADR-0022.

**Uscita.** Il piano prevedeva tre PR; sono diventate due: velocità e animazioni, poi queste tre insieme, perché costruite una sull'altra e perché copia e avvisi sono spenti finché la coppia non li accende.

**Revisioni.** `reviews/code-16.md` (catering), `code-17.md` (giorno), `code-18.md` (avvisi).

**Incidente.** Durante il foglio per il catering un `npx vitest run` senza `--project unit` ha eseguito per 2-3 minuti le prove di integrazione sul database locale abituale: 35 utenti finti `@example.test` in più, nessun dato toccato in produzione, niente ripulito. Da allora le prove usano solo lo stack separato.

**Non provato:** iPhone e Android veri, servizi push veri. Elenco in `plan-giornata.md` sezione 9.

Seguiti 12, 13 e 14 pubblicati con la PR 73 il 2026-12-27 (squash 4056ecbc), con il sì dello sviluppatore, che vale anche per ADR-0021 e ADR-0022. Migrazione applicata, conteggi dei dati della coppia uguali prima e dopo, nessun errore a runtime. Eccezione in `.gitleaks.toml` per l'esempio pubblico di RFC 8291, con il suo sì: su main il controllo dei segreti è fallito tra le due PR per questo, ora è verde.

## Seguito 15 — Il percorso sopra il titolo (2026-12-27)

**Richiesta dello sviluppatore.** "non pensi che manchino i breadcrumbs? ci sono pagine tanto annidate e si fa fatica a tornare indietro al punto giusto, occhio al layout".

**Prima.** Ogni pagina annidata aveva una freccia senza nome che saliva di un solo livello; in Opzioni e nella Guida sul computer spariva. Sul telefono Lista nozze non aveva nessun ritorno ad "Altro".

**Fatto.** Una riga sopra il titolo, uguale a ogni larghezza: freccia tonda (una pagina su) e i nomi delle pagine sopra, tutti collegamenti. Il titolo sta sotto, sul bordo dei contenuti e con tutta la larghezza. La riga c'è anche durante il caricamento e negli errori. La pagina stessa non è ripetuta: il titolo è subito sotto. Sul computer, dove il dettaglio sta accanto all'elenco, la riga è quella dell'elenco.

- `src/components/trails.ts`: una voce per pagina; `trails.test.ts` fallisce se una pagina nuova non ce l'ha.
- `e2e/briciole.spec.ts`: 33 pagine a 5 larghezze, allineamento entro un pixel, tocchi da 44 px.
- Nessuna migrazione, nessuna dipendenza.

Seguito 15 pubblicato con la PR 74 il 2026-12-27 (squash badc33f6), con il sì dello sviluppatore, chiesto due volte: la prima versione aveva zone da 36 px sul computer, trovate dalla CI. Conteggi dei dati della coppia uguali prima e dopo, nessun errore a runtime.

## Seguito 16 — Che cosa fanno i due comandi della location (2026-12-28)

**Richiesta dello sviluppatore.** "mi puoi spiegare cosa succede se clicco su porta in soldi e aggiungi come fornitore? non mi è chiaro". Poi, alla proposta di una riga di spiegazione: "Sì, aggiungila".

**Fatto.** Sulla card della location scelta, sotto i comandi, una riga dice che cosa fanno e che ne basta uno. Cambia con lo stato: stima incompleta, voce già in Soldi, fornitore già collegato (nessuna riga), comando disattivato (resta solo il motivo). I pulsanti la leggono ai lettori di schermo.

- Nelle righe di Costi stimati la spiegazione non c'è: si ripeterebbe a ogni riga.
- Nessuna migrazione, nessuna dipendenza.

**Prova del database corretta.** Sulla PR 75 la CI è fallita per un falso allarme in `email_service.test.sql`, estraneo alla modifica: la prova 129 cercava quattro cifre ("1212", "abab"), che un identificativo casuale contiene circa una volta su mille. Ora ne cerca otto. Guarda anche le righe create o eliminate, che prima saltava. Verificato: passa con quegli identificativi, fallisce con un segreto o un nome in una riga creata.

Seguito 16 pubblicato con la PR 75 il 2026-12-28 (squash 0f0bfd3d), con il sì dello sviluppatore. Conteggi dei dati della coppia uguali prima e dopo, nessun errore a runtime.

## Seguito 17 — Un solo comando sulla location (2026-12-30)

**Richiesta dello sviluppatore.** "ma perche dovrei portare in soldi senza creare il fornitore? cioè non mi torna questo passaggio". Alla proposta di togliere "Porta in Soldi" dalla scheda della location e tenerlo nei Costi stimati: "Sì, toglilo".

**Fatto.** Sulla card della location scelta resta **Aggiungi come fornitore**, che segna anche la spesa. La riga sotto dice che cosa succede con la stima di adesso. Nei Costi stimati i comandi restano due, perché una spesa può non avere un fornitore.

- Tolto tutto il percorso vecchio della location: finestra di conferma, azione del server, lettura delle categorie sulla pagina.
- L'avviso su un'altra location già in Soldi stava in quella finestra: ora è sulla card.
- "Aggiungi come fornitore" della location segna in Soldi anche una stima non completa, come faceva "Porta": la voce resta collegata e si aggiorna. Cambia l'AC5 di FEAT-2026-034 solo per la location; per i costi resta com'è. Trovato in revisione (REV-1): senza, si poteva aggiungere due volte lo stesso fornitore.
- Senza nessun costo inserito si salvano solo i contatti, come prima. Limite che resta: il prezzo scritto più avanti dalla pagina di quel fornitore crea una voce non collegata alla location.
- Concordando il prezzo dal fornitore, il previsto si ferma alla cifra mostrata in quel momento, anche parziale (REV-7). Limite di prima: se la stima si completa dopo l'accordo, l'avviso "la stima è cambiata" propone la differenza dalla cifra parziale; è solo una proposta, con "Lascia così". Anche il prezzo scritto subito, con una stima parziale, può far comparire l'avviso, come prima.
- "Vi restano" conta la stima della location senza passare da Soldi solo quando i Costi stimati sono completi; altrimenti non dà una cifra, come prima.
- Se la lettura dei fornitori fallisce, la card resta senza comando fino al ricaricamento (REV-4, accettato).
- Le categorie predefinite, se mancano, le crea già la pagina Fornitori.
- Nessuna migrazione, nessuna dipendenza, nessuna voce esistente cambia.

**Revisione.** `reviews/code-21.md`: tre giri, REV-1..REV-8 chiusi, approvata.

Seguito 17 pubblicato con la PR 76 il 2026-12-30 (squash e962bbe3), con il sì dello sviluppatore. Conteggi dei dati della coppia uguali prima e dopo, nessun errore a runtime.

## Seguito 18 — Il foglio del fornitore aperto dalla location (2026-12-30)

**Richiesta dello sviluppatore.** Sul testo "Vuoto se non è ancora concordato: resta previsto, …, e segue la stima": chiede se vuol dire che la cifra cambia anche in Soldi. Alla proposta di una frase più chiara: "si". Poi, aggiungendo la location come fornitore: "devo avere la possibilità di aggiungere piu acconti", "il nome non deve essere modificabile perchè ho fatto aggiungi fornitore dalla location e quindi è ovvio che è quello", "mi chiede di nuovo il sito, ma potrebbe copiarselo dal campo link della llocation".

**Fatto.**

- **Più acconti** nel foglio, anche in "Aggiungi il prezzo": ognuno con importo, data e "Già pagato". Il saldo è il prezzo meno la loro somma. Fino a 10 per salvataggio; gli altri si aggiungono dalla voce.
- **Nome fisso** quando il foglio parte dalla location scelta, o dalla sua voce in Soldi ancora senza fornitore: sta sotto il titolo e non c'è il campo. Per un costo resta modificabile, perché il costo ha il nome della cosa e non di chi la vende. Dopo il salvataggio "Modifica il fornitore" resta com'era.
- **Sito** già scritto con il link della location, visibile e modificabile, con "È il link della location."
- **Frase** sul prezzo vuoto riscritta e portata a tutta larghezza sotto prezzo e categoria.
- Migrazione `20270109100000_supplier_deposits`: solo il controllo di `save_supplier` sui tipi di pagamento. Nessun dato, tabella o permesso cambia. Nessuna dipendenza.

**Revisione.** `reviews/code-22.md`: due giri, REV-1..REV-3 chiusi, approvata. Dopo l'approvazione, corretta anche la nota facoltativa: il nome scritto a mano resta visibile se la voce della location perde il fornitore a foglio aperto.
