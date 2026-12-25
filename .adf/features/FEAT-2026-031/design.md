# FEAT-2026-031: Invitati e Soldi nella nuova grafica (UX/UI design)

Fonti approvate (non si ridiscutono): `.adf/state/nuova-grafica/design.md` §2-5, 10, 11, 15, "Logo e nome"; disegni `computer-1-*`, `computer-2-*` e `mock-computer.html`; `analisi-ui/proposta.png` (telefono, corretta da §2). Bozzetto telefono di questa uscita: foglio `mock2/telefono.png` (fuori dal repo).
Da 1024 px vale il disegno; qui sotto c'è ciò che il disegno non dice. Tutto il resto resta com'è oggi. Nessuna dipendenza o modifica al database.

## 1. Decisioni

| # | Decisione |
|---|---|
| D1 | **Un solo numero per i soldi**: `spesa = max(stima dei Costi stimati, concordato in Soldi)`, `Vi restano = budget - spesa`. Funzione unica in `domain/budget`, usata da Soldi **e dalla Home** (`features/home` `loadMoney` legge anche voci e categorie). Senza, chi ha concordato più della stima vedrebbe "restano" più di quanto è vero |
| D2 | Telefono: il gruppo si apre **sul posto** (niente foglio sopra foglio). I gruppi partono **chiusi** sotto 768 px; da 768 aperti come oggi (chiusi sopra 100 persone) |
| D3 | La riga di un gruppo ha **un solo pulsante** visibile (l'azione più utile); tutte le altre in "Azioni" (foglio di oggi) |
| D4 | Colonna di destra: lettura + "Presenza" che salva subito (come da disegno), "Modifica" apre il foglio di oggi |
| D5 | Sala sotto 1024 px: sigla nel tavolo sulla mappa e, sotto, **l'elenco dei tavoli con il nome per intero** (a 320 px il nome non sta dentro il tavolo) |
| D6 | "Manda gli inviti" è lo stesso `SendMenu` della scheda Inviti (stesse scelte, stesse condizioni); in chat soltanto diventa "Manda in chat" |

## 2. Componenti

| Cosa | Riuso / nuovo |
|---|---|
| Testata, "+", barra, stati, fogli | `PageHeader`, `AddButton`, `StackedBar` (aggiungere: legenda sostituibile da pastiglie), `NoticeRow`, `EmptyState`, `Skeleton`, `ui/*` |
| Invio | `invites/couple/SendMenu` + `sendChoices` |
| Pastiglie | nuovo `Chip` (§3 approvato) |
| Riga gruppo telefono | nuovo, sopra `GroupHeader` (stessi dati e azioni) |
| `PersonPanel` (colonna) | nuovo; presenza con `setResponseAction`/`ResponseConflict`; blocco **Il suo invito** condiviso con `GuestSheet` (`InviteButton`, `linkButton`, `MarkLines`) |
| `TablePanel` | il corpo di `TableSheet` (posti, pulsanti, testimoni) senza foglio; il modulo resta nel foglio |
| Elenco tavoli compatto | nuovo, uno per D5 e per la colonna sinistra da 1680 |
| Soldi | `categoryIcon` (da `home/Tiles`, spostato in comune); `BudgetBar` non si usa più qui |
| Filtro "Inviti da mandare" | nuovo valore del filtro link: chi ha un invito da mandare o da rimandare (stesso conto di `inviteCounts`) |

## 3. Invitati, Persone

### Sotto 768 px, dall'alto
1. Logo; titolo "Invitati" con **cerca** (lente), Aiuto, "+". La lente apre il campo sotto il titolo (focus nel campo; "Chiudi" svuota).
2. Linguette Persone · Tavoli · Inviti.
3. Riepilogo (una scheda): numero grande e "persone" (filtrando: "di 81 persone", il numero è quello mostrato) · barra e tre pastiglie-filtro "23 sì · 5 no · 53 in attesa" (a zero: testo; sotto 360 px vanno sotto il numero) · riga **Risposte fino al 30 giu · Dettagli** che apre il foglio "Presenze" (dettaglio dei sì e posti, solo al party, scadenza, Per lato, Riepilogo alimentare).
4. **Manda gli inviti** (`primary`, a tutta larghezza).
5. Pastiglie scorrevoli: **Filtri** (prima), Tutti, In attesa, Senza tavolo, Con diete, Inviti da mandare; a destra fisso "⋯". Poi le pastiglie dei filtri attivi, come oggi.
6. Lista. A 390×844, senza avvisi, la prima riga comincia **entro 422 px**.

Gli avvisi (data cambiata, tavoli oltre capienza, link scaduti) stanno tra 4 e 5 e possono spostare la lista più in basso.

### Righe
| Riga | Contenuto |
|---|---|
| Gruppo chiuso | due iniziali sovrapposte, una lettera ciascuna, 34 px, sovrapposte di 10 (colonna di 58 px; una sola se è solo) · nome · "6 persone · Tavolo 2" · stato a parole · freccia. Riga intera = un pulsante (`aria-expanded`) |
| Seconda riga | tavolo: tutti nello stesso "Tavolo 2"; "2 tavoli"; "Senza tavolo"; chi manca: "Tavolo 2, 1 senza"; senza tavoli nel sistema, niente. In coda "· 1 solo al party", "· 3 inviti" (Scegli tu) |
| Stato | tutti sì "Vengono" (1: "Viene") · tutti no "Non vengono" · nessuna risposta "In attesa" · solo sì e no "4 sì, 2 no" · altri misti "2 su 8" (nome letto: "2 risposte su 8"). Punto colorato + parole, mai a capo |
| Terza riga | solo se c'è da fare, in grassetto: "Da rimandare", "Email non arrivata", "Email da controllare" |
| Gruppo aperto | stato del link (`MarkLines`) su una riga; sotto, pulsante unico e **Azioni** (`aria-label` "Azioni del gruppo {nome}"); poi le persone |
| Persona | due iniziali · nome (e etichetta "Testimone") · "Adulta · Tavolo 2" · "Viene" / "Non viene" / "In attesa". Tocco: foglio di oggi |
| Scegli tu | dopo la barra, "Inviti di questo gruppo": le righe di `InvitationRows` (nomi, stato, riassunto, pulsanti, "Sposta i nomi"), poi "Dividi il gruppo" |
| Senza gruppo | titolo "Senza gruppo · 2 persone", aperto, senza Azioni. Chi risponde da sé e ha qualcosa da fare mostra la terza riga |
| Ricerca o filtri | elenco piatto di persone come oggi, col gruppo nella seconda riga |

**Pulsante unico** (primo che vale): "Manda l'invito" se si può · "Nuovo link" se quello vecchio non funziona · "Invia" se manca · "Inviti mandati". In **Azioni**, sopra quelle di oggi: gli altri tra Manda l'invito, Link/Invia, Manda per email, Inviti mandati.

Da 768 a 1023 px: tabella di oggi a colonne (Nome, Tipo, Lato, Tavolo, Presenza), intestazione di gruppo come sul disegno, riepilogo come su computer (va a capo), nessuna colonna di destra.

### Da 1024 px
- Riepilogo come sul disegno: numero + "persone · 66 adulti / 12 bambini · 3 neonati" · barra, pastiglie, riga dei sì · **Manda gli inviti** · sotto il filo: **Risposte aperte fino al 30 giu** (foglio scadenza) · **Per lato: Jolanda 44 · Tito 37** · **Riepilogo alimentare: 7 persone**. Gli ultimi due si aprono nella scheda, sotto il filo, uno alla volta.
- Le colonne dipendono dalla **larghezza della lista** (container query), non dello schermo: ≥640 px tutte; 480-639 Nome, Tavolo, Presenza; sotto, Nome e Presenza. Le voci tolte passano sotto il nome ("Adulta · Jolanda · Tavolo 2"). Filtrando si aggiunge "Gruppo" (≥640).
- Colonne 1024-1279: riepilogo sopra, lista + scheda 320. 1280-1679: scheda 380. Da 1680: riepilogo 320 · lista · scheda 380 (nel riepilogo, tutto in verticale).

### Colonna di destra (`PersonPanel`)
Dall'alto: iniziali, nome, "Famiglia Verdi · Testimone" (o "Sposo/Sposa"); **Presenza** Viene · Non viene · In attesa e "Ultima risposta: 12 dic, da voi"; Tipo, Lato, Tavolo ("Tavolo 2, posto 3" o "Senza tavolo"), Viene a ("Matrimonio e party" / "Solo al party", solo con la colonna), poi Telefono, Email, Dieta (preferenze e "Allergie o altro"), Note **solo se compilati**; **Modifica**, **Elimina**; "Il suo invito" (testo di oggi: con il gruppo, da sé, in "risponde con…"; pulsanti Manda l'invito, Manda per email, Link, Inviti mandati; stato email).

| Caso | Comportamento |
|---|---|
| Apertura | prima persona nell'ordine mostrato (sopra 100 persone si apre il primo gruppo) |
| Filtro o ricerca | resta la scelta se è tra i risultati, altrimenti la prima; nessun risultato: "Scegliete una persona dalla lista." |
| Elimina | passa alla successiva (o precedente), focus sulla sua riga; "Annulla" la riporta e la riseleziona |
| Aggiungi, rinomina, modifica | resta scelta la persona salvata (quella nuova se aggiunta) |
| Selezione multipla | al posto della scheda c'è `SelectionBar` in verticale, fissa in alto; "Fine" ripristina la scheda di prima |
| Presenza | salva al tocco, toast "Presenza salvata." con **Annulla**; lasciando "Viene" con preferenze, conferma "Le preferenze di {nome} verranno cancellate." ("Cambia" / "Annulla"); conflitto: `ResponseConflict`; errore: torna com'era |
| Sposi | Presenza scritta "Viene" con la nota di oggi; niente Elimina né invito |
| Sola lettura / database senza RSVP | Presenza solo testo / assente; niente Modifica (sola lettura) |
| Scorrimento | la colonna è `sticky` in alto, con scorrimento proprio se più alta dello schermo |

Tastiera: la riga è un pulsante (`aria-current="true"` se scelta); Invio o spazio scelgono e il focus **resta sulla riga**. La colonna è una regione `aria-labelledby` il nome. Prima della lista un collegamento visibile al focus: "Vai alla scheda di {nome}"; in fondo alla scheda "Torna alla lista".

## 4. Tavoli

| | Sotto 1024 | Da 1024 |
|---|---|---|
| Testata | come Persone, senza cerca né "+"; segmento Elenco · Sala sotto le linguette | segmento accanto alle linguette |
| Elenco | Crea tavolo, avviso capienza, `TableCard` in 1 colonna (2 da 768) | griglia `minmax(190px,1fr)` + `TablePanel` 320 / 380 |
| Un tavolo | il foglio di oggi | `TablePanel`: nome, forma, "7 / 8 posti", posti con "⋯" per riga (Cambia posto, Rimuovi dal tavolo; il trascinamento resta), Senza posto, testimoni, Aggiungi persone, Un gruppo intero, Sposta (solo Sala), Nome, forma, capienza (foglio), Elimina il tavolo (non Sposi) |
| Sala | Crea tavolo, Stampa, mappa, legenda, banner tavoli che si toccano, "Per spostare un tavolo aprilo e scegli Sposta.", **I tavoli** (sigla, nome, "7 / 8"), Da posizionare | come da §15: 1024-1279 mappa piena, sotto tavolo e Da posizionare affiancati; 1280-1679 mappa + colonna 330; da 1680 I tavoli 260 · mappa · tavolo 330. `MoveBar` sotto la mappa |

Scelta iniziale: tavolo degli sposi (o il primo dell'ordine); resta dopo salvataggi e cambio Elenco/Sala; eliminato: il successivo. Con tavoli oltre capienza, riga `gold-soft` sopra griglia/sotto mappa: "Il Tavolo 3 ha una persona in più." (più: "ha 3 persone in più.") · "9 persone per 8 posti." · **Apri il Tavolo 3**; con più tavoli: "2 tavoli hanno più persone che posti." e apre il primo.
Nessun tavolo: stato vuoto di oggi a tutta larghezza, senza colonna.

## 5. Soldi

### Da dove viene ogni numero
`S` = stima dei Costi stimati (`grandTotal`: location scelta + altri costi contati), solo se completa **con la location**; `C` = concordato (`budgetTotals.agreed`); `P` = pagato; `T` = budget; `spesa = max(S, C)`.

| Figura | Valore |
|---|---|
| Vi restano | `T - spesa` se ≥ 0 |
| Oltre il budget | `spesa - T` (mai un numero negativo) |
| "di € T · spesa stimata € spesa" | se `C > S` sotto: "Avete concordato € C, più dei Costi stimati (€ S): contiamo la cifra più alta." |
| Barra e legenda | Pagato `min(P,C)` · Concordato da pagare `C - min(P,C)` · Stimato `spesa - C` · Libero `max(0, T - spesa)`. Le voci a zero restano scritte; "Libero" è uguale a "Vi restano" |
| Assegnato, Previsto, Concordato, Pagato, Ancora da pagare, Non assegnato | come oggi (voci di Soldi); **Previsto** può differire dalla spesa stimata |
| Importo di una categoria | voci non annullate: concordato se concordata, altrimenti previsto. La somma delle categorie può differire dalla spesa |
| Percentuale categoria | importo / assegnato |
| Home | stesso `spesa` (D1) |

Senza `S` (niente di stimato, parziale, senza location, costi non leggibili) **non si mostra "Vi restano"**: titolo "Budget", numero `T`, sotto la frase della Home e la sua azione: "Ancora nessun costo stimato." (Stima i costi) · "Stima parziale: manca ancora qualche dato." (Completa la stima) · "Stima senza la location: manca la voce più grossa." (Scegli la location). La barra ha Pagato · Concordato da pagare · Non ancora concordato. Se `C > T` vale comunque "Oltre il budget". (Il "mancano 5 voci" di §10 non si può contare: non c'è un conto unico.)

### Telefono, dall'alto
Testata "Soldi" (Aiuto, "+" = categoria) · avviso oltre/vicino al budget · scheda totale (numero 56, riga sotto, barra, legenda, "Non assegnato € 11.000" se > 0, **Modifica** · **Storico**, **Tutti gli importi** che apre i cinque valori) · avvisi di oggi · prossimo pagamento · categorie · "N ancora da stimare" · Costi stimati. Via la frase introduttiva; "Non assegnato" non resta più fisso in alto.
768-1023: stesso ordine, i cinque valori sempre aperti, categorie a 2 colonne.

### Computer
Come sul disegno. 1024-1279: totale | pagamenti (284); categorie 280 | categoria. 1280-1679: totale | 340; categorie 360 | categoria. Da 1680: totale e pagamenti 420 · categorie 400 · categoria. I cinque valori vanno a capo (3+2) sotto 640 px di scheda.
`/budget` mostra scelta la categoria con l'importo più alto; una riga porta a `/budget/[id]` (stessa pagina, quella scelta; lo scorrimento e il focus non si muovono). Sotto 1024 `/budget/[id]` è la pagina di oggi con "Indietro: Soldi". Dopo Elimina di una categoria: `/budget`. La colonna "categoria" è `CategoryDetail` con titolo `h2`.

### Categorie, pagamenti, avvisi
- Ordine per importo (a parità, ordine di oggi). Riga: icona · nome · importo · barra `primary` · "89% di € 18.000 · € 1.500 pagati". Seconda parte: "stimato" (nessuna concordata), "concordato" (tutte), "in parte concordato"; "€ 1.500 pagati" se pagato > 0. Senza assegnato: "senza importo assegnato", senza barra. Oltre l'assegnato: barra piena e "oltre di € 500" in `wine` con icona.
- A importo zero: raccolte in "5 ancora da stimare" con i nomi sotto, si apre sul posto. Se sono tutte a zero, niente raccolta: si vedono tutte.
- Dettaglio: come il disegno; sotto "Concordato" c'è "previsto € X". Voce: descrizione, stato ("Previsto", "Concordato", "Annullata"; "dalla location scelta" se collegata), importo e "previsto € X", avvisi di stima cambiata e "Vedi il costo" come oggi; pagamenti con **Segna pagato**, matita, cestino (44 px, `aria-label` di oggi); **Registra un pagamento**, **Modifica la voce**, **Elimina la voce**.
- Prossimi pagamenti: il primo in `gold-soft` ("Tra 23 giorni · 15 gennaio", titolo "Caparra · {voce}", categoria, **Segna pagato**); scaduto in `wine-soft` con icona. Telefono: solo il primo, poi "Altri 2 pagamenti" (si apre sul posto). Computer: primi 3 e lo stesso comando; gli altri hanno "Segna pagato" leggero. Nessuno: "Nessun pagamento in programma."

| Avviso | Quando | Testo e azioni (primo elemento della pagina) |
|---|---|---|
| Oltre (`wine-soft`) | `spesa > T` | "La stima supera il budget di € 168." (se `C ≥ S`: "Il concordato supera…") · **Vedi le voci più alte** (se `S > C`: `/budget/costi`; altrimenti porta il focus alle categorie) · **Cambia il budget** |
| Vicino (`gold-soft`) | `0,95·T ≤ spesa ≤ T` | "Siete vicini al budget: restano € 900." |
| Di oggi | categoria oltre, assegnato oltre il totale, pagato più del concordato | `WarningList`, sotto la scheda del totale. "Hai concordato … oltre il totale" sparisce quando c'è l'avviso "Oltre" |

## 6. Stati

| Stato | Cosa si vede |
|---|---|
| Caricamento | `Skeleton` con la forma finale (riepilogo, 5 righe, colonna) |
| Errore di lettura | `error.tsx` di oggi |
| Nessun invitato | stato di oggi ("Ancora nessun invitato"), senza riepilogo, pastiglie né colonna; "Eliminati di recente (n)" sotto |
| Una persona | "1 persona"; niente "Manda gli inviti" se non c'è a chi; lista di una riga; colonna alta quanto serve |
| 26 / 500 persone | 500: gruppi chiusi, "Mostra altre…" di oggi, nessun salto quando si apre un gruppo |
| Filtri attivi | "12 di 81 persone" nel riepilogo; la barra resta sul totale |
| Nessun risultato | stati di oggi ("Nessun invitato con questi filtri" · Azzera filtri; "Nessuno viene solo al party.") |
| Selezione | righe con casella; telefono: `SelectionBar` in basso sopra il menu; "Manda gli inviti" e "+" assenti |
| Sola lettura | niente "+", Manda, Seleziona che scrive, Azioni di scrittura; "Serve il permesso di modifica." come oggi |
| Database senza RSVP | niente barra, pastiglie di risposta, colonna Presenza, invito; restano numero, Senza tavolo, Per lato |
| Senza colonne "solo al party" | niente "Viene a" né conteggi relativi |
| Data cambiata | `DateNotice` sopra la lista (dopo "Ho capito" il focus va al numero del riepilogo) |
| Link scaduti | niente pulsante di invio; "I link sono scaduti: sposta la data per riattivarli." |
| Email spente | resta solo la chat ("Manda in chat"); niente "Manda per email" |
| Soldi senza budget | "Budget da definire" · **Imposta il budget** (testi di oggi); categorie e pagamenti restano; niente barra |
| Nessuna categoria | "Nessuna categoria: aggiungi la prima."; colonna destra: lo stesso invito con **Aggiungi categoria** |
| Categoria senza voci | stato di oggi |
| Permessi di Soldi | come oggi (nessuna regola nuova); se la scrittura mancasse, niente comandi |

## 7. Dove vanno le funzioni di oggi
Valgono §15 (computer). Telefono:

| Funzione | Telefono |
|---|---|
| Riepilogo, Presenze, filtri Sì/No/In attesa | scheda riepilogo (pastiglie) |
| Scadenza, Per lato, Riepilogo alimentare (con "Mostra in lista"), posti, di cui solo al party | foglio "Presenze" (scadenza anche in ⋯) |
| Invia i link, Crea link per tutti, Seleziona, Eliminati, Scadenza | ⋯ (Invia i link anche dentro "Manda gli inviti") |
| Cerca · Filtri · filtri attivi | lente · prima pastiglia · sotto le pastiglie |
| Invia/Link, Manda l'invito, Manda per email, Inviti mandati di un gruppo | barra del gruppo aperto + Azioni |
| Gli stessi, per una persona | foglio della persona, blocco "Il suo invito" (oggi sono anche sulla riga) |
| Aggiungi persona, Rinomina, Come rispondono, Sposta i nomi, Elimina gruppo, Dividi | Azioni del gruppo |
| Assegna gruppo/tavolo, Viene a, Segna presenza, Elimina | `SelectionBar` |
| Crea tavolo, Stampa, Mostra nomi (≥768), Sposta, posti, testimoni, Elimina tavolo | come oggi |
| Budget: Modifica, Storico, cinque importi, Non assegnato | scheda del totale |
| Aggiungi categoria, Modifica/Elimina categoria (con "Sposta in…"), voci, pagamenti, Annulla | "+", categorie, pagina categoria |
| Costi stimati, stime cambiate, Aggiorna il previsto | riga Costi stimati, dettaglio voce |

## 8. Testi nuovi e plurali
"Dettagli" · "Risposte fino al {giorno}" · foglio "Presenze" · "Cerca per nome" / "Chiudi la ricerca" · pastiglie §3 · "Inviti di questo gruppo" · "Azioni" · "Il suo invito" · "Presenza salvata." · "Vai alla scheda di {nome}" · "Torna alla lista" · "I tavoli" · "Un gruppo intero" · "Nome, forma, capienza" · "Tutti gli importi" · "Vi restano" · "Oltre il budget" · "Budget" · "Modifica la voce" · "Elimina la voce" · testi di §4 e §5. Importi con `formatEuroNb`.
Plurali: persona/persone · invito/inviti · tavolo/tavoli · "1 ancora da stimare"/"5 ancora da stimare" · "Altro 1 pagamento"/"Altri 2 pagamenti" · "1 pagamento da fare, in ordine di scadenza."

## 9. Accessibilità
§11 approvato. In più: pastiglie `aria-pressed`; stato sempre a parole; barre nascoste con legenda scritta; il nome letto del gruppo resta quello di oggi (`groupAccessibleName` + tavolo); segmento Presenza = gruppo di radio con etichetta "Presenza di {nome}"; 320 px e zoom 200 % senza scorrimento laterale (solo la fila di pastiglie scorre); contrasto forzato: riga scelta con bordo di sistema.

## 10. Allineamento (regole da misurare)
- [ ] A1. Tutte le schede di pagina hanno lo stesso bordo sinistro e destro; il destro coincide con il "+ Aggiungi" (±0,5 px).
- [ ] A2. Schede affiancate partono alla stessa y; totale e pagamenti hanno **la stessa altezza** (stretch), anche con un solo o nessun pagamento. Le colonne lunghe (lista, categorie, dettaglio, scheda persona) no: allineate in alto.
- [ ] A3. Intestazione di colonna e righe usano **la stessa griglia**: x di Tipo, Lato, Gruppo, Tavolo, Presenza identiche in tutti i gruppi, con e senza pulsanti, con e senza casella di selezione.
- [ ] A4. Iniziali di gruppi e persone centrate sulla stessa colonna (58 px sotto 768, 40 da 768, dove al posto delle iniziali del gruppo c'è la freccia); i nomi di gruppi e persone partono alla stessa x.
- [ ] A5. Importi: allineati a destra sulla stessa x in categorie, voci, pagamenti, cronologia e Non assegnato; `lnum`+`tnum` (in Figtree); tutti senza decimali o, se uno della lista ha centesimi, tutti con due.
- [ ] A6. Caselle dei cinque valori: stessa larghezza, etichette sulla stessa linea di base, valori sulla stessa linea di base anche se un'etichetta va a capo (griglia a due righe).
- [ ] A7. Nelle righe: nome, celle e stato sulla stessa linea centrale; pulsanti in riga e controlli di una barra alti 44, centrati.
- [ ] A8. Testata: centri di h1, linguette, segmento, Aiuto e "+" sulla stessa y. Titoli "Prossimi pagamenti", "Categorie", nome categoria: stessa linea di base quando affiancati.
- [ ] A9. `dl` della scheda persona: etichette in colonna da 112 px, valori alla stessa x; valori lunghi vanno a capo nella loro colonna.
- [ ] A10. Con dati quasi vuoti (1 persona, 1 categoria, 0 pagamenti) a 1920: nessuna scheda stirata in altezza oltre A2, nessuna colonna collassata, larghezze uguali al caso pieno.

## 11. Verifiche visive (finali)
A 320, 390, 768, 844×390, 1024, 1280, 1440, 1680, 1920; chiaro e scuro; 4 temi per 390 e 1440; dati inventati.
- [ ] V1. 390×844 senza avvisi: la lista di Persone comincia entro 422 px.
- [ ] V2. Stati di §6 uno per uno; nessuno scorrimento laterale; nomi lunghi a capo.
- [ ] V3. Ogni riga di §7 e di §15 raggiungibile, anche da tastiera; sola lettura senza comandi di scrittura.
- [ ] V4. Home e Soldi mostrano la stessa cifra in: sotto, vicino (95-100 %), oltre, concordato oltre la stima, stima parziale, senza budget.
- [ ] V5. Somma della legenda = budget quando non si è oltre.
- [ ] V6. Colonna di destra: apertura, filtro, ricerca senza risultati, elimina e Annulla, selezione; mai bianca; focus come in §3.
- [ ] V7. Sala a 320 e 1024: ogni tavolo si riconosce per nome; oltre capienza con parole.
- [ ] V8. Barra fissa e `SelectionBar` non coprono l'ultima riga né il focus; axe senza errori.
- [ ] V9. Regole A1-A10 misurate, a 1440 e 1920.

## 12. Domande per voi
| # | Domanda | Proposta |
|---|---|---|
| 1 | Se avete concordato più di quanto dicono i Costi stimati, "Vi restano" conta la cifra più alta, anche in Home? | Sì (D1) |
| 2 | Sul telefono i gruppi partono chiusi e "Invia" si vede aprendo il gruppo: va bene? | Sì |
