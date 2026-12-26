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
