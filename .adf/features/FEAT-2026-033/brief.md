# FEAT-2026-033 — Prova del save the date e piccoli difetti

Roadmap: R-25 · Taglia: S · Requisiti dallo sviluppatore in chat il 2026-12-25.

## Obiettivo
La coppia manda la cartolina a sé stessa prima di mandarla agli altri. Nella stessa uscita si correggono i difetti trovati durante la nuova grafica.

## Criteri di accettazione
Prova del save the date:
- **AC1** Nel foglio, sotto l'anteprima, chi può mandare trova "Manda una prova". Si può usare quando la cartolina si può mandare (sposi, data, testi validi).
- **AC2** Tre canali: Video in chat (condivisione del telefono, o scaricamento sul computer), WhatsApp, Copia. Cartolina e messaggio sono quelli sullo schermo, testi non salvati compresi.
- **AC3** Una prova non scrive niente: nessuna riga in "Save the date mandati", nessun "L'ho mandato", tappa e bozze come prima.
- **AC4** Il video fatto per la prova è lo stesso dell'invio vero: non si rifà. Se il browser non lo sa fare, restano WhatsApp e Copia, e il foglio lo dice.
- **AC5** Esito detto a parole e annunciato; focus al titolo in apertura e al pulsante in chiusura; niente scorrimento laterale a 320 px.

Difetti:
- **AC6** Percorso: sulla riga scelta il cerchio di "Entrambi" si distingue dallo sfondo, come già quello di una persona.
- **AC7** Percorso: dei "Suggerimenti da rivedere" se ne vedono due; "Mostra gli altri N" apre il resto e "Mostra meno" lo richiude.
- **AC8** Sala: "Posiziona tutti" lascia spazio fra i tavoli (fino a 4 caselle, le stesse per tutti) e, a sala vuota, li centra. Se con lo spazio non entrano tutti, si stringe: la capienza resta quella di prima. "Posiziona" di un tavolo solo non cambia.
- **AC9** Invitati: cambiando scheda l'indirizzo non resta su `?vista=inviti`; dalla Sala si passa a Inviti con un tocco.
- **AC10** Opzioni sul computer: tastiera e lettore di schermo incontrano la Guida dove è disegnata; sul telefono l'ordine resta com'è.
- **AC11** Guida: nessuna frase superata su confronto, tavoli e inviti.

## Fuori
Email del save the date (si manda solo in chat); Telegram come pulsante a parte (vuole un link, che la cartolina non ha: ci si arriva dalla condivisione); copia di sicurezza e avvisi sul budget (rifiutati).
