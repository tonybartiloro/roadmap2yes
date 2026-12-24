# FEAT-2026-028 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0-F1 intake e requisiti, 2026-12-24
- Request: "Save the date animato", secondo punto dell'ordine approvato il 2026-12-23. Il 2026-12-24 lo sviluppatore ha chiesto se si usa davvero e ha detto: "Se si fa procedi a costruirlo, ma non deve essere un passaggio obbligatorio nell'app"; poi "Vai avanti anche sul resto confermo tutto".
- Size S: un foglio nuovo sul motore degli inviti, una tabella in più. Team: architect, developer, reviewer, qa-engineer, designer per il controllo a vista.
- Gate A sulle parole qui sopra: le sette risposte proposte sono decisioni, più D1 (facoltativo, AC12 e AC13).

## F2 piano, 2026-12-24
- Piano dell'architect: "Save the date" al posto dei nomi, scene degli inviti intatte; una tabella nuova, additiva; un foglio che riusa i pezzi di "Manda l'invito".
- Gate B registrato sulle parole dello sviluppatore, dette prima del piano: "procedi a costruirlo", "Vai avanti anche sul resto confermo tutto". La tabella nuova e le decisioni P1-P3 gli vengono riportate prima del sì alla produzione, che resta suo.
- P1 e P2 accettate; P3 cambiata: la bozza dei testi non si perde.

## F3-F4 costruzione e guida, 2026-12-24
- Costruito in quattro parti: regole e pezzi condivisi, tabella con permessi, tappa del Percorso, foglio con archivio. Le miniature degli stili mostrano la cartolina del save the date (537ce06).
- Revisione (`reviews/code-1.md`): REV-1..8 corretti in 5271099 e 89462c9. "Annulla" non fa perdere i testi scritti a mano; un invio non registrato resta detto sul telefono, senza dati degli invitati, finché non si riprova.
- Sospetto sul link WhatsApp dell'invito già online, sostituito durante il proprio tocco: provato lo stesso schema in Chromium, Chrome e WebKit, la pagina si apre e l'invio conta. Nessun difetto; Firefox non provato.
- QA (`reviews/qa-1.md`): nessun difetto grave; QA-1 e QA-2 corretti in ab4bd99. Il test instabile di `share.test.ts` dipendeva da un timer di jsdom, non dall'app.
- Guida e pagine tecniche: 0b11e56, 32d5215.
- Non provato: telefono vero e chat vere (BR7).

## F3 prova completa, 2026-12-24
- Suite e2e intera in locale, tre parti insieme: 863 passati, 2 falliti, poi verdi. (1) "500 guests" sotto 1 s: superato solo col computer carico; a macchina libera circa 730 ms contro i 690 di main. (2) "a text that needs the hour": il foglio dell'email si apriva prima della rilettura della pagina; corsa del test, con lo stesso codice di main (dove non è uscita in 30 prove); il database rifiuta comunque il doppio invio. Ora il test aspetta "Condiviso il", 96 su 96 sotto carico.
- Inviti e save the date con disegno software (`--use-angle=swiftshader --disable-gpu`): 122 su 122.

## F5 rilascio, 2026-12-24
- PR #44. Primo giro della CI: rosso solo il job del database, perché la matrice dei permessi delle prove via API (`tests/acceptance/support/matrix.ts`) non conosceva la tabella e le due funzioni nuove. Dichiarate, con una riga vera nel seme e le prove che la chiave del server non le raggiunge: 742 su 742 in locale. I permessi nella migrazione erano già giusti.
- Secondo giro della CI verde. Gate C: sì esplicito dello sviluppatore. Unita e online (vedi `plan.md`, Outcome).
