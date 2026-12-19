# FEAT-2026-016 — Revisione F2 del designer (design.md finale vs plan.md)

Esito: `design.md` completo; il piano copre stati e testi, con i buchi sotto. 0 bloccanti, 5 should, 2 note. Numerazione dopo DES-1..18 di F1.

## Should

**DES-20 — L'esito in cima alla sezione non si vede a metà elenco.** Evidenza: plan T4 e AC14 mettono l'esito in "una riga di stato della sezione" in cima; con 200 voci chi tocca la voce 50 vede cambiare la voce ma non il "Troppi tentativi" o il conflitto (e senza JS il 303 atterra sulla voce, lontano dalla riga). Proposta (già in design.md §1): riga di stato `sticky top-0` quando non vuota, `scroll-mt-28` sulle voci, un contenitore `status` e uno `alert` sempre montati. Piano: aggiungere a T4 (`GiftSection`) e al test dei componenti.

**DES-21 — Sezione che sparisce quando serve il messaggio.** Evidenza: `list_off` e `gone` (ultima voce) rendono `gifts = null`/vuota, e AC2 dice "senza voci la sezione non c'è": il messaggio "La lista non è più visibile" non avrebbe dove stare; il focus "sulla voce" (plan T4) non esiste per `gone`. Proposta: con JS la sezione resta montata con titolo + messaggio fino al ricaricamento; focus sull'`<h2 tabIndex=-1>` per `gone`/`list_off`/`blocked`/`retry`. Piano: precisarlo in T4 e nello unit test; nessun cambio al brief.

**DES-22 — Senza JS, `taken` atterra dentro un `<details>` chiuso.** Evidenza: dopo il 303 la voce è ora "Già preso" e il server la mette in "Già presi (N)" chiuso (ordine ricalcolato al caricamento): l'ancora `#voce-…` non mostra nulla, Safari non apre i `details` da frammento. Proposta: il server rende `open` se `esito=preso-da-altri` (o la voce bersaglio) sta nei presi; in alternativa ancora a `#lista-nozze`. Piano T4: aggiungerlo.

**DES-23 — Mappa degli esiti non elencata nel piano.** Evidenza: plan §3 dice "lista chiusa di codici" ma non quali; mancano i testi di `already_free` (= `cancelled`), `already_joined`, `left`/`already_left`, `retry`/`invalid` ("Non sono riuscito a salvare: riprova tra un momento.") e il conteggio nelle frasi ("Hai scelto N regali su 5", singolare "1 regalo"). Proposta: usare la tabella di design.md §1 come fonte per `public/gifts.ts` (codici italiani brevi, ogni valore sconosciuto ignorato); `blocked` e `retry` fanno redirect anch'essi (ancora `#lista-nozze`/voce). Piano T2: richiamare la tabella e testare ogni riga.

**DES-24 — Lato coppia: casi non coperti.** Evidenza: (a) interruttore con N = 0 voci: la conferma deve dirlo; N viene dal client (voci non eliminate); (b) eliminare una Quota con partecipanti: AC10 cita solo il Regalo, serve il conteggio ("{N} invitati partecipano: sparirà dalle loro pagine"), quindi `DeleteItemDialog` riceve le scelte; (c) i ripristini falliti hanno tre testi distinti (`item_taken`, `item_deleted`, `target_gone`) ma plan T3 elenca solo `item_taken`; (d) errore dell'interruttore: il valore torna com'era con toast. Proposta: testi in design.md §2; piano T3/T5/T6: aggiungere `item_deleted`, `target_gone` a `mapGiftsError` e passare le scelte a `DeleteItemDialog`.

## Note

**DES-25 — `aria-disabled` al limite, senza JS.** Non idratato il bottone invia comunque: il server risponde `limit` con lo stesso motivo (design.md lo prevede), nessuna perdita. Basta un test del caso nel piano (unit `chooseGift`: `limit` → `?esito=limite`).

**DES-26 — Riga "salva prima le risposte".** Il design la mette in `<noscript>` (solo senza JS, solo se il modulo è modificabile) invece di "sempre": è compatibile con AC3 e D9 e toglie rumore con JS. Piano: nel test "riga di avviso senza JS" verificare il `noscript`, non una condizione runtime.

## Risposte F2
- DES-20 accettata: status e alert sempre montati, `sticky top-0` se non vuoti, `scroll-mt-28` (Soluzione §3, T4, unit).
- DES-21 accettata: sezione montata col solo messaggio dopo `list_off`/`gone` con JS, e resa dal server da `esito=spenta|sparita` senza JS; focus sull'`<h2>` per `sparita`/`spenta`/`troppi`/`riprova`.
- DES-22 accettata con una precisazione: il frammento `#voce-…` non arriva al server, quindi `<details open>` si rende sempre con `esito=preso-da-altri` (non "se la voce ci sta").
- DES-23 accettata: la tabella di `design.md` §1 è la fonte unica di codici, testi e ancore; ogni riga ha un test; anche `troppi`, `limite`, `riprova` fanno 303.
- DES-24 accettata: conferma con N = 0, errore dell'interruttore che riporta il valore, `DeleteItemDialog` riceve le scelte (Quota col numero), `item_deleted` e `target_gone` in `mapGiftsError` (T3, T5, T6).
- DES-25 accettata: unit `chooseGift` `limit` → `?esito=limite`.
- DES-26 accettata: riga in `<noscript>` solo con modulo modificabile; il test verifica il `noscript`.
