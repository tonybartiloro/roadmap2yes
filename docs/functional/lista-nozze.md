# Lista nozze

La **Lista nozze** è dove tenete i regali che desiderate, quelli che vi arrivano e chi devi ancora ringraziare. La trovate nel menu, alla voce **Regali**: sul telefono sta in **Altro**, sul computer nel menu di sinistra. In cima alla pagina c'è il link **Aiuto**, che apre questa pagina.

Sul telefono **Lista** e **Ricevuti** sono due schede, sotto il riepilogo e l'interruttore. Sul computer la Lista e i Ricevuti stanno affiancati; se lo schermo è abbastanza largo, i numeri e l'interruttore "Mostra la lista agli invitati" stanno a sinistra.

L'app non gestisce pagamenti, non raccoglie denaro e non legge i link dei negozi: scrivete voi nome, prezzo e link.

## Riepilogo

Sopra le schede c'è il riepilogo, con quattro riquadri:

- **Lista**: per esempio "Lista: 4 voci · € 1.250" e "2 senza prezzo". Somma i prezzi dei regali e gli obiettivi delle quote. Se nessuna voce ha un prezzo, c'è scritto "prezzi non indicati". Senza voci: "Lista: nessuna voce".
- **Ricevuti**: per esempio "Ricevuti: 7 (2 fuori lista)".
- **Denaro ricevuto**: la somma degli importi dei regali ricevuti.
- **Da ringraziare**: quanti regali ricevuti non hanno ancora un ringraziamento. Toccando il riquadro si apre la scheda **Ricevuti** con il filtro attivo.

Le voci e i regali eliminati non entrano nei conteggi.

Su telefono la pagina ha due schede, **Lista** e **Ricevuti**. Da 1024 px le due parti stanno affiancate, una accanto all'altra.

## Voci della lista

Ogni voce è di uno dei due tipi, e il tipo va scelto:

- **Regalo**: un oggetto. Ha un prezzo indicativo facoltativo.
- **Quota**: denaro che raccogliete, come il viaggio di nozze. Ha un obiettivo facoltativo.

Per ogni voce scrivete:

- **Nome** (obbligatorio, fino a 80 caratteri).
- **Link** (facoltativo): deve iniziare con `http://` o `https://`. Si apre in una nuova scheda.
- **Prezzo indicativo** per un regalo, oppure **obiettivo** per una quota: facoltativi, in euro.
- **Note** (facoltative, fino a 500 caratteri).

La lista può avere al massimo 200 voci. Quando ne avete 200, il pulsante per aggiungerne è disattivato, con il motivo scritto sotto.

Il tipo non cambia se la voce ha già dei regali ricevuti: il campo è disattivato e lo dice. Una voce senza ricevuti si può cambiare; passando a **Quota** il promesso si toglie.

### Stato di un regalo

Un regalo ha uno stato, scritto in testo e con un'icona:

| Stato | Quando |
|---|---|
| **Da regalare** | Nessuno l'ha promesso e nessuno l'ha ricevuto |
| **Prenotato** | Un invitato l'ha scelto dal suo link. Compare "Prenotato da {chi}" (vedi la sezione "Gli invitati e la lista") |
| **Promesso** | Qualcuno ha detto che lo regala. Se lo avete scritto, compare "Promesso da {chi}" |
| **Ricevuto** | C'è un regalo ricevuto collegato: "Ricevuto da {chi}, il {data}" |

**Segna promesso** chiede "Da chi", che è facoltativo. **Togli promesso** lo toglie. Il promesso resta salvato anche quando il regalo arriva: se poi eliminate il regalo ricevuto, la voce torna allo stato di prima.

Il promesso si segna solo sui regali. Una quota non può essere promessa: raccoglie quello che arriva.

### Quote

Una quota mostra quanto è stato raccolto, calcolato dai contributi che avete registrato:

- con obiettivo: "€ 1.200 raccolti di € 3.000 · 40%", con una barra e la percentuale scritta accanto;
- senza obiettivo: "€ 1.200 raccolti", senza barra;
- senza contributi: "Nessun contributo ancora";
- oltre l'obiettivo: "Obiettivo raggiunto · € 3.400 di € 3.000".

Un obiettivo di zero euro si comporta come nessun obiettivo: vedete il totale raccolto, senza barra né percentuale. Nel riepilogo il valore di una quota a zero conta zero euro.

Il totale raccolto non è salvato da nessuna parte: è la somma dei contributi (i regali ricevuti collegati alla quota) che non sono stati eliminati. **Contributi (N)** apre l'elenco con da chi, importo e data.

## Regali ricevuti

I regali ricevuti sono i regali che sono arrivati. Ce ne sono di due tipi:

- **dalla lista**: collegati a una voce, per esempio un regalo promesso che è arrivato, o un contributo a una quota;
- **fuori lista**: buste, regali non in lista, o un secondo regalo uguale a uno già ricevuto.

Per segnare un regalo ricevuto usate **Segna ricevuto** su una voce della lista (la voce è già scelta), oppure **Segna un regalo ricevuto** in cima alla scheda **Ricevuti** (nessuna voce è scelta).

Il modulo chiede:

- **Per quale voce**: una voce della lista, oppure **Fuori lista**. I regali già ricevuti non compaiono qui: un regalo ha un solo ricevuto.
- **Da chi** (obbligatorio, fino a 120 caratteri): è testo libero. L'app suggerisce i nomi dei vostri invitati, se può leggerli, ma il regalo non è collegato a loro. Se un invitato viene rinominato o eliminato, i regali restano come sono.
- **Cosa** (solo per fuori lista, obbligatorio, fino a 80 caratteri): per esempio "Busta".
- **Importo** (in euro): obbligatorio per una quota, facoltativo per gli altri. Deve essere maggiore di zero.
- **Data** (obbligatoria): predefinita a oggi. Non può essere nel futuro.
- **Note** (facoltative, fino a 500 caratteri).

Un regalo di una voce ha al massimo un ricevuto. Per un secondo regalo uguale, scegliete **Fuori lista**. La lista dei ricevuti può avere al massimo 1.000 elementi.

La scheda **Ricevuti** li mostra dal più recente, a blocchi di 20 con **Mostra altri**. Ogni riga ha da chi, cosa (il nome della voce, oppure "Cosa" per i fuori lista), l'importo se c'è, la data e lo stato del ringraziamento.

Se la voce di un regalo ricevuto viene eliminata, il regalo resta e si mostra fuori lista con il nome della voce.

## Ringraziamenti

Ogni regalo ricevuto ha un ringraziamento, che è "Da ringraziare" finché non lo segnate:

- **Segna ringraziato** salva oggi con un solo tocco. Compare "Ringraziato il {data}" con **Annulla**, per almeno 8 secondi.
- **Cambia data** corregge la data. Non può essere prima della data del regalo, né nel futuro. Se spostate la data del regalo dopo quella del ringraziamento, l'app lo segnala sul campo.
- **Togli ringraziato** lo riporta a "Da ringraziare".

Il filtro **Da ringraziare (N)** mostra solo i regali senza ringraziamento. Quando il filtro è vuoto, c'è scritto "Hai ringraziato tutti", con **Mostra tutti**.

## Modifiche, eliminazioni e Annulla

- **Eliminare una voce senza regali ricevuti** la toglie subito, con un avviso "Voce eliminata" e **Annulla** per almeno 8 secondi.
- **Eliminare una voce con regali ricevuti** chiede una conferma: "I 3 regali ricevuti restano, come fuori lista." I regali non si perdono: passano nella parte fuori lista, con il nome della voce.
- **Eliminare un regalo ricevuto** lo toglie subito, con **Annulla** per almeno 8 secondi. Non c'è una conferma.
- **Annulla** rimette tutto com'era.

Non c'è un modo di eliminare per sempre dall'app. Le voci e i regali eliminati restano nel database, marcati come eliminati.

Se mentre modificate una voce o un regalo l'altro partner ha già salvato una modifica, l'app mostra il conflitto con i valori leggibili (per esempio "Promesso da Anna" o "€ 95,50") e non sovrascrive niente in silenzio. Se la voce è stata eliminata nel frattempo, l'app scrive "Questa voce non c'è più" e il modulo resta aperto. Se qualcuno ha già segnato il regalo come ricevuto, l'app scrive "È già segnato come ricevuto".

## Gli invitati e la lista

Chi ha il link personale di un invitato vede la lista finché l'interruttore **Mostra la lista agli invitati** è acceso, e fino a 30 giorni dopo il matrimonio: poi la sezione sparisce dalla loro pagina, e le scelte restano a voi. Lo trovate in alto nella pagina, sotto il riepilogo.

### L'interruttore

- Alla prima apertura è **acceso** per tutti i matrimoni, anche per quelli che avevano già una lista. Una lista vuota non mostra nulla agli invitati. Se lo spegnete, la pagina degli invitati non riceve nessun dato della lista.
- **Accendere** chiede conferma: "N voci diventano visibili agli invitati. Note, ricevuti e quote raccolte restano privati." Con zero voci dice che la sezione comparirà quando ne aggiungerete una. Cambia solo se confermate con **Accendi**.
- **Spegnere** è immediato, con **Annulla** per almeno 8 secondi. La pagina degli invitati non mostra più la lista, e le scelte restano salvate.
- Con la sola lettura vedete lo stato, ma non il comando.

Quando lo riaccendete, la lista compare alla prossima apertura della pagina dell'invitato.

### Cosa vedono gli invitati

- **Regalo**: nome, prezzo indicativo (solo se è maggiore di zero), link al negozio che si apre in una nuova scheda, e lo stato per il loro gruppo o per la loro persona:
  - **Disponibile**, con **Lo regalo io**;
  - **Lo regali tu**, con **Non lo regalo più** sempre visibile;
  - **Già preso**, senza comandi.
- **Quota**: nome e **Partecipo alla quota**. Non vedono quanti partecipano, l'obiettivo né il totale raccolto.
- Non vedono mai: note, ricevuti, "Da chi", chi ha promesso un regalo, obiettivi, raccolto, importi dei ricevuti, nomi o numero degli altri invitati, voci eliminate.
- Un regalo promesso da voi, prenotato da un altro invitato o già ricevuto appare allo stesso modo: **Già preso**. Non si può capire quale dei tre sia.
- Ogni gruppo può prenotare al massimo 5 regali. Le quote non contano nel limite. In un gruppo diviso in "Scegli tu" il limite e i regali prenotati seguono l'invito: vedi [Inviti](inviti.md).

### Come la vede un invitato

Sotto l'interruttore c'è **Guarda come la vede un invitato**. Apre la stessa sezione che vedono gli invitati, con le vostre voci, per chi non ha ancora scelto niente. I pulsanti sono spenti: dall'anteprima non si prenota nulla. Se la lista è spenta, la pagina lo dice.

### Prenotato da

Quando un invitato sceglie un regalo, la voce diventa **Prenotato da {nome}**, in testo e con un'icona, distinto da **Promesso** e **Ricevuto**. L'ordine di priorità è: Ricevuto, Prenotato, Promesso, Da regalare.

- Un regalo ricevuto e prenotato resta **Ricevuto**, con sotto "Prenotato da {nome}".
- Con il permesso su **Invitati** vedete il nome del gruppo o della persona. Per un invito di un gruppo diviso in "Scegli tu" vedete i nomi delle persone di quell'invito. Senza il permesso, c'è scritto "un invitato".
- Se quel gruppo o quella persona non ha più un link che funziona, la riga dice "Prenotato da {nome} · non più tra i link attivi". Il regalo resta preso finché non lo togliete.
- Le scelte degli invitati compaiono quando ricaricate la pagina: non c'è tempo reale.

### Quote con partecipanti

Una quota mostra "Partecipano: N". Con **Partecipanti (N)** si apre l'elenco dei nomi, e ognuno ha **Togli partecipazione**, immediato, con **Annulla** per almeno 8 secondi. Più gruppi possono partecipare alla stessa quota. La partecipazione non entra nel totale raccolto, che resta la somma dei ricevuti. Senza il permesso su Invitati i nomi diventano "un invitato".

### Togliere una prenotazione

- Su un regalo prenotato, il menu **Altre azioni** ha **Togli prenotazione**. Dopo la conferma ("Togliere la prenotazione di {nome}? Non riceverà nessun avviso: diglielo tu.") il regalo torna disponibile per tutti, con **Annulla** per almeno 8 secondi.
- Su un regalo prenotato non c'è **Segna promesso**.
- Se nel frattempo un altro invitato l'ha presa, **Annulla** non sovrascrive niente e dice "Non posso ripristinarla: l'ha già presa qualcun altro."
- Se due azioni arrivano insieme (un invitato che prenota e voi che segnate promesso, ricevuto o eliminate), vale l'ordine in cui il database le registra. Chi perde vede un messaggio chiaro, non un errore: un invitato vede "Qualcun altro l'ha appena scelto", voi "L'ha appena prenotato {nome}".

### Modifiche con scelte già fatte

- Modificare nome, link, prezzo o note non cambia le scelte.
- Il tipo non si cambia finché ci sono scelte: "Il tipo non si cambia: ci sono già delle scelte degli invitati. Toglile prima."
- **Eliminare** una voce con scelte chiede conferma e nomina chi ha scelto: "{nome} l'ha prenotato: sparirà dalla sua pagina." Per una quota: "N invitati partecipano: sparirà dalle loro pagine." **Annulla** ripristina la voce con le sue scelte.
- **Segna ricevuto** su un regalo prenotato propone "Da chi" già scritto con il nome di chi ha prenotato, che potete cambiare. La prenotazione resta.

## Chi può fare cosa

- **Voi due** (i partner) potete vedere e modificare tutto: voci, stati, regali ricevuti, ringraziamenti, eliminazioni con Annulla.
- Chi ha solo la lettura vede la lista, i ricevuti e il riepilogo, ma non trova i comandi per modificarli. Trovate la nota "Puoi guardare la lista, ma non modificarla."
- Chi ha solo la lettura vede anche "Prenotato da", "Partecipano" e lo stato dell'interruttore, ma non ha i comandi per togliere una scelta o cambiare l'interruttore.
- Il nome di chi ha scelto è visibile solo con il permesso su Invitati. Senza, c'è scritto "un invitato".
- Gli altri non vedono la voce **Regali** nel menu.

La lista appartiene al vostro matrimonio: nessun altro matrimonio la vede.

## Cosa non fa

- **Gli invitati la vedono finché l'interruttore è acceso, e parte acceso.** Con l'interruttore acceso, chi ha il link vede i regali e le quote, ma non note, ricevuti, obiettivi, totali o importi dei ricevuti. Non c'è nessun pagamento: scegliere un regalo è solo un segno.
- **Non avvisa nessuno.** Né il gruppo né la persona ricevono un messaggio quando scegliete, togliete o cambiate qualcosa: diteglielo voi.
- **Non è in tempo reale.** Le nuove scelte degli invitati compaiono quando ricaricate la pagina.
- **Non ha un'anteprima "Come la vede un invitato".** Potrà arrivare in una versione successiva.
- **Non gestisce pagamenti.** Non ci sono IBAN, pagamenti online né raccolte di denaro: le quote registrano quello che arriva, non lo spostano.
- **Non legge i link.** Non prende il titolo, la foto o il prezzo dal negozio, e non apre il link per crearne un'anteprima.
- **Non tocca Soldi.** Un regalo ricevuto non cambia il totale del budget in Soldi: se volete, aggiornate il totale a mano.
- **Non ha quantità, foto, ordinamento a mano, né collegamenti dalla Home o dal Percorso.**

## Dati di terzi

Nomi di chi regala, importi e note sono dati di persone che non usano l'app. Lo sono anche le scelte degli invitati: chi ha prenotato un regalo o partecipa a una quota. Il nome di quel gruppo o di quella persona si vede solo con il permesso su Invitati. Nel registro delle modifiche non ci sono nomi, link o note: il registro dice chi ha fatto cosa e quando.

## Storico delle modifiche

| Data | Feature | Modifica |
|---|---|---|
| 2026-12-08 | FEAT-2026-009 | Prima stesura: nuova pagina Lista nozze, con voci (Regalo e Quota), stati, regali ricevuti, ringraziamenti, riepilogo ed eliminazione con Annulla |
| 2026-12-23 | FEAT-2026-026 | Regali prenotati e limite di 5 per invito nei gruppi in "Scegli tu"; "Prenotato da" mostra i nomi dell'invito |
| 2026-12-19 | FEAT-2026-016 | Lista visibile agli invitati (R-15): interruttore spento per tutti, stato "Prenotato da", Quote con partecipanti, Togli prenotazione e partecipazione con Annulla, effetti su modifica, eliminazione e ricevuto; "Cosa non fa" e "Dati di terzi" aggiornati |
| 2026-12-20 | FEAT-2026-016 | L'interruttore "Mostra la lista agli invitati" parte **acceso** per tutti (prima era spento): spegnerlo e riaccenderlo funziona come prima |
| 2026-12-25 | FEAT-2026-032 | Layout sul computer: Lista e Ricevuti affiancati da 1024 px, numeri e interruttore a sinistra da 1280 px |
| 2026-12-20 | FEAT-2026-018 | Esportazione tolta (R-18): niente JSON e CSV dei regali; rimandi e frasi sull'importazione da file tolti |
| 2026-12-22 | FEAT-2026-023 | Anteprima "Come la vede un invitato" |
| 2026-12-24 | FEAT-2026-029 | Dove si trova "Regali" nel menu (in Altro sul telefono); "Soldi" al posto di "Budget" |
| 2026-12-27 | FEAT-2026-039 | La lista sparisce dalla pagina degli invitati 30 giorni dopo il matrimonio |
