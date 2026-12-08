# F1 designer — FEAT-2026-009 Lista nozze

Letto: brief.md, AppNav.tsx (barra: `flex-1` per voce, `text-xs tracking-tight`, `px-0.5`, `min-h-14`).

## DES-1 (should) — 7 voci a 320 px: stima, non misura
- Oggi 320/6 = 53 px a voce (49 px di testo dopo il padding); con 7 sono 45,7 px (41,7 di testo). "Percorso" (8 lettere, 12 px) è ~46-48 px: già al limite oggi, a 7 voci va a capo o sfora. "Regali" (6 lettere, ~36 px) entra: il problema è "Percorso", non la nuova voce. L'altezza resta 56 px (>= 44) ma la larghezza utile del bersaglio scende a ~46 px (>= 44, ok senza margine).
- Proposta: tenere "Regali" come 7ª voce (D8 confermata) e in F3 misurare a 320 e 360 px; soglia di accettazione: nessuna etichetta spezzata o con ellissi, bersaglio >= 44 x 44. Se "Percorso" sfora: sotto 360 px passare il testo a `text-[11px]` e `px-0` (mai sotto 11 px), senza cambiare le etichette. Fallback se ancora non entra: scheda "Regali" dentro Invitati (selettore a due schede), non una voce in Opzioni (introvabile). Decisione al Gate A, con misura in F2 (la faccio io a UI avviata).

## DES-2 (should) — Modello mentale: tre cose diverse in una pagina
Voce (desiderio), ricevuto (evento) e stato "Ricevuto" derivato rischiano di confondere: "Ricevuto" compare sia come stato della voce sia come elenco.
- Proposta: due schede nella pagina, "Lista" e "Ricevuti" (stesso schema dei selettori già usati), il riepilogo sopra entrambe; il filtro "Da ringraziare (N)" vive in "Ricevuti". Nella voce lo stato è un'etichetta con icona, e "Ricevuto" porta un link "Vedi il regalo ricevuto". Una voce Quota mostra i contributi in un pannello apribile (disclosure), non una terza scheda.
- Il riepilogo AC9 cliccabile solo su "Da ringraziare" attiva scheda + filtro: annunciarlo (live region) e spostare il focus sul titolo della scheda.

## DES-3 (should) — Un solo modulo "Segna ricevuto" con tanti rami
AC6 ha 6 campi con regole condizionali (Quota richiede importo, Fuori lista richiede "Cosa"). Su 320 px un modulo lungo.
- Proposta: sheet/dialogo come in Invitati; campi in ordine "Per quale voce" (select con "Fuori lista" in cima, nessuna preselezione tranne se aperto da una voce), "Da chi", "Cosa" visibile solo se Fuori lista, importo con etichetta che dice se è obbligatorio ("Importo (obbligatorio per una quota)"), data, note. Rimuovere dalla select i Regali già ricevuti (BR3) e dire perché in un testo d'aiuto se la lista è vuota. Errore per campo, focus sul primo errore.

## DES-4 (should) — Ringraziamenti: flusso e stati
- "Segna ringraziato" chiede una data (AC8): per il caso comune (oggi) un solo tocco, data modificabile dopo ("Cambia data"); evita un dialogo per ogni riga. Annulla >= 8 s come le altre eliminazioni.
- Stato in testo e icona ("Da ringraziare" / "Ringraziato il 3 dic"), mai solo colore. Con filtro attivo e 0 risultati: "Hai ringraziato tutti" (stato di successo, con "Mostra tutti"). Dopo "Segna ringraziato" nel filtro la riga sparisce: spostare il focus alla riga successiva o al titolo, non perderlo.

## DES-5 (should) — Stati vuoti e parziali
- Vuoto totale (AC2) ok. Mancano: lista con voci ma zero ricevuti ("Quando arriva un regalo, segnalo qui"), ricevuti ma lista vuota (la sola busta: riepilogo senza "Lista: 0 voci · € 0", mostrare "Lista: nessuna voce"), tutte le voci senza prezzo ("Lista: 4 voci · prezzi non indicati"), filtro senza risultati, limite 200/1.000 raggiunto (pulsante disabilitato con motivo, non nascosto), sola lettura (nessun comando, testo "Puoi solo guardare"? come Invitati: seguire il testo esistente), schema vecchio (messaggio, non errore).
- Quota senza obiettivo e con 0 raccolto: "Nessun contributo ancora", senza barra.

## DES-6 (note) — Barra Quota e importi
Barra con `role="progressbar"` solo se c'è obiettivo, `aria-valuenow` = percentuale, testo "40%" accanto; oltre il 100% barra piena e testo "Obiettivo raggiunto"; importi mai troncati, a capo su 320 px (`tabular-nums`, `break-words`).

## DES-7 (note) — Desktop non rimandato
Da 1024 px: lista a sinistra e ricevuti a destra in due colonne affiancate (niente schede), riepilogo a 4 riquadri in riga; tra 768 e 1024 schede come su mobile. Tabelle sostituite da elenchi di schede sotto 768 px, come Invitati.

## DES-8 (note) — Conflitti e errori
Riusare il dialogo di conflitto di Invitati con i valori leggibili ("Promesso da Anna", "€ 95,50"); voce eliminata mentre si registra un ricevuto collegato: il modulo resta aperto, messaggio "Questa voce non c'è più" e la select torna a "Fuori lista" solo su scelta esplicita. Eliminazione di una voce con ricevuti: conferma con focus sul pulsante sicuro ("Annulla").

## Domande per lo sviluppatore (question-for-developer)
1. Q1 — Pagina in due schede "Lista" / "Ricevuti" su mobile e due colonne da 1024 px (DES-2, DES-7): confermi? Proposta: sì.
2. Q2 — Se a 320 px "Percorso" sfora, ok a 11 px solo sotto 360 px (DES-1)? Proposta: sì; fallback scheda in Invitati.
3. Q3 — "Segna ringraziato" con un tocco = oggi, data cambiabile dopo (DES-4)? Proposta: sì.

## Risposte del product-owner (2026-12-05)
- DES-1 accettata: AC1 con la soglia (nessuna etichetta spezzata, bersagli ≥ 44 × 44, 11 px solo sotto 360 px); Q2 → D8.
- DES-2 accettata: AC2 (schede "Lista"/"Ricevuti", riepilogo sopra), AC4 ("Vedi il regalo ricevuto"), AC5 (pannello dei contributi), AC9 (annuncio e focus); Q1 → D9.
- DES-3 accettata: AC6 (ordine dei campi, "Cosa" solo se Fuori lista, etichetta dell'importo, nessuna preselezione), AC3 (focus sul primo errore); dettagli in design.md.
- DES-4 accettata: AC8 (un tocco = oggi, "Cambia data", focus alla riga successiva), AC7 ("Hai ringraziato tutti"); Q3 → D5.
- DES-5 accettata: AC2 stati vuoti e parziali, AC3/AC6 comandi disattivati con il motivo al limite, AC5 quota senza contributi, AC9 "prezzi non indicati"; sola lettura col testo di Invitati.
- DES-6 accettata: AC5 e NFR (progressbar solo con obiettivo).
- DES-7 accettata: AC2 (due colonne da 1024 px); il resto in design.md.
- DES-8 accettata: AC11 (valori leggibili, "Questa voce non c'è più" a modulo aperto), AC10 (focus su "Annulla" nella conferma).
