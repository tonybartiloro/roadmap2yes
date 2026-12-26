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
- Seguito 6 (ramo `feature/liquid-glass`), chiesto dallo sviluppatore ("puoi rivedere l'intera app sia desktop che mobile in stile liquid glass?"). Prima una prova con immagini in due intensità; scelta la versione "Piena". Tre pubblicazioni separate, ognuna con il suo sì: app, poi inviti e save the date, poi email. Per inviti ed email la regola è "senza snaturarli": cambia il materiale, non il disegno.
- Uscita 1, app: luci del tema dietro la pagina, riquadri in vetro senza sfocatura (dietro è già morbido, e sul telefono costa), sfocatura vera solo su menu, barre e fogli. Grigi, bordi e oro dei temi scuriti dell'1-11% per restare leggibili dove la luce è più forte; il rosso papavero di Velluto e gli altri colori principali non cambiano. File di confronto delle email aggiornati: cambiano solo quei valori (sostituzione valore per valore, poi prove verdi).
- Difetti trovati e corretti in costruzione: lo sfondo sporgeva ai lati e il telefono scorreva in orizzontale; in scuro le parole di "Presenza" sulla linguetta chiara stavano a 3:1; il ripiego per chi riduce la trasparenza perdeva contro i colori dei temi.
