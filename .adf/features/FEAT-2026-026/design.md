# FEAT-2026-026 — Inviti digitali animati: UX/UI design

<!-- F2, forma finale. Rimanda al brief (AC/BR) senza ripeterlo. Obiezioni F1: reviews/f1-designer.md. Nomi finti ovunque. -->

Utenti: coppia non tecnica su telefono 320-390 px; invitati anche su telefoni vecchi. Tono: "tu", frasi brevi, niente gergo. Componenti shadcn, fogli come `LinkSheet`/`QueueSheet`.

## 1. Flussi

**0. Coppia, servizio email (uscita 1).** Opzioni → **Servizio email** → scelta → dati → prova → accendi (§2.8).

**A. Coppia, scegliere (uscita 2).** Invitati → scheda **Inviti** (tre blocchi in colonna, nessuna scheda dentro la scheda) → Riepilogo (solo numeri e azione) → Aspetto (Matrimonio | Party, stile, colori, anteprima, orari, ordine, frase) → Messaggi (chiuso). Nessun interruttore né conferma: l'invitato vede l'invito animato solo se la coppia gli ha mandato l'invito. Ogni modifica si salva subito, toast "Salvato" con "Annulla"; conflitto tra due partner come FEAT-2026-001 §4.1 (BR13).

**B. Coppia, dividere un gruppo (uscita 2, per prima).** Persone → riga del gruppo → "Come rispondono" (come `GroupModeDialog`) → scelta **Insieme / Ognuno per sé / Scegli tu**. Cambiare modo: conferma con numeri (§3.4). In "Scegli tu" si apre il foglio **Dividi il gruppo**: una scheda per invito, ogni persona in una sola; si sposta con "Sposta in…" (elenco a scelta, niente trascinamento). "Aggiungi un invito" crea una scheda vuota. Un invito rimasto senza persone si toglie dopo conferma. Nell'elenco Persone il gruppo diventa una testata con **una riga per invito** (nomi, un solo segno, "Manda l'invito").

**C. Coppia, mandare in chat (uscita 3).** Riga di un invito → **Manda l'invito** → foglio: anteprima esatta e subito la preparazione del video (percentuale, Annulla). Pronto: un solo pulsante **Manda l'invito** → condivisione del telefono con video + testo e link come didascalia → "Condiviso il {data}" con Annulla. Variante: "Manda solo il messaggio", che conta anch'esso come invito mandato. Da qualunque punto: "Inviti mandati".

**D. Coda "Invia i link".** Come oggi, più **Con il video** (acceso): il foglio di C per ognuno, il video successivo preparato in anticipo; spento, il solo messaggio.

**E. Email.** Riga → **Manda per email**; scheda Inviti → **Manda a tutti** → conferma con numeri → invio uno alla volta → esiti per persona.

**F. Invitato.** Link → invito chiuso → "Apri" → animazione → aperto → "Rispondi" → risposte. Sempre: "Salta"/Esc.

## 2. Schermate e stati

### 2.1 Scheda Inviti (coppia)
Blocchi: **Riepilogo** (conteggio "Mandati 12 · Da mandare 40 · Da rimandare 2"; "Manda a tutti" solo con email accese; suggerimento "Per provare, aggiungi un invitato finto con la tua email e mandagli l'invito.") · **Aspetto** · **Messaggi** (chiuso).

Aspetto, dall'alto: scelta a due pulsanti **Matrimonio | Party** (gruppo radio) → 3 carte stile (radio, nome scritto, bordo spesso e segno sul scelto) → 4 varianti (radio: due pallini + nome) → **frase dell'invito** con pulsanti che inseriscono i dati → anteprima (§2.2) → "Ora della cerimonia" e "Ora del party" (facoltative, `HH:MM`) → "Chi viene per primo". Messaggi: messaggio in chat per l'evento scelto (editor di `email-texts`); **oggetto e testo email solo dall'uscita 4**. Per uscita: 2, Riepilogo con il solo suggerimento; 3, conteggi, "Manda l'invito" e archivio; 4, "Manda a tutti".

| Stato | Cosa si vede |
|---|---|
| Caricamento | scheletro dei tre blocchi; `aria-busy` |
| Vuoto, senza invitati | anteprima con "Nomi di esempio, non sono veri"; "Manda a tutti" assente |
| Vuoto, senza sposi | "Manda l'invito" disattivato: "Scrivi almeno il nome di uno sposo per mandare gli inviti." con link "Vai a Opzioni" |
| Senza data (periodo o non scelta) | riga di avviso in Riepilogo: "La data non è ancora scelta: l'invito dirà Data da confermare. Video ed email non partono." + "Vai a Scelte" |
| Senza luogo | "Il luogo non è ancora scelto: l'invito dirà Luogo da confermare." (invio permesso dopo un avviso) |
| Errore di salvataggio | `role="alert"`: "Non sono riuscito a salvare. Riprova." + "Riprova"; il campo mantiene il testo |
| Conflitto tra partner | come `ResponseConflict` |
| Sola lettura (`guests/read`) | tutto visibile, nessun pulsante di modifica o invio; riga "Puoi vedere gli inviti, non cambiarli." |
| Email spente | niente "Manda per email" né "Manda a tutti"; riga: "Le email agli invitati non sono accese. Puoi mandare il link in chat; le accendi in Opzioni." con link a "Servizio email" |
| Frase non valida | sotto il campo, `role="alert"`: "«{x}» non lo conosco: scegli dai pulsanti." · "Troppo lunga: massimo {n} caratteri." · "La frase usa {dato}, che non c'è ancora. Toglilo o aggiungi il dato."; non si salva |

### 2.2 Anteprima
Riquadro 4:5, max 60 dvh, animazione con i dati veri. Sopra: "Anteprima per {nomi}" e l'elenco "Per chi" (senza invitati "Nomi di esempio, non sono veri"). Pulsanti **Rivedi** e **A tutto schermo**. Parte da sola solo senza "riduci movimento"; altrimenti carta ferma e "Rivedi" anima su richiesta.
Stati: caricamento "Preparo l'anteprima…" (carta ferma già visibile) · errore o senza WebGL: carta ferma + "L'animazione non parte su questo telefono. Questa è la versione ferma, la stessa che vedranno gli invitati." · oltre 12 nomi: avviso §2.5.

### 2.3 Persone: riga di un invito
Ogni riga: nomi (tutti), **un solo segno** nell'ordine di AC16 (Da rimandare › Non partita › Non sappiamo se è partita › Condiviso il {data}), motivo scritto sotto, pulsanti "Manda l'invito" / "Manda per email". Chi ha avuto solo il link prima di R-19 non è "Da rimandare": la riga dice "Ha il link di prima: mandandogli l'invito vedrà l'invito animato." e il link resta quello di oggi (pagina di oggi).
Motivi di "Da rimandare" (testo vero, sempre): "Aveva la data 12 giugno 2027" · "Aveva il luogo Villa Aurora" · "Aveva le ore 16.30" · "I nomi sono cambiati" · "Non c'era {nome}" (una sola persona aggiunta; con più, "I nomi sono cambiati"). Distinto da "Il link non funziona più" (segno proprio già di oggi; qui il pulsante dice "Nuovo link"). Per "Da rimandare" il pulsante resta "Manda l'invito" (il link è valido, non se ne crea uno).

### 2.4 Foglio "Manda l'invito" (chat)
Wireframe:
```
+--------------------------------+
| Manda l'invito              [x]|
| Anna, Luca e Sofia             |
|  +--------------------------+  |
|  |  anteprima esatta (4:5)  |  |
|  |           [Rivedi]       |  |
|  +--------------------------+  |
| Preparo il video… 40%          |
| [=====-----------]   [Annulla] |
| Tieni aperta questa pagina.    |
|                                |
| Messaggio                      |
| Ciao Anna, Luca e Sofia, ...   |
| [Copia messaggio]              |
|                                |
| [      Manda l'invito       ]  |  (disattivo finché non è pronto)
| [ Manda solo il messaggio ]    |
| > Inviti mandati (2)           |
+--------------------------------+
```
Il pulsante grande sta sempre nello stesso punto; il testo si cambia in Messaggi, non qui. Sola lettura: il foglio non c'è, "Inviti mandati" sì. Il testo si copia **nello stesso tocco** della condivisione (non prima); sotto il pulsante: "Se sotto il video manca il testo, incollalo: lo copio quando tocchi Manda l'invito." e, dopo il tocco, solo se la copia è riuscita, "Se sotto il video manca il testo, incollalo: è già copiato." Dopo la condivisione completata: riga `role="status"` "Condiviso il 14 giugno" con "Annulla".
**Cosa apre il link:** l'invito animato solo per un link la cui consegna è registrata (video, messaggio con link o email, anche "Manda solo il messaggio" e "Copia messaggio", che porta il link: se dal foglio non è ancora partito nulla conta come messaggio mandato, dopo un invio copia e basta); gli altri link, anche già mandati, aprono la pagina di oggi.

| Stato | Testo / comportamento |
|---|---|
| Preparazione | "Preparo il video… {n}%", `role="progressbar"` con valore; Annulla; "Tieni aperta questa pagina"; schermo acceso se il browser lo permette |
| Oltre 60 s | "Ci sta mettendo troppo. Puoi mandare solo il messaggio." con "Manda solo il messaggio" in evidenza; la preparazione continua |
| Pronto | "Video pronto" (`status`), pulsante attivo |
| Condivisione | "Un attimo…" |
| Completata | "Condiviso il {data}" + Annulla (toglie segno e copia in Inviti mandati) |
| Non riuscita | `alert`: "Non è partito. Riprova o scarica il video." + "Scarica il video" |
| Browser senza video | "Questo browser non riesce a creare il video. Il messaggio con il link apre comunque l'invito animato." + "Manda solo il messaggio" |
| File non condivisibili | "Scarica il video" + testo copiato + "L'ho mandato" (solo questo scrive "Condiviso") |
| Senza data | "Senza data non posso fare il video. Scegli la data, oppure manda solo il messaggio." + "Vai a Scelte" |

**Inviti mandati** (disclosure nel foglio del destinatario): una riga per invio, "14 giugno, 18.40 · Chat · per Anna, Luca e Sofia · da Jolanda"; email: "· Email a anna@example.test". Tocco → vista "Com'era": banner "Così è partito il 14 giugno. Non contiene il link." + animazione ridisegnata con i dati di allora + testo + **Rivedi**. Invio del solo messaggio: "Hai mandato solo il messaggio" + testo. Email di esito incerto: "Non sappiamo se è partita". Persona eliminata: "1 persona eliminata" al posto del nome. Vuoto: "Non hai ancora mandato nessun invito a questa persona." Sola lettura: uguale, senza comandi.
Invio senza copia (uscita 2): "Mandato il {data}. Di questo invio non c'è una copia da rivedere."
Testo ritoccato a mano tolto con una persona: "Il testo non c'è più: conteneva il nome di una persona eliminata."

### 2.5 Nomi: da 1 a 12 e oltre (BR1)
Sempre i nomi di battesimo di tutte le persone, prima gli adulti, poi i bambini, poi i neonati, "Marta, Luca, Sofia, Leo e Nina", a capo liberi, mai il nome del gruppo, mai tagliati. Misura in frazione della larghezza W della carta (stessa regola in pagina, video 720 px ed email GIF 360 px):

| Nomi | Corpo | In pagina 320 px | GIF 360 px | Video 720 px |
|---|---|---|---|---|
| 1-2 | 9 % W | 29 px | 32 px | 65 px |
| 3-4 | 7,5 % | 24 | 27 | 54 |
| 5-6 | 6,5 % | 21 | 23 | 47 |
| 7-9 | 5,8 % | 19 | 21 | 42 |
| 10-12 | **5,2 % (minimo leggibile)** | 17 | 19 | 37 |
| oltre 12 | scende fino a 4 % W (13 px a 320) | | | |

**Ordine:** dentro un invito, accanto a ogni nome (riga dell'invito e foglio di divisione) **Sposta su** e **Sposta giù** per cambiarlo (es. "Marta e Luca"), solo dentro la stessa fascia; lo stesso ordine ovunque: anteprima, pagina, video, email, archivio. Regole: blocco nomi al massimo 32 % dell'altezza; larghezza 84 % di W; interlinea 1,25; un nome lungo ("Maria Grazia", "D'Amico") non si spezza a metà, va a capo intero. Oltre 12 nomi, prima di mandare: avviso "Qui ci sono {n} nomi: nell'invito saranno piccoli." con **Dividi il gruppo** (apre §2.7) e **Mandalo lo stesso**.
### 2.6 Invitato: `/rsvp/[token]`
Se alla coppia non risulta mandato l'invito di questo link: pagina identica a oggi.

| Fase | Cosa si vede e fa |
|---|---|
| **Chiuso** | strato a tutto schermo con busta e nomi (HTML vero, subito), "Apri" (min 44 px, centrale) e "Salta" (in alto a destra). Le risposte sono già pronte sotto (`inert`) |
| **Caricamento animazione** | parte subito dopo che la busta è visibile (mai dopo il tocco). "Apri" funziona sempre: se il motore non è pronto, aspetta fino a 5 s dal tocco, poi versione ferma |
| **Apertura** | animazione circa 10 s; "Salta" resta; nessuna barra |
| **Aperto** | si ferma sull'invito leggibile; pulsanti **Rispondi** e, se serve, **Vedi anche l'invito al party** |
| **Risposte** | lo strato si chiude, focus sul titolo della pagina; in alto sempre **Rivedi l'invito** |
| **Versione ferma** | carta HTML/CSS già aperta (stile, colori), gli stessi contenuti, **Rispondi** sotto; senza JavaScript la carta sta sopra e le risposte sotto, nessuno strato |
| **Già risposto / risposte chiuse / ritorno dalla lista nozze** | pagina di oggi con "Rivedi l'invito" in alto; "Rivedi l'invito" apre lo strato già aperto con "Rispondi" |
| **Gruppo misto** | si apre l'invito al matrimonio con "Vedi anche l'invito al party" (cambia il contenuto dello strato, focus sul titolo); nell'altro "Vedi anche l'invito al matrimonio". `?invito=party` apre prima il party. Nomi: solo quelli di ciascun invito |
| **Senza data / luogo** | righe "Data da confermare", "Luogo da confermare"; frase con un dato mancante: si mostra quella predefinita |
| **Link non valido** | pagina neutra di oggi |
| **Indietro** | esce dalla pagina come oggi (nessuna voce di cronologia aggiunta) |

Contenuti dell'invito, sempre in quest'ordine: frase · nomi · sposi (nell'ordine scelto, "Jolanda e Tito") · data · "ore 16.30" (se c'è) · luogo. Party: "dalle 21.30". Con scadenza non passata: riga "Risposte entro il 12 giugno." sopra "Rispondi". Solo party con ora: ora e luogo veri al posto di "Ora e luogo te li dicono gli sposi." (BR7).
"Salta" in alto a destra; in fondo "Rispondi" e, sotto, "Vedi anche l'invito al party".

### 2.7 Dividere un gruppo
Foglio "Dividi il gruppo" (modo "Scegli tu"), dall'alto: "Ogni persona è in un solo invito. Ogni invito ha il suo link." · una scheda per invito, "Invito 1 (3)" con **Togli**, e per ogni persona nome + "Sposta in [Invito 1]" · **Aggiungi un invito** · **Salva la divisione**.
"Come rispondono" mostra prima le tre scelte (radio); "Scegli tu" porta al foglio sopra. Conferma al salvataggio o al cambio di modo (AlertDialog): "Cambiando, {n} link già mandati smettono di funzionare e ne servono {m} nuovi. Le risposte date restano alle persone." / **Cambia** / **Non ora**. Senza link già mandati la conferma non c'è. Stati: cestino non compare; sola lettura senza comandi; errore "Non sono riuscito a salvare la divisione. Riprova."; persona aggiunta dopo: scheda "Invito {n}" con "Nuova: non è ancora in un invito scelto da te".

### 2.8 Servizio email (Opzioni, sotto "Testi delle email"; "Da dove partono le email dell'app.")
Dall'alto: **stato** → scelta **Gmail | Resend, con un dominio vostro** (radio) → campi → azioni → "Aiuto" apre la guida passo passo.
- **Gmail:** "Indirizzo Gmail" · "Password per le app" (aiuto: "Sono 16 lettere e le crea Google. Non è la password della tua casella.") · "Nome di chi scrive".
- **Resend:** "Chiave di Resend" · "Indirizzo sul vostro dominio" · "Indirizzo a cui rispondono" · "Nome di chi scrive".
- Password o chiave salvata: campo assente, "Salvata il 3 dicembre" + **Scrivine una nuova**; solo allora compare "Il tuo codice d'accesso". Mai mostrata, nemmeno a chi l'ha scritta.
- **Mandami una prova** (principale); se riesce: **È arrivata, accendi Gmail**. Nome e risposta si salvano con **Salva**, senza prova. Dall'uscita 4: "Email agli invitati al giorno" (300 o 80).

| Stato | Testo |
|---|---|
| Spente | "Le email sono spente." |
| Accese | "Le email partono da Gmail, da sposi@example.test." + **Spegni le email** |
| Prova in corso | "Mando la prova…" (`status`), pulsanti fermi |
| Prova riuscita | "Prova mandata a {tua email}. Se è arrivata, accendi; guarda anche nello spam." |
| Prova fallita (`alert`; "Resta tutto com'era.") | "Google non accetta questa password: ricontrolla le 16 lettere." · "Resend non accetta questa chiave." · "Il dominio non è ancora verificato in Resend." · "Non riesco a collegarmi. Riprova." · "Non so se è partita. Guarda la posta e riprova." |
| Codice sbagliato, conflitto | come "Il tuo accesso"; come `ResponseConflict` |
| Accese ma guaste | "Le email non partono più: Google rifiuta la password. Scrivine una nuova." In Home: "Le email non partono." + "Controlla" |
| Password illeggibile | "Non riesco più a leggere la password salvata. Scrivila di nuovo." |
| Gestite fuori dall'app, database fermo | "Le email sono gestite da chi ha installato l'app." · "Non riesco a leggere le impostazioni. Riprova." |

Conferme: cambio, "Da adesso le email partono da Resend. I dati di Gmail restano salvati." · **Spegni le email**, "Niente promemoria, e «Hai dimenticato il codice?» non manderà il link." · **Togli la password**, "La cancello dall'app. Se è il servizio in uso, le email si spengono."

## 3. Conferme, copy e messaggi (testo esatto)

### 3.1 Invito e link di prima
Nessuna accensione. Riepilogo: "Mandati {n} · Da mandare {m} · Da rimandare {k}". Riga di chi ha il link di prima: "Ha il link di prima: mandandogli l'invito vedrà l'invito animato." Suggerimento: "Per provare, aggiungi un invitato finto con la tua email e mandagli l'invito."

### 3.2 Aspetto
Stili: Ceralacca · Fioritura · Fedi · Nero e oro · Champagne · Luci in giardino. Varianti Matrimonio: Salvia e rosso, Cipria e bordeaux, Azzurro e blu, Avorio e oro (Ceralacca); Pesca, Rosso, Bianco e verde, Glicine (Fioritura); Seta avorio, Seta cipria, Seta salvia, Seta blu notte (Fedi). Party: Nero e oro, Bordeaux e oro, Blu notte e oro, Smeraldo e oro; Ambra, Rosé, Blu notte, Smeraldo; Tramonto, Notte blu, Crepuscolo, Ora verde. Nota fissa sotto gli stili: "Stile e colori valgono per tutti gli inviti di questo evento." Pulsanti dati: Nomi · Data · Luogo · Ora · Voi · Sposi (inseriscono il dato nel punto del cursore); "Torna al testo predefinito". Orari: "Ora della cerimonia (facoltativa)" · "Ora del party (facoltativa)" · "Chi viene per primo".
### 3.3 Invio e archivio
Coda: "Con il video", aiuto "Spento: manda solo il messaggio con il link; conta come invito mandato." Interrotta: "Riparti da chi manca ({n})".

### 3.4 Email
Conferma (AlertDialog con scorrimento interno): titolo "Mandare le email?" · "{g} gruppi, {e} email. Oggi ne partono {o}; le altre {r} dopo le {ora} di domani." · "Chi resta fuori" per motivo con conteggio: Senza indirizzo · Già inviata · Hanno detto No · Non sappiamo se è partita · Link revocato · **Vedi chi riceve** (persone e indirizzi con casella per togliere; ogni riga ha "Anteprima email") · "Prima del primo invio a tutti, prova con un invitato finto con la tua email." · pulsante **Manda {n} email** / **Non ora**. Invio: barra "12 di 58 · Anna, Luca e Sofia" (`progressbar`), **Interrompi**, "Tieni questa pagina aperta e in primo piano." Interrotto: "Fermo a 12 di 58." + **Riprendi ({n} rimasti)**. Limite: "Oggi ne sono partite {n} su {limite}. Gli altri {m} li puoi mandare dopo le {ora} di domani." {limite} lo dà l'app secondo il servizio in uso (Gmail o Resend), mai scritto a mano nei testi; vale anche in "{o}" della conferma. Esiti: "Inviata il {data}" · "Non partita: {motivo}" + **Riprova** · "Non sappiamo se è partita" + **Manda di nuovo** (conferma: "Potrebbe riceverla due volte. Mandare di nuovo?" / "Manda di nuovo" / "No"). Fine: "Partite {n}, non partite {m}" con "Vedi quali". Altro partner in contemporanea: "Sta già mandando {nome}. Aspetta che finisca."

### 3.5 Invitato
Apri · Salta · Rispondi · Rivedi l'invito · Vedi anche l'invito al party · Vedi anche l'invito al matrimonio.

## 4. Carta ferma e colori (AC7)
Una carta HTML/CSS per stile (motivo in SVG inline, nessun file esterno), tutti i colori da variabili CSS impostate dall'unica scelta della coppia: `--inv-bg` fondo, `--inv-ink` frase e nomi, `--inv-accent` sposi/data/luogo/etichette, `--inv-edge` bordo e motivo (solo decorativo), `--inv-seal` sigillo o fregio. Il pulsante "Rispondi" usa `--inv-accent` come fondo con `--inv-bg` come testo, ≥ 44 px.
L'ultimo fotogramma di video ed email ha i colori della carta.

**Regola di contrasto:** ogni coppia testo/fondo della carta (`ink`/`bg`, `accent`/`bg`, `bg`/`accent` per il pulsante) ≥ 4,5:1, calcolato da un test su tutte le 24 varianti, anche per il testo grande. Valori di partenza (contrasti calcolati dal designer; il test decide):

| Stile / variante | `bg` | `ink` | `accent` |
|---|---|---|---|
| Ceralacca: Salvia e rosso · Cipria e bordeaux · Azzurro e blu · Avorio e oro | #f4ecdf (tutte) | #3b2a18 | #7d000e · #4a0410 · #0e2350 · #7a5214 |
| Fioritura: Pesca · Rosso · Bianco e verde · Glicine | #f0d6ca · #eadac8 · #cbd4c3 · #ddd4e4 | #5b352c · #4d1a1c · #34432f · #40304f | #7a4128 · #8c0d1d · #46553a · #5e3d7a |
| Fedi: Seta avorio · cipria · salvia · blu notte | #e9dfd1 · #e8cdc5 · #b9c4b2 · #13203c | #4d3922 · #5a2c28 · #24321f · #f3e6cb | #7a4f12 · #7a3d22 · #3f2f0c · #f0c678 |
| Nero e oro: Nero · Bordeaux · Blu notte · Smeraldo | #14100e · #38081a · #0d1d3d · #083025 | #f6e7c6 | #e0ab5b |
| Champagne: Ambra · Rosé · Blu notte · Smeraldo | #1d0f07 · #34101c · #101e3a · #082c22 | #fbe9c9 | #f0b95a (Rosé #f3a08c) |
| Luci: Tramonto · Notte blu · Crepuscolo · Ora verde | #14304a · #0a1636 · #261d4c · #0a2f35 | #fff3dc | #f0bd86 · #9fb6e6 · #f2b79c · #e6cd90 |

Calcolati: tutti ≥ 4,5:1 (minimo circa 5).

I pallini e i motivi sono decorativi: il nome della variante è sempre scritto. Una variante che non supera il test non si rilascia.

## 5. Email (AC14)
Messaggio HTML a una colonna di 600 px, tabelle, ordine:
1. Oggetto: dalla frase dell'evento (con "Aggiornato: " se rimandata per dati cambiati).
2. **Animazione** GIF 360 px di larghezza, `width:100%;max-width:360px`, centrata; testo alternativo = frase, nomi, data e luogo ("Invito al matrimonio di Jolanda e Tito: Marta, Luca, Sofia, Leo e Nina. 12 giugno 2027, Villa Aurora, Siena."). Il primo fotogramma ha già i nomi.
3. **Testo dell'email** (frase di BR5), poi in testo vero: data, "ore 16.30" se c'è, luogo, "Risposte entro il 12 giugno." se c'è.
4. **Pulsante** "Apri l'invito" (≥ 44 px di altezza, larghezza piena sotto i 480 px, colori della carta, sfondo del pulsante come tabella, funziona senza immagini), e sotto un collegamento in chiaro con lo stesso indirizzo.
5. Riga fissa: "Per accettare o rifiutare usa il pulsante: non serve rispondere a questa email."
6. Piè: "Ti scriviamo da parte di Jolanda e Tito." Nessun altro destinatario visibile.
Immagini bloccate: restano alt, frase, nomi, data, luogo, pulsante: nulla va perso. Outlook: primo fotogramma, stesso resto. Parte solo testo con le stesse informazioni. Contrasto del testo sulla pagina bianca ≥ 4,5:1; i colori della carta stanno solo nel pulsante e nella GIF. Il party porta `?invito=party`.

## 6. Accessibilità
- Invito = testo vero nel DOM, letto una volta; canvas `aria-hidden`; nessuna `aria-live` per l'animazione. Strato: `role="dialog"`, `aria-modal`, `aria-labelledby` sul titolo (frase), pagina sotto `inert`.
- Ordine del tab nello strato: Salta → Apri; poi Salta → Rispondi → Vedi anche…. Dopo "Apri" il focus va al testo dell'invito (`tabIndex=-1`); dopo "Rispondi", "Salta" o Esc al titolo della pagina. Tab non esce dallo strato. Con "Vedi anche…" il focus va al titolo del nuovo invito. Dopo "Rivedi l'invito" il focus ritorna al pulsante che ha aperto.
- Riduci movimento: carta ferma subito, "Rivedi" resta un comando. Nessun lampeggio oltre 3/s.
- Coppia: stili e varianti come gruppi radio (frecce, Tab entra una volta), etichetta sempre scritta. Pulsanti dati con `aria-label` "Inserisci {dato}". Fogli e dialoghi con titolo, focus iniziale sul primo elemento utile, ritorno del focus al pulsante di partenza (`useFocusReturn` esistente).
- Annunci: avanzamento video, "Video pronto", "Condiviso il…", "Copiato" in `role="status"` (educato, non a ogni percentuale: ogni 25 %); errori `role="alert"`; "12 di 58" annunciato ogni 5 invii e a fine.
- Bersagli ≥ 44 px (anche "Salta", caselle, "Sposta in…"). Mai solo colore. Contrasto UI 4,5:1 testo, 3:1 bordi.
- Fuoco nel foglio chat, come nel disegno, dall'alto in basso.

## 7. Responsive
Telefono 320-390 px è il caso principale: blocchi in colonna, nessuno scorrimento orizzontale. Da 768 px Aspetto va su due colonne (scelte | anteprima in vista). Fogli come `Sheet` esistente. L'invito usa 100 dvh con aree sicure; in orizzontale due colonne (frase e nomi | data e luogo), nomi mai sotto il minimo di §2.5, la pagina scorre.

## 8. Componenti
| Esigenza | Riuso | Nuovo |
|---|---|---|
| Scheda Inviti | `Tabs` in `src/features/guests/GuestsScreen.tsx` (terza voce "Inviti", accanto a Persone e Tavoli) | no |
| Interruttore, radio, avanzamento, scelta | `src/components/ui/switch`, `radio-group`, `progress`, `select`, `checkbox`, `button`, `alert` | no |
| Fogli, conferme, toast | `sheet`, `alert-dialog`, `sonner`; modello `src/features/rsvp/LinkSheet.tsx`, `QueueSheet.tsx` | no |
| Come rispondono, cambio modo | `src/features/rsvp/GroupModeDialog.tsx` | esteso con "Scegli tu" |
| Condivisione, copia | `src/features/rsvp/ShareActions.tsx` | video+didascalia dentro |
| Editor delle frasi, contatori | `src/features/email-texts/` (`FieldWithCounter`, `EmailPreview`, pulsanti dati) | adattato |
| Pagina invitato, risposte | `src/features/rsvp/public/RsvpShell.tsx`, `RsvpHeader.tsx` | `InviteStage` (strato, WebGL tenuto fuori dal resto) |
| Carta ferma | — | `InviteCard` (HTML/CSS, variabili del §4) |
| Scelta stile e colori | `radio-group` | `StylePicker` (carte + varianti) |
| Anteprima con "Rivedi" | — | `InvitePreview` (riuso in foglio chat e archivio) |
| Dividi il gruppo | `select`, `sheet` | `SplitGroupSheet` |
| Archivio | `sheet`, elenco | `SentInvites` |
| Layout email | `src/lib/email/templates/layout.ts` | blocco `inviteEmail` |

## 9. Verifiche visive (a fine di ogni uscita, 320 e 390 px, axe pulito, solo nomi finti). Pagina dell'invitato in locale prima del merge; in produzione, con un invitato finto e la tua email.
**Uscita 1, servizio email**
- [ ] Spente, prova fallita e riuscita, accese, guaste, cambio di servizio, togli la password; la password non si vede mai.
**Uscita 2, pagina**
- [ ] Scheda Inviti: tre blocchi, nessuno scorrimento orizzontale, Riepilogo con numeri e suggerimento (nessun interruttore), riga "Ha il link di prima", caso senza data e senza sposi, sola lettura; ordine dei nomi con Sposta su/giù (adulti, bambini, neonati).
- [ ] Le 6 carte e le 24 varianti: nome scritto, scelta ricordata, anteprima con nomi veri e di esempio; "Rivedi", "A tutto schermo".
- [ ] Divisione gruppo: tre scelte, "Scegli tu" con sposta, conferma con numeri, una riga per invito.
- [ ] Nomi: 1, 2, 5, 12 e 13; "Zoë", "D'Amico", "Łukasz"; mai tagliati, 12 nomi ≥ 16 px a 320 px.
- [ ] Invitato: chiuso → apri → aperto → risposte con focus giusto, Salta, Esc, Indietro; già risposto con "Rivedi l'invito"; gruppo misto e `?invito=party`; link non mandato come invito = pagina di oggi.
- [ ] Versione ferma: riduci movimento, senza WebGL, senza JavaScript, 5 s senza partenza; tutte le 24 combinazioni leggibili (test dei contrasti verde).
**Uscita 3, chat**
- [ ] Foglio: anteprima, avanzamento, Annulla, 60 s, pronto, un solo tocco su "Manda l'invito", testo copiato, "Condiviso il…" con Annulla; senza condivisione file: "Scarica il video" e "L'ho mandato".
- [ ] Errori: video non supportato, condivisione non riuscita, senza data.
- [ ] "Manda solo il messaggio" conta come mandato (il link apre l'invito). "Inviti mandati": riapertura com'era dopo aver cambiato data, nomi, stile; solo messaggio; persona eliminata.
- [ ] Coda con e senza video, interrotta e ripresa; "Da rimandare" con motivo, un solo segno per riga.
**Uscita 4, email**
- [ ] Conferma: numeri, esclusi per motivo, "Vedi chi riceve" con caselle e anteprima, limite del giorno preso dall'app (Gmail e Resend), pulsante col numero; email spente senza comandi.
- [ ] Invio a tutti: "12 di 58", Interrompi, Riprendi, un errore che non ferma gli altri; esiti per persona; "Manda di nuovo" con conferma.
- [ ] Email in Gmail e Apple Mail del telefono del developer: GIF, testo, pulsante, riga fissa; immagini bloccate; nessun altro indirizzo visibile.
- [ ] Tastiera e lettore di schermo su fogli e strato; bersagli ≥ 44 px.
