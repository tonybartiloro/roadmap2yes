# Budget

Il budget è uno solo per la coppia. Ha un **totale**, una ripartizione per **categoria** e, dentro ogni categoria, delle **voci** con i loro **pagamenti**.

## Le parole del budget

- **Assegnato**: la cifra che avete messo da parte per una categoria.
- **Previsto**: la stima per una voce, prima di avere un accordo.
- **Concordato**: la cifra su cui vi siete accordati con un fornitore.
- **Pagato**: quanto avete già versato.
- **Ancora da pagare**: il concordato meno il pagato.

Gli importi si scrivono in euro, per esempio `1.500,00` o `1500,50`. Con la virgola o con il punto, l'app capisce. Non ci sono cursori: si scrivono i numeri.

## Il totale

Il totale è l'ultima versione che avete salvato. Ogni volta che lo modificate potete scrivere un motivo, e lo storico conserva tutte le versioni precedenti. Lo storico non si può modificare né cancellare.

## Categorie e voci

Le categorie predefinite compaiono dopo l'onboarding. Ognuna mostra una barra con quanto è concordato rispetto all'assegnato e un numero chiave; la barra ha anche il testo equivalente ("62% concordato") per chi usa lo screen reader.

Dentro una categoria aggiungete le voci, con il loro previsto e il concordato. Per ogni voce potete registrare i pagamenti: acconti, saldi o altro, con una scadenza e un importo pagato o da pagare.

Per eliminare una categoria che ha ancora voci, prima dovete spostare le voci in un'altra categoria ("Sposta in…"). L'importo assegnato alla categoria eliminata torna non assegnato.

## Avvisi

L'app vi avvisa quando qualcosa non torna. Gli avvisi sono sempre con icona e testo, con un tono calmo:

- il concordato di una categoria supera quanto avete assegnato;
- il concordato totale supera il totale;
- il totale assegnato supera il totale: "Hai assegnato € 1.200 oltre il totale";
- avete già pagato più di quanto concordato: l'app chiede conferma;
- riducete il totale sotto il concordato: l'app vi informa, senza bloccarvi.

## Una location nel Budget

Una location scelta si può portare nel Budget come voce. Dalla sua card in Scelte premete **Porta nel Budget**. L'app apre una conferma con:

- **Categoria**: "Location" di default, che potete cambiare. Se la categoria "Location" non c'è più, la predefinita è la prima categoria.
- **Descrizione**: "Location: {nome}", che non si modifica.
- **Previsto**: il totale stimato senza gli extra a scelta, con "per N persone + M solo al party" (con zero solo al party, "per N persone" come prima). Il previsto include anche il prezzo party e i costi "A quantità" contati. Se ci sono extra, la conferma dice quanto valgono e che non sono contati. Se la stima è incompleta, la conferma lo segnala, ma potete portarla comunque. Il previsto comprende anche i costi "A quantità" contati.

Solo con **Conferma** nasce la voce, con stato **Previsto** e collegata alla location. Senza conferma non cambia nulla. Da quel momento la card mostra **Vedi nel Budget**, che apre la voce. Il Budget non cambia da solo: né quando modificate i prezzi, né quando scegliete un'altra location.

Alcune regole:

- Una location ha al massimo una voce nel Budget. Se ne esiste già una per un'altra location, la conferma ve lo ricorda. Se due partner confermano quasi insieme, il secondo vede "È già nel Budget".
- Il comando è disattivato, con il motivo scritto sotto, se la stima è vuota ("Inserisci i costi per portare la stima nel Budget."), se il numero di persone non è disponibile, o se il totale supera il limite del Budget: "Il totale supera il limite del Budget (€ 1 miliardo)."
- Solo la location scelta si porta nel Budget.
- Chi ha solo lettura sul Budget riceve "Non puoi modificare il Budget: chiedi a {partner}."

## Stima cambiata

Quando la voce è ancora **Previsto** e la stima della location cambia (prezzi, prezzo party, costi o numero di persone, anche solo al party), sia la voce del Budget sia la card della location mostrano:

"La stima della location è cambiata: € 10.200 (nel Budget € 9.600)", con il pulsante **Aggiorna il previsto**.

**Aggiorna il previsto** chiede conferma con i due importi ("Il previsto passa da € 9.600 a € 10.200?"). Solo con **Sì** il previsto cambia. Se nel frattempo la voce è stata modificata, compare il dialogo di conflitto del Budget. Le voci **Concordato** o **Annullata** non mostrano l'avviso. Il previsto nel Budget è sempre quello che avete confermato: la stima attuale serve solo a mostrare la differenza.

## Location non più scelta o eliminata

Se riaprite la scelta, scartate la location o la eliminate, la voce resta com'è, con il testo "La location collegata non è più scelta" oppure "La location collegata è stata eliminata". In questi casi non c'è **Aggiorna il previsto**.

Se scegliete un'altra location e la portate nel Budget, la conferma ricorda la voce precedente: potete annullarla dal Budget se non serve più. Se eliminate la voce, la location si può portare di nuovo. L'**Annulla** del Budget, che ripristina una voce eliminata, ripristina anche il collegamento: se nel frattempo la stessa location è già nel Budget, l'app lo segnala con "Questa location è già nel Budget con un'altra voce."

Previsto, concordato e pagamenti si modificano nel Budget come per ogni altra voce.

## Pagamenti in arrivo

Nella Home compaiono i pagamenti con scadenza entro 14 giorni, e nel riepilogo del lunedì (con le email accese) quelli in arrivo.

## Storico delle modifiche

| Data | Feature | Modifica |
|---|---|---|
| 2026-11-24 | FEAT-2026-001 | Prima stesura (F4, T18) |
| 2026-11-29 | FEAT-2026-006 | Voce collegata a una location: Porta nel Budget, Vedi nel Budget, avviso di stima cambiata con Aggiorna il previsto, stati di location non più scelta o eliminata |
| 2026-12-10 | FEAT-2026-012 | Previsto con la parte solo al party ("per N persone + M solo al party"); "La stima della location è cambiata" anche per prezzo party e persone solo al party |
| 2026-11-29 | FEAT-2026-007 | Previsto della location comprende i costi "A quantità" contati; modifica di prezzo unitario, quantità, tipo o "Contalo nel totale" dà "La stima della location è cambiata" |
