# Esportazione

Potete scaricare una copia dei vostri dati in qualunque momento: è l'unico modo per avere un backup da tenere fuori dall'app, perché il piano gratuito del servizio non offre copie di sicurezza scaricabili.

## Cosa scaricate

In **Opzioni > Esporta** trovate cinque pulsanti. Ognuno scarica un file separato, con la data di oggi nel nome.

| File | Contenuto |
|---|---|
| Tutto in un file (JSON) | Tutto: profili, impostazioni, scelte e storico, location con prezzi e altri costi, costi stimati oltre la location, Percorso, budget, scenari di data, con la location collegata a ogni data, gli invitati con i loro gruppi, tavoli, risposte alla presenza, stato dei link (mai il link stesso) e la scadenza delle risposte, e la lista nozze con i regali ricevuti, le scelte degli invitati sulla lista e lo stato dell'interruttore "Mostra la lista agli invitati". |
| Compiti (CSV) | I compiti del Percorso, uno per riga. |
| Budget (CSV) | Categorie, voci e pagamenti. |
| Invitati (CSV) | Tutti gli invitati vivi, tranne i due sposi, con le colonne dell'importazione (compresa `invito`: `tutto` o `party`) più presenza e preferenze alimentari. Da Opzioni le due colonne ci sono sempre; dal menu Altro di Invitati solo se le risposte sono state lette (altrimenti il menu lo dice). |
| Regali (CSV) | I regali ricevuti non eliminati, uno per riga. Vedi la sezione Regali qui sotto. |

I CSV usano il punto e virgola come separatore e si aprono in Excel o Numbers.

Il file non contiene le password né i codici, e nemmeno identificativi tecnici degli account. Contiene le email di voi due, perché sono dati della coppia.

## Gli invitati

Il file **Invitati (CSV)** contiene **tutti** gli invitati vivi, anche se in Invitati hai dei filtri attivi. Il pulsante dice: "Esporta tutti gli invitati, anche se hai dei filtri attivi. Gli eliminati non sono inclusi."

Nel CSV gli eliminati non ci sono mai. Nel JSON completo, invece, gli eliminati di recente ci sono, marcati con `deleted: true`. Quando li elimini definitivamente, spariscono da ogni esportazione successiva.

Nel JSON completo gli invitati stanno nelle voci `guests`, con i gruppi in `guestGroups` e i tavoli in `guestTables`. Le risposte alla presenza sono in `rsvpResponses` e lo stato dei link in `rsvpLinks`: vedi [Conferme di presenza](conferme-di-presenza.md). La scadenza delle risposte è in `rsvpSettings` (`responsesUntil`, la data dell'ultimo giorno utile, o `null`). Nel file non c'è mai il link.

Nel JSON completo i posti e i tavoli hanno qualche campo in più. In `guests`: `seat` (il numero del posto, o `null`), `witness` (testimone sì o no), `spouse` (`A` o `B` per i due sposi, altrimenti `null`) e `partyOnly` (vero se la persona viene solo al party; gli sposi sono sempre `false`). In `guestTables`: `shape` (`round`, `rect` o `rect_v`), `posX` e `posY` (la posizione nella sala, o `null` se il tavolo è in Da posizionare), `spouses` (vero solo per il Tavolo degli sposi) e `seatWitnesses` (vero se i testimoni siedono al Tavolo degli sposi). `schemaVersion` resta 1: sono solo chiavi nuove, le altre non cambiano.

Il CSV degli invitati usa le stesse colonne dell'importazione: reimportandolo in Invitati ottieni gli stessi dati. Le colonne **presenza** e **preferenze alimentari** vengono ignorate dall'importazione: le risposte si cambiano solo dall'app, quindi reimportare non cambia nessuna risposta. Vedi [Invitati](invitati.md).

**Dati di terzi.** Gli invitati hanno nome, telefono, email e note: sono dati di persone che non usano l'app. Anche i regali contengono dati di terzi: nel CSV dei regali ci sono il nome di chi ha regalato, gli importi e le note; nel JSON si aggiunge il nome di chi ha promesso un regalo. Le scelte degli invitati sulla lista nel JSON sono solo identificativi, senza nomi. Il CSV contiene anche presenze e preferenze alimentari, che possono essere dati sulla salute: custodiscilo con cura. Tenete i file in un posto sicuro e non mandateli a chi non deve vederli. Un file già scaricato non si aggiorna da solo: se poi elimini un invitato definitivamente, la copia che hai scaricato resta sul tuo dispositivo finché non la cancelli tu.

## Regali

Nel JSON completo la lista nozze sta in due voci:

- `giftItems`: le voci della lista. Per ognuna ci sono `id`, `kind` (`item` per un regalo, `fund` per una quota), `name`, `url`, `amountCents` (il prezzo o l'obiettivo in centesimi, o `null`), `notes`, `promised` e `promisedBy`, più `deleted` e `deletedAt`.
- `giftsReceived`: i regali ricevuti. Per ognuno ci sono `id`, `itemId` (la voce collegata, o `null` per i fuori lista), `giver`, `what`, `amountCents` (in centesimi, o `null`), `receivedOn`, `thankedOn` (la data del ringraziamento, o `null`), `notes`, più `deleted` e `deletedAt`.

Le voci e i regali eliminati ci sono, marcati con `deleted: true`. Se non avete ancora una lista, le due voci ci sono comunque, vuote (`[]`).

Nel JSON completo ci sono anche altre due chiavi:

- `giftReservations`: le scelte degli invitati sulla lista. Per ognuna ci sono `id`, `itemId` (la voce), `type` (`reservation` per un regalo prenotato, `participation` per una partecipazione a una quota), `groupId` o `guestId` (il gruppo o la persona, come in Invitati: c'è sempre uno dei due), `createdAt`. Contiene solo identificativi, non i nomi: i nomi stanno nella parte Invitati dello stesso file.
- `giftSettings`: `visibleToGuests`, `true` se l'interruttore "Mostra la lista agli invitati" è acceso (anche se non l'avete mai toccato: parte acceso), altrimenti `false`.

Le scelte non hanno un segno di eliminazione: quando togliete una scelta o eliminate il gruppo o la persona, la riga sparisce. Il file CSV dei regali non cambia: non contiene né le scelte né l'interruttore.

Il file **Regali (CSV)** contiene un regalo ricevuto per riga, senza quelli eliminati. Il nome del file è `roadmap2yes-regali-<data>.csv`. Le colonne sono Data, Da chi, Cosa, Importo, Ringraziato il e Note. Per un fuori lista, "Cosa" è il nome della voce, anche se la voce è stata eliminata. Il CSV si apre in Excel o Numbers come gli altri, e non si reimporta da nessuna parte.

## Location e costi nel file JSON

Nel JSON completo ogni location sta in `decisionOptions`, e ha:

- `pricePerPerson`: `adultCents`, `childCents` e `infantCents`, in centesimi. `null` vuol dire campo vuoto: per bambini e neonati, vuoto non è zero.
- `costItems`: la lista degli altri costi, come è salvata. Per ogni costo: `name`, `kind` (`per_person` è "a persona", `one_off` è "una volta sola", `per_unit` è "a quantità"), `amountCents` (per "a quantità" è il prezzo unitario), `childAmountCents` (`null` vuol dire come gli adulti, o non si applica; per "a quantità" è sempre `null`), `included` (`true` vuol dire che conta nel totale), `quantity` (il numero scritto per "a quantità", intero da 0 a 9999; `null` per gli altri tipi), `alsoParty` (solo per "a persona": `true` vuol dire che il costo conta anche chi viene solo al party). `alsoParty` c'è solo quando l'interruttore è acceso; quando è spento la chiave non c'è.
- `partyPricePerPerson`: `adultCents`, `childCents` e `infantCents`, in centesimi, per chi viene solo al party. Stesse regole di `pricePerPerson`: `null` vuol dire campo vuoto.
- `costCents`: il vecchio "Costo indicativo". Non si aggiorna più: il valore nuovo sta in `costItems`.
- `operatorPriceCents`: il prezzo operatori a persona, in centesimi. `null` vuol dire campo vuoto: zero è un prezzo vero.

Le location eliminate portano i loro costi, come ogni altro campo.

Il file non contiene totali. I totali si ricalcolano dai prezzi, dai costi e dal numero di persone. Il numero per le stime è in `locationEstimate`: la fonte (`guest_list` per la lista invitati, `rsvp_yes` per chi ha detto sì, `manual` per "Scrivo io i numeri") e i numeri scritti a mano (`manualAdults`, `manualChildren`, `manualInfants`) con i tre numeri solo al party (`manualPartyAdults`, `manualPartyChildren`, `manualPartyInfants`). Se non avete mai scelto una fonte, `locationEstimate` è `null`, perché la predefinita non si salva. Il file non contiene i conteggi degli invitati.

Ogni voce del Budget (`budget.items`) ha `locationOptionId`: l'id della location da cui è stata portata, o `null`.

## Costi stimati nel file JSON

Nel JSON completo la pagina [Costi stimati](budget.md#costi-stimati) sta nella voce `otherCosts`: tutti i costi oltre la location, anche quelli eliminati. Per ogni costo ci sono:

- `id`, `name` (il nome) e `categoryId` (l'id della categoria del Budget);
- `kind`: `per_person` è "a persona", `one_off` è "una volta sola", `per_unit` è "a quantità";
- `amountCents`, in centesimi: per "a quantità" è il prezzo unitario;
- `childAmountCents`: l'importo bambini, o `null` (come gli adulti, o non si applica);
- `quantity`: il numero per "a quantità", da 0 a 9999, o `null`;
- `included`: `true` vuol dire che conta nel totale, `false` vuol dire "Solo se lo vuoi";
- `deleted` e `deletedAt`: i costi eliminati ci sono, marcati con `deleted: true`.

Ogni voce del Budget ha anche `otherCostId`: l'id del costo da cui è stata portata, o `null`. Una voce è collegata a una location o a un costo, mai a tutti e due.

Gli operatori dei fornitori stanno nella voce `operators`: tutti, anche quelli eliminati. Per ogni operatore ci sono `id`, `role` (il ruolo, per esempio "Fotografo", mai il nome di una persona), `otherCostId` (il costo a cui appartiene) e `deletedAt`, che è `null` per chi è vivo. Il numero di operatori contati non è nel file: si ricalcola da operatori e costi. Se il database non ha ancora la tabella degli operatori, `operators` è vuoto (`[]`) e `operatorPriceCents` è `null`.

Il file non contiene i totali, né della location né del complesso: si ricalcolano dai costi e dal numero di persone. Se il database non ha ancora la tabella dei costi, `otherCosts` è vuoto (`[]`) e `otherCostId` è `null`.

## Versione del file

`schemaVersion` è 1. Quando si aggiungono chiavi la versione resta la stessa, come in questa versione. Quando si tolgono chiavi o ne cambia il significato o la forma, la versione sale di 1. Chi legge il file deve ignorare le chiavi che non conosce. Il tipo "a quantità" (`per_unit`), la chiave `quantity` e la chiave `alsoParty` sono aggiunte: la versione resta 1.

## Promemoria dell'ultimo export

L'app ricorda la data dell'ultimo export. Dopo 30 giorni, la Home ve lo segnala con "ultimo export: N giorni fa".

## Su iPhone

Su Safari il file si salva dal foglio di condivisione o dai download, come per ogni altro file scaricato.

## Storico delle modifiche

| Data | Feature | Modifica |
|---|---|---|
| 2026-11-24 | FEAT-2026-001 | Prima stesura (F4, T18) |
| 2026-11-25 | FEAT-2026-002 | "Altro" diventa "Opzioni" |
| 2026-11-25 | FEAT-2026-003 | Invitati (CSV) e invitati, gruppi e tavoli nel JSON completo; quattro pulsanti |
| 2026-11-28 | FEAT-2026-004 | JSON completo con `rsvpResponses` e `rsvpLinks` (senza link); il CSV degli invitati non cambia |
| 2026-11-28 | FEAT-2026-005 | PR1: CSV degli invitati con presenza e preferenze alimentari (quando le risposte sono lette) e avviso "custodiscilo con cura" |
| 2026-11-28 | FEAT-2026-005 | PR2: JSON completo con `rsvpSettings` (la scadenza) |
| 2026-11-29 | FEAT-2026-006 | JSON completo con `pricePerPerson`, `costItems`, `locationEstimate` e `budget.items[].locationOptionId`; `costCents` non più aggiornato; regola di versione (`schemaVersion` resta 1) |
| 2026-11-29 | FEAT-2026-007 | `costItems`: tipo `per_unit` ("a quantità") con `amountCents` = prezzo unitario; chiave `quantity` su ogni costo (intero o `null`); `schemaVersion` resta 1 |
| 2026-12-08 | FEAT-2026-009 | JSON completo con `giftItems` e `giftsReceived` (eliminati marcati); quinto file "Regali (CSV)"; "Dati di terzi" con nomi e importi dei regali; `schemaVersion` resta 1 |
| 2026-12-19 | FEAT-2026-016 | JSON completo con `giftReservations` (scelte degli invitati, solo identificativi) e `giftSettings`; CSV invariati; `schemaVersion` resta 1 |
| 2026-12-10 | FEAT-2026-012 | JSON completo con `partyOnly` in `guests`, `partyPricePerPerson` e i numeri solo al party in `locationEstimate`; CSV degli invitati con la colonna `invito`; `schemaVersion` resta 1 |
| 2026-12-09 | FEAT-2026-010 | JSON completo con `seat`, `witness`, `spouse` in `guests` e `shape`, `posX`, `posY`, `spouses`, `seatWitnesses` in `guestTables`; CSV senza i due sposi; `schemaVersion` resta 1 |
| 2026-12-10 | FEAT-2026-013 | JSON completo con `otherCosts` (costi eliminati marcati con `deletedAt`) e `otherCostId` in `budget.items`; `schemaVersion` resta 1 |
| 2026-12-12 | FEAT-2026-015 | JSON completo con `operators` (anche gli eliminati, con `deletedAt`) e `operatorPriceCents` in ogni location; `schemaVersion` resta 1 |
| 2026-12-20 | FEAT-2026-017 | JSON completo con `alsoParty: true` nei costi "a persona" accesi (assente quando spento); CSV invariati; `schemaVersion` resta 1 |
