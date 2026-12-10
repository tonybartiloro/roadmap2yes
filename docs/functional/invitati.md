# Invitati

La pagina **Invitati** è la lista delle persone che inviti al matrimonio: adulti, bambini e neonati, divisi in gruppi (per esempio una famiglia). Ti serve a sapere quante persone aspettarvi, per scegliere location e catering. Si apre dalla barra in basso con la voce **Invitati**.

## Riepilogo

In cima trovi una riga, per esempio **42 persone · 30 adulti · 8 bambini · 4 neonati**. Sotto il riepilogo (con **Per lato**) c'è la scheda **Presenze** (vedi la sezione "Presenze e link" più sotto) e, sotto ancora, il **Riepilogo alimentare**.

- Il totale è adulti + bambini + neonati. Un neonato è un bambino da 0 a 2 anni: conta nel totale e ha un conteggio suo.
- Se ci sono persone solo al party, la riga aggiunge "di cui 10 solo al party". Con zero non compare niente.
- Nel totale ci sono anche i due sposi, che pagano come gli altri invitati. Li trovi con il segno **Sposi**: vedi [Gli sposi](invitati.md#gli-sposi).
- **Per lato** (comprimibile) mostra gli stessi quattro numeri per il partner A, il partner B, "Entrambi" e "Non indicato".
- Le persone eliminate non si contano mai.
- Con i filtri attivi la riga dice **12 di 42 persone**. I numeri per lato restano sempre sul totale.

## Aggiungere una persona

Tocca **+ Aggiungi** in basso a destra e scegli **Una persona** oppure **Un gruppo**.

Per una persona compili:

- **Nome** (obbligatorio, fino a 80 caratteri) e **cognome**;
- **Tipo**: **Adulto** (predefinito), **Bambino** o **Neonato (0-2 anni)**;
- **Lato**: il nome del partner A, il nome del partner B, **Entrambi** o **Non indicato** (predefinito);
- **Viene a**: **Tutto** (predefinito) o **Solo al party**. Vedi [Solo al party](invitati.md#solo-al-party);
- **Gruppo**: un gruppo esistente, **Nuovo gruppo…** oppure nessuno. Un invitato sta al massimo in un gruppo;
- in **Altri dati**: telefono, email e note (fino a 500 caratteri).

Il telefono accetta solo numeri, spazi e i segni `+ ( ) - . /`, da 6 a 20 caratteri. L'email deve avere un formato standard. Se un campo non va bene, l'errore compare sotto il campo, in italiano, e il nome vuoto non si salva.

Con **Salva e aggiungi un altro** salvi e il modulo si riapre con tipo, lato e gruppo già scelti: il nome e il cognome si svuotano e il cursore torna sul nome. È comodo per inserire una dopo l'altra le persone dello stesso gruppo.

Se esiste già una persona con lo stesso nome e cognome compare un avviso, per esempio "Hai già un Mario Rossi". L'avviso non blocca: puoi salvare lo stesso.

Per modificare una persona tocca la sua riga. Il modulo è lo stesso, con **Elimina** in fondo. Se nel frattempo l'altro partner ha cambiato la stessa persona, compare il dialogo di conflitto: l'app non sovrascrive in silenzio quello che ha cambiato lui.

## Gruppi

**Un gruppo** apre **Nuovo gruppo**, che crea il gruppo e le sue persone in un solo salvataggio:

1. dai un nome al gruppo, per esempio "Famiglia Rossi";
2. scegli il lato una volta sola;
3. aggiungi una riga per persona, con nome, cognome e tipo. Con **Aggiungi un'altra riga** ne metti quante vuoi. Il cognome è proposto a partire dal nome del gruppo.

Un gruppo è solo un'etichetta: non ha un capofamiglia e puoi cambiarne il nome in qualsiasi momento dal suo menu. Dal menu del gruppo puoi anche usare **Aggiungi persona** (il gruppo è già scelto), **Rinomina** ed **Elimina gruppo**.

In Persone la lista è divisa per gruppo, con un titolo come "Famiglia Rossi · 2 adulti, 1 bambino". Le persone senza gruppo stanno in fondo, sotto "Senza gruppo". Se un gruppo è vuoto, la sezione dice "Nessuno qui: aggiungi persone".

Se sulla lista ci sono solo i due sposi, per l'app la lista è ancora vuota: leggi "Ancora nessun invitato", con **Aggiungi invitato** e **Importa**. Gli sposi non contano come invitati in questo caso: vedi [Gli sposi](invitati.md#gli-sposi).

## Gli sposi

I due sposi sono nella lista come invitati, perché pagano anche loro. Li riconosci dal segno **Sposi**.

- Sono adulti, uno per partner. Ognuno sta dal lato del suo partner e siede al Tavolo degli sposi, ai posti 1 e 2.
- Il nome è quello scritto in [Opzioni](opzioni.md). Finché non c'è, si chiamano "Partner 1" e "Partner 2". Se cancelli il nome in Opzioni, lo sposo torna a Partner 1 o Partner 2 finché non lo riscrivi.
- Contano nei totali, nei "Sì" di Presenze e nella stima della location, come gli altri.
- La presenza è sempre **Sì** e non si cambia. Non hanno un link: non entrano in **Crea link per tutti**, nella coda **Invia i link** né in **Segna presenza**.
- Non si eliminano, non entrano in un gruppo, non sono testimoni e non cambiano tavolo. Il posto cambia solo al loro tavolo.
- Preferenze alimentari e note si scrivono come per gli altri.
- Nelle azioni di massa (**Elimina**, **Assegna…**, **Segna presenza**, **Crea link per tutti**) gli sposi vengono saltati, e l'esito dice quanti: "5 persone aggiornate, 2 sposi saltati". Se la selezione è fatta solo di sposi, l'app dice: "Gli sposi non si possono includere: nessuna modifica."
- Nel file CSV non ci sono; nell'esportazione completa in JSON sì, marcati con il lato (`A` o `B`). Vedi [Esportazione](esportazione.md).

## Solo al party

**Viene a** è un attributo della persona, come il tipo: non è un gruppo né una categoria a parte. Un gruppo può avere persone "Tutto" e persone "Solo al party".

- Chi viene solo al party **non ha tavolo né posto**. Non compare in nessun posto a tavola e non conta nei posti. Il database lo impedisce anche quando un'altra schermata ci prova.
- Cambiare "Viene a" non cambia risposta, preferenze, link né gruppo.
- Gli sposi sono sempre "Tutto".
- Nel modulo, con **Solo al party** scelto il campo **Tavolo** sparisce, al suo posto c'è "Chi viene solo al party non ha posto a tavola.". Se la persona era seduta, prima del salvataggio l'app chiede conferma con il nome del tavolo: "Marco Rossi lascia il tavolo «Tavolo 3»." con **Segna comunque** e **Annulla**.
- Dopo il salvataggio, **Annulla** compare solo con "Segnato solo al party." e "Ora viene a tutto.". Un salvataggio normale dice "Modifiche salvate.".
- Con **Assegna… > Viene a** cambi più persone insieme. Prima del bottone **Segna** leggi l'esito: "12 cambiano, 3 hanno già questo valore, 2 sposi saltati". Se qualcuno era seduto, il foglio elenca chi lascia il tavolo. Dopo, **Annulla** per almeno 8 secondi riporta segno, tavolo e posto.
- In **Nuovo gruppo**, "Viene a" in cima vale per tutte le righe, e ogni riga ha l'interruttore **Solo al party**.
- In Presenze e nella lista la persona porta il segno **Solo al party**, scritto in testo. Nel filtro **Viene a** trovi solo loro.
- Con "Solo al party" le stime contano queste persone a parte: vedi [Scelte](scelte.md#numero-per-le-stime).

## Presenze e link

Ogni persona mostra la sua risposta: **In attesa**, **Sì** o **No**, in testo e con un'icona. Un gruppo riassume le sue risposte, per esempio "2 sì · 1 in attesa".

Ogni gruppo "insieme" e ogni persona senza gruppo ha una riga per il link, con lo stato (per esempio "Da condividere" o "Condiviso il 12 marzo"). Il pulsante **Invia** apre il foglio con il link. Per creare i link mancanti in una volta sola usa **Altro > Crea link per tutti (N)**. Il funzionamento dei link, gli stati e la scadenza sono in [Conferme di presenza](conferme-di-presenza.md).

Il foglio di una persona mostra presenza, preferenze e data dell'ultima risposta. Con il permesso di modifica puoi cambiarle a mano, con **Salva** (vedi [Conferme di presenza](conferme-di-presenza.md#risposte-scritte-da-voi)); senza permesso sono in sola lettura.

### Scheda Presenze

La scheda **Presenze** mostra quanti hanno detto **Sì**, **No** e **In attesa**. I numeri valgono per l'intera lista, anche con i filtri attivi. Le persone eliminate non contano mai.

- Toccando **Sì**, **No** o **In attesa** filtri la lista. Toccando di nuovo il filtro attivo lo togli. Lo zero è solo testo, non un pulsante.
- Sotto il Sì trovi il dettaglio, per esempio "24 adulti · 4 bambini · 2 neonati · 28 posti". Con persone solo al party leggi "Sì 30, di cui 8 solo al party" e una riga "Posti a tavola 22", perché chi è solo al party non ha posto. Con zero non cambia niente. I neonati contano nei Sì e occupano un posto a tavolo, come tutti. Gli sposi sono nei Sì ma non hanno link: vedi [Gli sposi](invitati.md#gli-sposi). Se nessuno ha ancora detto Sì, la scheda dice "Ancora nessun sì".
- La riga della scadenza dice fino a quando si risponde (per esempio "Risposte aperte fino al 12 giu") o "Nessuna scadenza delle risposte". Chi può modificare la tocca per aprire **Scadenza delle risposte**; in sola lettura è solo testo. Vedi [Conferme di presenza](conferme-di-presenza.md#scadenza-delle-risposte).
- Con l'avviso data, sotto la scheda c'è **Ho capito**: vale per entrambi i partner. Dettagli in [Conferme di presenza](conferme-di-presenza.md#avviso-data).
- Se non hai ancora mandato nessun link, la scheda dice "Non hai ancora mandato nessun link" con **Invia i link**, che apre la coda (vedi [Conferme di presenza](conferme-di-presenza.md)). Chi ha solo il permesso di lettura vede i numeri, senza il pulsante.

### Riepilogo alimentare

Il **Riepilogo alimentare** è chiuso finché non lo apri. Conta solo le persone che vengono, neonati compresi: per esempio "9 persone su 30 con preferenze".

- Per ogni voce (vegetariano, vegano, senza glutine, senza lattosio) vedi quante persone sono. Aprendo la voce trovi i loro nomi. Una persona compare in ogni sua voce.
- **Allergie o altro** elenca nome e testo, fino a 200 caratteri.
- Le note degli invitati non entrano nel riepilogo: restano nelle loro schede.
- **Mostra nell'elenco** applica il filtro **Con preferenze alimentari**.

Le preferenze alimentari possono essere dati sulla salute. Il riepilogo non si ricorda tra una sessione e l'altra.

## Liste lunghe

Con più di 100 righe la lista ne mostra 100 alla volta, con **Mostra altre 100 (ne restano 740)**. I gruppi con molte persone sono chiusi di default: tocca il titolo per aprirli. Non c'è nessun tetto al numero di invitati e nessuna persona sparisce in silenzio: i conteggi restano sempre sul totale.

## Cercare e filtrare

- La **ricerca** trova per nome e cognome.
- **Filtri (n)** apre un pannello con il lato, il gruppo, il tipo (adulto, bambino, neonato) e **Senza gruppo**. Il numero tra parentesi dice quanti filtri sono attivi.
- Quando le risposte alla presenza sono visibili, il pannello ha anche la sezione **Risposte**: **Presenza** (Tutti, Sì, No, In attesa), **Con preferenze alimentari** (solo chi viene) e **Link** (Nessun link, Da condividere, Condiviso, Da rimandare, Scaduto). Si combinano con gli altri filtri e contano nel numero tra parentesi.
- Ogni filtro attivo diventa un chip con **Rimuovi filtro**. **Azzera filtri** li toglie tutti.
- Con ricerca o filtri la lista diventa piatta e in ordine alfabetico, e su ogni riga c'è il gruppo.
- Se non c'è nessuno, leggi "Nessun invitato con questi filtri", con **Azzera filtri**.

## Selezionare più persone

1. Nel menu **Altro** tocca **Seleziona**.
2. Spunta le persone, oppure tocca **Seleziona tutti i {n} filtrati**.
3. Dalla barra in basso scegli **Segna presenza**, **Assegna…** oppure **Elimina**. La barra dice quante persone sono selezionate.
   - **Segna presenza** cambia la risposta di tutte le persone selezionate (Sì, No o In attesa), con una conferma che dice cosa cambia. Vedi [Conferme di presenza](conferme-di-presenza.md#segna-presenza).
   - **Assegna…** apre il menu con **Assegna a gruppo** e, se esistono tavoli, **Assegna a tavolo**.
4. Subito dopo compare **Annulla** per almeno 8 secondi: riporta le persone come erano prima.

Per uscire tocca **Fine**.

## Eliminare, ripristinare, cancellare

- **Eliminare**: tocca **Elimina** su una persona, su un gruppo o sulla selezione. Compare **Annulla** per almeno 8 secondi.
- **Eliminare un gruppo** chiede prima una conferma che dice quante persone restano, per esempio "Le 4 persone restano, senza gruppo". Le persone non spariscono: passano in "Senza gruppo".
- Le persone eliminate vanno in **Eliminati di recente**, dal menu **Altro**. Qui trovi le sezioni **Persone**, **Gruppi** e **Tavoli** (le sezioni vuote sono nascoste). Un gruppo eliminato dice quanti membri ha: "4 persone, rientrano se lo ripristini".
- **Ripristina** riporta la persona o il gruppo com'era. Ripristinando un gruppo tornano dentro anche i suoi membri.
- **Elimina definitivamente** cancella i dati della persona o del gruppo, comprese le sue risposte e i suoi link. Prima chiede conferma con il numero, per esempio "Elimini definitivamente 3 persone? Non si può annullare." Eliminare definitivamente un gruppo non cancella le sue persone: restano senza gruppo.
- **Svuota** fa la stessa cosa per tutti gli elementi di una sezione, o per tutti insieme, con la stessa conferma.

Gli eliminati non hanno scadenza: restano in **Eliminati di recente** finché non li ripristini o li elimini definitivamente tu.

Gli sposi non si eliminano: il comando non li tocca, e in Invitati la riga dice perché (vedi [Gli sposi](invitati.md#gli-sposi)).

## Privacy

I dati degli invitati (nomi, telefoni, email e note) e le risposte alla presenza non entrano nella cronologia dell'app: né in **Novità** né nello storico delle modifiche. Restano solo nella lista degli invitati.

## Tavoli

I tavoli sono facoltativi, tranne il **Tavolo degli sposi**, che c'è sempre. La scheda **Tavoli**, accanto a Persone, è sempre visibile. Qui trovi l'elenco; per la mappa della sala c'è la vista **Sala**, spiegata in [Sala e posti](sala-e-posti.md). Se non ne hai altri, trovi "Ti servono altri tavoli? Creali quando vuoi." con **Crea tavolo**.

- **Crea un tavolo** con un nome (fino a 60 caratteri), una forma (rotondo, rettangolare orizzontale o verticale) e, se ti serve, una capienza da 1 a 50 posti. Senza capienza il tavolo non ha un limite e i posti sono quante persone ci sono sedute.
- Ogni tavolo mostra i posti occupati, per esempio **7 / 8 posti**. Contano tutte le persone sedute, neonati compresi.
- Se assegni più persone della capienza compare **Oltre la capienza di 8**, scritto in testo. L'app non blocca: il riepilogo in cima alla pagina aggiunge "1 tavolo oltre la capienza".
- I **neonati** hanno un posto come tutti: occupano un numero di posto e, se il tavolo è pieno, finiscono in "Senza posto".
- Ogni invitato siede al massimo a un tavolo, e ha un posto numerato a partire dall'1. Chi cambia posto lo fa da **Cambia posto**.
- Chi viene solo al party non siede mai: nelle azioni di massa l'esito dice quanti sono stati saltati ("N solo al party saltati"), e i testimoni solo al party non siedono. Vedi [Solo al party](invitati.md#solo-al-party).
- **Aggiungi persone** nel tavolo: spunti le persone, anche con la ricerca o il filtro **Senza tavolo**. **Rimuovi dal tavolo** toglie una persona dal suo posto.
- **Aggiungi un gruppo intero** sistema tutti i membri del gruppo. Se qualcuno è già seduto a un altro tavolo, l'app lo chiede: puoi **Sposta** tutti qui, oppure **Lascia dove sono** e fa sedere solo chi non ha un tavolo.
- Il campo **Tavolo**, il filtro e il comando **Assegna a tavolo** compaiono solo quando esiste almeno un tavolo. Con il Tavolo degli sposi, in pratica compaiono sempre.
- Ogni persona seduta occupa un posto numerato. Se un posto è già preso da un altro partner, l'app ti dice "Il posto 3 è appena stato occupato" e aggiorna la vista.
- Il **Tavolo degli sposi** ha i posti 1 e 2 per gli sposi. Le altre persone messe in automatico partono dal posto 3. Dal pannello del tavolo puoi far sedere i testimoni con **Fai sedere i testimoni qui**: vedi [Sala e posti](sala-e-posti.md#testimoni).

**Eliminare un tavolo** chiede conferma e poi mostra **Annulla** per almeno 8 secondi. Le sue persone passano in "Senza tavolo". Il tavolo eliminato va in **Eliminati di recente**, nella sezione Tavoli, e se lo ripristini le persone tornano al loro posto, quando è libero. Se lo elimini definitivamente, le persone restano senza tavolo. Il Tavolo degli sposi non si elimina.

## Importare un elenco

**Importa** è nel menu **Altro** e nello stato vuoto di Persone. Puoi incollare un elenco o scegliere un file CSV. Il file viene letto nel tuo browser: il server riceve solo le righe che confermi.

1. **Incolla o scegli un file.** Metti una persona per riga. Le colonne, in quest'ordine, sono: nome, cognome, tipo, lato, gruppo, telefono, email, note, invito. Il separatore può essere il punto e virgola o la virgola, e viene riconosciuto da solo. La riga di intestazione è facoltativa: se la usi, deve avere i nomi delle colonne. Con una sola colonna, tutto il testo diventa il nome.
   - **Tipo**: adulto (se lasci vuoto), bambino, neonato.
   - **Lato**: il nome del partner A, il nome del partner B, `A`, `B`, `entrambi`, oppure vuoto. Vale anche senza distinzione tra maiuscole e minuscole.
   - **Gruppo**: se esiste già un gruppo con lo stesso nome lo riusa, altrimenti lo crea.
   - **Invito**: `tutto` (o vuoto) oppure `party`, senza distinzione di maiuscole e spazi attorno. Un altro valore è un errore della riga: "Riga 5: «invito» deve essere «tutto» o «party».". Se l'app non può ancora salvare il segno, la riga dice "Riga 5: il segno «party» non è disponibile ora.".
   - **Presenza** e **preferenze alimentari**: se il file le contiene (per esempio un file esportato da qui), le due colonne vengono ignorate e l'anteprima lo dice. Le risposte si cambiano solo dall'app: reimportare non crea né cambia nessuna risposta.
   - Puoi importare fino a **500 righe** per volta, e il file non può superare circa 900 KB.
   - **File Excel e Windows**: il file può essere in UTF-8 oppure in Windows-1252, che è quello che Excel su Windows salva di solito, quindi "Niccolò" resta corretto. Non si importano i file `.xlsx`: in Excel scegli "CSV" o "CSV UTF-8".
   - **Scarica un modello** ti dà un file CSV vuoto con le colonne giuste.
2. **Controlla l'anteprima a carte.** In alto leggi quante righe sono **Pronte**, quante **Da correggere** e quanti **Avvisi**. Prima compaiono le righe con errore, per esempio "Riga 7: manca il nome". Poi gli avvisi, per esempio "Riga 4: c'è già un Mario Rossi", che non bloccano. Poi le righe pronte, cento alla volta con **Mostra altre**. L'anteprima elenca anche i gruppi nuovi che verranno creati.
   - **Torna indietro** conserva il testo.
3. **Importa.** Il pulsante dice quante persone importi, per esempio **Importa 38 invitati**. Le righe con errore vengono saltate, e restano elencate con il motivo. Con **Copia le righe saltate** le copi, le correggi e le riprovi.

Subito dopo compare il messaggio "38 invitati importati" con **Annulla importazione** per almeno 8 secondi. Annulla importazione rimuove le persone importate che non hai ancora modificato né messo a un tavolo, e i gruppi che l'importazione ha creato (un gruppo già esistente, o che qualcuno ha riempito nel frattempo, resta). Non rimuove chi ha già risposto o ha un link personale: il messaggio dice quante persone restano per questo motivo. Dopo quegli 8 secondi, per togliere le persone importate usa Elimina e poi Elimina definitivamente.

**Attenzione al lato.** L'esportazione scrive il nome del partner nella colonna lato. Se cambi il nome di un partner dopo un'esportazione, le righe con il vecchio nome non si reimportano: correggi la colonna con il nuovo nome, con `A`, `B` o `entrambi`.

## Esportare gli invitati

**Esporta CSV** è nel menu **Altro** e in **Opzioni > Esporta**, dove si chiama "Invitati (CSV)". Il file ha le stesse colonne dell'importazione, compresa **invito** (`tutto` o `party`), quindi reimportandolo ottieni gli stessi dati. Quando le risposte sono lette, in fondo ci sono anche **presenza** (sì, no, vuoto = in attesa) e **preferenze alimentari**: l'importazione le ignora.

- Esporta sempre **tutti gli invitati vivi**, anche con i filtri attivi. Il menu lo dice: "Esporta tutti i 42 invitati, anche se hai dei filtri attivi." Subito dopo: "Include presenze e preferenze alimentari: custodiscilo con cura." Se le risposte non si leggono, la frase è "Presenze non disponibili ora: il file avrà solo l'anagrafica."
- Gli eliminati di recente non entrano nel file.
- Se non c'è nessun invitato, il pulsante è disattivato con "Nessun invitato da esportare".
- Il file contiene nomi, telefoni, email, note, presenze e preferenze alimentari: custodiscilo con cura, come un documento privato.

Nel CSV non ci sono i due sposi: le loro righe stanno solo nell'esportazione completa, in [Esportazione](esportazione.md). Le preferenze possono essere dati sulla salute.

Il file scaricato resta sul tuo dispositivo anche se poi elimini gli invitati definitivamente: l'app non lo può cancellare. Vedi [Esportazione](esportazione.md).

## Storico delle modifiche

| Data | Feature | Modifica |
|---|---|---|
| 2026-11-25 | FEAT-2026-003 | Prima stesura della parte Persone (S1): aggiunta, famiglie, filtri, azioni di massa, eliminazione e ripristino |
| 2026-11-25 | FEAT-2026-003 | Tavoli, importazione ed esportazione CSV (S2 e S3), con la sezione Tavoli in Eliminati di recente |
| 2026-11-28 | FEAT-2026-004 | Presenze e link per persona e gruppo; Annulla importazione non tocca chi ha risposto o ha un link; Elimina definitivamente cancella risposte e link |
| 2026-11-28 | FEAT-2026-005 | PR1: scheda Presenze, filtri Risposte, riepilogo alimentare, coda Invia i link; CSV con presenza e preferenze alimentari, ignorate all'importazione |
| 2026-11-28 | FEAT-2026-005 | PR2: Segna presenza e Assegna… nella barra della selezione; riga della scadenza e avviso data nella scheda; risposta a mano dal foglio |
| 2026-11-29 | FEAT-2026-008 | "Una famiglia" diventa "Un gruppo": una sola parola per i gruppi di invitati (R-13) |
| 2026-12-10 | FEAT-2026-012 | Solo al party: campo "Viene a" (modulo, Nuovo gruppo, Assegna… > Viene a, filtro), conteggi "di cui N solo al party", colonna CSV `invito` |
| 2026-12-09 | FEAT-2026-010 | Gli sposi (segno Sposi, senza link né presenza da cambiare, saltati nelle azioni di massa); neonati con un posto; Tavoli con forma, posti numerati, Cambia posto e testimoni; stato vuoto con i soli sposi; CSV senza sposi; rimando a Sala e posti |
