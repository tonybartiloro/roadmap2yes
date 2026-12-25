# FEAT-2026-032: Nuova grafica, terza uscita (UX/UI design)

Fonti: disegno approvato `.adf/state/nuova-grafica/design.md` (§2-5, 10, 11, 15, "Logo e nome") con `computer-2/3/4*.png` e `mock-computer.html`; FEAT-2026-031 (`design.md`, "Scostamenti", ADR 0016); pagine di oggi. Bozzetti nuovi (telefono e computer) con dati inventati, fuori dal repo. Nessuna modifica a dati, dipendenze, indirizzi, funzioni o permessi.

## 1. Decisioni

| # | Decisione |
|---|---|
| D1 | Percorso: **In ritardo** (tutte le scadute, una volta sola in cima, comprese le 3 che oggi stanno in Adesso) · **Adesso** (oggi-30 giorni, più quelle in evidenza senza data) · **un gruppo per mese** per i 31-90 giorni · **Più avanti** · **Fatti**. Soglie di oggi: cambia solo il raggruppamento a schermo, Home invariata. "Da recuperare" e la sua frase ripetuta spariscono |
| D2 | "Fatto" = la casella sulla riga (un tocco, toast con Annulla). Il resto della riga apre il compito: foglio sotto 1024, colonna a destra da 1024 (ADR 0016) |
| D3 | Sotto 1024 aperti In ritardo e Adesso (se vuoti, il primo gruppo pieno); gli altri chiusi con "Apri". Da 1024 il mese si sceglie anche dall'indice a sinistra (da 1280) |
| D4 | Data e location: due schede "La data" e "La location". Da 1024 `/scelte` e `/scelte/[key]` sono la stessa pagina a due parti; `/scelte` sceglie la prima decisione aperta (se nessuna, la location) |
| D5 | Su `/scelte/[key]` il titolo è breve ("La data", "La location") e la domanda sta sotto: "Qual è la data del matrimonio?" a 36 px va su due righe |
| D6 | Regali: un numero grande (Da ringraziare) e tre piccoli (Lista, Ricevuti, Denaro) al posto delle quattro schede |
| D7 | Opzioni: tre gruppi Voi (Profili, Il tuo accesso, Invito al partner), Matrimonio (Impostazioni nozze, Aspetto), Email (Promemoria, Testi, Servizio), poi Info. "Invito al partner" passa sotto Voi, come da disegno |
| D8 | Pagine di Opzioni e Guida da 1024: **indice a lato** (260 px, voce corrente evidenziata) e contenuto; sotto, pagina singola con Indietro |
| D9 | Guida: testo al massimo **35rem** (circa 68 caratteri veri). `68ch` in Figtree ne darebbe oltre 90 |
| D10 | Costi stimati: stesse funzioni, schede e titoli nuovi; da 1024 totale e persone a sinistra (360), costi a destra |
| D11 | Alla fine si toglie la regola provvisoria `.bg-card.border.rounded-lg` di `globals.css`: nessuna scheda scritta a mano deve dipenderne |

## 2. Componenti

| Riuso | Uso |
|---|---|
| `PageHeader` (Aiuto, "+" / "+ Aggiungi", Indietro) | tutte le pagine; logo 22 sopra il titolo sul telefono |
| `SideColumn`, `useWide` | dettaglio compito, indici laterali, colonne fisse; larghezze per pagina sotto |
| `Card` (senza bordo), `Tabs`, `Chip`, `EmptyState`, `Skeleton`, `NoticeRow`, `StackedBar` | al posto di bordi scritti a mano, vecchie linguette e `text-xl` |
| `Sheet`/`PanelContent` e tutti i moduli di oggi | invariati nei contenuti |

| Nuovo | Perché |
|---|---|
| `TimelineSpine` (linea, punto, intestazione del gruppo, Apri/Chiudi) | disegno §10; punto pieno = ritardo/adesso/fatti, vuoto = dopo |
| Corpo del compito estratto da `TaskSheet` | stesso contenuto in foglio e in colonna |
| `SideIndex` (`nav` con gruppi e voce corrente) | uno solo per Opzioni, Guida, mesi del Percorso |
| `OptionRow` (cerchio 40 con icona · titolo e riga · freccia) | elenco Opzioni e Guida |
| Scheda "La data / La location" | `DecisionList` rinnovata |

Titoli: di sezione `h2` 27/30 Cormorant; di gruppo `h3` 18/26 Figtree 600. Spariscono tutti i `text-xl font-semibold`.

## 3. Percorso

**Sotto 768, dall'alto:** logo, "Percorso" + Aiuto + "+"; avvisi di oggi nello stesso ordine (anteprima chiusa, **barra Anteprima** fissa, email spente, data riaperta, scadenze ricalcolate, suggerimenti); scheda riferimento (frase, pastiglia Riferimento verde se definitivo, oro se provvisorio, "scelto da", "Cos'è?", scelta scenario, "Decisione presa"); linguette Miei · Di {partner} · Tutti + **Filtri**; nota "N tappe dipendono dalla data"; la linea coi gruppi; "Eliminati di recente (n)".

**Riga compito:** casella 44 · titolo (va a capo, mai troncato) e sotto scadenza, categoria, "Da rivedere" · iniziali 32. Scaduto: "Dal 3 dicembre" in vino, con la parola. Anteprima: bordo tratteggiato e data vecchia barrata → nuova, come oggi. Adesso mostra 5 righe + "Mostra tutte (N)"; lo stesso per In ritardo.

**768-1023:** come telefono, con "+ Aggiungi"; il compito si apre nel pannello di oggi.

| Da 1024 | Disposizione |
|---|---|
| 1024-1279 | fascia riferimento + Filtri + linguette; linea \| dettaglio 350 |
| 1280-1679 | 230 (fatte su totale e indice dei mesi) \| linea \| 350 |
| da 1680 | 280 \| linea \| 440 |

Colonna di destra: scadenza, titolo `h2`, Chi, Categoria, Promemoria, Fatto il, consiglio, nota burocratica, "Vai a Invitati", save the date, Note, riquadro "Da rivedere"; **Fatto** (pieno, tutta la larghezza) · Modifica a sinistra, Elimina a destra. Modifica apre il foglio di oggi.

| Caso della colonna | Cosa mostra |
|---|---|
| nessuna scelta | il primo compito aperto della lista (senza spostare il focus) |
| `?compito=<id>` | quello, con il suo gruppo aperto |
| Fatto o Elimina | il successivo; l'Annulla del toast lo riporta e lo riseleziona |
| filtro che lo nasconde | il primo dei visibili; nessuno visibile: colonna assente |
| nessun compito | stato vuoto a tutta larghezza, senza colonne |
| anteprima | sola lettura, senza pulsanti |

## 4. Data e location

**`/scelte` sotto 1024:** logo, Indietro (ad Altro), "Data e location" + Aiuto; "Le decisioni grandi, una alla volta."; due schede (pastiglia Scelta verde · Provvisoria oro · Aperta · Da rivedere oro); riga "Altri costi della coppia" → `/budget/costi`.

| La data | Valore grande | Riga sotto |
|---|---|---|
| nessuna data | "Quando vi sposate?" (domanda) | "Nessuna data ancora" |
| aperta, con riferimento | la data (o il periodo) · Provvisoria | "venerdì · tra 254 giorni" · "N date a confronto" |
| scelta | la data · Scelta | "venerdì · tra 254 giorni" · "Scelta da {nome}, {giorno}" |

La scheda location segue la stessa logica con il nome scelto o la domanda e "N opzioni da confrontare". Chi ha scelto e quando **non sono nella lettura dell'elenco** (solo nel dettaglio): va estesa la lettura, senza toccare il database.

**`/scelte/[key]`, dall'alto:** Indietro, titolo breve, "+" (solo se aperta); domanda; stato e "N opzioni · 81 persone · Cambia"; riquadro della scelta presa (chi, quando, "Riapri la scelta") oppure, data aperta, spiegazione del riferimento e "Cos'è?"; "Confronta 2" (spento finché non ne spunti due); confronto costi e tabella di oggi; opzioni; "Opzioni scartate (n)"; **Storico** con nota e "Aggiungi nota".

Scheda opzione: nome `h2` · Comune, link · Totale stimato (`EstimateSummary` di oggi, senza testi nuovi) · Pro e Contro con + e − · Note · reazioni · **Scegli** a tutta larghezza, sotto Preferisco e Dubbioso, poi Confronta · Modifica · Elimina. Data: in più "Imposta come riferimento", "Anteprima", "Torna automatico", come oggi.

| Opzioni attive | Cosa si vede |
|---|---|
| 0 | `EmptyState` "Nessuna data/opzione: aggiungi la prima" con pulsante; niente Confronta |
| 1 | una scheda larga al massimo 480, allineata a sinistra; niente Confronta |
| 2-3 | griglia `auto-fill minmax(340px,1fr)`; Confronta visibile |
| 4+ | stessa griglia, va a capo; la tabella di confronto scorre di lato ("Scorri di lato") |

| Da 1024 | Disposizione |
|---|---|
| 1024-1279 | le due scelte affiancate in alto, opzioni sotto, Storico in fondo |
| 1280-1679 | 290 (scelte e Storico) \| opzioni |
| da 1680 | 300 \| opzioni \| 320 (Storico) |

La scelta mostrata ha contorno e `aria-current`; il click cambia indirizzo senza ricaricare la colonna né spostare il focus.

## 5. Regali

**Sotto 768:** logo, "Lista nozze" + Aiuto + "+" (Lista: aggiungi un regalo; Ricevuti: segna un regalo ricevuto); scheda oro "**3** da ringraziare · Mostrali" con Lista, Ricevuti, Denaro; scheda "Mostra la lista agli invitati" con "Guarda come la vede un invitato"; `Tabs` Lista · Ricevuti; elenco in un'unica scheda a righe.

- Riga Lista: nome · tipo e importo a destra; stato con icona e parola (Da regalare, Prenotato da, Promesso da, Ricevuto da, "non più tra i link attivi"); barra della quota; Partecipanti (con "Togli partecipazione") e Contributi; note, "Apri il link"; **un'azione** (Segna ricevuto / Vedi il regalo ricevuto) e ⋯ "Altre azioni".
- Riga Ricevuti: chi · data; cosa, importo, "Fuori lista"; "Da ringraziare" (oro) su riga propria, poi **Segna ringraziato** e ⋯; dopo "Ringraziato il…" (verde). Filtro "Da ringraziare (n)", pagine da 20.
- Zero da ringraziare: scheda neutra "Hai ringraziato tutti."; nessun regalo ricevuto: nessun numero grande, solo i tre piccoli.

| Larghezza | Disposizione |
|---|---|
| 768-1023 | come telefono, "+ Aggiungi" |
| 1024-1279 | numeri e interruttore in alto; Lista \| Ricevuti |
| 1280-1679 | 250 (numeri, interruttore) \| Lista \| Ricevuti |
| da 1680 | 300 \| 1.6fr \| 1fr |

Da 1024 il "+" in testata aggiunge un regalo; la colonna Ricevuti tiene il suo pulsante. `/regali/anteprima`: Indietro "Lista nozze", `NoticeRow` (lista spenta + "È un'anteprima…"), `GuestPreview` in una colonna di 480, centrata nel contenuto; vuoto di oggi.

## 6. Costi stimati (`/budget/costi`)

Indietro "Soldi", "Costi stimati", "+ Aggiungi un costo". Sinistra (in alto sul telefono): scheda Totale (numero grande, da cosa è fatto, "Vedi la location"), "Per N persone · Cambia", "Totale con ciascuna location" se non scelta. Destra: una scheda per categoria (titolo e subtotale), righe con calcolo e "Porta nel budget" / nota / "stima cambiata", operatori come oggi. Vuoto: `EmptyState` col testo di oggi. Massimo 1200. Non pronti: testo di oggi in un `EmptyState`.

## 7. Altro / Opzioni e sottopagine

**`/altro` sotto 1024:** logo, "Altro" + Aiuto; due schede grandi Regali e Data e location; riga Guida; titolo "Opzioni"; tre gruppi a righe; Info; **Esci**. **Da 1024:** titolo "Opzioni", senza le due schede; tre colonne (Voi, Matrimonio, Email), sotto Guida (larga), Info, Esci. La riga Aspetto mostra i 4 pallini dei temi.

| Pagina (con indice a lato da 1024) | Contenuto, massimo 760 |
|---|---|
| Profili | schede "Tu" e partner, Salva, email e codice; vuoto "Il tuo partner non c'è ancora" |
| Il tuo accesso | schede Codice ed Email, Esci. Codice obbligatorio: **senza** Indietro né indice |
| Invito al partner | pastiglia di stato (nessuno, attesa oro, scaduto e revocato neutri, accettato verde) e azioni di oggi |
| Impostazioni nozze | schede Rito, Invitati, Stile e luogo, Date, Budget, coi due pulsanti Salva di oggi |
| Aspetto | tema ritirato, `Tabs` Come il dispositivo · Chiaro · Scuro, 4 temi (2×2 sul telefono, 4 da 1024), barra anteprima fissa |
| Promemoria email | una scheda con i due interruttori, nota; email spente |
| Testi delle email | due gruppi a righe con stato; `/[email]`: `Tabs` Testo · Anteprima, ripristina, conflitto; da 1280 testo e anteprima affiancati |
| Servizio email | frase di stato, scelta Gmail/Resend, campi, prova/attiva/spegni/cancella; senza accesso, gestito, sconosciuto |
| Info | `dl` in una scheda, link allo stato del servizio |

Le pagine "solo su invito" tengono il loro testo in un `EmptyState`, con indice.

## 8. Guida

Indice: "Guida" (Indietro sotto 1024), sottotitolo, le 17 voci in una scheda a righe. Articolo sotto 1024: Indietro, titolo, testo in una scheda (35rem), "Torna alla Guida". Da 1024: indice 260 (scorre da sé, `aria-current="page"`) \| articolo; `/guida` apre Panoramica a destra. Il titolo dell'articolo è l'`h1` del testo; tabelle scorrevoli come oggi. Le pagine in `docs/functional` **non contengono schermate**: niente da rifare, ma i testi su Percorso, Data e location, Regali e Opzioni vanno riletti e aggiornati.

## 9. Altre pagine ancora col vecchio aspetto

| Dove | Rimedio (solo veste: niente testi o passi nuovi) |
|---|---|
| Invitati › Inviti e save the date (`features/invites/couple`, `save-the-date`): riquadri con bordo, `SentInvites`, `EmailStatus`, fogli di invio | `Card` o `NoticeRow`; elenchi in scheda a righe; raggi 14/20 |
| Fogli di conferme e link (`features/rsvp`: `LinkSheet`, `SendPanel`, `Queue*`, `ShareActions`, `SplitGroupSheet`, `DietSummary`, `DateNotice`) | note in `muted` senza bordo, campi raggio 14 |
| `ConflictDialog`, `DateScenarioList`, `ThemeGallery`, `ServiceDownPage`, `dialog`, `alert-dialog`, `drawer` | raggi 20/24, ombra al posto del bordo |
| Primi passi (`features/onboarding`) e pagine degli invitati (`features/rsvp/public`) | domanda 2 |
| Tutti i `loading.tsx` di Percorso, Scelte, Regali, Guida, Altro, Costi, onboarding | `Skeleton` con la forma finale |

## 10. Stati

| Stato | Regola |
|---|---|
| Caricamento | `Skeleton`: stesse colonne della pagina finita |
| Vuoto | testi di oggi in `EmptyState`, mai una colonna bianca accanto |
| Filtri senza risultati | "Nessun compito con questi filtri." + Azzera i filtri |
| Errore di lettura (Regali, Costi) | testo di oggi in una scheda, titolo e menu restano |
| Conflitto | `ConflictDialog` di oggi |
| Sola lettura / anteprima / senza permesso | niente "+" né pulsanti che scrivono; spiegazione di oggi |
| Scuro | token di §2, nessuna ombra; le miniature dei temi restano coi loro colori |

## 11. Dove vanno le funzioni di oggi (telefono)

| Oggi | Nuovo posto |
|---|---|
| Adesso, Da recuperare, Prossimi 3 mesi, Più avanti | In ritardo, Adesso, mesi, Più avanti (D1) |
| Filtri, Miei/Di…/Tutti, scenari, Anteprima, suggerimenti, eliminati | invariati, stesso ordine |
| Vai a Invitati, save the date, Va bene così | dentro il compito |
| Aggiungi una data / un'opzione | "+" in testata (e nello stato vuoto) |
| Riapri, Imposta come riferimento, Torna automatico, Storico | pagina della decisione |
| 4 riquadri dei regali, "Da ringraziare" | scheda oro; "Mostrali" apre Ricevuti filtrato e vi porta il focus |
| Aggiungi un regalo / ricevuto | "+" secondo la linguetta |
| Voci di Opzioni, Guida, Esci | Altro |

## 12. Testi nuovi e plurali

"In ritardo (n)" · "Adesso (n)" · "{Mese}" (con l'anno al primo mese di un anno diverso) · "Apri" / "Chiudi" (nome accessibile "Apri Marzo, 2 compiti") · "{n} attività fatte su {m}" ("1 attività fatta su {m}") · "Dal {giorno}" · "La data" · "La location" · "Provvisoria" · "Spuntate due opzioni" · "1 opzione, per ora" / "{n} opzioni da confrontare" · "1 data" / "{n} date a confronto" · "da ringraziare" · "Mostrali" ("Mostralo" se 1) · "Denaro". Il resto è il testo di oggi.

## 13. Accessibilità

Gruppi: `h2` con pulsante `aria-expanded`; casella con nome "Segna come fatto: {titolo}"; riga scelta `aria-current="true"` e il focus vi resta; colonna = regione con nome, con "Vai al compito" e "Torna alla lista" visibili al focus. Indici = `nav` con nome. Dopo "+" o Elimina il focus va come oggi. Stato sempre con parola o icona, mai col solo colore. Bersagli almeno 44 px (righe degli indici 44 nel prodotto; il bozzetto ne disegna 40). Tab: menu, testata, indice, contenuto, colonna.

## 14. Allineamento (misurabile, 1440 e 1920, anche con pochi dati)

- [ ] A1. Il contenuto parte a x 236 e finisce 28 px dal bordo; titolo, fascia, colonne e pulsante "+ Aggiungi" coincidono con questi due bordi (±1 px).
- [ ] A2. Le colonne partono alla stessa y; nessuna scheda è stirata in altezza per pareggiare.
- [ ] A3. Percorso: punto, nome del gruppo e "Apri" sulla stessa linea centrale; la linea passa per il centro dei punti; caselle alla stessa x in tutti i gruppi.
- [ ] A4. Righe compito: casella e iniziali centrate in altezza; titolo e seconda riga alla stessa x.
- [ ] A5. `dl` del compito: valori alla stessa x.
- [ ] A6. Righe di Opzioni e Guida: icona 40, testo e freccia su tre colonne fisse; le tre colonne da 1024 hanno larghezza uguale.
- [ ] A7. Icone delle azioni di testo (Modifica, Aggiungi i costi) allineate al bordo del testo sopra (rientro del pulsante compensato).
- [ ] A8. Importi a destra di Costi e Regali sullo stesso bordo; cifre `lnum`; importo mai spezzato dal simbolo.
- [ ] A7b. I tre numeri di Regali hanno larghezza uguale; nome e importo della stessa riga sulla stessa linea di base; ⋯, Elimina e "Vedi in Soldi" finiscono sul bordo destro del contenuto; su computer le linguette sono larghe quanto le parole.
- [ ] A9. Passando tra pagine di Opzioni o Guida l'indice e il titolo non si muovono di un pixel.
- [ ] A10. Con 0, 1, 2 opzioni o compiti le larghezze delle colonne sono quelle del caso pieno.

## 15. Verifiche visive (390, 820, 1024, 1440, 1920; chiaro e scuro)

V1. Percorso: scadute solo in cima, "Fatto" in un tocco con Annulla, colonna nei sei casi di §3. V2. Data e location: data senza, provvisoria, scelta, riaperta; 0, 1, 2, 4 opzioni; confronto; anteprima. V3. Regali: su invito, lista spenta e accesa, 0 voci, quota con partecipanti, ringraziato e annulla. V4. Costi: vuoto, senza location, con operatori. V5. Ogni pagina di §7 nei suoi stati, indice fermo. V6. Guida: 17 voci, tabella larga a 390, riga di testo circa 68 caratteri. V7. Logo presente e intero su ogni pagina; nessun bordo scritto a mano, vecchia linguetta o titolo piccolo rimasto (elenco §9). V8. Tastiera completa su Percorso, scelte e indici; nessuno scorrimento orizzontale a 390.

## Domande per voi

| # | Domanda | Proposta |
|---|---|---|
| 1 | Nel Percorso "Adesso" sono i prossimi 30 giorni, poi vengono i mesi: va bene, o "Adesso" deve essere il mese di calendario? | 30 giorni: a fine mese non resta vuoto |
| 2 | Rinfreschiamo anche i primi passi e le pagine che vedono gli invitati? | Sì, solo schede, angoli e caratteri |
| 3 | Sul computer le pagine di Opzioni con l'indice a lato (nel disegno approvato non c'era)? | Sì, come la Guida: si passa da una all'altra senza tornare indietro |
