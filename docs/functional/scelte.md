# Data e location

Data e location raccoglie le decisioni che dovete prendere. Il nome nel menu è cambiato, ma l'indirizzo della pagina è ancora `/scelte`: i vecchi collegamenti funzionano. In questa versione ce ne sono due: la **data** e la **location**. Ogni decisione ha una domanda, le opzioni candidate, un'opzione scelta (se c'è) e uno storico.

## Stati

- **Aperta**: non avete ancora scelto.
- **Presa**: avete scelto un'opzione.
- **Da rivedere**: avete riaperto la scelta.

## Sul telefono e sul computer

Sul telefono trovate prima l'elenco delle due scelte, **Data** e **Location**, poi la scelta aperta. Sul computer le due scelte stanno a sinistra e le opzioni a destra: passate dalla data alla location senza tornare all'elenco. Lo **Storico** sta sotto le due scelte, oppure a destra se lo schermo è molto largo. Su uno schermo stretto le due scelte stanno in alto, affiancate, e lo Storico in fondo.

## Data del matrimonio

Gli scenari di data che avete inserito all'onboarding sono le opzioni della decisione "Data". Ognuno è una data precisa o un periodo. Potete aggiungerne altri, anche contemporaneamente (per esempio settembre 2027, maggio–giugno 2028 e settembre 2028).

Per ogni scenario vedete:

- il badge di riferimento (provvisorio, definitivo o scartato);
- la location collegata, se c'è;
- le reazioni dei due partner ("Preferisco" o "Dubbioso"), visibili all'altro come indicazione;
- le azioni: "Imposta come riferimento", "Anteprima" e "Scegli questa data".

"Imposta come riferimento" serve a far calcolare il Percorso su quella data senza ancora sceglierla. "Scegli questa data" invece chiude la decisione: l'app mostra un riepilogo ("Le scadenze del Percorso si calcoleranno su questa data") e chiede conferma. Dopo la scelta gli altri scenari diventano "scartati" e la data è definitiva.

Una data prima del 3 settembre 2027 mostra un avviso, ma non vi blocca.

## Location

La location è una scelta a sé. Ogni opzione ha un nome, un comune, un link, delle note, pro e contro (con icone + e −) e i **costi**: il prezzo a persona e gli altri costi, con il totale stimato. Per confrontare le location tra loro ci sono **Costi a confronto** e **Confronta 2**, più sotto. Una data può essere **collegata** a una location candidata, e in quel caso la location compare ovunque compaia la data.

Se cancellate una location collegata, il collegamento si toglie da solo e lo storico lo registra. Una location scartata resta visibile come "(scartata)".

## Costi di una location

Nel foglio della location la sezione **Costi** sta dopo il link. Tutto il foglio si salva con un solo **Salva**.

**Prezzo a persona.** Tre campi facoltativi, in euro come in Soldi: **Adulti**, **Bambini** e **Neonati**.

- Bambini vuoto vuol dire "come gli adulti", e sotto il campo leggete "Vuoto: come gli adulti".
- Neonati vuoto vuol dire gratis, e sotto il campo leggete "Vuoto: gratis".
- Lo zero è un prezzo vero, diverso dal campo vuoto.

**Prezzo party a persona.** Sotto il prezzo a persona ci sono tre campi facoltativi, **Adulti**, **Bambini** e **Neonati**, per chi viene solo al party. Valgono le stesse regole: bambini vuoto come gli adulti, neonati vuoto gratis, zero è un prezzo vero. Con "0 se il party non costa; vuoto se non lo so." leggete il suggerimento. Se ci sono persone solo al party e il prezzo adulti è vuoto, il campo mostra "Manca il prezzo party: senza, il totale è incompleto.".

**Prezzo operatori.** Sotto il prezzo party c'è un campo facoltativo, **Prezzo operatori**, a persona: è il prezzo agevolato per fotografo, DJ e gli altri operatori che il fornitore porta. Lo scrivete una volta sola per tutta la categoria, non per ogni operatore. Gli operatori li inserite nei [Costi stimati](budget.md#operatori) di Soldi. Lo zero è un prezzo vero ("0 se non si paga"), il campo vuoto vuol dire "non lo so". Gli operatori non sono invitati: non cambiano il numero delle persone. Se ci sono operatori contati e il campo è vuoto, leggete "Manca il prezzo operatori: senza, il totale è incompleto.".

**Altri costi.** Ogni costo ha un nome (obbligatorio, fino a 80 caratteri), **Come si paga** e un importo.

- **A persona**: si moltiplica per gli adulti e per i bambini "Tutto". I neonati non contano. Per i bambini potete scrivere un **Importo bambini**: vuoto vuol dire come gli adulti. Sotto gli importi c'è l'interruttore **Conta anche chi viene solo al party**, spento per predefinito. Acceso, lo stesso importo vale anche per chi viene solo al party: adulti con l'Importo, bambini con l'Importo bambini (o come gli adulti se è vuoto), neonati mai. Il suo aiuto dice "Stesso importo, anche per i bambini. Neonati mai.". Con l'interruttore spento, chi viene solo al party non conta qui, come prima. Cambiando tipo, l'interruttore torna spento e nascosto, come l'Importo bambini.
- **Una volta sola**: una cifra unica, per esempio l'affitto della sala.
- **A quantità**: un prezzo unitario moltiplicato per una quantità che scrivete voi. Per esempio, gli ospiti che arrivano solo al party: **Prezzo unitario** € 40 e **Quantità** 30 danno "Ospiti solo al party · 30 × € 40 = € 1.200". La quantità è un numero intero da 0 a 9999 e non dipende dal numero di persone: cambiando il numero per le stime, l'importo non cambia. Non c'è un Importo bambini.

Con l'interruttore acceso, il costo a persona conta anche per chi viene solo al party, e si somma al **prezzo party**, come le altre voci del party. Se il prezzo party è vuoto e c'è almeno un costo così, il foglio dice "Manca il prezzo party. Se è già tutto nei costi, scrivi 0.": zero vuol dire che il party non costa in più e che i costi lo coprono già. Senza costi così il messaggio è quello di sempre: "Manca il prezzo party: senza, il totale è incompleto.".

**Da un costo a quantità al prezzo party.** Se avevate scritto un costo "A quantità" per gli ospiti solo al party, scrivete il prezzo party nella sezione Prezzo party e poi togliete il costo o spegnete "Contalo nel totale". L'app non cambia nulla da sola: nel foglio della location compare un avviso, che conta le persone solo al party, per non farle contare due volte.

**Da un costo a quantità agli operatori.** Se avevate scritto un costo "A quantità" per fotografo, DJ o altri operatori (per esempio "Pasti operatori"), passate alla voce dedicata: inserite gli operatori nei Costi stimati, scrivete il prezzo operatori nella location, poi togliete il costo a quantità o spegnete "Contalo nel totale". L'app non cambia nulla da sola. Con operatori contati e un costo "A quantità" il foglio mostra un solo avviso informativo, che non blocca il salvataggio: "Hai 5 operatori. Se un costo a quantità li conta già, non contarli due volte." (con un solo operatore: "Hai 1 operatore. Se un costo a quantità lo conta già, non contarlo due volte."). Se ci sono anche persone solo al party, l'avviso le nomina entrambe: "Hai 30 persone solo al party e 5 operatori. Se un costo a quantità li conta già, non contarli due volte.".

Non c'è un tipo preselezionato: dovete scegliere. Con **Contalo nel totale** acceso (il predefinito) il costo entra nel totale. Spento, diventa "Solo se lo vuoi" e resta fuori dal totale.

Con "A quantità" compaiono sotto i campi la riga del calcolo, appena prezzo e quantità sono scritti, e la nota "Non cambia con il numero di persone.". Se ci sono persone solo al party e almeno un costo "A quantità", il foglio mostra un solo avviso informativo: "Hai N persone solo al party. Se un costo a quantità le conta già, non contarle due volte.". Non blocca il salvataggio. Se la quantità è vuota o non è un intero da 0 a 9999, il messaggio è accanto al campo: "Scrivi la quantità, ad esempio 30." oppure "La quantità è un numero intero da 0 a 9999.". Cambiando tipo restano solo i campi del tipo scelto: il prezzo scritto resta, l'importo bambini, l'interruttore e la quantità no.

Potete inserire fino a 30 costi per location: il contatore ("3 di 30 costi") vi dice a che punto siete. Eliminare un costo non chiede conferma, ma niente è salvato finché non premete **Salva**. Se una riga ha un errore, il messaggio è accanto a quella riga, per esempio "Scrivi il nome del costo" o "Scegli come si paga".

Se la pagina è rimasta aperta su una versione precedente dell'app e la location ha dei costi che quella versione non conosce (per esempio un costo "A quantità" o un costo con "Conta anche chi viene solo al party"), il salvataggio si ferma con questo avviso: "Questa location ha costi che questa pagina non conosce, quindi non è stata salvata. I costi sono al sicuro: ricarica la pagina e riprova." Se la pagina è molto vecchia, il messaggio può parlare solo di costi «A quantità»: i costi sono al sicuro comunque. Il foglio resta aperto con quanto avete scritto. Ricaricando la pagina perdete il testo nel foglio: se vi serve, copiatelo prima.

## Numero per le stime

Il numero di persone per il calcolo è uno solo per tutto il matrimonio: vale per tutte le location e per entrambi. Lo scegliete con **Cambia**, accanto al numero, tra tre fonti:

- **La lista invitati**: le persone vive in Invitati, per adulti, bambini e neonati, sposi compresi. Chi ha risposto "no" non conta.
- **Chi ha detto sì**: solo le risposte "sì" alla presenza (vedi [Conferme di presenza](conferme-di-presenza.md)). Gli sposi risultano sempre "sì", quindi entrano anche qui.
- **Scrivo io i numeri**: tre numeri interi, da 0 a 9999.

Il numero ha due parti: **Tutto** e **Solo al party**, ognuna con adulti, bambini e neonati. Le fonti "La lista invitati" e "Chi ha detto sì" dicono per esempio "per 92 persone + 30 solo al party"; con zero persone solo al party si legge "per 92 persone", come prima. In "Scrivo io i numeri" i campi solo al party sono facoltativi: vuoti vuol dire 0.

Finché non scegliete, la fonte è quella predefinita, segnata "(predefinita)": la lista invitati, se ha almeno una persona. Altrimenti è "Scrivo io i numeri", precompilato con la fascia di invitati indicata all'inizio: "Fino a 50" dà 50 adulti, "Da 50 a 80" dà 80, "Da 80 a 120" dà 120. "Oltre 120" dà 120 e vi chiede di correggerli. Con "Non lo so ancora" i campi restano vuoti. I numeri precompilati non si salvano finché non scegliete una fonte.

Gli sposi contano nella stima. Ma se sulla lista non c'è nessun altro invitato oltre a loro, la lista è vuota: la fonte predefinita resta "Scrivo io i numeri", precompilato con la fascia, come prima di aggiungere invitati. Con altri invitati, la lista conta anche gli sposi.
"Scrivo io i numeri" conserva i suoi numeri anche quando passate a un'altra fonte. Dopo un cambio compare "Cambiato da" con il nome di chi l'ha fatto: vince l'ultimo salvataggio. Il cambio del numero non entra nello storico della scelta. I totali si aggiornano alla prossima apertura della pagina, perché il totale non viene mai salvato.

Se il vostro account non può leggere gli invitati, il numero è "Numero non disponibile" e l'app non calcola il totale.

## Totale stimato

Su ogni card di location c'è il **Totale stimato**, con il numero di persone e la fonte, per esempio "Totale stimato € 9.600 · per 92 persone". È la somma di:

- i prezzi a persona, per le sole persone "Tutto": adulti per il prezzo adulti, bambini per il prezzo bambini (o come gli adulti), neonati per il prezzo neonati (o gratis);
- i prezzi party, per le persone solo al party: adulti per il prezzo party adulti, bambini per il prezzo party bambini (o come gli adulti), neonati per il prezzo party neonati (o gratis);
- i costi "A persona" contati, per le sole persone "Tutto"; con "Conta anche chi viene solo al party" acceso, anche per gli adulti e i bambini solo al party;
- i costi "Una volta sola" contati;
- i costi "A quantità" contati, come prezzo unitario × quantità: non dipendono dal numero di persone;
- gli operatori contati, come prezzo operatori × numero di operatori (vedi la sezione Operatori nel totale più avanti).

Se ci sono costi spenti, la card mostra anche "Con gli extra a scelta: € 13.000". **Mostra il calcolo** apre il dettaglio riga per riga, per esempio "80 adulti × € 95 = € 7.600" o "Open bar · 80 adulti × € 10 + 10 bambini × € 5 = € 850" o "Ospiti solo al party · 30 × € 40 = € 1.200". Le righe party ci sono solo se il numero è più di zero: "Party · 30 adulti × € 40 = € 1.200", con bambini e neonati solo se sono più di zero.

Un costo a persona con "Conta anche chi viene solo al party" acceso ha una riga sua, che dice le persone a tutto e quelle solo al party: "Confettata · 92 persone a tutto + 30 solo al party: 80 adulti × € 5 + 12 bambini × € 3 + 25 adulti party × € 5 + 5 bambini party × € 3 = € 576". Le parti a zero non si mostrano, e con l'Importo bambini vuoto i bambini solo al party pagano come gli adulti: "… + 5 bambini party × € 5 = …". Con zero persone a tutto la riga parte dal party: "Confettata · 0 persone a tutto + 30 solo al party: 25 adulti party × € 5 + 5 bambini party × € 3 = € 140". Le intestazioni contano le persone, neonati compresi, come "a tutto", ma i neonati non pagano mai: con tre neonati a tutto e due al party si legge "95 persone a tutto + 32 solo al party" e il totale non cambia. Se con l'interruttore acceso ci sono solo neonati al party, la riga resta quella di sempre, senza parti da pagare, e nessun avviso nuovo. Con l'interruttore spento, o con zero persone solo al party, la riga è quella di oggi. La somma delle righe è il totale. Con operatori contati c'è anche la riga **Operatori**, per esempio "Operatori · 5 × € 35 = € 175"; con prezzo zero leggete "5 × gratis = € 0". Senza operatori la riga non c'è.

Il totale può essere in uno di questi stati:

- **Costi da inserire**: non c'è ancora né un prezzo né un costo. Chi può scrivere trova **Aggiungi i costi**.
- **Incompleta: manca il prezzo a persona**: ci sono costi, ma non il prezzo adulti. Con persone, questo vale anche se i costi sono solo "A quantità" o "Una volta sola".
- **Incompleta: manca il prezzo party**: ci sono persone solo al party, ma non il prezzo party adulti. Se mancano sia il prezzo a persona sia il prezzo party, l'app scrive un solo messaggio: "Incompleta: mancano il prezzo a persona e il prezzo party".
- **Nessuna persona nel numero scelto**: il numero è zero, quindi il totale conta solo i costi "Una volta sola" e "A quantità" contati. Se il totale è più di € 0 lo vedete, con il messaggio "Nessuna persona nel numero scelto: contano solo i costi che non dipendono dal numero.". Se la location ha solo costi a persona, al posto di "€ 0" compare solo il messaggio. Con **Cambia** cambiate il numero.
- **Incompleta: manca il prezzo operatori**: ci sono operatori contati, ma il prezzo operatori è vuoto. Se manca anche il prezzo a persona o il prezzo party, l'app scrive un solo messaggio, per esempio "Incompleta: mancano il prezzo a persona e il prezzo operatori". Con solo il prezzo operatori vuoto, e nessun operatore contato, la location non ha nessun avviso sugli operatori.
- **Numero non disponibile**: non è un "nessuna persona". Il totale non si calcola.

**Altri costi della coppia.** Nel riepilogo della location scelta c'è il link **Altri costi della coppia**. Apre la pagina **Costi stimati** di Soldi, dove trovate il totale complessivo, cioè la location più fotografo, musica, fiori e gli altri costi. Vedi [Soldi](budget.md#costi-stimati). Se il link non c'è, la pagina dei costi non è ancora disponibile: riprovate più tardi.

## Operatori nel totale

Gli operatori dei fornitori (per esempio fotografo e DJ, inseriti nei [Costi stimati](budget.md#operatori) di Soldi) entrano nel totale di ogni location con il prezzo operatori. Non sono invitati: non cambiano né il numero per le stime né le presenze, né la lista invitati, la Sala o la lista degli invitati.

- **Numero**: sulla riga delle persone trovate, in sola lettura, "per 92 persone · 5 operatori", anche nella card della location. Conta gli operatori dei fornitori vivi e contati: quelli di un costo "Solo se lo vuoi" non contano. Senza operatori contati la riga non c'è.
- **Elenco**: con il permesso di leggere Soldi, in **Costi a confronto** vedete anche il dettaglio per fornitore, per esempio "Fotografo: Fotografo, Aiuto fotografo · DJ: DJ", e il link **Modifica nei Costi stimati**. Per ogni fornitore compaiono i primi 3 ruoli e poi "e altri N"; dopo 5 fornitori leggete "e altri N fornitori". Senza quel permesso vedete solo il numero.
- **Fornitore eliminato**: i suoi operatori non contano e non compaiono da nessuna parte. Con **Annulla** o il ripristino del costo tornano. Nessun operatore viene cancellato.
- **Totale per persone**: il riepilogo scrive, per esempio, "Totale stimato per 92 persone + 30 solo al party · 5 operatori". Senza operatori il testo è quello di sempre.

## Costi a confronto

Sul telefono **Costi a confronto** sta sopra le card delle location; sul computer è una riga chiusa sotto le card, che si apre al clic. Elenca le location non eliminate, con il nome (toccatelo per aprire la card), il totale, gli extra a scelta se ci sono, il prezzo adulti e la somma "Costi fissi": i costi "Una volta sola" e "A quantità" contati, solo se è più di € 0. "Costi fissi" prende il posto di "Una volta sola". L'ordine: prima le complete dal più economico, poi le incomplete, poi quelle senza un totale con zero persone ("Nessuna persona nel numero scelto"), poi quelle "Costi da inserire". Le scartate stanno in una parte chiusa. Sul telefono la sezione si apre da sola se almeno due location hanno dei costi; sul computer parte sempre chiusa. A parità di totale resta l'ordine in cui avete inserito le location. In testa trovate il numero per le stime, la sua fonte e **Cambia**.

Con **Confronta 2**, al posto del vecchio "Costo indicativo" trovate **Prezzo adulti**, **Prezzo bambini**, **Prezzo neonati**, **Altri costi** e **Totale stimato**. In **Altri costi** un costo "A quantità" è scritto senza il totale della riga: "Ospiti solo al party · 30 × € 40", con "(solo se lo vuoi)" se è spento. Un costo "A persona" con l'interruttore acceso è scritto con la parentesi: "Confettata € 5 a persona (bambini € 3, anche solo al party)"; senza Importo bambini, "Confettata € 5 a persona (anche solo al party)"; "(solo se lo vuoi)" va in coda. Non c'è una riga "sì" o "no" a parte: la parentesi è la lettura. Ogni location ha anche la riga **Prezzo party**: "Adulti € 40 · Bambini come gli adulti · Neonati gratis", oppure "—" se manca. Anche il **Prezzo operatori** compare nel confronto, accanto ai prezzi ("Prezzo operatori € 35"), e "Confronta 2" ha la riga **Prezzo operatori**, con "Gratis" se è zero e "—" se è vuoto. I totali e l'ordine seguono la riga Operatori, mentre "Costi fissi" non cambia.

## Location scartate, eliminate e costo indicativo

- Una location **scartata** conserva i suoi costi e il suo totale.
- Una location **eliminata** non si modifica più. L'app risponde "Questa opzione è stata eliminata: rimettila tra le opzioni per modificarla." I suoi costi e il suo totale escono dal confronto e dai totali, e tornano con il ripristino.
- Il vecchio campo **Costo indicativo** non c'è più. Se una location aveva un importo salvato con quel campo, lo trovate come un costo chiamato "Costo indicativo", **Una volta sola**, contato nel totale, con lo stesso importo.
- Lo storico della scelta registra "Prezzi a persona" e "Altri costi" quando li cambiate, senza importi e senza nomi dei costi. Gli eventi scritti prima restano leggibili, anche quelli con "Costo indicativo".

Chi può solo leggere vede costi, totali e confronto come gli altri. I comandi per cambiare restano visibili: se li usa, l'app dice "Non puoi modificare data e location.".

## Confronto

Su telefono "Confronta 2" apre una tabella con le etichette fisse a sinistra: potete scorrerla in orizzontale. Da 768 px in su le opzioni sono affiancate. Le opzioni scartate sono in una sezione chiusa, ma non sono mai nascoste.

## Scegliere, riaprire e annotare

- **Scegliere**: si fa con "Scegli" dall'opzione, dopo una conferma con il riepilogo della conseguenza.
- **Riaprire**: serve un **motivo** obbligatorio (un campo con contatore: senza motivo non si riapre). Dopo la riapertura la data torna provvisoria e le scadenze dipendenti sono segnate "Da rivedere" nel Percorso, con il banner "Data riaperta". Se riaprite la location ed era già in Soldi, la conferma ricorda "La voce in Soldi resta com'è."
- **Aggiungere una nota**: si accoda allo storico. Le voci già scritte non si modificano, né si cancellano.

Lo storico è in sola lettura e mostra chi ha fatto cosa e quando. Esempio: "Marco ha impostato il 14 maggio 2028 come riferimento provvisorio".

## Reazioni

"Preferisco" e "Dubbioso" sono indicazioni leggere: non bloccano nulla e non sono un voto. Servono a capire cosa pensa l'altro prima di decidere.

## Storico delle modifiche

| Data | Feature | Modifica |
|---|---|---|
| 2026-12-25 | FEAT-2026-033 | Tolta la frase superata sul confronto |
| 2026-11-24 | FEAT-2026-001 | Prima stesura (F4, T18) |
| 2026-11-29 | FEAT-2026-006 | Location: Costi (prezzo a persona, altri costi), numero per le stime, totale stimato, Costi a confronto, Confronta 2 con i costi; "Costo indicativo" sostituito |
| 2026-11-29 | FEAT-2026-007 | Location: "A quantità" come terzo tipo di costo (prezzo unitario × quantità, da 0 a 9999); "Costi fissi" sostituisce "Una volta sola" in Costi a confronto; messaggio di 0 persone; avviso di pagina non aggiornata |
| 2026-12-10 | FEAT-2026-012 | Prezzo party a persona per location; numero per le stime diviso in Tutto e Solo al party; totale con righe party; avviso sui costi "A quantità" con persone solo al party; riga Prezzo party nel Confronta 2 |
| 2026-12-09 | FEAT-2026-010 | Numero per le stime: la lista conta gli sposi; con i soli sposi la lista è vuota e la fonte predefinita è la fascia |
| 2026-12-10 | FEAT-2026-013 | Link "Altri costi della coppia" dal riepilogo della location scelta alla pagina Costi stimati del Budget |
| 2026-12-24 | FEAT-2026-029 | "Scelte" diventa Data e location (titolo, menu, Vai a Data e location); "Budget" diventa Soldi nei rimandi; l'indirizzo `/scelte` resta |
| 2026-12-12 | FEAT-2026-015 | Location: Prezzo operatori (a persona, facoltativo) nel foglio; riga Operatori nel totale; stato "Incompleta: manca il prezzo operatori"; "· 5 operatori" e riepilogo per fornitore; avviso di doppio conteggio con i costi "A quantità" e passaggio da "Pasti operatori"; Prezzo operatori in Costi a confronto |
| 2026-12-25 | FEAT-2026-032 | Data e location nella nuova grafica: le due scelte affiancate alle opzioni da 1280 px; Costi a confronto come riga chiusa sotto le card sul computer; ordine stabile a parità di totale |
| 2026-12-20 | FEAT-2026-018 | Rimando al CSV degli invitati tolto (R-18) |
| 2026-12-20 | FEAT-2026-017 | Costi a persona: interruttore "Conta anche chi viene solo al party" (stesso importo, bambini con Importo bambini, neonati mai, spento per predefinito); riga di calcolo e Confronta 2 con "anche solo al party"; "Se è già tutto nei costi, scrivi 0."; messaggio di pagina non aggiornata senza il testo "A quantità" |
| 2026-12-26 | FEAT-2026-031 | "La lista invitati" non conta chi ha risposto "no"; la voce in Soldi ancora Previsto segue la stima da sola |
