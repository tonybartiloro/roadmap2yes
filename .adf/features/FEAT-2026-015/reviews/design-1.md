# FEAT-2026-015 — Controllo visivo (F3, designer)

Contro `design.md` v2. Browser integrato, dev server su 3302, utente finto locale creato con `npm run bootstrap` (email di prova) e onboarding. Viewport 320x700 e desktop (1024); Giardino scuro e chiaro (Mediterraneo non applicato: la scelta nella pagina Aspetto non ha cambiato `data-theme`, non verificato). Dati finti: costo «Foto Bianchi» con 3 operatori (poi 99 e di nuovo 3), location «Villa Aurora» e «Casale Sole», costo «Pasto staff».

Verdetto: **passa con riserve** (1 bloccante, 4 should, 3 info). Nessuna regressione su totali; i conti tornano (120 x 90 + 3 x 35 = 10.905; con 60 di costo fisso 10.965).

## Round 2 (fix c500013, bf692b9, 0a47111)
Ricontrollo a 320 px e desktop, chiaro e scuro. **Tutti chiusi**, nessun finding riaperto.
- V1 chiuso: "Operatore eliminato: DJ. [Annulla]" in linea nella sezione, cliccabile; il DJ torna. Anche a 320 px scuro.
- V2 chiuso: Scelte mostra "Foto Bianchi: Fotografo, Aiuto fotografo, DJ e altri 6" (card compatta, 444 px a 320 px, nessuno scorrimento orizzontale).
- V3 chiuso: il riepilogo sta sotto la riga "per 120 persone · 9 operatori" dentro "Costi a confronto". Con UNA sola location con prezzo "Costi a confronto" è chiuso (si apre da 2), ma "per 120 persone · 9 operatori" resta visibile senza aprire nulla nella scheda della location; **elenco per fornitore e link stanno solo dentro il box chiuso**: accettato (info).
- V4 chiuso: bottoni disattivati durante il salvataggio, doppio clic e Invio ripetuto a 50-60 ms danno un solo operatore. Residuo info: tre attivazioni nello stesso istante (script) hanno creato 3 duplicati; non raggiungibile da una persona, si può chiudere con un guard su ref.
- V5 chiuso: "Nessun operatore." sparisce quando si apre il campo Ruolo.
- V6 chiuso: posizione di "Altri costi" identica (471,5 px) con prezzo vuoto, scritto e vuoto di nuovo a 320 px.
- V7 chiuso solo da codice (`model.ts:900`, "Gratis" con 0): non c'era una seconda opzione per Confronta 2, non visto a schermo.
Pulizia: costo, opzioni e dati finti eliminati dall'interfaccia (gli operatori restano come righe eliminate); utente finto locale e relativo matrimonio restano; server fermato, viewport ripristinato.

## Findings (round 1)
| # | Gravità | Owner | Cosa | Proposta |
|---|---|---|---|---|
| DES-V1 | **bloccante** | T5 | Nel foglio del fornitore il toast "Operatore eliminato." con "Annulla" **non è cliccabile**: il toast sta sotto il dialogo modale (`body` con `pointer-events: none`, toast `none`). Click reale su "Annulla": nessun effetto, l'operatore non torna (AC2: "elimina con Annulla"). Il toast copre anche "Annulla" e "Elimina" del foglio per qualche secondo. | Rendere il toast cliccabile sopra il dialogo (`pointer-events: auto` sul toaster o toaster nel portale del dialogo) oppure offrire un "Annulla" in linea nella sezione ("Operatore eliminato. [Annulla]"); non coprire i bottoni del foglio. |
| DES-V2 | should | T8 | Riepilogo "Operatori" in Scelte: con 99 operatori elenca tutti i ruoli per fornitore (card alta 1.326 px a 320 px, due schermate). La riga del costo invece tronca ("Porta 99 operatori: Fotografo, Fotografo, DJ e altri 96"). | Stessa regola: primi 3 ruoli per fornitore e "e altri N" (design punto 2). |
| DES-V3 | should | T8 | Il riepilogo è una card separata sopra "Costi a confronto" ("3 operatori contati nei totali"), non "accanto a Per quante persone?"; la riga "· 3 operatori" è però presente nelle schede e nel confronto. Funziona, ma lo scostamento dal design va confermato. | Accettare e aggiornare `design.md`, oppure spostare. Proposta: accettare. |
| DES-V4 | should | T5 | Mentre un operatore si aggiunge ("Un attimo…") "Modifica" ed "Elimina" delle altre righe restano attivi, e il secondo Invio durante il salvataggio ha prodotto un operatore duplicato ("Fotografo" due volte) nella mia prova. | Disattivare i bottoni della sezione e ignorare Invio con `pending`. |
| DES-V5 | should | T5 | Con l'elenco vuoto e il campo "Ruolo" aperto resta scritto "Nessun operatore." sopra al campo. | Nasconderlo mentre il campo è aperto. |
| DES-V6 | info | T8 | Hint di "Prezzo operatori": lascia uno spazio vuoto riservato sotto il campo e, a capo (320 px), l'hint è di due righe contro lo spazio di una: salto di layout (già in correzione). L'aiuto sta sopra l'etichetta del campo, come per il party. | Nota per il fix. |
| DES-V7 | info | T8 | "Confronta 2": "Prezzo operatori" con € 0 si legge "€ 0", mentre neonati dice "Gratis". | "Gratis" anche qui, come la riga del dettaglio. |
| DES-V8 | info | T5 | Dopo la creazione il foglio si chiude con "Costo salvato" (scostamento accettato). Il campo "Ruolo" usa un datalist nativo: i suggerimenti non erano visibili nello screenshot. | Nulla. |

## Checklist
- [x] Creazione: sezione presente, nota "Si salvano insieme al costo.", righe in bozza, errore "Scrivi il ruolo.", bozza conservata dopo errore di categoria, salvate col primo "Salva" (DES-V8)
- [x] Modifica: vuoto, aggiungi (Invio), modifica, elimina; **Annulla del toast no (DES-V1)**; errori di ruolo; nomi accessibili "Modifica Fotografo"
- [x] Limite 99 con motivo "Hai già 99 operatori: il massimo è 99. Elimina un operatore per aggiungerne altri." a 320 px
- [x] Riga "Porta 3 operatori: Fotografo, Fotografo, DJ" ("e altri 96" con 99); "· non contati" con "Solo se lo vuoi"; costo eliminato: totale senza operatori
- [x] Scelte: "3 operatori contati nei totali" con elenco e link "Modifica nei Costi stimati"; scompare con 0 contati (DES-V2, V3). Senza `budget/read`: **non verificato** (un solo utente con tutti i permessi)
- [x] Location: "Prezzo operatori, a persona", aiuto, hint con operatori > 0, avviso "Hai 3 operatori…" con costo "A quantità"; non viste le varianti party/entrambi/singolare (richiedono persone al party)
- [x] Riga "Operatori · 3 × € 35 = € 105"; "Incompleta: manca il prezzo operatori" e "…mancano il prezzo a persona e il prezzo operatori"; non vista la riga a € 0 nel dettaglio (solo in confronto) né 0 persone
- [x] Confronto ("Prezzo adulti € 80 · Prezzo operatori € 0"), Confronta 2 (DES-V7), Porta nel Budget con "· 3 operatori", "stima cambiata" (€ 10.860 contro € 10.965) cambiando "Solo se lo vuoi"; storico "Prezzo operatori" senza importi
- [x] 320 px: nessuno scorrimento orizzontale (`scrollWidth` 320), bersagli 44 px
- [ ] Non fatti: sola lettura e schema vecchio, Invitati/Presenze/Sala (non toccati), axe, tema Mediterraneo

## Risposte T5
- DES-V1: corretto. In un costo salvato l'eliminazione non usa più il toast: nella sezione compare "Operatore eliminato: {ruolo}." con il bottone "Annulla" (44 px, `role="status"`, annunciato). Sparisce dopo 8 secondi (più del toast, perché si raggiunge anche da tastiera) o alla prossima azione; un rifiuto mostra l'errore in `role="alert"`. In bozza (costo nuovo) nessun annullamento, come da design. Test: Annulla in linea, scadenza e azione successiva, rifiuto.
- DES-V4: corretto. Con un salvataggio in corso Modifica, Elimina, Aggiungi e "Annulla" sono disattivati e Invio non salva due volte (guardia su `busy` in aggiunta, modifica, eliminazione e ripristino). Test: due Invio, una sola chiamata.
- DES-V5: corretto. "Nessun operatore." sparisce mentre il campo "Ruolo" è aperto. Test.

## Risposte T8
- DES-V2: corretto. Il riepilogo mostra per fornitore i primi 3 ruoli e "e altri N" (`rolesShownText`, la stessa regola della riga del costo), e i primi 5 fornitori poi "e altri N fornitori". Test con 99 ruoli e 7 fornitori.
- DES-V3: spostato. Non è più una card: la lista per fornitore e il link "Modifica nei Costi stimati" stanno sotto la riga "per 92 persone · 5 operatori" dentro "Costi a confronto" (solo con `budget/read`; senza, resta il numero sulla riga). Nota: vive nel riquadro comprimibile di "Costi a confronto", che si apre da solo con almeno due location con costi; test sulla posizione.
- DES-V7: corretto. "Confronta 2" mostra "Gratis" per il prezzo operatori 0 (come "Prezzo neonati"), "—" se vuoto; "€ 0" non compare più.
