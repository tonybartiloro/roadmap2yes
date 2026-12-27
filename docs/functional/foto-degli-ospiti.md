# Foto degli ospiti

Gli invitati possono mandare foto e video della giornata dal proprio telefono. Usano un codice QR e non hanno bisogno di un account. Le foto e i video restano nello spazio online che collegate voi: Google Drive, Cloudflare, Backblaze, o più di uno. Questa pagina spiega come collegare lo spazio, come accendere la raccolta, che cosa vedono gli ospiti e come scaricare tutto sul computer.

Con l'interruttore **Gli ospiti vedono le foto di tutti** acceso, gli ospiti vedono anche le foto e i video degli altri. Spento, vedono solo i loro. Chi ha detto sì può arrivarci anche dal suo invito: vedi la sezione Famiglie e link personale. Quello che manca è elencato in fondo alla pagina.

## Prima di cominciare

- Serve almeno uno spazio collegato. Senza, la raccolta non si può accendere.
- Ogni spazio è facoltativo. Potete collegarne fino a tre.
- Google Drive dà 15 GB gratis. Lo spazio è condiviso con Gmail e Google Foto dello stesso account.
- Cloudflare dà 10 GB gratis, ma **può chiedere una carta o un altro metodo di pagamento anche per la parte gratuita**. L'app si ferma a 9,5 GB, ma è un conto nostro: Cloudflare non ha un tetto di spesa. Se preferite di no, bastano Google Drive e Backblaze.
- Backblaze dà 10 GB gratis e non chiede la carta di credito.
- Le foto non passano dal database di roadmap2yes: restano nel vostro spazio.
- Google, Cloudflare e Backblaze possono cambiare il nome dei pulsanti. Se uno non si trova, cercate un nome simile lì vicino.
- Questo testo non è un parere legale. Potete farlo controllare da qualcuno che se ne occupa.

## Dove si trova

- **Opzioni, gruppo Matrimonio, Foto degli ospiti**: impostazioni, spazi, QR, prova, limiti ed eliminazione. Vedi [Opzioni](opzioni.md).
- **Invitati, scheda Foto**: le foto e i video arrivati, con il nome di chi li ha mandati, e il pulsante **Scarica tutto**. Vedi [Invitati](invitati.md).
- **Home**: la card "Foto degli ospiti", dal giorno prima del matrimonio fino a 30 giorni dopo, con il QR e le foto più recenti. Vedi [Home e Novità](home-e-novita.md).

Chi può leggere gli invitati vede le foto. Chi può modificare gli invitati può anche cancellare, bloccare, cambiare i limiti e collegare o scollegare uno spazio. Per collegare o scollegare uno spazio serve il codice di accesso.

## Collegare uno spazio

Nella scheda **Dove stanno le foto** ci sono tre spazi numerati: **1. Google Drive**, **2. Cloudflare** e **3. Backblaze**. Ogni foto e ogni video va al primo spazio collegato che ha ancora posto, in quest'ordine. L'ordine non si cambia.

Premete **Collega Google Drive**, **Collega Cloudflare** o **Collega Backblaze**. Si apre la guida passo passo, con le immagini. Le guide usano i nomi dei pulsanti come sono sui siti.

Le chiavi incollate sono nascoste: l'occhio accanto le mostra, per controllarle o copiarle. Se l'app viene aggiornata mentre la guida è aperta, il pulsante non funziona più e la pagina lo dice. Non ricaricatela: aprite la guida in un'altra scheda, mostrate i codici con l'occhio e copiateli là.

### Google Drive

Serve un quarto d'ora, meglio da un computer. Si collega solo l'account Google che crea il progetto. La scelta "Personal mode" non si può annullare.

1. Aprite dalla guida la pagina Personal mode di Google (console.cloud.google.com/auth/overview/personal) con l'account scelto. Con la ricerca di Google Cloud non si trova. Se vedete "Ti diamo il benvenuto" o **Inizia**, siete in un'altra pagina: riaprite il collegamento.
2. Lasciate il nome proposto, **personal-mode-app**. Non usate altri progetti. Se c'è il pulsante **Create** (Crea) premetelo, altrimenti andate avanti: il progetto nasce alla fine.
3. Alla voce **Application type** scegliete **Web application** (Applicazione web). Un'eventuale casella sugli agenti di intelligenza artificiale resta vuota.
4. Sotto **Authorized redirect URIs** (URI di reindirizzamento autorizzati) premete **Add URI** e incollate l'indirizzo che la guida vi mostra, con **Copia**. È obbligatorio: serve a Google per riportarvi nell'app. Se un giorno l'app cambia dominio, il collegamento già fatto resta valido; per rifarlo si aggiunge qui anche il nuovo indirizzo. Poi premete **Continue** o **Create**. Se Google scrive `redirect_uri_mismatch`, l'indirizzo non è identico: correggetelo.
5. Compare **OAuth client created**. Copiate **Client ID** e **Client secret**. Il secret si vede una volta sola.
6. Aprite **Google Drive API** nella API Library, premete **Enable** e aspettate che compaia **Manage**.
7. Tornate in roadmap2yes. Incollate i due codici, scrivete il codice di accesso e premete **Collega con Google**.
8. Su Google scegliete lo stesso account. Spuntate Google Drive, se c'è la casella, e premete **Continue** o **Allow**. Se Google scrive che non ha verificato l'app, premete **Advanced** (Avanzate) e poi il collegamento con il nome del progetto: l'app è la vostra.
9. La prova parte da sola.

L'app vede solo i file che crea lei. Se collegate un progetto Google nuovo, i file vecchi non tornano: usate sempre lo stesso progetto.

### Cloudflare

Facoltativo. Serve un quarto d'ora, meglio da un computer. Tenete questa pagina aperta in una scheda e fate i passi su Cloudflare in un'altra.

**Prima di tutto.** Cloudflare può chiedere una carta o un altro metodo di pagamento anche per la parte gratuita. Usate un account Cloudflare solo per le foto: i 10 GB gratis sono di tutto l'account, e noi vediamo solo quello che mettiamo noi. Le schermate di Cloudflare sono in inglese e i nomi possono cambiare un poco.

1. Iscrivetevi su dash.cloudflare.com/sign-up, scrivete email e password, e confermate l'email. Se avete già un account, entrate.
2. Nel menu a sinistra premete **R2 object storage** e seguite la richiesta per attivarlo. Aggiunge la **R2 subscription**: è qui che può chiedere la carta.
3. Premete **Create bucket**, cioè il contenitore delle foto, e scrivete un nome: solo lettere minuscole, numeri e trattini, per esempio "foto-matrimonio". In **Location** scegliete **Specify jurisdiction** e poi **European Union**. **Non si può cambiare dopo.** Lasciate spento l'accesso pubblico: le foto restano private.
4. Aprite il bucket, poi **Settings**, alla voce **CORS Policy** premete **Add CORS policy**, scegliete **JSON**, cancellate quello che c'è, incollate il testo che la guida vi dà con **Copia** e premete **Save**. Può servire un minuto. È la regola che permette alla nostra pagina di mandare e rileggere i file.
5. Tornate alla pagina di **R2 object storage** e aprite **Manage API tokens**. Premete **Create Account API token** (quella dell'account resta valida anche se una persona se ne va). Come permesso scegliete **Object Read & Write**, limitato al solo bucket che avete creato, senza scadenza. Confermate.
6. Cloudflare mostra **Access Key ID** e **Secret Access Key**. La seconda si vede solo una volta: non chiudete la pagina prima di averle incollate. L'indirizzo per l'Europa comincia con "https://" e contiene ".eu."; lo trovate nella pagina iniziale di R2.
7. Incollate indirizzo, nome del bucket, Access Key ID e Secret Access Key in roadmap2yes, scrivete il codice di accesso e premete **Collega Cloudflare**. Controlliamo che la chiave apra il vostro bucket, poi parte la prova da sola. La chiave la conserviamo cifrata, e la potete cancellare su Cloudflare quando volete.
8. Consigliato: se Cloudflare offre un avviso sui consumi o sulla spesa, di solito nel menu **Notifications** o **Billing**, accendetelo. Vi scrive se qualcosa supera la parte gratuita.

**Da verificare.** I passi sopra vengono dalla documentazione di Cloudflare. Non sono ancora stati provati sul sito vero: i nomi dei menu e dei pulsanti, e l'ordine dei passi, possono essere un poco diversi.

### Backblaze

Servono dieci minuti, meglio da un computer.

1. Iscrivetevi su backblaze.com/sign-up/cloud-storage. Alla voce **Region** scegliete **EU Central**: non si cambia dopo. Leggete **No credit card required** e non date nessuna carta.
2. Confermate l'email, se Backblaze la chiede, ed entrate.
3. Nel menu a sinistra premete **Application Keys**.
4. Nel riquadro **Master Application Key** premete **Generate New Master Application Key** e confermate. Una chiave principale precedente smette di funzionare.
5. Copiate **keyID** e **applicationKey**. La applicationKey si vede una volta sola.
6. Incollate i due valori in roadmap2yes, scrivete il codice di accesso e premete **Collega Backblaze**.

L'app usa la chiave principale una sola volta: crea uno spazio privato e una chiave che apre solo quello. La chiave principale non viene conservata.

### La prova dopo il collegamento

La prova è la verifica vera. L'app fa sette passi, uno per riga:

1. il consenso di Google, oppure la chiave di Cloudflare o di Backblaze;
2. la Google Drive API attiva (solo per Google);
3. la cartella per le foto, oppure lo spazio privato;
4. lo spazio libero;
5. il browser manda un file di prova da 5 MB, in due parti;
6. l'app rilegge il file e controlla che sia identico;
7. l'app cancella il file di prova e controlla che sia sparito.

Per Cloudflare e Backblaze il passo 6 lo fa il browser, con un indirizzo firmato: così si vede subito se la regola CORS manca. Per Google Drive lo fa il server.

Se tutti i passi riescono, lo spazio è **Collegato**. Se un passo non riesce, la pagina dice che cosa è successo e che cosa fare, e mostra un **codice**.

Due casi particolari:

- **Google Drive.** Se il browser non riesce a mandare il file direttamente a Google, lo stesso file passa dal server di roadmap2yes. In questo caso le foto passano dal nostro spazio per al massimo 5 GB in 30 giorni. Dopo, le foto vanno al servizio successivo. Per questo vi chiediamo di collegare anche Backblaze o Cloudflare. La pagina lo dice e offre **Riprova l'invio diretto**.
- **Backblaze e Cloudflare.** Se il file di prova non passa dal browser, il servizio non si può usare: le sue parti sono troppo grandi per passare dal nostro server. Su Cloudflare, se la regola CORS non è quella giusta, la prova si ferma al passo 6 con il codice R6-CORS.

### I codici della prova

Un codice dice dove si è fermata la prova. Ha questa forma: una lettera, **D** per Google Drive, **R** per Cloudflare o **B** per Backblaze; il numero del passo, da 1 a 7; poi una parola, per esempio `D2-API-SPENTA`. Il codice compare anche nel riquadro della pagina.

| Parola del codice       | Che cosa vuol dire                                                                                                                                                                              | Che cosa fare                                                                                                                                                                                                                                                    |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API-SPENTA              | Su Google la Google Drive API non è attiva.                                                                                                                                                     | Premete **Enable** nella guida, aspettate qualche minuto, poi **Riprova**.                                                                                                                                                                                       |
| NEGATO                  | Google non ha dato il permesso: forse è stato premuto **Cancel**.                                                                                                                               | Premete di nuovo **Collega con Google** e accettate.                                                                                                                                                                                                             |
| RICOLLEGA               | Il consenso dato a Google non vale più.                                                                                                                                                         | Rifate il collegamento con lo stesso account e lo stesso progetto.                                                                                                                                                                                               |
| CHIAVE, oppure 401      | Il servizio non riconosce il Client ID, il Client secret o la chiave.                                                                                                                           | Controllate di aver copiato tutto il valore. Se avete un dubbio, createne uno nuovo.                                                                                                                                                                             |
| PERMESSO, oppure 403    | Il servizio ha rifiutato l'operazione.                                                                                                                                                          | Su Google accettate il permesso di Drive. Se l'account è di lavoro o di scuola può non bastare: usate un account personale. Su Backblaze incollate la chiave principale.                                                                                         |
| ALTRO-ACCOUNT           | È un altro account, ma nel primo ci sono file che sparirebbero dall'app.                                                                                                                        | Ricollegate l'account di prima. Per cambiare davvero, prima premete **Scollega**.                                                                                                                                                                                |
| PIENO                   | Lo spazio è pieno, o quasi: l'app tiene un margine.                                                                                                                                             | Liberate spazio, anche nel cestino di Google. Su Backblaze o Cloudflare cancellate dei file. Poi riprovate.                                                                                                                                                      |
| LIMITE                  | Il servizio ha raggiunto un suo limite per ora.                                                                                                                                                 | Riprovate tra qualche ora.                                                                                                                                                                                                                                       |
| 429                     | Troppe richieste in poco tempo. Al passo 5 può essere anche il tetto mensile del nostro passaggio.                                                                                              | Riprovate tra qualche minuto.                                                                                                                                                                                                                                    |
| REGIONE                 | L'account Backblaze non è nella regione europea.                                                                                                                                                | Create un nuovo account scegliendo **EU Central**.                                                                                                                                                                                                               |
| SESSIONE                | Il ritorno da Google non è stato riconosciuto: sono passati più di dieci minuti, oppure la guida era aperta in un altro browser o a un altro indirizzo. Al passo 5, l'invio di prova è scaduto. | Premete **Torna alla guida** e incollate di nuovo i due codici, che restano validi. Se non avete più il secret, su Google aprite la pagina Clients, entrate nel client e premete **Add secret**. Fate tutto nella stessa scheda. Al passo 5 premete **Riprova**. |
| CORS                    | Il browser non è riuscito a mandare o a rileggere il file.                                                                                                                                      | Provate senza estensioni che bloccano i contenuti, o con un altro browser. Su Backblaze e Cloudflare aspettate un minuto: le regole appena scritte possono tardare.                                                                                              |
| CSP                     | L'errore è nostro, non del servizio: la pagina ha bloccato l'invio.                                                                                                                             | Ricaricate la pagina. Se resta, fate uno screenshot del riquadro, con il codice.                                                                                                                                                                                 |
| RETE, oppure TEMPO      | Nessuna risposta dal servizio, oppure troppo lenta.                                                                                                                                             | Controllate la connessione e premete **Riprova**.                                                                                                                                                                                                                |
| INCOMPLETO              | Il file di prova non è arrivato tutto.                                                                                                                                                          | Premete **Riprova** e tenete aperta la pagina.                                                                                                                                                                                                                   |
| DIMENSIONE, oppure HASH | Il file riletto non è uguale a quello mandato.                                                                                                                                                  | Premete **Riprova**.                                                                                                                                                                                                                                             |
| RIMASTO                 | Il file di prova è ancora lì dopo la cancellazione.                                                                                                                                             | Riprovate. Il file si chiama `roadmap2yes-prova.bin`: potete cancellarlo a mano.                                                                                                                                                                                 |
| NON-TROVATO, oppure 404 | Il servizio non trova più la cartella, il bucket o lo spazio che avevamo creato.                                                                                                                | Rifate il collegamento dalla guida.                                                                                                                                                                                                                              |
| altre parole            | Il servizio ha risposto in un modo che non riconosciamo.                                                                                                                                        | Riprovate tra qualche minuto. Se si ripete, fate uno screenshot del riquadro, con il codice.                                                                                                                                                                     |

### Codici di Cloudflare

Quando la prova è di Cloudflare, le parole hanno un senso un po' diverso.

| Parola del codice       | Che cosa vuol dire                                                               | Che cosa fare                                                                                                     |
| ----------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| CHIAVE, oppure 401      | Cloudflare non riconosce le due chiavi.                                          | Copiate intere Access Key ID e Secret Access Key, nei campi giusti. Se la seconda è persa, createne una nuova.    |
| PERMESSO, oppure 403    | La chiave non ha il permesso su questo bucket.                                   | Controllate il nome del bucket. Create una nuova chiave Object Read & Write, solo per quel bucket.                |
| NON-TROVATO, oppure 404 | Cloudflare non trova il bucket.                                                  | Controllate il nome e che il bucket sia in European Union.                                                        |
| INDIRIZZO               | L'indirizzo o il nome del bucket non sono scritti come li dà Cloudflare.         | L'indirizzo comincia con "https://" e finisce con ".eu.r2.cloudflarestorage.com". Il nome del bucket è minuscolo. |
| REGIONE                 | Il bucket non è nella giurisdizione europea: nell'indirizzo manca ".eu".         | La scelta si fa solo quando si crea il bucket. Create un nuovo bucket in European Union.                          |
| PIENO                   | Lo spazio è arrivato a 9,5 GB, il nostro margine.                                | Cancellate dei file dal bucket, poi riprovate.                                                                    |
| LIMITE                  | Cloudflare ha raggiunto un suo limite di richieste o di traffico per ora.        | Riprovate tra qualche ora.                                                                                        |
| CORS                    | Il browser non ha mandato il file (passo 5), oppure non lo ha riletto (passo 6). | Incollate di nuovo il testo CORS intero, premete **Save**, aspettate un minuto e poi **Riprova**.                 |

## Accendere la raccolta

Nella pagina Foto degli ospiti c'è l'interruttore **Raccolta delle foto**.

- Si accende solo se c'è almeno uno spazio collegato che può ricevere file. Altrimenti la pagina dice perché, e propone **Collega uno spazio**.
- Gli ospiti possono caricare dal giorno prima del matrimonio fino a 30 giorni dopo, ora di Roma. La data si sceglie in Data e location. Se la data non è ancora scelta, potete preparare e provare tutto, ma non si carica. Se la data cambia, la finestra si sposta, e le foto restano.
- **Ferma i caricamenti** blocca subito i nuovi caricamenti. I file già in corso finiscono. **Riapri i caricamenti** li riapre.
- Con la raccolta spenta gli ospiti non trovano niente, nemmeno il QR. Le foto già arrivate restano dove sono.

## Il QR

- C'è un solo QR, uguale per tutti. Lo trovate nella card **Il QR per gli invitati** e, dalla Home, con **Mostra il QR**.
- Potete **Copia l'indirizzo**, **Salva come immagine** (un file PNG da stampare), **Cartoncino da stampare** (vedi sotto) oppure **Condividi**, dove il telefono lo permette.
- **Cambia il codice** crea un QR nuovo e spegne subito quello vecchio, anche sui cartoncini già stampati. Le foto restano. Non si torna indietro, e l'app chiede conferma.

## Cartoncino da stampare

Dalla card del QR, il pulsante **Cartoncino da stampare** (sotto **Salva come immagine**) apre un foglio A4 da stampare in PDF. Il PDF lo fa l'app: funziona allo stesso modo sul computer e sul telefono.

- **Formato.** **4 piccoli**: quattro cartoncini A6 su un foglio, con il QR di circa 55 mm. Oppure **1 grande**: un cartello A4, con il QR di circa 110 mm.
- **Stile.** **Come l'invito del matrimonio** oppure **Come quello del party**. Con l'interruttore **Sfondo chiaro**, il cartoncino usa meno inchiostro (con gli stili scuri).
- **Testi.** Titolo, fino a 60 caratteri; riga sotto, fino a 90. L'app propone "Il nostro matrimonio, visto da voi" e "Inquadra il codice e mandaci le tue foto e i tuoi video." Se il testo è lungo va a capo, poi si rimpicciolisce: non viene mai tagliato.
- **Stampa.** Stampate a dimensioni reali, senza "adatta alla pagina". Ogni cartoncino ha 7 mm di bianco e i segni di taglio: le stampanti di casa non arrivano al bordo. Provatene uno con il telefono prima di stamparli tutti.
- Se cambiate il codice, i cartoncini stampati non funzionano più.
- Senza QR, il pulsante non c'è ancora: "Il QR nasce quando accendete la raccolta." Premete **Apri le impostazioni**.

**Da verificare.** Il PDF non è ancora stato stampato su carta: la resa del QR e dei testi va controllata con una stampa vera: stampatene uno e provatelo col telefono.

## Fai una prova

**Fai una prova** (o **Nuova prova**) crea un indirizzo e un QR di prova, validi 72 ore.

- La pagina di prova si apre come quella vera, con la scritta **È una prova: gli ospiti non la vedono**.
- La prova funziona anche prima della finestra e anche senza data.
- I file di prova non li vedono gli ospiti e non contano nei loro limiti.
- **Apri la prova** apre il link in una nuova scheda. Con il telefono inquadrate il QR, per provarlo davvero.
- **Elimina le prove** cancella i file di prova, anche dallo spazio online, dopo una conferma.

Per una prova completa, usate un telefono Android e un iPhone. Mandate una foto e un video di circa 100 MB, con lo schermo bloccato e con la modalità aereo accesa e spenta.

## Prima di accendere per gli ospiti

Fatela con il computer, un iPhone e un telefono Android, prima di accendere la galleria per gli ospiti.

1. Dal computer: **Opzioni, Foto degli ospiti**, collegate lo spazio e premete **Fai una prova**. Aprite la prova con **Apri la prova**.
2. Sull'**iPhone**: inquadrate il QR di prova. Mandate 5 foto e 2 video. Uno dei video sia di circa 100 MB. Mentre caricate, bloccate lo schermo, poi spegnete e riaccendete la modalità aereo.
3. Sull'**Android**: fate la stessa cosa.
4. Su **ogni** telefono guardate **ogni** video. Su ogni dispositivo deve partire, o comparire l'immagine con il messaggio giusto.
5. Dal computer: **Invitati, scheda Foto** mostra i file di prova. Scaricate un video, poi premete **Elimina le prove**.
6. In **Chi le vede**, guardate **Traffico del mese** prima e dopo aprire la prova su due telefoni: deve crescere, ma non a ogni apertura della stessa foto.
7. Chiedete di togliere una foto da un telefono (**Chiedi di toglierla**), poi dal computer premete **Rimettila**.
8. Solo ora accendete **Gli ospiti vedono le foto di tutti**. Accendete **Video salvati su Google Drive** solo se i video di Drive si sono visti su tutti e due i telefoni.
9. Dopo 8 giorni controllate che Google Drive sia ancora collegato.

Se qualcosa non va, spegnete i due interruttori: tutto torna com'era, e i file restano dove sono.

## Limiti e spazio

Nella card **Limiti** i valori sono in MB, come li mostrano i telefoni. Un MB è un milione di byte.

| Campo       | Valore iniziale                  | Valori possibili  |
| ----------- | -------------------------------- | ----------------- |
| Una foto    | 15 MB                            | da 1 a 50         |
| Un video    | 100 MB                           | da 1 a 500        |
| Ogni ospite | 200 MB                           | da 10 a 5000      |
| In tutto    | vuoto: tutto lo spazio collegato | da 1 a 10.000.000 |

- **Si possono caricare**: **Foto e video**, oppure **Solo foto**. Il pulsante è **Salva i limiti**.
- Abbassare un limite non cancella niente e non ferma i file già in arrivo.
- Ogni ospite può avere al massimo 300 file.
- Gli ospiti vedono sempre quanto spazio gli resta, per esempio "Ti restano 120 MB".

I numeri che proteggono lo spazio:

- L'app si ferma prima del limite gratuito: lascia 1 GB libero su Google Drive, e su Cloudflare e Backblaze si ferma a 9,5 GB. Sono i nostri conti, non una garanzia dei servizi.
- Un file in arrivo tiene il suo posto mentre il telefono si fa sentire. Se non è arrivato ancora niente, il posto dura 15 minuti. Dopo che è arrivato qualcosa, dura 2 ore. In nessun caso più di 24 ore.
- Il traffico passa da noi solo entro un tetto: in 30 giorni al massimo 8 GB in totale, al massimo 5 GB per i file di Google Drive che passano dal nostro server, e al massimo 6 GB per gli ospiti. Oltre, l'app smette di far passare i file da noi: chi carica legge "Per ora non si può caricare" se non c'è un altro spazio, e può riprovare più tardi.

## Che cosa vedono gli ospiti

L'ospite vede sempre:

- la copertina con i colori del vostro invito e i vostri nomi;
- il pulsante **Aggiungi foto e video** (o **Aggiungi foto**), con quanto spazio gli resta;
- le sue foto e i suoi video, nella lista **Quelle che hai mandato**: tocca per vederli, per **Salva** la foto, o per **Elimina**;
- il nome con cui carica, cambiabile con **Cambia nome**.

Con **Gli ospiti vedono le foto di tutti** acceso, vede anche la galleria **Le foto di tutti**, dai giorni più recenti: tocca una foto per vederla grande, con il nome di chi l'ha mandata. Il pulsante **Voglio solo guardare** lascia guardare senza scrivere il nome. Su ogni foto degli altri c'è **Chiedi di toglierla**.

Non vedono:

- le foto e i video degli altri, se la galleria è spenta;
- la lista degli ospiti;
- le impostazioni, i limiti degli altri e gli spazi collegati.

Il nome dello spazio online non compare mai per l'ospite: né nei testi, né negli errori, né negli indirizzi della pagina.

### Prima di caricare

La prima volta l'ospite scrive il suo nome, da 2 a 40 lettere, e legge **Prima di caricare**. Il testo dice:

- chi vedrà le foto, con il suo nome, fino alla data scelta in **Opzioni, Chi le vede** (di solito 30 giorni dopo il matrimonio, mai oltre un anno);
- che sono in uno spazio online scelto dagli sposi, che possono scaricarle, e che restano lì finché non le cancellano;
- che può cancellare le sue quando vuole, e chiedere che vengano tolte quelle degli altri;
- di caricare solo foto che le persone ritratte sarebbero contente di vedere, e di chiedere prima ai genitori per i bambini;
- che le foto originali possono dire dove sono state scattate; questo arriva solo agli sposi, ma un video può mostrarlo;
- che il testo non è un parere legale.

Dopo aver letto, l'ospite preme **Ho capito, continua**. Il testo resta raggiungibile dalla pagina con l'icona di informazioni.

### Quando l'ospite non può caricare

- **Raccolta chiusa**: "La raccolta è chiusa".
- **Prima della finestra**: "Potrai caricare dall'…", con la data.
- **Ferma, o nessuno spazio disponibile**: "Per ora non si può caricare. Le tue foto restano sul telefono: riprova più tardi." Non dice il motivo.
- **Raccolta piena**: "La raccolta è piena".
- **Telefono bloccato**: "Da questo telefono non si può caricare."

## Come carica l'ospite

- Sceglie più foto e più video insieme. Ogni file ha una sua riga, con la barra, e finisce come **Caricata**, oppure con il motivo del rifiuto.
- Un file che non può andare è rifiutato prima di partire, e non ferma gli altri. I motivi sono in chiaro, per esempio: "Questo video è di 140 MB, il massimo è 100 MB. Accorcialo dal telefono e riprova", oppure "Ti restano 12 MB: questa foto è di 14 MB", oppure "Si possono caricare solo foto e video", oppure "Hai già 300 file".
- Se la rete cade, il caricamento aspetta, con la scritta **Aspetto la connessione**, e riparte da solo. Mentre carica, la pagina dice **Tieni aperta questa pagina**.
- Se la pagina viene chiusa, al ritorno dice quanti file non sono finiti: "1 file non è finito: sceglilo di nuovo". Lo può scegliere di nuovo, oppure lasciare stare. I file già arrivati si riconoscono e non si caricano due volte: **Già caricata**.
- Un file a metà non compare mai nella lista.
- La stessa foto due volte dallo stesso telefono resta una sola copia.
- Una foto che il telefono non mostra è arrivata lo stesso: nella lista dice "Non si vede su questo dispositivo, ma è arrivata".

## Foto e video degli ospiti, per voi

Nella scheda **Invitati, Foto** trovate tutti i file, dal più recente. Ogni file ha il nome di chi l'ha mandato, il giorno e l'ora.

- **Tutte**, **Foto**, **Video** e **Tutte le persone** filtrano la lista. **Mostra altre** aggiunge le righe successive.
- Toccate un file per vederlo grande, con **Scarica**, **Apri** (in una nuova scheda) ed **Elimina**.
- **Correggi il nome** cambia il nome di chi ha scritto il nome a mano, dal QR.
- **Blocca** un ospite: le sue foto non si vedono più, e da quel telefono non si può caricare. **Sblocca** annulla.
- **Seleziona** permette di scegliere più file. Poi **Elimina**, dopo una conferma che dice il numero.
- **Scarica tutto**, a sinistra di **Seleziona**, scarica tutti i file insieme: vedi la sezione che segue.

Eliminare vuol dire cancellare per sempre. Il file sparisce anche dallo spazio online, non va in un cestino e non si può annullare. Se lo spazio non risponde, il file sparisce subito dall'app, e l'app riprova ogni giorno: la pagina scrive **Da eliminare**.

Se un file è stato tolto a mano dallo spazio online, la pagina scrive **Non c'è più**. Si può toglierlo solo dall'elenco, con **Togli dall'elenco**: l'app non cancella niente da sola.

**Elimina tutte le foto e i video**, in Opzioni, nella pagina Foto degli ospiti, chiede di scrivere ELIMINA, poi **Elimina tutto**. Prima propone di scaricare le foto che volete tenere. Scollegare uno spazio, invece, non cancella niente.

### Foto da iPhone

- Un iPhone può convertire una foto o un video mentre li consegna all'app. L'app tiene il file come arriva, ma non può impedirlo.
- Un formato che il telefono non mostra si carica lo stesso. Per vederlo o averlo, scaricate l'originale.
- Il luogo dove è stata scattata una foto originale è visibile solo a voi. Un video invece resta com'era: se gli ospiti possono guardarlo, chi è pratico può ricavarne anche il luogo. Lo diciamo a chi carica.

## Scarica tutto

Serve un computer. **Scarica tutto** scarica sul computer tutti i file degli spazi collegati: le foto e i video pronti, quelli nascosti e quelli segnalati. Non scarica le prove.

**Prima di premere.** In alto trovate quanti file sono e quanto pesano, per esempio "260 file, 3,4 GB, compresi 4 nascosti". Se alcuni file sono in uno spazio scollegato, l'app dice quanti sono e non li scarica: ricollegate lo spazio per averli. Chi ha solo il permesso di lettura può vedere la pagina, ma non scaricare tutto: può scaricare una foto alla volta.

**Come scarica, a seconda del browser.**

- **Con una cartella** (Chrome o Edge): scegliete una cartella vuota, meglio nuova. L'app scarica tre file alla volta, e un file compare con il suo nome solo quando è completo. Se fermate con **Ferma**, o se cade la rete, scegliete la stessa cartella e premete **Riprendi**: l'app guarda che cosa c'è già e salta i file completi. Non cancella niente e non scrive sopra i file che non sono suoi.
- **Con parti zip** (gli altri browser): l'app crea file zip da circa 500 MB l'uno, in ordine di numero, senza compressione. Ogni parte va nei download, e una spunta dice che è fatta. Ogni parte ha il suo pulsante: **Riscarica** se è già scaricata e la volete di nuovo, **Riprova** se non è riuscita. Le parti sono una riga ciascuna: "Parte 3 di 7", con il peso e lo stato.

**Durante.** Tenete aperta la pagina. Lo schermo può restare acceso, ma se chiudete la scheda il lavoro si ferma, e la pagina chiede conferma prima di chiudersi.

**Sui file di Google Drive.** Per leggere i file di Drive, la pagina usa un permesso di un'ora che viene dal collegamento di Google Drive che avete già fatto. Non vi chiede niente in più, e vale solo per i file che l'app ha creato su Drive. Se Google non lascia leggerli direttamente, quei file vanno nell'elenco dei mancanti, con il motivo "Da Google Drive, uno alla volta": si scaricano uno alla volta dalla pagina delle foto, oppure dalla cartella su Google Drive. Questo passo non è ancora stato provato con un account Google vero.

**Backblaze e Cloudflare.** Ogni giorno i download gratuiti di Backblaze hanno un limite. Se lo raggiunge, la pagina dice: "Lo spazio online per oggi non dà altri file. Riprovate domani: ripartiamo da qui."

**Alla fine.** La pagina scrive "Fatto: 260 file, 3,4 GB". Se qualche file non è arrivato, scrive "Fatto, tranne 3 file" e lascia il file **file-mancanti.csv**, con il nome, la dimensione e il motivo di ciascun file. Con la cartella, **Riprova questo file** ripete un file; con le parti zip, **Riprova** ripete una parte.

**Telefono e tablet.** L'app non scarica. Dice che serve un computer, e offre **Copia l'indirizzo della pagina** e **Scegli i file uno per uno**.

**Nomi dei file.** Il nome è data, ora, il nome di chi l'ha mandata e il numero. Del nome di chi ha mandato il file restano al massimo 50 caratteri, e solo lettere, cifre e trattini: niente caratteri strani.

**Sicurezza di quello che si scarica.** I file sono quelli che gli ospiti hanno mandato. Non passano da un antivirus: non aprite un file che non vi aspettate, e dopo averli scaricati tenete il computer come lo tenete di solito.

## Quando uno spazio è pieno o scollegato

- Ogni file va al primo spazio collegato che ha posto. Se Google Drive è pieno, il file va su Cloudflare, poi su Backblaze.
- Se non c'è più nessuno spazio, l'ospite legge "Per ora non si può caricare". Voi trovate un avviso in Home, con lo spazio e che cosa fare.
- **Non usarlo più** (sullo spazio): i file nuovi non vanno più lì. Quelli già arrivati restano visibili.
- **Scollega** (sullo spazio): chiede il codice di accesso. I file restano nello spazio, ma spariscono dall'app finché non ricollegate lo stesso account. L'app dice quanti sono. Con Google l'app chiede anche di togliere il permesso dato a roadmap2yes. Con Backblaze, la chiave va cancellata da voi, in **Application Keys**. Con Cloudflare, il token va cancellato da voi, nella pagina delle chiavi (**API Tokens**).
- **Ricollega** vale solo per lo stesso account. Per cambiare account, prima scollegate.
- Collegare un altro spazio dopo non sposta i file già arrivati.
- Uno spazio che non risponde mostra "Da ricontrollare", con il codice. I suoi file non si vedono per gli ospiti.

## Chi le vede

In **Opzioni, Foto degli ospiti**, nella card **Chi le vede**, accanto ai Limiti. Tutti gli interruttori sono spenti all'inizio.

- **Gli ospiti vedono le foto di tutti**. Acceso, chi apre la pagina vede foto e video di tutti, con il nome di chi li ha mandati. Spento, ognuno vede solo i suoi. Con la raccolta spenta, gli ospiti non vedono niente, anche se questo interruttore è acceso.
- **Fino a quando si possono guardare**. Si sceglie tra 30 giorni (cioè la fine dei caricamenti), 3 mesi, 6 mesi e 1 anno dal matrimonio, ognuno con la sua data. Non si va mai oltre un anno dal matrimonio. Se la data non è ancora scelta, si sceglie quando avrete deciso la data in Data e location.
- **Prima le guardiamo noi**. Ogni foto nuova la vedono gli altri solo dopo il vostro sì, in **Invitati, scheda Foto**. Spegnendo, quelle in attesa restano in attesa: non si mostrano in automatico.
- **Video salvati su Google Drive**. Compare solo se avete collegato Google Drive. Spento di default. Accendetelo se nella prova i video si vedono su iPhone e Android. Con Drive collegato in modo "relay" (il file passa da noi), la card dice che gli ospiti vedono solo l'immagine dei video.

La prova (**Fai una prova**, vedi sopra) mostra sempre tutto, anche con gli interruttori spenti.

## Segnalazioni e richieste

Un ospite può premere **Chiedi di toglierla** (o **Chiedi di toglierlo** per un video) su una foto degli altri. Gli chiediamo conferma, senza nome e senza motivo. Poi:

- la foto si nasconde subito, e non la vede più nessuno; l'ospite legge "Fatto: non la vede più nessuno";
- voi trovate la richiesta in **Invitati, scheda Foto**, nel filtro **Da decidere (n)**, che compare per primo solo se ce ne sono. Da lì potete **Rimettila** (o **Mostra**), **Nascondi**, **Elimina**, anche su più file insieme. Non vi dicono mai chi ha chiesto;
- se qualcuno ne chiede troppe, la foto non si nasconde da sola: resta visibile e voi ricevete l'avviso. Il limite è di 5 richieste al giorno per telefono, 20 al giorno per indirizzo e 30 foto in attesa in tutto. Chi ha la sola pagina con il QR non può svuotare la galleria;
- se rimettete una foto con **Rimettila** o **Mostra**, le richieste successive non la nascondono più. Se qualcuno la chiede di nuovo, lo leggete e decidete voi: "L'hanno chiesto di nuovo. Gli ospiti la vedono ancora." Potete **Va bene così** o **Elimina**;
- la vostra **Home** mostra un avviso quando ci sono richieste ("Hanno chiesto di togliere 2 foto") e uno quando ci sono foto che aspettano il vostro sì.

Potete anche **Nascondi** una foto da soli, senza nessuna richiesta. Gli ospiti non la vedono più, e la **Rimettila** la riporta.

## Video

- **Su Backblaze e su Cloudflare** il video si guarda dalla pagina, con il suo pulsante **Guarda** e la dimensione, per esempio "Guarda · 42 MB". Il video parte solo se l'ospite preme. Su Cloudflare non c'è il tetto del mese per i video: il video passa direttamente dal servizio, e non conta nel nostro traffico.
- **Su Google Drive** il video si guarda solo se l'interruttore **Video salvati su Google Drive** è acceso, o nella prova. Il telefono lo ricompone da pezzi: "Preparo il video… 40%", e si può fermare. Il limite è 150 MB: oltre, resta l'immagine.
- Se un video non si può guardare, l'ospite legge "Questo video per ora non si può guardare qui." Se il telefono non lo mostra, "Non si vede su questo dispositivo."
- Un video resta una **immagine ferma** quando: i video di Drive sono spenti, il traffico del mese per i video è finito, il video è più grande di 150 MB, o il telefono non lo riproduce.

**Perché i video di Drive restano fermi.** Quando passano da noi, contano nel traffico gratuito del sito: 10 GB al mese, condivisi con il resto dell'app. Con i soli video di Drive, si possono guardare circa 10-25 video diversi da 40 MB in un mese; gli altri restano immagini. I video su Backblaze e su Cloudflare non passano dal nostro traffico. Non sappiamo ancora se i video di Drive si guardano bene su iPhone e Android: per questo l'interruttore parte spento. Un video girato con l'iPhone può non vedersi su Android: l'ospite lo legge, e voi potete scaricare l'originale.

## Fino a quando

Gli ospiti possono guardare fino all'**ultimo giorno**. L'ultimo giorno è il più tardi tra la fine dei caricamenti (30 giorni dopo il matrimonio) e la data che avete scelto in **Chi le vede**, ma non oltre un anno dal matrimonio. Dopo la fine dei caricamenti la galleria dice "La raccolta è chiusa", con "Puoi guardare le foto fino al…" e la data dell'ultimo giorno. Dopo quel giorno gli ospiti non vedono più le foto degli altri. Le foto restano nel vostro spazio, e le vedete voi. La prova non segue questa data.

## Traffico

- **Traffico del mese**, in fondo alla card **Chi le vede**: per esempio "3,1 di 8 GB". Conta solo quello che passa dalle nostre funzioni negli ultimi 30 giorni. Non è la misura del servizio: Google, Cloudflare e Backblaze hanno i loro conti.
- Se si avvicina il tetto, le foto si fermano per un po': "Per ora le foto non si vedono. Puoi continuare a mandare le tue." Chi carica può continuare.
- Le foto degli ospiti hanno una quota di 1,2 GB al giorno. Quando è finita, una foto resta un quadrato grigio con "Per ora non si vede. Riprova domani." Il giorno dopo la quota riparte.
- Circa 2 GB restano sempre per voi, anche quando gli ospiti hanno finito.

## Famiglie e link personale

Chi ha detto sì trova **Foto e video** nella pagina del suo invito, sotto il programma. La scheda compare solo con la raccolta accesa.

Una famiglia può avere un solo link personale, nel suo invito. Con il link si carica e si guarda come con il QR, e i file sono di chi ha detto sì.

- Se nel link c'è una sola persona che ha detto sì, la pagina dice "Ciao Marta", e basta premere **Ho capito, continua**.
- Se ci sono più persone, la pagina chiede **Chi sei?**, con un nome per riga. Senza scelta il pulsante è spento.
- Nelle informazioni c'è **Cambia persona**.
- Dopo il trentesimo giorno dal matrimonio dal link non si carica più. La pagina dell'invito dice "La raccolta è chiusa." con **Guarda le foto**, finché la galleria è visibile.
- Se il link viene inoltrato a un altro telefono, **Nuovo link** lo spegne. Serve anche se la pagina dice di riprovare più tardi perché troppi telefoni hanno usato lo stesso link (al massimo 50 in 30 giorni).
- Se una persona passa da sì a no, la sua card sparisce, ma i suoi file restano.
- Se eliminate per sempre una persona, le sue foto restano senza nome: "Un ospite". In **Eliminati di recente** leggete quante ne restano: "Le sue 14 foto e video restano, senza il nome."

Chi ha già caricato dal QR, con il nome scritto a mano, non viene spostato: i suoi file restano come sono. Con il link personale, **Le mie** mostra anche quelli. Potreste vedere "Anna" e "Anna Rossi" come due righe diverse: non si uniscono da sole.

Gli ospiti leggono solo il nome di battesimo, come "Marta" o "Marta (2)". Voi vedete anche il cognome, come "Marta Rossi". Per gli ospiti i cognomi non compaiono mai.

## Cosa non è ancora provato

Il codice è pronto, ma alcune cose si possono provare solo con servizi e carta veri. Finché non le avete provate, contate su quello che dice la pagina della prova.

- **Cloudflare.** I nomi dei menu e dei pulsanti della guida vengono dalla documentazione: non sono ancora stati verificati sul sito vero. Il collegamento, la prova e le regole CORS vanno provati una volta.
- **Google Drive in lettura diretta.** Non si sa ancora se Google lascia al browser leggere i file di Drive. Se no, lo dice l'elenco dei mancanti.
- **Parti zip su Safari.** Le parti da 500 MB non sono ancora state provate su Safari, che può non liberare la memoria tra una parte e l'altra. Su Safari, Chrome è più semplice.
- **Stampa del cartoncino.** Il PDF non è ancora stato stampato su carta.
- **Video di Drive** su iPhone e Android: vedi la sezione Video.

## Storico delle modifiche

| Data       | Feature       | Modifica                                                                                                                                                                                                                                                    |
| ---------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-26 | FEAT-2026-035 | Nuova pagina: collegare Google Drive e Backblaze, la prova e i suoi codici, il QR, la prova di 72 ore, i limiti, che cosa vedono gli ospiti, eliminare e bloccare, spazi pieni o scollegati (release 1)                                                     |
| 2026-12-26 | FEAT-2026-035 | Release 2: galleria per gli ospiti, "Chi le vede" (interruttori, fino a quando, traffico), segnalazioni e "Da decidere", video, primi passi della prova; link personale descritto ma non ancora nell'app                                                    |
| 2026-12-26 | FEAT-2026-035 | Uscita 3: Cloudflare come terzo spazio (guida, prova, codici R), "Scarica tutto" (cartella o parti zip, file di Drive, elenco dei mancanti), cartoncino da stampare in PDF; tetto di Backblaze solo sui suoi file, video di Cloudflare senza tetto del mese |
| 2026-12-27 | FEAT-2026-039 | Il link personale dura un anno: dopo 30 giorni non si carica, ma la galleria si apre ancora                                                                                                                 |
