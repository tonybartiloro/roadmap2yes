# Lista nozze

La **Lista nozze** è dove tenete i regali che desiderate, quelli che vi arrivano e chi devi ancora ringraziare. La trovate nella barra con l'icona del regalo, la voce **Regali**, tra Invitati e Opzioni. In cima alla pagina c'è il link **Aiuto**, che apre questa pagina.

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

Non c'è un modo di eliminare per sempre dall'app. Le voci e i regali eliminati restano nel database, marcati come eliminati, e compaiono nel file JSON dell'esportazione con il segno di eliminazione. Non compaiono nel CSV dei regali ricevuti.

Se mentre modificate una voce o un regalo l'altro partner ha già salvato una modifica, l'app mostra il conflitto con i valori leggibili (per esempio "Promesso da Anna" o "€ 95,50") e non sovrascrive niente in silenzio. Se la voce è stata eliminata nel frattempo, l'app scrive "Questa voce non c'è più" e il modulo resta aperto. Se qualcuno ha già segnato il regalo come ricevuto, l'app scrive "È già segnato come ricevuto".

## Chi può fare cosa

- **Voi due** (i partner) potete vedere e modificare tutto: voci, stati, regali ricevuti, ringraziamenti, eliminazioni con Annulla ed esportazione.
- Chi ha solo la lettura vede la lista, i ricevuti e il riepilogo, ma non trova i comandi per modificarli. Trovate la nota "Puoi guardare la lista, ma non modificarla."
- Gli altri non vedono la voce **Regali** nella barra.

La lista appartiene al vostro matrimonio: nessun altro matrimonio la vede.

## Cosa non fa

- **Non è visibile agli invitati.** Non c'è una pagina per gli invitati dove scegliere un regalo: per ora la lista la vedete solo voi due. Potrà arrivare in una versione successiva.
- **Non gestisce pagamenti.** Non ci sono IBAN, pagamenti online né raccolte di denaro: le quote registrano quello che arriva, non lo spostano.
- **Non legge i link.** Non prende il titolo, la foto o il prezzo dal negozio, e non apre il link per crearne un'anteprima.
- **Non tocca il Budget.** Un regalo ricevuto non cambia il totale del Budget: se volete, aggiornate il totale a mano.
- **Non ha quantità, foto, ordinamento a mano, importazione da file, né collegamenti dalla Home o dal Percorso.**

## Dati di terzi

Nomi di chi regala, importi e note sono dati di persone che non usano l'app. Non ci sono nel registro delle modifiche: il registro dice chi ha fatto cosa e quando, non il nome, il link o la nota. Quando esportate i dati, il file contiene anche questi nomi e questi importi: vedi [Esportazione](esportazione.md).

## Storico delle modifiche

| Data | Feature | Modifica |
|---|---|---|
| 2026-12-08 | FEAT-2026-009 | Prima stesura: nuova pagina Lista nozze, con voci (Regalo e Quota), stati, regali ricevuti, ringraziamenti, riepilogo ed eliminazione con Annulla |
