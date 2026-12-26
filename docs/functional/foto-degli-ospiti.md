# Foto degli ospiti

Gli invitati possono mandare foto e video della giornata dal proprio telefono. Usano un codice QR e non hanno bisogno di un account. Le foto e i video restano nello spazio online che collegate voi: Google Drive, Backblaze, o tutti e due. Questa pagina spiega come collegare lo spazio, come accendere la raccolta e che cosa vedono gli ospiti.

Nella prima versione gli ospiti non vedono ancora le foto degli altri. Quello che manca è elencato in fondo alla pagina.

## Prima di cominciare

- Serve almeno uno spazio collegato. Senza, la raccolta non si può accendere.
- Ogni spazio è facoltativo. Potete collegarne due.
- Google Drive dà 15 GB gratis. Lo spazio è condiviso con Gmail e Google Foto dello stesso account.
- Backblaze dà 10 GB gratis e non chiede la carta di credito.
- Le foto non passano dal database di roadmap2yes: restano nel vostro spazio.
- Google e Backblaze possono cambiare il nome dei pulsanti. Se uno non si trova, cercate un nome simile lì vicino.
- Questo testo non è un parere legale. Potete farlo controllare da qualcuno che se ne occupa.

## Dove si trova

- **Opzioni, gruppo Matrimonio, Foto degli ospiti**: impostazioni, spazi, QR, prova, limiti ed eliminazione. Vedi [Opzioni](opzioni.md).
- **Invitati, scheda Foto**: le foto e i video arrivati, con il nome di chi li ha mandati. Vedi [Invitati](invitati.md).
- **Home**: la card "Foto degli ospiti", dal giorno prima del matrimonio fino a 30 giorni dopo, con il QR e le foto più recenti. Vedi [Home e Novità](home-e-novita.md).

Chi può leggere gli invitati vede le foto. Chi può modificare gli invitati può anche cancellare, bloccare, cambiare i limiti e collegare o scollegare uno spazio. Per collegare o scollegare uno spazio serve il codice di accesso.

## Collegare uno spazio

Nella scheda **Dove stanno le foto** ci sono due spazi numerati: **1. Google Drive** e **2. Backblaze**. Ogni foto e ogni video va al primo spazio collegato che ha ancora posto. L'ordine non si cambia.

Premete **Collega Google Drive** o **Collega Backblaze**. Si apre la guida passo passo, con le immagini. Le guide usano i nomi dei pulsanti come sono sui siti.

### Google Drive

Serve un quarto d'ora, meglio da un computer. Si collega solo l'account Google che crea il progetto. La scelta "Personal mode" non si può annullare.

1. Aprite la pagina Personal mode di Google (console.cloud.google.com/auth/overview/personal) con l'account scelto.
2. Lasciate il nome proposto, **personal-mode-app**, e premete **Create**.
3. Alla voce **Application type** scegliete **Web application**.
4. Sotto **Authorized redirect URIs** premete **Add URI** e incollate l'indirizzo che la guida vi mostra, con **Copia**. Poi premete **Continue** o **Create**. Se Google scrive `redirect_uri_mismatch`, l'indirizzo non è identico: correggetelo.
5. Compare **OAuth client created**. Copiate **Client ID** e **Client secret**. Il secret si vede una volta sola.
6. Aprite **Google Drive API** nella API Library, premete **Enable** e aspettate che compaia **Manage**.
7. Tornate in roadmap2yes. Incollate i due codici, scrivete il codice di accesso e premete **Collega con Google**.
8. Su Google scegliete lo stesso account. Spuntate Google Drive, se c'è la casella, e premete **Continue** o **Allow**. Se Google scrive "Google hasn't verified this app", premete **Advanced** e poi **Go to … (unsafe)**: l'app è il vostro progetto.
9. La prova parte da sola.

L'app vede solo i file che crea lei. Se collegate un progetto Google nuovo, i file vecchi non tornano: usate sempre lo stesso progetto.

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

1. il consenso di Google, oppure la chiave di Backblaze;
2. la Google Drive API attiva (solo per Google);
3. la cartella per le foto, oppure lo spazio privato;
4. lo spazio libero;
5. il browser manda un file di prova da 5 MB, in due parti;
6. l'app rilegge il file e controlla che sia identico;
7. l'app cancella il file di prova e controlla che sia sparito.

Se tutti i passi riescono, lo spazio è **Collegato**. Se un passo non riesce, la pagina dice che cosa è successo e che cosa fare, e mostra un **codice**.

Due casi particolari:

- **Google Drive.** Se il browser non riesce a mandare il file direttamente a Google, lo stesso file passa dal server di roadmap2yes. In questo caso le foto passano dal nostro spazio per al massimo 5 GB in 30 giorni. Dopo, le foto vanno al servizio successivo. Per questo vi chiediamo di collegare anche Backblaze. La pagina lo dice e offre **Riprova l'invio diretto**.
- **Backblaze.** Se il file di prova non passa dal browser, Backblaze non si può usare: le sue parti sono troppo grandi per passare dal nostro server.

### I codici della prova

Un codice dice dove si è fermata la prova. Ha questa forma: una lettera, **D** per Google Drive o **B** per Backblaze; il numero del passo, da 1 a 7; poi una parola, per esempio `D2-API-SPENTA`. Il codice compare anche nel riquadro della pagina.

| Parola del codice | Che cosa vuol dire | Che cosa fare |
|---|---|---|
| API-SPENTA | Su Google la Google Drive API non è attiva. | Premete **Enable** nella guida, aspettate qualche minuto, poi **Riprova**. |
| NEGATO | Google non ha dato il permesso: forse è stato premuto **Cancel**. | Premete di nuovo **Collega con Google** e accettate. |
| RICOLLEGA | Il consenso dato a Google non vale più. | Rifate il collegamento con lo stesso account e lo stesso progetto. |
| CHIAVE, oppure 401 | Il servizio non riconosce il Client ID, il Client secret o la chiave. | Controllate di aver copiato tutto il valore. Se avete un dubbio, createne uno nuovo. |
| PERMESSO, oppure 403 | Il servizio ha rifiutato l'operazione. | Su Google accettate il permesso di Drive. Se l'account è di lavoro o di scuola può non bastare: usate un account personale. Su Backblaze incollate la chiave principale. |
| ALTRO-ACCOUNT | È un altro account, ma nel primo ci sono file che sparirebbero dall'app. | Ricollegate l'account di prima. Per cambiare davvero, prima premete **Scollega**. |
| PIENO | Lo spazio è pieno, o quasi: l'app tiene un margine. | Liberate spazio, anche nel cestino di Google. Su Backblaze cancellate dei file. Poi riprovate. |
| LIMITE | Il servizio ha raggiunto un suo limite per ora. | Riprovate tra qualche ora. |
| 429 | Troppe richieste in poco tempo. Al passo 5 può essere anche il tetto mensile del nostro passaggio. | Riprovate tra qualche minuto. |
| REGIONE | L'account Backblaze non è nella regione europea. | Create un nuovo account scegliendo **EU Central**. |
| SESSIONE | È passato troppo tempo, oppure il ritorno da Google è arrivato in un altro browser. Al passo 5, l'invio di prova è scaduto. | Ripartite dalla guida nello stesso browser, senza chiudere la scheda. Al passo 5 premete **Riprova**. |
| CORS | Il browser non è riuscito a mandare il file. | Provate senza estensioni che bloccano i contenuti, o con un altro browser. Su Backblaze aspettate un minuto: le regole appena scritte possono tardare. |
| CSP | L'errore è nostro, non del servizio: la pagina ha bloccato l'invio. | Ricaricate la pagina. Se resta, fate uno screenshot del riquadro, con il codice. |
| RETE, oppure TEMPO | Nessuna risposta dal servizio, oppure troppo lenta. | Controllate la connessione e premete **Riprova**. |
| INCOMPLETO | Il file di prova non è arrivato tutto. | Premete **Riprova** e tenete aperta la pagina. |
| DIMENSIONE, oppure HASH | Il file riletto non è uguale a quello mandato. | Premete **Riprova**. |
| RIMASTO | Il file di prova è ancora lì dopo la cancellazione. | Riprovate. Il file si chiama `roadmap2yes-prova.bin`: potete cancellarlo a mano. |
| NON-TROVATO, oppure 404 | Il servizio non trova più la cartella o lo spazio che avevamo creato. | Rifate il collegamento dalla guida. |
| altre parole | Il servizio ha risposto in un modo che non riconosciamo. | Riprovate tra qualche minuto. Se si ripete, fate uno screenshot del riquadro, con il codice. |

## Accendere la raccolta

Nella pagina Foto degli ospiti c'è l'interruttore **Raccolta delle foto**.

- Si accende solo se c'è almeno uno spazio collegato che può ricevere file. Altrimenti la pagina dice perché, e propone **Collega uno spazio**.
- Gli ospiti possono caricare dal giorno prima del matrimonio fino a 30 giorni dopo, ora di Roma. La data si sceglie in Data e location. Se la data non è ancora scelta, potete preparare e provare tutto, ma non si carica. Se la data cambia, la finestra si sposta, e le foto restano.
- **Ferma i caricamenti** blocca subito i nuovi caricamenti. I file già in corso finiscono. **Riapri i caricamenti** li riapre.
- Con la raccolta spenta gli ospiti non trovano niente, nemmeno il QR. Le foto già arrivate restano dove sono.

## Il QR

- C'è un solo QR, uguale per tutti. Lo trovate nella card **Il QR per gli invitati** e, dalla Home, con **Mostra il QR**.
- Potete **Copia l'indirizzo**, **Salva come immagine** (un file PNG da stampare) oppure **Condividi**, dove il telefono lo permette.
- **Cambia il codice** crea un QR nuovo e spegne subito quello vecchio, anche sui cartoncini già stampati. Le foto restano. Non si torna indietro, e l'app chiede conferma.

## Fai una prova

**Fai una prova** (o **Nuova prova**) crea un indirizzo e un QR di prova, validi 72 ore.

- La pagina di prova si apre come quella vera, con la scritta **È una prova: gli ospiti non la vedono**.
- La prova funziona anche prima della finestra e anche senza data.
- I file di prova non li vedono gli ospiti e non contano nei loro limiti.
- **Apri la prova** apre il link in una nuova scheda. Con il telefono inquadrate il QR, per provarlo davvero.
- **Elimina le prove** cancella i file di prova, anche dallo spazio online, dopo una conferma.

Per una prova completa, usate un telefono Android e un iPhone. Mandate una foto e un video di circa 100 MB, con lo schermo bloccato e con la modalità aereo accesa e spenta.

## Limiti e spazio

Nella card **Limiti** i valori sono in MB, come li mostrano i telefoni. Un MB è un milione di byte.

| Campo | Valore iniziale | Valori possibili |
|---|---|---|
| Una foto | 15 MB | da 1 a 50 |
| Un video | 100 MB | da 1 a 500 |
| Ogni ospite | 200 MB | da 10 a 5000 |
| In tutto | vuoto: tutto lo spazio collegato | da 1 a 10.000.000 |

- **Si possono caricare**: **Foto e video**, oppure **Solo foto**. Il pulsante è **Salva i limiti**.
- Abbassare un limite non cancella niente e non ferma i file già in arrivo.
- Ogni ospite può avere al massimo 300 file.
- Gli ospiti vedono sempre quanto spazio gli resta, per esempio "Ti restano 120 MB".

I numeri che proteggono lo spazio:

- L'app si ferma prima del limite gratuito: lascia 1 GB libero su Google Drive e 0,5 GB libero su Backblaze, che si ferma a 9,5 GB. Sono i nostri conti, non una garanzia dei servizi.
- Un file in arrivo tiene il suo posto mentre il telefono si fa sentire. Se non è arrivato ancora niente, il posto dura 15 minuti. Dopo che è arrivato qualcosa, dura 2 ore. In nessun caso più di 24 ore.
- Il traffico passa da noi solo entro un tetto: in 30 giorni al massimo 8 GB in totale, al massimo 5 GB per i file di Google Drive che passano dal nostro server, e al massimo 6 GB per gli ospiti. Oltre, l'app smette di far passare i file da noi: chi carica legge "Per ora non si può caricare" se non c'è un altro spazio, e può riprovare più tardi.

## Che cosa vedono gli ospiti

Nella prima versione l'ospite vede:

- la copertina con i colori del vostro invito e i vostri nomi;
- il pulsante **Aggiungi foto e video** (o **Aggiungi foto**), con quanto spazio gli resta;
- le sue foto e i suoi video, nella lista **Quelle che hai mandato**: tocca per vederli, per **Salva** la foto, o per **Elimina**;
- il nome con cui carica, cambiabile con **Cambia nome**.

Non vedono:

- le foto e i video degli altri;
- la lista degli ospiti;
- le impostazioni, i limiti degli altri e gli spazi collegati.

Il nome dello spazio online non compare mai per l'ospite: né nei testi, né negli errori, né negli indirizzi della pagina.

### Prima di caricare

La prima volta l'ospite scrive il suo nome, da 2 a 40 lettere, e legge **Prima di caricare**. Il testo dice:

- chi vedrà le foto, con il suo nome, fino a 30 giorni dopo il matrimonio;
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

Eliminare vuol dire cancellare per sempre. Il file sparisce anche dallo spazio online, non va in un cestino e non si può annullare. Se lo spazio non risponde, il file sparisce subito dall'app, e l'app riprova ogni giorno: la pagina scrive **Da eliminare**.

Se un file è stato tolto a mano dallo spazio online, la pagina scrive **Non c'è più**. Si può toglierlo solo dall'elenco, con **Togli dall'elenco**: l'app non cancella niente da sola.

**Elimina tutte le foto e i video**, in Opzioni, nella pagina Foto degli ospiti, chiede di scrivere ELIMINA, poi **Elimina tutto**. Prima propone di scaricare le foto che volete tenere. Scollegare uno spazio, invece, non cancella niente.

In questa versione si scaricano i file uno alla volta. **Scarica tutto** arriverà più avanti.

### Foto da iPhone

- Un iPhone può convertire una foto o un video mentre li consegna all'app. L'app tiene il file come arriva, ma non può impedirlo.
- Un formato che il telefono non mostra si carica lo stesso. Per vederlo o averlo, scaricate l'originale.
- Il luogo dove è stata scattata una foto originale è visibile solo a voi. Un video può contenerlo, anche se gli ospiti non lo scaricano.

## Quando uno spazio è pieno o scollegato

- Ogni file va al primo spazio collegato che ha posto. Se Google Drive è pieno, il file va su Backblaze.
- Se non c'è più nessuno spazio, l'ospite legge "Per ora non si può caricare". Voi trovate un avviso in Home, con lo spazio e che cosa fare.
- **Non usarlo più** (sullo spazio): i file nuovi non vanno più lì. Quelli già arrivati restano visibili.
- **Scollega** (sullo spazio): chiede il codice di accesso. I file restano nello spazio, ma spariscono dall'app finché non ricollegate lo stesso account. L'app dice quanti sono. Con Google l'app chiede anche di togliere il permesso dato a roadmap2yes. Con Backblaze, la chiave va cancellata da voi, in **Application Keys**.
- **Ricollega** vale solo per lo stesso account. Per cambiare account, prima scollegate.
- Collegare un altro spazio dopo non sposta i file già arrivati.
- Uno spazio che non risponde mostra "Da ricontrollare", con il codice. I suoi file non si vedono per gli ospiti.

## Cosa non c'è ancora

Nella prima versione non ci sono ancora:

- la galleria per gli ospiti, cioè il vedere le foto e i video degli altri, con i loro nomi;
- la segnalazione "Chiedi di toglierla", e il nascondere e rimettere una foto;
- il link personale nell'invito, con "Foto e video" per chi ha detto sì;
- la visione dei video che arrivano da Google Drive;
- Cloudflare come terzo spazio;
- **Scarica tutto**, cioè tutti i file insieme, anche in parti zip;
- il cartoncino da stampare con il QR: per ora si usa **Salva come immagine**.

## Storico delle modifiche

| Data | Feature | Modifica |
|---|---|---|
| 2026-12-26 | FEAT-2026-035 | Nuova pagina: collegare Google Drive e Backblaze, la prova e i suoi codici, il QR, la prova di 72 ore, i limiti, che cosa vedono gli ospiti, eliminare e bloccare, spazi pieni o scollegati (release 1) |
