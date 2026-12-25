# FEAT-2026-037 — Programma della giornata: design

Senza bozze disegnate: vale questo testo, da controllare a schermo alla fine di ogni passo. Esempi inventati: Jolanda e Tito, Tenuta di Castelvecchio, Fiesole, 12 giugno 2027.

## Dove sta
- **Pagina propria** `/invitati/programma`, dentro Invitati (stessi permessi, voce del menu accesa). Motivo: il menu del computer è pieno; le schede di Invitati diventano quattro con le foto; il programma è una cosa che ricevono gli invitati, quindi si apre da **Inviti**.
- **Inviti**: riquadro "Programma della giornata" subito dopo "Save the date", stessa forma e stesse misure (titolo e riga a sinistra, pulsante a destra; sul telefono pulsante a tutta larghezza).
- **Percorso**, tappa "Scrivere il programma della giornata": pulsante "Scrivi il programma", come "Prepara il save the date".

| Stato del riquadro | Riga | Pulsante |
|---|---|---|
| Vuoto | "Gli orari e i luoghi, per chi ha detto sì." | "Scrivi il programma" |
| Scritto, spento | "7 momenti · gli invitati non lo vedono ancora." | "Apri il programma" |
| Scritto, acceso | "7 momenti · lo vede chi ha detto sì." | "Apri il programma" |
| Sola lettura | come sopra | "Guarda il programma" |
| Lettura non riuscita | la riga del vuoto | "Apri il programma" |

## Cosa vede l'invitato
Ordine della pagina: intestazione, risposte, "Modifica", **Il programma**, (Foto e video, FEAT-2026-035), Lista nozze, piè di pagina. Nessun link in alto: è già il blocco dopo le risposte.

Dopo l'invio, nel riquadro "Grazie!", una riga in più: "Qui sotto trovi il programma." (link a `#programma`). Il fuoco resta sul "Grazie!", come oggi. Solo se il programma c'è.

**La sezione** è una card (`bg-card shadow-card`, raggio e bordi delle altre; interno 20 px, 28 px da 640):
- Titolo "Il programma" (`h2`, `font-heading`, 24 px; 27 px da 640). Sotto, in tono tenue, il giorno: "sabato 12 giugno 2027". Senza data scelta la riga non c'è.
- **Linea del tempo verticale**, elenco `ol`. Ogni momento è una griglia di tre colonne: **ora** (4 rem, allineata a destra, `font-heading`, 20 px, `tabular-nums`, colore primario) · **linea** (24 px) con un punto pieno di 10 px (`bg-gold`, anello del colore della card) · **testo**.
- Testo: titolo 20 px `font-semibold`; luogo 16 px con `MapPin` da 16 px **sulla stessa riga**, a sinistra; nota 16 px tenue, a capo come scritta.
- **Allineamenti:** ora, centro del punto e titolo sulla stessa prima riga; luogo e nota partono alla stessa x del titolo. La linea (1 px, `bg-border`) va dal primo all'ultimo punto, non sporge sopra né sotto. Fra i momenti 28 px.
- **"Dopo mezzanotte"**: etichetta 14 px tenue nella colonna del testo, prima del primo momento da 00.00 a 05.59; la linea continua, senza punto.
- **Gruppo misto** (BR2): in fondo al momento, 16 px tenue, "Per Marta e Luca". Quando il link comprende tutti e due i tipi di invitati, qualunque cosa abbiano risposto gli altri, e solo sui momenti che non sono per tutti.
- Ora scritta "16.30", come nell'invito.

Computer: stessa colonna centrata della pagina (576 px), più aria; nessuna seconda colonna. Animazione: nessuna. Colori, caratteri, chiaro e scuro vengono dal tema del matrimonio; lo stile dell'invito animato (Ceralacca, Nero e oro…) resta all'invito, come per risposte e lista nozze.

Chi viene solo al party vede la stessa identica sezione, con meno momenti. Nessun testo dice "party", "parte" o "il resto".

## Cosa vede la coppia
`PageHeader` "Programma della giornata", indietro a Inviti, "Aiuto", azione `AddButton` "Aggiungi un momento".

| | Telefono | Computer (da 1024 px) |
|---|---|---|
| Struttura | `Segmented` a tutta larghezza "Scrivi" / "Anteprima"; una vista alla volta | due colonne: `minmax(0,1fr)` e 420 px (384 sotto 1280) con l'anteprima ferma mentre si scorre |
| Ordine | interruttore, elenco | interruttore ed elenco a sinistra, anteprima a destra |

- **Interruttore** (card, forma di quello della Lista nozze): "Mostra il programma agli invitati". Sotto: "Spento: lo vedete solo voi." / "Acceso: lo vede dal suo link chi ha detto sì." Vuoto e spento: disattivato, "Scrivete prima un momento." Vuoto e acceso: "Acceso: il prossimo momento che salvate si vede subito."
- **Conferma di accensione**: "Mostrare il programma agli invitati?" — "Chi ha detto sì lo vede da subito nel suo link, gli altri appena dicono sì. Chi viene solo al party vede solo i suoi momenti. Se condivide il link con chi viene a tutto, legge anche gli altri." — "Mostra" / "Annulla". Spegnere è immediato: toast "Programma nascosto agli invitati." con "Annulla".
- **Avviso** (oro, con icona a sinistra), solo se in lista c'è chi viene solo al party e nessun momento è per loro: "Chi viene solo al party per ora non vede nessun momento."
- **Elenco** (una card, righe divise): ora (stessa colonna di 4 rem) · titolo, sotto luogo · chi lo vede (`Chip`: "Tutti", "Solo matrimonio", "Solo party") · matita 44 px. Da 640 px il `Chip` è in colonna a destra, tutti alla stessa x; sotto 640 px va sotto il titolo. La nota non si ripete qui. "Dopo mezzanotte" come per gli invitati. Tutta la riga apre il foglio.
- **Anteprima**: `Segmented` "Chi viene a tutto" / "Chi viene solo al party", poi la **stessa sezione degli invitati**. Se vuota: "Chi viene solo al party per ora non vede nessun programma." Se spento, sopra: "Anteprima: gli invitati non lo vedono ancora."

**Foglio "Aggiungi un momento" / "Modifica il momento"** (`Sheet` dal basso, centrato 560 px sul computer, piede fermo):
1. **Ora** (`type="time"`) e **Titolo** affiancati (9 rem e resto; sotto 360 px uno sopra l'altro). Con un'ora da 00.00 a 05.59: "Dopo mezzanotte: va in fondo al programma."
2. **Chi lo vede** (`RadioGroup`, tre righe con pallino, nome e spiegazione sulla stessa colonna): "Tutti — anche chi viene solo al party" · "Solo matrimonio — chi è invitato a tutto" · "Solo party — chi è invitato solo al party; chi viene a tutto non lo legge".
3. **Luogo (facoltativo)**: "Lasciatelo vuoto se è Tenuta di Castelvecchio, Fiesole: gli invitati lo vedono già in alto." Senza location: "Lasciatelo vuoto se è il luogo del matrimonio."; aggiunta in tutti e due i casi: "Se lo scrivete e poi cambia, correggetelo qui."
4. **Nota (facoltativa)**, 3 righe, con contatore vicino al limite.
5. Piede: "Salva" / "Annulla"; se acceso, sopra: "Gli invitati lo vedono appena salvate." In modifica, "Elimina" in fondo ai campi: toast "«Aperitivo» eliminato." con "Annulla" 10 s.

**Primo ingresso**: card senza icona grande. "Che cosa succede, e quando?" — "Scrivete i momenti della giornata: chi dice sì li trova nel suo link, quando decidete voi." Poi "Partite da qui:" e pulsanti a riga che va a capo: Cerimonia · Aperitivo · Cena · Taglio della torta · Party. Aprono il foglio con il titolo; Cerimonia e Party anche con l'ora dell'invito, se c'è; Party parte da "Tutti", gli altri da "Solo matrimonio". L'interruttore resta sopra, disattivato.

## Altri stati
| Stato | Cosa si vede |
|---|---|
| Caricamento | `Skeleton` con le due colonne |
| Errore di lettura | `ErrorState` "Non riesco a caricare il programma" con "Riprova" |
| Senza tabelle (rilascio in corso) | "Il programma non è ancora disponibile. Riprovate fra poco."; niente riquadro in Inviti |
| Campi mancanti | sotto il campo: "Scrivete l'ora." / "Scrivete il titolo."; fuoco sul primo |
| Salvataggio non riuscito | tutto resta scritto, messaggio nel piede |
| Conflitto / eliminato dall'altro | dialogo solito; "Questo momento non c'è più." |
| 40 momenti | "Aggiungi" disattivato, "Avete raggiunto i 40 momenti." |
| Sola lettura | niente aggiungi, matita e foglio; lo stato in parole; anteprima presente |
| Invitato: programma non leggibile | nessuna sezione, nessun errore |

## Componenti e accessibilità
- Riuso: `PageHeader`, `AddButton`, `Segmented`, `Chip`, `ErrorState`, `Skeleton`, `ConflictDialog`, `ui/{sheet,switch,alert-dialog,input,radio-group,button}`, `SheetFrame` dei fornitori. Nuovi: `ProgrammeSection` (una sola, per invitati e anteprima) e i pezzi della pagina.
- Ora in `<time datetime="16:30">`; punto e linea `aria-hidden`; "Dopo mezzanotte" letto prima del momento. Matita: "Modifica Aperitivo, 18.00". Interruttore con etichetta. Dopo Salva il fuoco torna sulla riga; dopo Elimina sulla seguente, o su "Aggiungi un momento".
- Sotto 1024 px la vista nascosta è `display:none`: nessun `id` doppio, un solo `h1`.
- Nell'anteprima la sezione ha titolo e `id` propri; nessun comando dentro.

## Controlli visivi di accettazione
1. 390 e 1440 px, chiaro e scuro, Giardino e Velluto: ora, punto e titolo sulla stessa riga; linea dal primo all'ultimo punto; niente di lato a 320 px.
2. Con 1, 7 e 40 momenti; titolo di 80 caratteri, luogo di 120, nota di 300: niente esce, le colonne restano ferme.
3. Nessuna icona sopra parola o numero. Nella pagina della coppia ore, titoli, chip e matite in colonna.
4. L'anteprima e la pagina vera sono uguali.
5. Pagina di chi viene solo al party: nessuna parola sul resto.
6. Riquadro in Inviti identico per misure a "Save the date".
