# Soldi

Soldi è la sezione dove seguite il budget: il numero che vi siete dati per il matrimonio. Il budget è uno solo per la coppia. Ha un **totale**, una ripartizione per **categoria** e, dentro ogni categoria, delle **voci** con i loro **pagamenti**.

Il nome della sezione è **Soldi**, ma il numero che fissate resta il **budget** ("Budget totale", "Cambia il budget"). La location scelta arriva qui con **Aggiungi come fornitore**; un costo stimato anche con **Porta in Soldi**. Quando ci sono, dicono "Vedi in Soldi".

I fornitori stanno anche in Soldi, con i loro contatti e i loro pagamenti: vedi le sezioni **Fornitori** e **Pagamenti** più avanti.

Sul computer (da 1024 px) la pagina ha tre parti: a sinistra il totale, i pagamenti in arrivo e l'elenco delle categorie; a destra la categoria scelta. Sul telefono ogni categoria si apre nella sua pagina, con **Soldi** in alto per tornare indietro.

## Le parole del budget

- **Budget**: il numero che vi siete dati per il matrimonio.
- **Assegnato**: la cifra che avete messo da parte per una categoria.
- **Previsto**: la stima per una voce, prima di avere un accordo. Se la voce nasce dalla location scelta o da un costo stimato, segue la stima da sola.
- **Concordato**: la cifra su cui vi siete accordati con un fornitore.
- **Pagato**: quanto avete già versato.
- **Ancora da pagare**: il concordato meno il pagato, più i pagamenti già scritti su voci ancora **Previsto**.
- **Vi restano**: il budget meno la spesa stimata. È la cifra grande del totale, la stessa che vedete in Home (vedi sotto).
- **Non assegnato**: il budget meno quanto è assegnato alle categorie.
- **Fornitore**: chi vi porta un servizio, per esempio il fotografo o il fiorista. Non ha soldi suoi: le sue cifre sono la somma delle sue voci.
- **Acconto**: la parte che versate subito, o con una data, per bloccare il fornitore.
- **Saldo**: quello che resta da pagare dopo gli acconti, cioè il prezzo concordato meno gli acconti. Senza acconto è tutto il prezzo.
- **Senza un pagamento**: la parte del prezzo concordato che non ha ancora un pagamento scritto. L'app la mostra perché la scadenza non si dimentichi.
- **Non contati**: i pagamenti di voci annullate. Non entrano nei totali, ma restano visibili.

Gli importi si scrivono in euro, per esempio `1.500,00` o `1500,50`. Con la virgola o con il punto, l'app capisce. Non ci sono cursori: si scrivono i numeri.

## Il totale

Il totale è l'ultima versione che avete salvato. Ogni volta che lo modificate potete scrivere un motivo, e lo storico conserva tutte le versioni precedenti. Lo storico non si può modificare né cancellare.

### Vi restano

La spesa stimata conta ogni spesa **una volta sola**:

- al **prezzo concordato**, se in Soldi c'è già;
- altrimenti alla sua **stima** nei Costi stimati: la location scelta e gli altri costi contati.

L'app sa che una voce di Soldi e un costo stimato sono la stessa spesa quando la voce nasce da lì, con **Porta in Soldi** o **Aggiungi come fornitore**. Le voci scritte a mano e i fornitori aggiunti da zero non sono collegati: contano come spese in più, al prezzo concordato o al previsto. In quel caso il totale dice: "Comprende € 2.500 di voci che non sono nei Costi stimati. Se una è anche lì, conta due volte: tenetene una sola."

**Vi restano** è il budget meno la spesa stimata. Esempio: budget € 40.000, location stimata € 22.000 e altri costi € 9.500. La spesa è € 31.500 e vi restano € 8.500. Poi concordate la location a € 24.000: la spesa diventa € 33.500 (€ 24.000 + € 9.500) e **vi restano € 6.500**. I Costi stimati non cambiano.

Casi particolari:

- Una voce **Concordato** con il prezzo ancora vuoto conta la sua stima. Un prezzo di € 0 è un regalo e conta zero.
- Se avete pagato più del concordato, conta quanto avete pagato.
- Una voce **Annullata** non conta. Se il suo costo è ancora nei Costi stimati, la stima conta: toglietelo anche da lì, o spegnete **Contalo nel totale**.
- Una voce **Previsto** nata da una location non più scelta, o da un costo eliminato o non contato, non conta: contano solo i pagamenti che ha. Se è **Concordato** conta ancora, perché l'accordo c'è: se non vale più, annullatela.

Quando la spesa supera il budget, il numero diventa **Oltre il budget** in colore vino, con quanto si supera. Non compare mai un numero negativo, e la percentuale non dice "100" se si è oltre. Quando la spesa arriva al 95% del budget senza superarlo, la pagina scrive "Siete vicini al budget: restano € 900." in un avviso giallo.

Senza un conto completo non c'è **Vi restano**. Il titolo è "Budget", il numero è il budget, e sotto c'è la frase con la sua azione:

- "Ancora nessun costo stimato." con **Stima i costi**;
- "Stima parziale: manca ancora qualche dato." con **Completa la stima**;
- "Stima senza la location: manca la voce più grossa." con **Scegli la location**.

Se il concordato supera il budget, compare "Oltre il budget" anche senza stima. Senza budget scritto il titolo è "Budget da definire", con **Imposta il budget**.

### La barra

Sotto il numero c'è una barra con la legenda scritta accanto. Con la stima completa i valori sono:

- **Pagato**: quanto avete già versato;
- **Concordato da pagare**: quanto resta da pagare sulle voci concordate, più i pagamenti già scritti su voci ancora **Previsto**;
- **Stimato**: le spese che non hanno ancora un prezzo concordato, tolto quanto avete già pagato o messo in calendario;
- **Libero**: lo stesso numero di **Vi restano**.

Quando non si è oltre il budget, questi valori sommano al budget. Senza stima la legenda ha **Pagato**, **Concordato da pagare** e **Non ancora concordato**.

Sotto la barra trovate **Non assegnato**, anche quando è € 0. Sul telefono i cinque importi della pagina (Assegnato, Previsto, Concordato, Pagato, Ancora da pagare) stanno dietro **Tutti gli importi**; sul computer sono sempre visibili. Sotto il numero ci sono **Storico**, sempre, e **Modifica** (il totale), con il permesso di modifica.

## Categorie e voci

Le categorie predefinite compaiono dopo l'onboarding.

Le categorie sono elencate dalla più grande alla più piccola. L'importo di una categoria è il concordato delle voci concordate e il previsto delle altre; le voci annullate non contano. Ogni riga mostra la sua icona, il nome, l'importo, una barra e la percentuale sull'assegnato, per esempio "89% di € 18.000". Sotto c'è una riga: "€ 1.500 pagati" se avete già pagato qualcosa, altrimenti "stimato" (nessuna voce concordata), "concordato" (tutte concordate) o "in parte concordato". Una categoria oltre il suo assegnato mostra "oltre di € 500" in colore vino.

Le categorie a zero stanno raccolte sotto "N ancora da stimare", con i nomi, e si aprono sul posto. Se sono tutte a zero, non c'è raccolta: le vedete tutte.

Dentro una categoria aggiungete le voci, con il loro previsto e il concordato. Per ogni voce, **Previsto** o **Concordato**, potete registrare i pagamenti: acconti, saldi o altro, con una scadenza e un importo pagato o da pagare. La caparra si registra quindi anche prima di avere il prezzo.

**Sul computer** cliccate una categoria: si apre a destra, nella stessa pagina, senza spostare la lista. All'apertura di **Soldi** la colonna mostra la categoria con l'importo più alto, e la tiene finché esiste, anche se gli importi cambiano. **Sul telefono** la categoria si apre nella sua pagina, e la riga **← Soldi** sopra il titolo torna alla lista nel punto in cui eravate.

La pagina di una categoria mostra Assegnato e i totali, poi le voci con il loro stato (**Previsto**, **Concordato**, **Annullata**) e i pagamenti. I comandi sono **Segna pagato**, **Registra un pagamento**, **Modifica la voce** ed **Elimina la voce**.

Per eliminare una categoria che ha ancora voci, prima dovete spostare le voci in un'altra categoria ("Sposta in…"). L'importo assegnato alla categoria eliminata torna non assegnato, e dopo l'eliminazione la colonna torna alla lista.

## Prossimi pagamenti

Qui trovate i pagamenti in programma, dal più vicino. Il primo sta in evidenza, con la data ("Tra 23 giorni · 15 gennaio") e **Segna pagato**. Se è scaduto, lo dice con un'icona.

Ogni riga ha il nome del fornitore, se c'è; altrimenti la descrizione della voce. Poi vedete il tipo (**Acconto**, **Saldo** o **Altro**), la data e l'importo. La stessa lista, con i nomi dei fornitori, è anche in Home.

Sul telefono vedete solo il primo, poi "Altri 2 pagamenti", che si aprono sul posto. Sul computer vedete i primi tre. **Tutti i pagamenti** apre la pagina **Pagamenti**, descritta più avanti. Se non c'è nulla in programma: "Nessun pagamento in programma."

## Fornitori

Un fornitore è chi vi porta un servizio: il fotografo, il catering, i fiori. Nella pagina Soldi la riga **Fornitori** dice quanti sono e quanto resta da pagare. Con nessun fornitore dice "Nessuno ancora". Sul telefono la riga sta sotto il totale; sul computer in testa alla colonna a sinistra.

La pagina **Fornitori** ha un elenco. Sul computer, a destra, c'è la scheda del fornitore scelto: all'apertura è il primo con un pagamento scaduto, altrimenti il primo dell'elenco. Sul telefono ogni fornitore si apre nella sua pagina. Quelli con un prezzo concordato stanno in alto; quelli già pagati in fondo.

Su ogni fornitore trovate il concordato, il pagato, quanto resta da pagare e il prossimo pagamento. Se un pagamento è scaduto, compare per primo.

### Aggiungere un fornitore

Premete **Aggiungi un fornitore**. Il foglio ha:

- **Nome**: l'unico campo obbligatorio.
- **Prezzo concordato** e **Categoria**. La categoria è obbligatoria quando c'è un prezzo.
- **Acconto**: l'importo, la data ("Entro il") e se è già pagato. Se è già pagato, la data è quella del pagamento. Se gli acconti sono più di uno, premete **Aggiungi un altro acconto**: ognuno ha il suo importo, la sua data e il suo "Già pagato", e **Togli** lo leva. Nel foglio ne stanno 10; altri si aggiungono dopo, con **Registra un pagamento**.
- **Saldo**: si calcola da solo, come prezzo meno acconti. Potete cambiarlo a mano: da quel momento non segue più gli acconti. Se avete già scelto il giorno, il pulsante **Il giorno del matrimonio** mette quella data, e la data resta quella scelta anche se la data del matrimonio cambia. Svuotato, il saldo non crea nessun pagamento.
- **Telefono** ed **Email**. Sito, persona di riferimento e note stanno in una parte da aprire.

Alcune regole:

- Senza prezzo il foglio salva solo nome e contatti.
- Gli acconti insieme non possono superare il prezzo. Se sono uguali al prezzo, non c'è saldo. Un acconto senza importo ma con una data chiede l'importo; una riga vuota non conta.
- Con il prezzo, **Salva** crea insieme il fornitore, la sua voce in Soldi come **Concordato**, e i pagamenti di acconti e saldo. Se qualcosa non va, non si salva niente e il foglio resta com'è.
- La voce in Soldi prende il nome della categoria, del costo o della location da cui nasce, mai quello del fornitore.
- Se la connessione cade mentre salvate, premete di nuovo **Salva**: non nasce un secondo fornitore. Se il primo salvataggio era arrivato, il foglio dice "Era già salvato: controllate le cifre."
- Il limite è di 100 fornitori.

### Da una location o da un costo

**Aggiungi come fornitore**, sulla location o su un costo, apre lo stesso foglio con nome, categoria e importo.

- Per la location il nome non si scrive: il fornitore è la location, e il suo nome sta sotto il titolo del foglio. Il **Sito** è già il link della location, se c'è; potete cambiarlo. Per un costo il nome resta da controllare, perché il costo ha il nome di quello che comprate e non di chi lo vende.
- Per un costo, l'importo è la stima, già scritto come prezzo, con la scritta "È la stima: scrivete la cifra dell'accordo". Per la location il prezzo resta vuoto, perché di solito si concorda più avanti. Se la stima non è completa, il campo resta vuoto.
- Con il prezzo vuoto e la stima completa, la voce resta **Previsto** e collegata alla location o al costo: il foglio dice la cifra e che si aggiorna da sola se cambia la stima. Per la location basta anche una stima non ancora completa. Senza una stima la voce non resta collegata, e il foglio lo dice: si salvano solo nome e contatti.
- Se la voce è già in Soldi, il foglio si adatta. Una voce **Previsto** diventa **Concordato** con il prezzo scritto, e il previsto si ferma alla stima di quel momento. Una voce già concordata o con pagamenti non cambia le sue cifre: il foglio salva solo il fornitore. Una voce annullata dice "Questa voce è annullata" e chiede se concordarla di nuovo.

### Voci e fornitori

- Un fornitore può avere più voci, per esempio la cena e la torta. Una voce ha al massimo un fornitore.
- Su una voce, la matita cambia il fornitore o lo toglie. Le voci senza fornitore stanno nella lista **Voci senza fornitore**: da lì scegliete un fornitore o ne aggiungete uno.
- Con nessun fornitore ancora, la pagina offre le categorie: **Chi altro vi serve?** apre il foglio con la categoria scelta.

### Contatti e modifica

- **Chiama**, **WhatsApp** ed **Email** compaiono solo se il dato c'è. **WhatsApp** si attiva per i numeri con + o 00 e per i cellulari italiani.
- Un sito senza indirizzo completo si apre con `https://`. Gli altri tipi di indirizzo non si accettano.
- **Modifica** cambia nome, telefono, email, sito, persona di riferimento e note. Prezzo e pagamenti non si cambiano qui: si fanno dai pagamenti e da **Vedi in Soldi**.
- Se l'altro partner ha cambiato lo stesso fornitore nel frattempo, compare il dialogo di conflitto, come nelle altre schede.

### Quanto resta da pagare

Due avvisi, sempre senza bloccarvi:

- "Restano € 500 senza un pagamento": manca un pagamento. **Aggiungi il pagamento** lo scrive.
- "I pagamenti superano il concordato di € 200": se il prezzo è cambiato, aggiornatelo in Soldi.

### Eliminare un fornitore

**Elimina** chiede conferma. I contatti si cancellano per sempre. Le voci e i pagamenti restano in Soldi, senza fornitore. Per circa 10 secondi **Annulla** riporta il fornitore con i suoi contatti. Dopo, o se ricaricate la pagina, non si recupera più nulla.

### Dati personali dei fornitori

Telefono, email, sito, persona di riferimento e note sono visibili solo a chi può vedere Soldi. Non entrano nel registro delle modifiche, nelle Novità, nelle email che mandate ad altri né nelle statistiche. Il nome del fornitore può comparire nelle vostre email, per esempio nel riepilogo del lunedì.

Un nome scritto a mano in una voce di Soldi resta nel registro delle modifiche: l'app non può riconoscerlo. Lo stesso vale per un nome scritto a mano nelle email che mandate.

## Pagamenti

La pagina **Pagamenti** elenca tutti i pagamenti delle voci concordate, con i totali di Soldi. La aprite con **Tutti i pagamenti**. Le righe sono in quest'ordine:

1. **In ritardo**: i pagamenti scaduti, per primi.
2. Poi per mese, con la data.
3. **Senza data**: i pagamenti senza data. Non si perdono.
4. **Senza un pagamento**: una riga per ogni voce concordata non ancora coperta, con **Aggiungi**.
5. **Pagati**: aperti con il tocco.
6. **Non contati**: aperti con il tocco. Sono i pagamenti di voci annullate. Non entrano nei totali.

I pagamenti di una voce **Previsto** stanno nei gruppi come gli altri. Sotto il totale, "più € 2.700 previsti, ancora da concordare" dice quanto manca ancora secondo la stima.

I pagamenti ancora da fare hanno **Segna pagato**. Se le righe superano il totale da pagare, sotto compare "Le righe fanno € 200 più del totale: su qualche voce i pagamenti superano il concordato." Con sola lettura non ci sono comandi.

## Avvisi

L'app vi avvisa quando qualcosa non torna. Gli avvisi sono sempre con icona e testo, con un tono calmo. Il primo avviso della pagina è quello del budget:

| Avviso           | Quando                              | Che cosa si legge e che cosa potete fare                                                                                                                                                                                                                                                                              |
| ---------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Oltre il budget  | la spesa supera il budget           | "La spesa stimata supera il budget di € 168." (oppure, se tutto è già concordato, "Il concordato supera…" o "Tra pagato e da pagare superate…"). **Vedi le voci più alte** porta ai Costi stimati se la parte stimata è più alta di quella concordata, altrimenti alle categorie. **Cambia il budget** apre il totale |
| Vicino al budget | la spesa è almeno il 95% del budget | "Siete vicini al budget: restano € 900."                                                                                                                                                                                                                                                                              |

Sotto la scheda del totale, gli avvisi di oggi:

- una categoria ha più concordato del suo assegnato;
- il totale assegnato supera il totale: "Hai assegnato € 1.200 oltre il totale";
- avete già pagato più di quanto concordato: l'app chiede conferma;
- il concordato totale supera il totale: l'app vi informa, senza bloccarvi.

L'avviso "concordato oltre il totale" non compare quando c'è già l'avviso "Oltre il budget".

## Una location in Soldi

La location scelta è già un fornitore: per questo la sua card in **Data e location** ha un comando solo, **Aggiungi come fornitore**. Apre il foglio del fornitore con nome, sito, categoria e descrizione "Location: {nome}" già pronti.

Che cosa succede salvando, con il prezzo concordato vuoto:

- **C'è una stima**: nasce il fornitore e, collegata alla location, la voce **Previsto** con il totale stimato senza gli extra a scelta. Il totale include il prezzo party, i costi a persona con "Conta anche chi viene solo al party" acceso, i costi "A quantità" contati e gli operatori contati. Se la stima non è ancora completa entra la cifra stimata finora, e si aggiorna da sola quando la completate.
- **Non c'è un totale** (nessun costo inserito, numero di persone non disponibile) o supera il limite del budget (€ 1 miliardo): si salvano solo i contatti, a meno che scriviate subito il prezzo concordato. Il prezzo scritto più avanti dalla pagina del fornitore crea una voce non collegata alla location.

Sotto il comando una riga dice quale caso vale adesso. Quando la voce è in Soldi la card mostra "È in Soldi: € X previsti", **Vedi in Soldi** e **Vedi il fornitore**. Se la voce c'è ma non ha un fornitore, resta **Aggiungi come fornitore**, e la riga ricorda che il fornitore si aggiunge a quella spesa.

Alcune regole:

- Solo la location scelta ha il comando. Se scegliete un'altra location, la voce resta quella della prima, e la nuova card lo ricorda: "Avete già «Location: Villa Rosa» in Soldi: annullatela da lì se non serve più."
- Una location ha al massimo una voce in Soldi. Se due partner salvano quasi insieme, il secondo legge "È già in Soldi".
- Chi non può modificare Soldi non vede il comando.

**Porta in Soldi**, che segna una spesa senza fornitore, c'è solo nei Costi stimati: lì il fornitore può non esserci, per esempio per le bomboniere comprate online.

## Il previsto segue la stima

Finché la voce è **Previsto**, il suo importo è sempre la stima di adesso: cambia da solo con i prezzi, i costi, gli operatori e il numero di persone, anche il giorno prima. Non c'è niente da confermare. La voce dice "segue la stima", e nel suo foglio l'importo previsto si legge ma non si scrive.

Con la fonte "La lista invitati" il numero segue Invitati e Presenze: chi risponde "no" esce dal conto. Vicino alla data potete passare a "Chi ha detto sì" (vedi [Data e location](scelte.md)).

La caparra si registra subito, con **Registra un pagamento** sulla voce o nella pagina del fornitore: conta in **Pagato**, e la stima di quanto manca scende della stessa cifra.

Se la stima non si può calcolare (nessun prezzo, numero di persone non disponibile), la voce mostra l'ultimo importo salvato. Quando la voce passa a **Concordato** il prezzo è quello che scrivete, e non segue più niente: vedi la sezione seguente.

## Prezzo concordato e invitati che cambiano

Il prezzo concordato non cambia mai da solo: è la cifra promessa dal fornitore. Se però la stima da cui è nato cambia dopo l'accordo, per esempio perché sono cambiati gli invitati, l'app ve lo dice in tre posti:

- in Soldi, tra gli avvisi sotto il totale, con **Vedi la voce**;
- sulla voce, nella sua categoria;
- sulla card della location scelta, o sulla riga del costo in Costi stimati.

L'avviso dice la stima di adesso, quella di prima e il prezzo concordato. Avete due comandi:

- **Aggiorna il concordato** propone il nuovo prezzo in un campo: al prezzo concordato applica la stessa differenza della stima. Per esempio, con € 220 a persona e 12 invitati in più, € 24.000 diventano € 26.640. Potete scrivere un'altra cifra. Niente cambia finché non toccate **Aggiorna**.
- **Lascia così** tiene il prezzo. L'avviso torna solo se la stima cambia di nuovo.

In tutti e due i casi il previsto della voce diventa la stima di adesso. Acconto, saldo e gli altri pagamenti non cambiano: il saldo va controllato a mano.

L'avviso vale per le voci **Concordato** con un prezzo, collegate alla location scelta o a un costo contato, quando nel conto entrano le persone (o gli operatori). Non c'è se i costi sono tutti fissi, se il prezzo concordato è già uguale alla nuova stima, o per le voci scritte a mano. Chi ha solo lettura su Soldi lo legge senza i comandi.

## Location non più scelta o eliminata

Se riaprite la scelta, scartate la location o la eliminate, la voce resta com'è, con il testo "La location collegata non è più scelta" oppure "La location collegata è stata eliminata". In questi casi il previsto è l'ultimo importo salvato e non segue più la stima.

Se scegliete un'altra location e la portate in Soldi, la conferma ricorda la voce precedente: potete annullarla da Soldi se non serve più. Se eliminate la voce, la location si può portare di nuovo. L'**Annulla** di Soldi, che ripristina una voce eliminata, ripristina anche il collegamento: se nel frattempo la stessa location è già in Soldi, l'app lo segnala con "Questa location è già in Soldi con un'altra voce."

Concordato e pagamenti si modificano in Soldi come per ogni altra voce.

## Costi stimati

Oltre alla location ci sono gli altri fornitori: fotografo, musica, fiori, abiti. Li scrivete in **Costi stimati**, una pagina a sé dentro Soldi. Nella pagina Soldi trovate la riga **Costi stimati**, con il totale complessivo (o "Da inserire"). Dalla card della location scelta, in Data e location, c'è anche il link **Altri costi della coppia**.

La pagina mostra, in quest'ordine: il totale, il numero di persone, la location e i costi, raggruppati per categoria. Sul computer il totale, il numero di persone e la location stanno a sinistra, e i costi a destra; sul telefono è una colonna sola, nello stesso ordine. La freccia **Indietro** in alto torna a Soldi.

### Aggiungere un costo

Premete **Aggiungi un costo** e compilate il foglio:

- **Nome**: obbligatorio, fino a 80 caratteri.
- **Categoria**: una delle categorie di Soldi non eliminate. Non ce n'è una preselezionata.
- **Come si paga**: scegliete uno dei tre tipi. Dopo la scelta compaiono solo i campi di quel tipo:
  - **A persona**: un importo a persona per adulti e bambini. I neonati e chi viene solo al party non contano. **Bambini** è facoltativo: vuoto vuol dire come gli adulti.
  - **Una volta sola**: una cifra unica, per esempio il servizio di un fotografo a forfait.
  - **A quantità**: un prezzo unitario moltiplicato per una quantità intera da 0 a 9999. La quantità non cambia con il numero di persone.
- **Contalo nel totale**: acceso di default. Spento, il costo diventa **Solo se lo vuoi**: resta in elenco, ma fuori dal totale.

Sotto i campi trovate la sezione **Operatori** (vedi sotto), anche su un costo nuovo: gli operatori scritti lì si salvano insieme al costo, al primo **Salva**.

Con **Salva** il costo è salvato. Gli errori compaiono accanto al campo, e al salvataggio un riepilogo dice cosa manca.

Per modificare un costo toccate la sua riga. Per eliminarlo usate **Elimina** in fondo al foglio: l'app chiede conferma, il costo esce dai totali e compare **Annulla** per riportarlo. Se il costo è già in Soldi, la voce resta lì: la togliete da lì.

Potete avere fino a **100 costi**: quelli eliminati non contano. Al limite **Aggiungi un costo** è disattivato con il motivo "Hai raggiunto i 100 costi.", e anche **Annulla** di un costo eliminato viene rifiutato con lo stesso motivo.

Ogni riga mostra il calcolo, per esempio "Fotografo · una volta sola · € 2.500", "Bomboniere · 80 adulti × € 6 + 10 bambini × € 4 = € 520" o "Fiori ai tavoli · 12 × € 40 = € 480". I costi facoltativi dicono "Solo se lo vuoi" in testo. Un costo con operatori mostra anche "Porta 2 operatori: Fotografo, Aiuto fotografo"; se è facoltativo aggiunge "· non contati".

### Il totale dei costi

Il totale somma la location e i costi contati:

- **Con una location scelta**: "Totale stimato € 31.500", con sotto "Location {nome} € 22.000 · Altri costi € 9.500" e il link **Vedi la location**. La location conta senza i suoi extra a scelta, come nel suo totale stimato, e include la riga degli operatori contati, se ci sono.
- **Senza location scelta**: il totale si chiama **Totale senza la location**, e compare una riga per ogni location candidata non scartata né eliminata, con "{nome} € T" e sotto "location € A + altri costi € B". Prima le complete dalla più economica, poi le **Incompleta**, poi quelle senza cifra. Senza candidate: "Nessuna location ancora: conta solo gli altri costi".
- **Con costi facoltativi**: sotto il totale compare "Con gli extra a scelta: € Y", che include anche i costi spenti della location. Senza facoltativi la riga non c'è.

Il numero di persone è quello delle stime della location, lo stesso di Data e location: **Cambia** nella pagina lo cambia per tutto il matrimonio, anche per le location.

Quando il totale non si può calcolare, l'app non scrive una cifra grande né "€ 0", né usa un numero di persone di ripiego. Scrive il motivo e mostra a parte le parti che conosce, per esempio "Una volta sola e a quantità € 2.300":

- **Incompleta: manca il prezzo a persona della location**;
- **Numero non disponibile**: il numero di persone non si legge, oppure ci sono costi "A persona" e il numero manca;
- **Location non disponibile**: senza il permesso di leggere la location, la pagina mostra "Totale senza la location" con i soli costi.

### Porta in Soldi

Un costo contato si può portare in Soldi anche senza fornitore. Sulla sua riga premete **Porta in Soldi**. La conferma mostra:

- **Categoria**: quella del costo, che potete cambiare.
- **Descrizione**: il nome del costo.
- **Previsto**: l'importo calcolato, con "per N persone" per i costi a persona.
- Le voci già presenti in quella categoria, per esempio "In Foto e video c'è già: Fotografo € 2.000".

Solo con **Conferma** nasce una voce **Previsto** collegata al costo. Da quel momento la riga mostra "È in Soldi: € X previsti" e **Vedi in Soldi**. Un costo ha al massimo una voce viva in Soldi: se due partner confermano quasi insieme, il secondo vede "È già in Soldi".

La riga ha anche **Aggiungi come fornitore** o **Vedi il fornitore** (vedi Fornitori più avanti).

I costi facoltativi non hanno il comando: la riga dice "Prima contalo nel totale". Il comando è disattivato con il motivo se il costo supera il limite del budget ("Il costo supera il limite del budget (€ 1 miliardo).") o se il numero di persone non è disponibile. Chi ha solo lettura su Soldi riceve "Non puoi modificare il budget: chiedi a {partner}."

### Il previsto segue il costo

Se la voce è ancora **Previsto**, il suo importo è sempre quello calcolato del costo: cambia da solo con importi, tipo, quantità e numero di persone, come per la location. Per le voci **Concordato** vale quanto scritto sopra in Prezzo concordato e invitati che cambiano.

Se il costo viene eliminato o non è più contato, la voce resta con l'ultimo importo salvato e "Il costo collegato è stato eliminato" (o "…non è più contato"). Se eliminate la voce, il costo si può portare di nuovo.

### Categoria eliminata: Senza categoria

Eliminare una categoria di Soldi non elimina i suoi costi. Quando la eliminate, la conferma dice quanti costi stimati andranno in **Senza categoria**: "N costi stimati andranno in Senza categoria." Quei costi restano in un gruppo **Senza categoria**, in fondo alla pagina, e per salvarne una modifica l'app chiede prima **Scegli una nuova categoria**. Anche spostare le voci di Soldi con "Sposta in…" non sposta i costi.

### Operatori

Fotografo, DJ e gli altri operatori che il fornitore porta: sono operatori, non invitati. Li scrivete nel foglio del costo, nella sezione **Operatori**, e il loro prezzo agevolato lo scrivete nella location (vedi [Data e location](scelte.md#operatori-nel-totale)).

- **Solo il ruolo**: scrivete il ruolo, per esempio Fotografo o DJ, obbligatorio e fino a 60 caratteri. Non scrivete il nome di una persona. L'app suggerisce Fotografo, Aiuto fotografo, DJ e Videomaker, ma il testo resta libero.
- **Aggiungi, modifica, elimina**: **Aggiungi un operatore** apre il campo Ruolo. Ogni riga ha **Modifica** e **Elimina**. Eliminare un operatore mostra, dentro la sezione, "Operatore eliminato: DJ." con **Annulla** per riportarlo; il messaggio resta qualche secondo o fino alla prossima azione.
- **Su un costo già salvato** gli operatori si salvano subito, senza **Salva**. **Su un costo nuovo** restano nel foglio e si salvano con il costo al primo **Salva**; **Annulla** del foglio li scarta.
- **Un operatore ha sempre un solo costo.** Per portarlo su un altro costo, eliminatelo e aggiungetelo lì.
- **Costo "Solo se lo vuoi"**: la sezione dice che questi operatori non vengono contati nelle location finché il costo è facoltativo.
- **Costo eliminato**: i suoi operatori non contano e non compaiono nelle location. Con **Annulla** o il ripristino del costo tornano. Nessun operatore viene cancellato.
- **Limite di 99**: un matrimonio può avere al massimo 99 operatori. Nel conto entrano gli operatori non eliminati dei costi non eliminati, anche quelli "Solo se lo vuoi". Oltre 99 **Aggiungi un operatore** è disattivato con il motivo "Hai già {n} operatori: il massimo è 99.". Modificare, eliminare e ripristinare restano sempre possibili.
- **Categoria eliminata**: i costi in "Senza categoria" conservano i loro operatori, che restano modificabili e contano come oggi.

### Permessi

- Con la sola lettura su Soldi vedete costi e totale. Per vedere la location e il numero di persone serve anche il permesso di leggere le decisioni.
- Aggiungere, modificare, eliminare un costo, o portarlo in Soldi richiede il permesso di scrivere su Soldi. Cambiare il numero di persone richiede il permesso di scrivere su Data e location.
- Senza il permesso di scrittura su Soldi i comandi non ci sono: niente **Modifica** del totale, **Aggiungi una categoria**, **Registra un pagamento** o **Segna pagato**. Restano la lettura, lo **Storico** e i prossimi pagamenti.
- Con la sola lettura su Soldi vedete fornitori, contatti e pagamenti, e potete chiamarli o scrivere loro. Non potete aggiungere, cambiare o eliminare un fornitore, né segnare un pagamento come pagato. Chi non ha Soldi non vede nessun dato dei fornitori.

## Storico delle modifiche

| Data       | Feature       | Modifica                                                                                                                                                                                                                                                                                                                             |
| ---------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-11-24 | FEAT-2026-001 | Prima stesura (F4, T18)                                                                                                                                                                                                                                                                                                              |
| 2026-11-29 | FEAT-2026-006 | Voce collegata a una location: Porta nel Budget, Vedi nel Budget, avviso di stima cambiata con Aggiorna il previsto, stati di location non più scelta o eliminata                                                                                                                                                                    |
| 2026-12-10 | FEAT-2026-012 | Previsto con la parte solo al party ("per N persone + M solo al party"); "La stima della location è cambiata" anche per prezzo party e persone solo al party                                                                                                                                                                         |
| 2026-11-29 | FEAT-2026-007 | Previsto della location comprende i costi "A quantità" contati; modifica di prezzo unitario, quantità, tipo o "Contalo nel totale" dà "La stima della location è cambiata"                                                                                                                                                           |
| 2026-12-10 | FEAT-2026-013 | Nuova sezione [Costi stimati](#costi-stimati): costi oltre la location, totale, "Porta nel Budget", "La stima è cambiata" e "Aggiorna il previsto", "Senza categoria"                                                                                                                                                                |
| 2026-12-12 | FEAT-2026-015 | Costi stimati: sezione Operatori per fornitore (ruolo, limite di 99, salvataggio con il costo o subito); riga "Porta N operatori"; operatori nel previsto della location; "La stima della location è cambiata" anche per operatori                                                                                                   |
| 2026-12-24 | FEAT-2026-029 | Pagina "Budget" diventa Soldi: titolo, "Porta in Soldi", "Vedi in Soldi", "È già in Soldi", "Indietro"; "Scelte" diventa Data e location                                                                                                                                                                                             |
| 2026-12-24 | FEAT-2026-031 | Soldi nella nuova grafica: "Vi restano" con la spesa stimata (la più alta fra stima e impegnato), barra a quattro valori e "Tutti gli importi" sul telefono, categorie con colonna di destra sul computer e pagina propria sul telefono, avvisi "Oltre il budget" e "Vicino al budget", comandi nascosti senza permesso di scrittura |
| 2026-12-25 | FEAT-2026-032 | Costi stimati: sul computer totale e location a sinistra, costi a destra; stessi comandi e stessi numeri                                                                                                                                                                                                                             |
| 2026-12-25 | FEAT-2026-034 | Nuove sezioni Fornitori e Pagamenti; "Pagamenti in arrivo" diventa "Prossimi pagamenti" con i nomi dei fornitori; "Aggiungi come fornitore" su location e costi; "Operatori" dice "costo" dove parla di un costo; permessi di lettura e scrittura dei fornitori; parole Acconto, Saldo, Senza un pagamento, Non contati              |
| 2026-12-26 | FEAT-2026-031 | "Vi restano" conta ogni spesa una volta sola: prezzo concordato se c'è, altrimenti la stima (prima: la cifra più alta fra tutta la stima e tutto l'impegnato). Le voci non collegate ai Costi stimati si sommano, e il totale lo dice                                                                                                |
| 2026-12-26 | FEAT-2026-031 | Avviso sul prezzo concordato quando la stima cambia dopo l'accordo, con Aggiorna il concordato e Lascia così                                                                                                                                                                                                                         |
| 2026-12-26 | FEAT-2026-031 | Il previsto di una voce collegata segue da solo la stima (non c'è più "Aggiorna il previsto"); i pagamenti di una voce **Previsto** contano, caparra compresa; per la location il prezzo non è più già scritto nel foglio del fornitore                                                                                              |
| 2026-12-30 | FEAT-2026-039 | Sulla location scelta resta un comando solo, **Aggiungi come fornitore**, che segna anche la spesa; **Porta in Soldi** resta nei Costi stimati. L'avviso su un'altra location già in Soldi è sulla card                                                                                                                              |
| 2026-12-30 | FEAT-2026-039 | Foglio del fornitore: più acconti, ognuno con la sua data; dalla location il nome è fisso e il sito è già il suo link; frase più chiara sul prezzo lasciato vuoto                                                                                                                                                                    |
