# FEAT-2026-029 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0-F2, 2026-12-24
- Request: nuova grafica dell'app, telefono e computer, in tre uscite; questa è la prima. Direzione approvata il 2026-12-23 ("Sì partiamo"); punti A-D il 2026-12-24 ("Vai avanti anche sul resto confermo tutto"). "io ti avevo chiesto entrambe": il computer conta quanto il telefono.
- Size L: ogni pagina cambia aspetto. Nessuna migrazione, dipendenza o costo.
- Gate A e B registrati su quelle parole; i punti del piano visibili alla coppia (anello "Soldi", "Opzioni" dentro Altro, icona e logo, pagina degli invitati) sono stati detti nello stesso giorno. La produzione avrà il suo sì.
- Passo 1 in una copia di lavoro separata, da main; T4 aspetta il merge di FEAT-2026-028.

## F3-F4, 2026-12-24
- Costruita per compiti T1-T5 (temi, menu e componenti, Home, altre pagine, parole), poi unita al save the date già online.
- Revisione del codice in due parti: `code-1` (temi, menu, Home) e `code-2` (altre pagine), 3 rilievi bloccanti e tutti gli altri chiusi in tre giri. Il più serio: senza location scelta la Home diceva "liberi" i soldi della location.
- Prove: `qa-1`; controllo visivo: `design-1`. Correzioni venute da lì: il compito successivo appare 0,25 s dopo "Fatto" (era 1,25 s, di più con letture lente), anello delle risposte pieno per errore, rose tagliate, ritardi detti anche a parole.
- Due prove della CI notturna di `main`, instabili senza scheda grafica, rese stabili qui (`inviti.public` "Salta, Escape and Back", `inviti.couple` AC19).
- Guida e documenti aggiornati; ADR 0014.
- Prova completa: 896 verdi, 3 rossi. Uno era vero: a 320 px il messaggio con "Annulla" copriva "Togli il filtro", ultimo della pagina; ora, finché c'è il messaggio, la pagina scorre oltre (`--toast-space`). "500 invitati sotto 1 s": con il computer carico (carico 22-26) `main` 1,8-2,5 s e questo ramo 2,3-2,5 s in prove alternate; decide la CI. La riga del logo a 320 px è verde da sola.
- Dopo la correzione: telefono intero (472 verdi, 12 rossi), inviti senza scheda grafica (117 e 5), pagine principali da computer (85 e 3), con il computer molto carico. Rifatti uno alla volta: tutti verdi, tranne "500 invitati sotto 1 s". Due prove leggevano i dati prima della fine del salvataggio: ora aspettano (`nuova-grafica` "Fatto", `percorso` AC31). A parità di carico `invitati.mobile` AC7 e `inviti.couple` AC19 falliscono anche su `main` (6 su 8, contro 4 su 8 qui).
- Primo giro della CI sulla PR 45: due rossi veri a 320 px, invisibili in locale perché i caratteri di Linux sono un po' più larghi. La barra della selezione copriva l'ultima persona: lo spazio sotto la lista ora è l'altezza reale della barra (`SelectionBar`), con prova a barra più alta. Il riquadro "Tavoli" è più alto dello spazio libero sopra il menu e non può starci tutto: corretta la prova, che contava lo schermo intero. "500 invitati": 0,34 s in CI.
- Terzo giro della CI: prove nel browser tutte verdi; rossa una prova unitaria della Home, corsa vera in `TodoCard`: un salvataggio fallito appena dopo il cambio di attività perdeva il fuoco. Ora il cambio si registra prima del disegno (`useLayoutEffect`). Ripetuta 3 x 60 volte: rossa ogni giro prima, mai dopo.
- Quarto giro della CI: tutto verde tranne `inviti.public` "a mixed family", tempo scaduto a 90 s all'ultimo passo. Durata da 34 a 96 s secondo la macchina, 78 s anche su `main`: `test.slow()`, stessi controlli. Le altre prove degli inviti senza tempo in più stanno sotto la metà del loro limite.

## F5, 2026-12-24
- Quinto giro della CI tutto verde; Gate C con il sì della coppia, unita la PR 45, online e controllata in sola lettura.
- Correzioni dopo l'uscita (`fix/riquadri-presenze`): riquadri delle presenze su una riga, titoli e pulsanti dei Regali alla stessa altezza, "Invia" e "⋯" dei gruppi in fila, pulsanti alti 44 px come campi e icone (erano 46), "Non indicato" su una riga. La revisione ha trovato il numero a tre cifre fuori dal riquadro a 320 px con testo ingrandito e il riquadro scelto invisibile in alto contrasto: chiusi.
