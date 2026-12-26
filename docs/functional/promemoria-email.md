# Promemoria email

Le email dell'app servono a ricordare le scadenze e a dire cosa è cambiato. Non sono necessarie per usare l'app: tutto quello che arriva per email è visibile anche dentro l'app.

## Email accese o spente

Le email sono **accese** solo se gli sposi le accendono da **Opzioni > Servizio email** (vedi [Servizio email](servizio-email.md)). Finché non c'è un servizio acceso sono **spente**, e l'app lo dice chiaramente. Puoi preparare i testi adesso, e serviranno quando si accenderanno.

**Con le email spente:**

- non arriva nessuna email di promemoria, di riepilogo, di notifica di sicurezza, di invito né di recupero del codice;
- Home e Percorso mostrano un avviso discreto: "Le email sono spente: i promemoria li trovi solo qui nell'app";
- in **Opzioni > Promemoria** gli interruttori sono sostituiti da una spiegazione;
- le opzioni che dipendono dalle email (invito via email, "Hai dimenticato il codice?") sono nascoste e spiegate.

Accedere, invitare il partner con un codice e cambiare il codice funzionano comunque.

**Con le email accese:**

- compaiono gli interruttori di promemoria e riepilogo;
- l'invito via link e il recupero del codice via email diventano disponibili;
- l'avviso sulle email spente sparisce.

## Cosa arriva

- **Promemoria delle scadenze**: 7 giorni prima e il giorno stesso, per i compiti vostri o di entrambi con il promemoria attivo. Per i compiti di entrambi il promemoria va a tutti e due. Vale anche per i **pagamenti** da fare delle voci non annullate, anche ancora **Previsto**, sempre a tutti e due: con nome del fornitore, se è acconto o saldo, importo e data. Un pagamento segnato come pagato, eliminato o senza data non si ricorda; se cambiate la data, vale quella nuova. Un promemoria non parte per le scadenze impostate o cambiate nella settimana, per evitare doppioni.
- **Riepilogo del lunedì**: i compiti in scadenza o da recuperare, i pagamenti in arrivo e le novità dell'altro partner. I pagamenti arrivano con il nome del fornitore quando c'è (vedi [Soldi](budget.md#fornitori)); quelli delle voci annullate non compaiono. Se non c'è nulla da segnalare non arriva niente.

I compiti che l'app ha chiuso da sola non vengono ricordati (vedi [Percorso](percorso.md#compiti-che-si-chiudono-da-soli)). Se li riaprite, tornano nei promemoria.
- **Notifiche di sicurezza**: due, e ognuna arriva a una persona sola:
  - quando un partner imposta un **codice temporaneo** per l'altro, la notifica arriva a chi ha ricevuto quel codice;
  - quando cambia l'**email di accesso**, la notifica arriva al **vecchio indirizzo**, quello usato fino a quel momento.
- **Invito e recupero del codice**, quando le email sono accese. Il recupero contiene il link per scegliere un nuovo codice, che vale un'ora (vedi [Accesso e codici](accesso-e-codici.md)).

Al massimo arriva **una sola email di promemoria al giorno** per persona, che raccoglie compiti e pagamenti. Il riepilogo arriva una volta a settimana.

## Testi delle email

Le email che scrive l'app si possono riscrivere da **Opzioni > Testi delle email**.

**Quali si cambiano**: Invito al partner, Promemoria, Riepilogo del lunedì, Recupero del codice.

**Quali restano come sono**: Codice temporaneo ed Email di accesso cambiata. Arrivano a una persona precisa e avvisano di un cambio importante: non si possono riscrivere né svuotare, perché chi ha cambiato il codice o l'email non potrebbe nascondere l'avviso. Puoi solo leggerle in anteprima.

**Cosa si cambia**, tre campi per ogni email:

- **Oggetto**: il titolo, su una riga sola, fino a 100 caratteri. Nel promemoria l'oggetto lo scrive l'app, perché dice che cosa scade.
- **Saluto**: la prima riga, su una riga sola, fino a 80 caratteri.
- **Testo**: il corpo dell'email, fino a 1000 caratteri, con a capo.

Un contatore mostra quanti caratteri hai usato. Un testo troppo lungo non viene tagliato da solo: il salvataggio si ferma e ti dice di quanto.

**Segnaposto**. Scrivi un segnaposto tra graffe e l'app lo sostituisce quando manda l'email:

- `{nome}`: chi riceve l'email;
- `{partner}`: il vostro partner (chi invita, nell'invito; l'altro partner, nel riepilogo).

Non tutti valgono ovunque: nell'invito e nel riepilogo puoi usare `{nome}` e `{partner}`; nel promemoria e nel recupero solo `{nome}`. Vanno scritti esattamente così, in minuscolo. Se il nome manca, l'app usa una formula neutra, per esempio "Ciao," senza nome.

**Cosa non si può scrivere**: indirizzi web (niente «://» né «www.»), caratteri nascosti o di controllo (a volte arrivano da un copia e incolla) e a capo nell'Oggetto e nel Saluto.

**Parti fisse**. Ogni email ha parti che aggiunge l'app da sola: pulsanti, link, scadenze, avvisi e piè di pagina. Nel modulo sono scritte come testo, con la dicitura "Lo aggiunge l'app, non si cambia". Non si tolgono.

**Anteprima**. La scheda **Anteprima** mostra l'email con nomi, date e compiti di esempio (Anna, Luca). **Aggiorna anteprima** la rifà con quello che hai scritto, anche se non l'hai ancora salvato. Link e pulsanti nell'anteprima non portano da nessuna parte.

**Mandami una prova**. Nella scheda **Anteprima**, con le email accese, il pulsante manda quell'email di esempio al tuo indirizzo di accesso, con "[Prova]" nell'oggetto. Usa quello che hai scritto anche se non l'hai salvato, e non salva niente. Non si può mandare a un altro indirizzo. Con le email spente al posto del pulsante c'è una riga che lo spiega.

**Salvare e tornare al predefinito**:

- **Salva** rende il testo valido per tutto il matrimonio: l'altro partner lo vede al prossimo caricamento, e la prossima email di quel tipo lo usa. Le email già partite non cambiano.
- Un campo vuoto usa il testo predefinito.
- **Torna al testo predefinito** rimette i testi di partenza di quella email e li salva subito, anche quello che hai scritto e non ancora salvato. Per 10 secondi puoi toccare **Annulla** per rimettere i testi salvati prima. Il pulsante non compare se i testi sono già quelli predefiniti.

**Se l'altro partner ha salvato nel frattempo**. Compare un avviso di conflitto e l'app non sovrascrive niente in silenzio. Puoi vedere il testo dell'altro, salvare il tuo comunque, oppure annullare: in quel caso la tua bozza resta copiabile sotto il modulo, finché non salvi o ricarichi la pagina. Due email diverse non vanno mai in conflitto tra loro.

**Chi ha cambiato cosa**. Nell'elenco ogni email dice "Predefinito", oppure "Modificato da te il 3 dic" o "Modificato da Luca il 3 dic", con la data.

## Attivare e disattivare

Ciascun partner decide per sé:

- **Opzioni > Promemoria**: due interruttori, indipendenti, "Promemoria delle scadenze" (compiti e pagamenti insieme) e "Riepilogo del lunedì".
- **Per singolo compito**: "Ricordamelo per email" nel form del compito.
- **Dal link in fondo a ogni email**: "Disattiva" con un tocco. Aprire il link non cambia nulla: serve il secondo tocco per confermare.

Le email di accesso e di invito non si possono disattivare, perché servono a entrare.

## Il logo nelle email

Le email dell'app si aprono con il logo **roadmap2yes**, nel colore del tema del matrimonio. Se il tuo client blocca le immagini, al posto del logo leggi il nome "roadmap2yes", e il nome resta anche in fondo alla email.

Anche l'email per recuperare il codice ha il logo e usa i testi che la coppia ha scritto per il recupero.

## Storico delle modifiche

| Data | Feature | Modifica |
|---|---|---|
| 2026-11-24 | FEAT-2026-001 | Prima stesura con email accese e spente (F4, T18) |
| 2026-11-25 | FEAT-2026-002 | "Altro" diventa "Opzioni"; la nota per chi gestisce l'app esce dalla pagina (resta nelle docs tecniche) |
| 2026-12-12 | FEAT-2026-014 | Logo roadmap2yes in cima alle email, nel colore del tema; con le immagini bloccate si legge il nome |
| 2026-12-21 | FEAT-2026-020 | Testi delle email modificabili (quattro email, due fisse in sola anteprima); chi riceve le notifiche di sicurezza (codice temporaneo a chi lo riceve, cambio email al vecchio indirizzo); email di recupero con logo e testi della coppia; in produzione le email restano spente |
| 2026-12-22 | FEAT-2026-026 | Le email si accendono dal Servizio email, non più da chi installa l'app |
| 2026-12-22 | FEAT-2026-023 | "Mandami una prova" nella scheda Anteprima |
| 2026-12-25 | FEAT-2026-034 | Riepilogo del lunedì: solo i pagamenti delle voci concordate, con il nome del fornitore |
| 2026-12-25 | FEAT-2026-034 | Promemoria delle scadenze anche per i pagamenti, nella stessa email dei compiti |
| 2026-12-25 | FEAT-2026-036 | I compiti chiusi dall'app non vengono ricordati |
| 2026-12-26 | FEAT-2026-031 | Anche i pagamenti delle voci ancora Previsto arrivano nei promemoria e nel riepilogo |
