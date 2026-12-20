# FEAT-2026-017 — Controllo visivo F3 (design-1)

Verdetto: **APPROVATO**, nessun difetto di R-17. 0 bloccanti, 0 gravi, 2 note minori.

Come: `next dev` su 3302 (fermato a fine prova), Supabase locale, utente demo del seed (dati finti), Villa Demo con 6 persone a tutto e 4 solo al party (segnati nel DB locale, poi rimessi come prima). Viewport 1024 px e 320 px, tema giardino chiaro e scuro (`data-mode=dark` sull'html, solo ispezione). Il costo "Confettata € 5 / bambini € 3" e "Fuochi € 5, solo se lo vuoi" sono rimasti salvati su Villa Demo: `npm run db:reset` li toglie.

## Controlli del design.md

| # | Controllo | Esito |
|---|---|---|
| 1 | Interruttore spento su costo nuovo e dopo ritorno al tipo; riga a sé sotto aiuto e sopra "Contalo nel totale"; aiuto "Stesso importo…"; tastiera (Tab dopo Importo bambini, Spazio); anello di focus visibile; riga 44 px (interruttore 48x28 come "Contalo"), etichetta cliccabile; nome per riga "Conta anche chi viene solo al party: Confettata / Fuochi" | OK |
| 2 | Riga di calcolo: "Confettata · 6 persone a tutto + 4 solo al party: 4 adulti × € 5 + 1 bambino × € 3 + 3 adulti party × € 5 + 1 bambino party × € 3 = € 41" (totale € 401 corretto); importo bambini vuoto: "… 1 bambino party × € 5" (Fuochi, € 45); extra: "Fuochi · solo se lo vuoi · …" e "Con gli extra a scelta: € 446" | OK |
| 3 | Cambio tipo (A persona -> Una volta sola): l'interruttore sparisce; tornando ad A persona è spento | OK |
| 4 | Aiuto del tipo con la frase dell'interruttore; frase del gruppo "Prezzo party a persona"; suggerimento "Manca il prezzo party. Se è già tutto nei costi, scrivi 0." sotto party Adulti, collegato con `aria-describedby`, sparisce appena scrivi 0 e torna svuotando il campo | OK |
| 5 | Scelte: card € 401 "per 6 persone + 4 solo al party", salvataggio con toast "Modifiche salvate."; valori persistiti alla riapertura. Confronta 2: "Confettata € 5 a persona (bambini € 3, anche solo al party)" e "Fuochi € 5 a persona (anche solo al party) (solo se lo vuoi)", nessuna riga sì/no a parte. "Costi a confronto" mostra i totali giusti | OK |
| 6 | Schema vecchio e sola lettura | NON controllati: servono una versione dello schema precedente e un secondo utente senza `decisions/write`; coperti dagli e2e/unit, non da questa prova |
| 7 | 320 px: nessuno scorrimento orizzontale nel foglio (scrollWidth 320 = larghezza), etichetta, aiuto e righe di calcolo vanno a capo; tema scuro leggibile, interruttore e testi con buon contrasto. axe e 12 temi: non eseguiti qui (F4/e2e) | OK |

Dialogo di conflitto e "Porta nel Budget" / "La stima della location è cambiata": non raggiunti in questa prova (servono due utenti e un budget collegato).

## Note

- **DES-40 (info, preesistente QA-7)**: a 320 px "Confronta 2" fa scorrere la pagina di 20 px (340 contro 320). Causa: il bottone "Chiudi il confronto" nell'intestazione sporge (destra 340) e la barra di navigazione in basso lo segue. `CompareOptions.tsx` non è toccato da questo ramo (`git diff main...HEAD` vuoto), quindi esiste identico su main. Nessuna azione per R-17.
- **DES-41 (minore, estetica, facoltativa)**: a 320 px, con etichetta su due righe più aiuto su due righe, l'interruttore resta centrato in verticale sul blocco, un po' sotto la prima riga del testo. Leggibile e a 44 px; se si vuole, `items-start` allinea l'interruttore alla prima riga (vale anche per "Contalo nel totale", quindi sarebbe un ritocco generale, non di R-17). Proposta: lasciare com'è.

Il campo "Contalo nel totale" non ha `aria-label` proprio (nome dalla sua etichetta, come prima di R-17): non è una regressione.
