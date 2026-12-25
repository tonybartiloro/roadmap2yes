# FEAT-2026-034 — Fornitori e pagamenti: design

Approvato dallo sviluppatore (schermate e risposte). Riferimento: `scratchpad/f34/` (`telefono.png`, `computer-1…7`, `stati-fornitore.png`), fuori dal repo. Vale per la release 1. Dove immagine e testo differiscono, vale il testo (i riquadri "nuovo" sono annotazioni).

## Soldi
- Riga **Fornitori** (forma di `CostsLink`): quanti e "Ancora da pagare"; con zero "Nessuno ancora". Telefono sotto il totale, computer in testa alla colonna sinistra.
- **Prossimi pagamenti**: riga 1 nome del fornitore (senza, descrizione della voce) e importo; riga 2 tipo e data (nel primo: tipo · categoria). Telefono: "Altri N pagamenti" e **Tutti i pagamenti**. Computer: tre e **Tutti i pagamenti**. Via "N pagamenti da fare…".
- I pulsanti di testo a destra finiscono sulla stessa verticale degli importi. Sul telefono nessuna categoria è evidenziata.
- Voce con fornitore: "Concordato · fornitore <nome>" (link).

## Schermate (telefono / computer da 1024 px)
| Schermata | Telefono | Computer |
|---|---|---|
| Fornitori | riepilogo, avviso scaduto, elenco, Voci senza fornitore, Tutti i pagamenti | elenco con Fornitore · Prossimo pagamento · Concordato · Da pagare; a destra il fornitore (420 px, `SideColumn`) |
| Fornitore | pagina propria | colonna: il primo scaduto, altrimenti il primo dell'elenco |
| Primo ingresso | frase, location, costi contati, categorie | stesso, con "Cosa tenete qui" a destra |
| Fogli | `Sheet` dal basso, piede fisso | stesso, centrato |
| Pagamenti | riepilogo, gruppi, righe su due linee | riepilogo, indice e Fornitori a sinistra; righe data · nome · importo · azione |

Fornitore: contatti, tre cifre, avvisi o prossimo pagamento, Pagamenti, In Soldi, Contatti, Modifica/Elimina. Elenco per concordato, saldati in fondo. In colonna "Prossimo pagamento": scaduto, poi "€ X senza un pagamento", poi la data.

## Foglio "Aggiungi un fornitore"
**Nome** (solo obbligatorio) · Soldi: Prezzo concordato + Categoria (obbligatoria con un prezzo), Acconto + Entro il, Già pagato (data del pagamento), Saldo calcolato + Entro il, "Il giorno del matrimonio" · Contatti: Telefono, Email; "Sito, referente e note" chiuso. Senza acconto il saldo è tutto il prezzo; piede "Acconto € 600 + saldo € 1.300 = € 1.900" (`aria-live="polite"`).

**Da location o costo**: prezzo precompilato con "È la stima: scrivete la cifra dell'accordo" (sparisce se cambiato). Stima incompleta: campo vuoto, "La stima non è completa: scrivete la cifra dell'accordo". Prezzo vuoto con stima completa: "Resta previsto: la stima è € X."; si salva la voce prevista collegata, come con "Porta in Soldi", con il fornitore e senza pagamenti (categoria richiesta, già scelta). Prezzo vuoto con stima incompleta o assente: "Senza prezzo salviamo solo nome e contatti: la stima non resta collegata."; categoria non richiesta. Acconto scritto senza prezzo: errore sul prezzo, "Scrivete il prezzo concordato per salvare l'acconto."

**Voce già in Soldi**
| Voce | Blocco Soldi |
|---|---|
| Prevista senza pagamenti | prezzo e pagamenti da scrivere, categoria in sola lettura, "Diventa Concordato; il previsto resta € X." Prezzo vuoto: "Resta previsto: in Soldi è € X.", si collega soltanto |
| Concordata o con pagamenti | sola lettura: "Già in Soldi. Qui salvate solo il fornitore: le cifre restano come sono." |
| Annullata | "Questa voce è annullata." + casella "La concordiamo di nuovo" (spenta: si collega soltanto). Accesa: prezzo; se ha pagamenti niente Acconto/Saldo, "I pagamenti di prima tornano a contare." |

## Scegliere, cambiare, togliere il fornitore (AC7)
- "In Soldi" del fornitore: ogni voce ha, dopo "Vedi in Soldi", una **matita** 44 px ("Cambia il fornitore di <voce>").
- Matita e **Dai un fornitore** aprono lo stesso `AssignSheet` (dal basso / centrato): sotto il titolo voce e importo; scelta singola fra i fornitori (nome, categoria); in fondo "Aggiungi un fornitore nuovo", che passa al foglio completo partendo da quella voce; Salva / Annulla.
- Matita: titolo "Cambia fornitore", attuale selezionato, prima opzione "Nessun fornitore". "Dai un fornitore": titolo uguale al comando, nulla selezionato (errore "Scegliete un fornitore."). Senza fornitori si apre subito il foglio completo.
- Dopo: toast "Fornitore cambiato." o "«<voce>» ora è senza fornitore."; si resta dove si era, focus sul titolo "In Soldi" (o sulla riga seguente di Voci senza fornitore).

## I pagamenti non tornano (AC8, AC9)
Un riquadro calmo (oro, icona) per voce; con più voci il testo sotto inizia con "«<voce>»:". Sola lettura: senza comandi.
| Caso | Titolo | Sotto | Comando |
|---|---|---|---|
| In meno | "Restano € 500 senza un pagamento" | "Aggiungetelo per non dimenticare la scadenza." | "Aggiungi il pagamento" (`PaymentSheet` con l'importo; Saldo se non c'è, altrimenti Altro) |
| In più | "I pagamenti superano il concordato di € 200" | "Se il prezzo è cambiato, aggiornatelo in Soldi." | "Vedi in Soldi" |

In Pagamenti: la riga in meno sta nel gruppo "Senza un pagamento" con "Aggiungi". Se le righe superano il totale, sotto "Da pagare": "Le righe fanno € 200 più del totale: su qualche voce i pagamenti superano il concordato." (con una sola voce: "su «<voce>»", con link).

## Modifica ed eliminazione
- **Modifica** ("Modifica il fornitore"): Nome, Telefono, Email, Sito, Persona di riferimento, Note, tutti aperti. Niente soldi né categoria; in fondo "Prezzo e pagamenti si cambiano dai pagamenti e da Vedi in Soldi." Il nome nuovo non rinomina le voci. Conflitto: dialogo di Soldi.
- **Elimina**: conferma "Eliminare «<nome>»?" — "I contatti si cancellano per sempre. Le voci e i pagamenti restano in Soldi." Poi toast "«<nome>» eliminato." con **Annulla** (`UNDO_MS`, 10 s).
- Computer: la colonna mostra il seguente (o il precedente) e il focus va alla sua riga, dopo la chiusura del dialogo. Telefono: si torna all'elenco, focus sulla riga seguente. Elenco vuoto: focus su "Aggiungi un fornitore".
- **Annulla**: il fornitore torna (selezionato sul computer; sul telefono si resta in elenco), focus sulla sua riga. Voci nel frattempo date ad altri: "È tornato; 1 voce aveva già un altro fornitore." Errore: "Non è stato possibile rimetterlo."

## Altri stati
| Stato | Cosa si vede |
|---|---|
| Caricamento / errore di lettura | `Skeleton`; `ErrorState` con "Riprova". In Soldi la riga Fornitori resta senza cifre |
| Senza tabella | niente riga né "Aggiungi come fornitore"; `/budget/fornitori`: "non ancora disponibili"; Pagamenti senza nomi |
| Errore di salvataggio | campi intatti, messaggio nel piede; acconto > prezzo: "L'acconto supera il prezzo concordato." |
| Corse | "È già in Soldi" (la voce si ricarica, resta lo scritto); toast "Era già salvato: controllate le cifre."; fornitore o voce cambiati: messaggio nel foglio |
| 100 fornitori | "Aggiungi" disattivato, "Hai raggiunto i 100 fornitori." |
| Sola lettura | niente comandi di scrittura né "Aggiungi come fornitore"; restano i contatti; primo ingresso "Nessun fornitore ancora." |
| Primo ingresso | senza location né costi: solo categorie; location già in Soldi: "Già in Soldi" al posto di "Stimato"; le Voci senza fornitore compaiono anche qui, sotto, senza ripetere le offerte |
| Più scaduti / tutto pagato | "3 pagamenti sono scaduti" + "Vedi i pagamenti"; "Tutto pagato" |
| Scaduto, senza data | vino + orologio + testo; "Senza data" |
| Solo contatti, o voce prevista | "Nessun prezzo ancora" + "Aggiungi il prezzo"; con una voce prevista sotto "Previsto € X", e il comando concorda quella voce (uno per voce; se ha già pagamenti chiede solo il prezzo). Compare solo il contatto presente |
| Pagamenti vuoti | "Ancora nessun pagamento." + "Vai ai fornitori" |
| Pagati / Non contati aperti | "Pagato il …" e matita; "voce annullata" o "non ancora concordata", senza Segna pagato |
| Indirizzo sconosciuto | elenco, senza foglio né "non trovato" |
| Nome lungo | elenco su due righe poi "…" (intero in `title` e nella scheda); titoli a capo |

**Location e Costi stimati** (non disegnati): accanto a "Porta in Soldi" / "Vedi in Soldi" un link nello stesso stile, "Aggiungi come fornitore" o "Vedi il fornitore"; sul telefono va a capo.

## Componenti, testi, accessibilità
- Riuso: `PageHeader`, `AddButton`, `SideColumn`, `EmptyState`, `ErrorState`, `Skeleton`, `StackedBar`, `ui/*`, `DateField`, `MoneyInput`, `Chip`, `ConfirmDialog`, `parts.tsx`, `PaymentSheet`, `usePaymentActions`, `use-conflict`. Nuovi: elenco `plan.md`.
- Icone (`category-icon.tsx`, lucide): Abiti `Shirt`, Fedi `Gem`, Partecipazioni `MailOpen`, Viaggio di nozze `Plane`; le altre restano `Wallet`.
- Foglio: focus sul Nome; chiudendo torna al comando (dal link `?location=`: su "Aggiungi un fornitore"). Riga elenco: un link, `aria-current`. Nomi dei comandi completi ("Chiama Fiori Prova"). Importi `tabular-nums`. Comandi 44 px.
- 320 px: contatti e coppie di campi vanno a capo. 1024–1280 px: l'elenco toglie "Concordato".

## Controlli visivi di accettazione
1. 390 e 1440 px come le bozze; logo in cima al menu; niente di lato a 320 px; chiaro e scuro, axe pulito.
2. Importi su una riga, in colonna anche fra gruppi; pulsanti di testo sulla stessa verticale.
3. Nessuna icona sopra parola e numero (salvo la barra di navigazione).
4. Un tocco da Soldi a Fornitori e a Pagamenti.
5. Solo nome: salva. Il saldo segue mentre si scrive.
6. "Da pagare" uguale in Soldi, Fornitori, Pagamenti; la riga "Le righe fanno…" solo quando serve.
7. Ogni stato e ogni caso delle tabelle, col focus dopo cambio ed eliminazione.

## Note chiuse
**DES-5** (decisa dal coordinatore, 2026-12-25): il legame non si perde. Senza prezzo e con stima completa nasce, o si usa, la voce prevista collegata; "Aggiungi il prezzo" concorda quella voce. Con stima incompleta restano solo i contatti e il foglio lo dice. Nessun confronto per nome.
