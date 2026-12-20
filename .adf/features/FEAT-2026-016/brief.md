# FEAT-2026-016 — Lista nozze sulla pagina degli invitati ("Lo regalo io"): requirements brief

| Request | Ticket | Size | Status |
|---|---|---|---|
| `/adf:feature R-15` — "Lista nozze sulla pagina degli invitati ('Lo regalo io')" (roadmap approvata il 2026-12-05) | — | L | in discussion (risposte F1 date; D1-D11 proposte, da confermare) |

## Goal
Oggi la lista nozze la vede solo la coppia (FEAT-2026-009, D1) e i doppioni si evitano solo se qualcuno chiede e la coppia segna a mano "Promesso". Con R-15 chi ha il link personale di R-04 vede la lista e segna "Lo regalo io" (o "Partecipo alla quota"), senza login; gli altri invitati vedono che la voce è già presa, senza sapere da chi; la coppia vede chi ha prenotato cosa e può togliere una prenotazione. Nessun pagamento.

## Scope
- **In:** interruttore della coppia "Mostra la lista agli invitati" con conferma all'accensione (D4); sezione "Lista nozze" sulla pagina pubblica di R-04 (stesso link, nessun login, anche senza JavaScript); "Lo regalo io" / "Non lo regalo più" sui Regali; "Partecipo alla quota" / "Non partecipo più" sulle Quote, senza importo (D2); stato "Già preso" senza nomi; limiti contro gli abusi; nella Lista della coppia "Prenotato da {destinatario}" e i partecipanti delle quote, con "Togli prenotazione"; effetti su modifica, eliminazione, ricevuto, cambi del destinatario e importazione annullata; nuovo invariante di privacy della pagina pubblica (sostituisce la parte "nessun dato della lista arriva alla pagina pubblica" di AC14 di FEAT-2026-009), con ADR in F2; esportazione JSON. Guida: `lista-nozze.md` (anche "Cosa non fa"), `conferme-di-presenza.md`, `esportazione.md`. Testi, icone e layout in `design.md`.
- **Out:** pagamenti online, IBAN, raccolta di denaro, importo promesso per le quote; anteprima "Come la vede un invitato" (D4, seguito); campo "nota per gli invitati" (D6, seguito); voci nascoste agli invitati una per una; quantità per voce (più gruppi sullo stesso Regalo); avvisi alla coppia (email, Home, Novità, aggiornamento in tempo reale) e al gruppo quando la coppia toglie una prenotazione; messaggi agli sposi dalla pagina; pagina o link solo per la lista; foto e anteprime dei negozi; nuove colonne CSV.

## Users and permissions
| Role | Can | Cannot |
|---|---|---|
| Invitato con link funzionante (il **destinatario** di R-04 BR1: gruppo "insieme" o persona); chiunque abbia lo stesso link agisce per tutto il destinatario | con lista visibile: vedere le voci (AC2), prenotare Regali e partecipare a Quote per il proprio destinatario, annullare le scelte del proprio destinatario | vedere chi ha preso cosa, ricevuti, importi oltre al prezzo indicativo (D1), note, voci eliminate; togliere scelte di altri |
| partner con `gifts/write` | interruttore, vedere e togliere prenotazioni e partecipazioni, tutto quanto di R-05 | prenotare "come" un gruppo |
| membro con sola `gifts/read` | vedere prenotazioni, partecipanti e stato dell'interruttore | cambiarli (comandi nascosti come in R-05) |
| `anon` senza token valido, altri matrimoni, family/planner | nulla (pagina neutra di R-04) | — |

## User stories
- Come invitato, voglio vedere la lista dal link che ho già e dire "Lo regalo io", così non compro un doppione.
- Come invitato, voglio poter cambiare idea, così non resto legato a una scelta sbagliata.
- Come partner, voglio sapere chi ha prenotato cosa e poter togliere una prenotazione, così la lista resta in ordine.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Given un partner con `gifts/write`, then in Lista nozze trova "Mostra la lista agli invitati", **acceso** per tutti i matrimoni (anche quelli esistenti) finché non lo spegne (decisione dello sviluppatore 2026-12-20; prima: spento). Accendere chiede una conferma che dice i fatti ("N voci diventano visibili agli invitati. Note, ricevuti e quote raccolte restano privati."); spegnere è immediato, con Annulla per almeno 8 secondi. Acceso, la lista compare all'apertura successiva della pagina; spento, la pagina pubblica non riceve alcun dato della lista e le scelte restano salvate. Con sola lettura lo stato si vede, senza comando. |
| AC2 | Given un link funzionante e la lista visibile con almeno una voce non eliminata, then la pagina di R-04 mostra la sezione "Lista nozze" **dopo** il modulo delle risposte (o il riepilogo/la pagina chiusa) e fuori da quel modulo, con il link "Vai alla lista nozze" in alto; è visibile anche dopo la scadenza delle risposte e a chi ha risposto No (D4). Per ogni voce: tipo, nome, link al negozio che mostra il dominio (nuova scheda, senza referrer), prezzo indicativo del Regalo se c'è (D1) e lo stato per quel destinatario: "Disponibile" con "Lo regalo io", "Già preso" senza comandi, "Lo regali tu" con "Non lo regalo più" sempre visibile; Quote con "Partecipo alla quota" oppure "Partecipi" con "Non partecipo più". Righe fisse: le scelte le vedono solo {A} e {B} (o "gli sposi" se manca un nome), gli altri invitati non le vedono, valgono per tutto il gruppo. Senza voci visibili la sezione non c'è. |
| AC3 | Given un Regalo disponibile, when l'invitato tocca "Lo regalo io" (nessuna conferma, D8), then per il suo destinatario diventa "Lo regali tu" e per tutti gli altri link "Già preso"; con "Non lo regalo più" torna disponibile per tutti. Ogni azione dice esplicitamente cosa fare (prenota o annulla), mai "inverti": ripetere l'invio non cambia l'esito; "Lo regalo io" su una voce già sua dà "Lo regali già tu", "Non lo regalo più" su una scelta già tolta dà "È di nuovo disponibile", mai un errore. Senza JavaScript l'azione ricarica la pagina e torna alla voce, con l'esito scritto; una riga sotto il titolo avvisa di salvare prima le risposte (D9). |
| AC4 | Given una Quota, when l'invitato tocca "Partecipo alla quota", then la partecipazione è salvata senza importo e la voce dice "Segnalo agli sposi che partecipi. Per l'importo mettiti d'accordo con {A} e {B}."; più destinatari possono partecipare alla stessa Quota; nessun invitato vede chi o quanti partecipano, né obiettivo, barra o raccolto; la partecipazione non entra nel raccolto (resta la somma dei ricevuti, R-05 AC5). |
| AC5 | Given un Regalo con una prenotazione attiva, oppure "Promesso" dalla coppia, oppure un ricevuto non eliminato, then per gli altri destinatari è "Già preso", con lo stesso aspetto e la stessa risposta della funzione pubblica nei tre casi (D3); un Regalo promesso o ricevuto non si può prenotare. |
| AC6 | Given due azioni sullo stesso Regalo nello stesso momento (due destinatari, o un destinatario e la coppia con "Segna promesso", "Segna ricevuto", elimina o cambio di tipo), then vale l'ordine in cui il database le registra (BR10), mai entrambe in contrasto: l'invitato che perde vede "Qualcun altro l'ha appena scelto: guarda gli altri regali" con la voce passata a "Già preso" (o "Questa voce non c'è più"); la coppia che perde vede "L'ha appena prenotato {destinatario}". Mai un errore generico. |
| AC7 | Given un destinatario, then la sezione mostra "Hai scelto N regali su 5" (N > 0); con 5 Regali prenotati (D5) "Lo regalo io" sulle altre voci non si può usare e dice il motivo ("Puoi prenotare al massimo 5 regali"); le Quote non contano. Le azioni sulla lista hanno un proprio limite di tentativi per link (D10, stessi numeri di R-04 BR9): oltre, "Troppi tentativi: riprova tra 15 minuti" nella sola sezione, mentre le risposte restano inviabili. Link non funzionante (revocato, scaduto, senza destinatario) → contenuto neutro di R-04, anche su un'azione partita prima (stato 200, come l'invio delle risposte). |
| AC8 | Given la Lista della coppia, then un Regalo prenotato mostra "Prenotato da {nome del destinatario}" in testo e icona, distinto da "Promesso" e "Ricevuto" (ordine: Ricevuto, poi Prenotato, poi Promesso, poi Da regalare); una Quota mostra "Partecipano: N" con l'elenco dei nomi; il riepilogo di R-05 non cambia. Le nuove scelte compaiono al prossimo caricamento della pagina, non in tempo reale. |
| AC9 | Given `gifts/write`, when il partner tocca "Togli prenotazione", then una conferma dice "Togliere la prenotazione di {destinatario}? Non riceverà nessun avviso: diglielo tu." (D7); confermando, la voce torna disponibile per tutti con Annulla per almeno 8 secondi (se nel frattempo un altro l'ha presa, l'Annulla lo dice e non sovrascrive). "Togli partecipazione" su una Quota è immediato, con lo stesso Annulla. "Segna promesso" non c'è su un Regalo prenotato. |
| AC10 | Given una voce con prenotazioni o partecipazioni, then: modificare nome, link, prezzo o note le lascia com'erano; il tipo non si cambia (motivo scritto, come R-05 BR5); eliminare la voce chiede una conferma che nomina il destinatario ("Famiglia Verdi l'ha prenotato: sparirà dalla sua pagina"), Annulla la ripristina con le scelte; "Segna ricevuto" su un Regalo prenotato propone "Da chi" già scritto col nome del destinatario, modificabile (testo libero, R-05 BR6), e la prenotazione resta. |
| AC11 | Given una scelta, then appartiene al destinatario, non al link (come R-04 BR2): "Nuovo link", revoca e scadenza non la toccano e il nuovo link la ritrova. Se il bersaglio non è più un destinatario (gruppo eliminato, modalità cambiata), la voce resta presa, la coppia vede "Prenotato da {nome} · non più tra i link attivi" e solo lei la può togliere; un link dormiente che torna a funzionare (R-04 BR4) la ritrova. "Elimina definitivamente" del gruppo o della persona cancella le sue scelte; "Annulla importazione" non elimina gruppi o persone con scelte (restano e si contano tra i saltati). |
| AC12 | Given la pagina pubblica, then le funzioni col token restituiscono per la lista esattamente: identificativo opaco, tipo, nome, link, prezzo indicativo del Regalo (D1), stato per quel destinatario, più un solo sì/no "limite raggiunto"; nulla quando la lista è spenta o vuota (pgTAP sull'insieme delle chiavi). Mai note, "promesso da", ricevuti, "Da chi", obiettivi, raccolto, importi dei ricevuti, nomi o numero di altri destinatari, voci eliminate. `anon` non legge né scrive le tabelle; le scritture passano solo dalle funzioni col token. Restano `noindex`, `no-store`, nessuna risorsa di terzi e nessuna richiesta verso i link inseriti. |
| AC13 | Given prenotazioni e partecipazioni, then l'audit registra chi (coppia o "invitato"), quando e l'operazione, senza nomi né token; nulla in Novità o nei log. "Esporta" (JSON) aggiunge `giftReservations` (id, voce, tipo prenotazione/partecipazione, destinatario come in Invitati, data) e lo stato dell'interruttore; `schemaVersion` resta 1; i CSV non cambiano. |
| AC14 | Given la sezione pubblica e la Lista della coppia, then da 320 px senza scorrimento orizzontale (anche con nomi lunghi), testo base 18 px sulla pagina pubblica, bersagli ≥ 44 px, stati in testo e icona (mai solo colore o trasparenza), pulsanti col nome della voce nell'etichetta accessibile ("Lo regalo io: Frullatore"); sulla pagina pubblica gli esiti stanno in una riga di stato della sezione (non a comparsa), annunciati, con il focus sulla voce dopo l'azione; axe pulito nei 12 temi chiari e scuri; verificata su Safari iOS e nel browser interno di WhatsApp. |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| BR1 | Un Regalo ha al massimo una prenotazione attiva; una Quota una partecipazione per destinatario. "Non lo regalo più" e "Togli" cancellano la riga (nessuno storico, dato minimo). | roadmap R-15, D2 |
| BR2 | Stato verso gli invitati di un Regalo = "Già preso" se ricevuto, prenotato da altri o promesso dalla coppia; altrimenti disponibile. Il promesso della coppia resta testo libero (R-05 BR6) e non è legato a un gruppo. | D3 |
| BR3 | Ricevuto su un Regalo prenotato: per il destinatario resta "Lo regali tu" e può ancora annullare; la voce resta "Già preso" per gli altri perché ricevuta (nessun indizio su "ricevuto"). Eliminare il ricevuto la riporta allo stato precedente. | R-05 AC4 |
| BR4 | Voce eliminata, lista spenta o limite raggiunto (anche da un'altra scheda) nel frattempo: l'azione non salva e dà un messaggio distinto ("Questa voce non c'è più", "La lista non è più visibile", "Puoi prenotare al massimo 5 regali") con la sezione aggiornata. | R-05 AC11, D4, D5 |
| BR5 | Ordine sulla pagina pubblica fissato al caricamento (non salta dopo un'azione): le proprie scelte, poi disponibili e Quote, poi "Già presi (N)" ripiegati (D11); tutto preso: "Tutto già preso. Grazie!". | D11 |
| BR6 | Nome del destinatario per la coppia = nome del gruppo, o nome e cognome della persona, letti al momento (rinominare il gruppo cambia la scritta). | R-04 BR1 |
| BR7 | Il limite di 5 vale solo quando l'invitato prenota (controllato insieme all'unicità, due schede non lo superano); ripristini della coppia, Annulla e cambi del destinatario possono lasciarne di più, senza blocchi. Persone che diventano destinatari a sé sono destinatari diversi. | D5, ARC-10 |
| BR8 | Repo pubblico: seed e test solo con dati finti (es. "Famiglia Verdi", "Mario Rossi", "Frullatore"). | `project.md` |
| BR9 | Le scelte non cambiano la `version` della voce: le modifiche della coppia (AC10) non vanno in conflitto per una prenotazione. | ARC-7 |
| BR10 | Corse con la coppia: ricevuto registrato prima → la prenotazione è rifiutata ("Già preso"); prenotazione prima → restano entrambi (BR3). Eliminazione prima → "Questa voce non c'è più"; prenotazione prima → la conferma di AC10 e la scelta sparisce con la voce. Cambio di tipo con scelte → rifiutato anche se arriva nello stesso momento. | ARC-3 |

## Non-functional requirements
- **Sicurezza:** prima scrittura pubblica su un'area della coppia → ADR in F2 (funzioni col token, insieme chiuso di chiavi, limite separato, invariante che sostituisce AC14 di R-05), approvato al Gate B; round di sicurezza in F3; migrazione solo additiva; RLS unico livello per la coppia.
- **Prestazioni e costi:** pagina pubblica < 2 s su 4G con 200 voci; nessuna libreria o servizio nuovo, tutto gratuito.
- **Compatibilità:** codice vecchio su schema nuovo funziona; con schema vecchio la sezione non compare, la pagina di R-04 resta com'è e `/regali` mostra la lista senza prenotazioni, senza errori.
- **Test:** pgTAP su AC5, AC6/BR10, AC7 (limite), AC11, AC12; e2e lista accesa → prenota → altro link vede "Già preso" → la coppia vede e toglie; senza JavaScript; axe.

## Risposte alle obiezioni F1
ARC-1…ARC-13 accettate; DES-1…DES-18 accettate tranne l'anteprima di DES-14, rimandata (D4). Dettagli in `reviews/f1-architect.md` e `reviews/f1-designer.md` → "Risposte F1"; le domande ARC-2, ARC-12 e QD-A…QD-F sono confluite in D4, D7-D11.

## Decisions
Confermate dallo sviluppatore il 2026-12-19 ("Si confermo tutte").
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Gli invitati vedono il prezzo indicativo dei Regali? | **confermata:** sì ("circa € 120"), aiuta a scegliere secondo il budget; "mai gli importi" della roadmap = mai obiettivi, raccolto e importi dei ricevuti. | 2026-12-19 |
| D2 | Quote | **confermata:** "Partecipo alla quota" senza importo, più gruppi sulla stessa Quota, nessun numero o nome visibile agli invitati; l'importo lo concordano con gli sposi (testo di AC4). | 2026-12-19 |
| D3 | Promesso della coppia e prenotazione | **confermata:** due cose distinte; il Promesso a mano rende la voce "Già preso"; promesso, prenotato e ricevuto indistinguibili per gli invitati. | 2026-12-19 |
| D4 | Quando la lista è visibile | **confermata:** interruttore della coppia, acceso all'inizio (2026-12-20, prima spento), con conferma all'accensione; visibile anche dopo la scadenza delle risposte e a chi ha risposto No, finché il link funziona. Anteprima "Come la vede un invitato" in un seguito. | 2026-12-19 |
| D5 | Limite per destinatario | **confermata:** 5 Regali prenotati, Quote senza limite; "Hai scelto N regali su 5". | 2026-12-19 |
| D6 | Note delle voci | **confermata:** restano private (scritte come tali); nessun campo "per gli invitati" ora. | 2026-12-19 |
| D7 | Prenotazione tolta dalla coppia | **confermata:** nessun avviso al gruppo; conferma che lo ricorda ("diglielo tu") e poi Annulla. | 2026-12-19 |
| D8 | Conferma su "Lo regalo io" | **confermata:** nessuna; "Non lo regalo più" sempre visibile fa da annullo. | 2026-12-19 |
| D9 | Posizione e uso senza JavaScript | **confermata:** lista dopo il modulo delle risposte, link "Vai alla lista nozze" in alto; senza JavaScript una scelta ricarica la pagina e le risposte non ancora inviate si perdono, con una riga che avvisa. | 2026-12-19 |
| D10 | Limite di tentativi | **confermata:** contatore separato per la lista (20 azioni per link in 15 minuti, come le risposte); il blocco tocca solo la lista. | 2026-12-19 |
| D11 | Aspetto della lista per l'invitato | **confermata:** ordine fisso durante la visita, "Già presi" ripiegati in fondo, esiti scritti nella sezione e non a comparsa. | 2026-12-19 |

## Open questions
- Nessuna: Q1-Q11 confermate il 2026-12-19 (D1-D11).
