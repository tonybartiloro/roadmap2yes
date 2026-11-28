# FEAT-2026-005 — RSVP: strumenti della coppia: UX/UI design

<!-- F2 final. Owner: designer. Rimanda a brief.md (AC, D1-D14) e plan.md (S1-S7). Obiezioni F1: reviews/f1-designer.md (DES-64..84); al piano: reviews/f2-designer.md (DES-85..). -->

Etichette: **[PR1]** = AC1-AC3, AC8, AC12, AC13 (solo client); **[PR2]** = AC4-AC7, AC9-AC11, AC14, AC15. Registro: "tu". Tutti i testi sono in italiano. Stati sempre in testo + icona (Check, X, Clock di lucide, come `PRESENCE_VIEW` in `GuestSheet.tsx`), mai solo colore.

## 1. Schermata Invitati, tab Persone (dall'alto)
Riepilogo R-03 (con la riga "oltre la capienza" e la disclosure "Per lato", che fanno parte di `Summary.tsx`) · **scheda Presenze** [PR1; riga scadenza PR2] · avviso data [PR2] · **"Riepilogo alimentare"** (chiusa) [PR1] · riga permesso (solo lettura) · Cerca / Filtri / Altro · chip · lista. Al massimo un blocco di avviso oltre la riga "capienza".

### 1.1 Scheda Presenze (`PresenceCard.tsx`)
Compare con almeno una persona viva e dati RSVP letti. Layout `Summary.tsx` (sezione `aria-label="Presenze"`, titolo `h2` "Presenze").
```
320 px (3 colonne, 264 px utili)
+------------------------------------------+
| Presenze                                 |
| [v Sì    ] [x No    ] [o In     ]        |
| [   30   ] [    5   ] [ attesa  ]        |
|                         [   12   ]       |
| 24 adulti · 4 bambini · 2 neonati · 28 posti |
| Risposte aperte fino al 12 giu         > |   (PR2)
+------------------------------------------+
```
- Ogni toggle: `button aria-pressed`, `min-h-14`, **parola (con icona) sopra, numero sotto** (ordine di lettura = "Sì 30"); la parola può andare a capo ("In attesa" su due righe a 320 px), mai sotto 16 px. Nome accessibile: "Sì 30, mostra solo loro" (comincia col testo visibile, WCAG 2.5.3); il nome non cambia con `aria-pressed`. Attivo = sfondo pieno + bordo, non solo colore.
- **0 = testo**, non pulsante: "No 0" in `<div>` con la stessa icona, attenuato ma con contrasto AA.
- Scelta singola: tocco su un altro sostituisce, tocco sull'attivo toglie. Effetto: chip "Presenza: Sì" e "12 di 42 persone" (live region del `Summary`, già `aria-live="polite"`). I numeri valgono sempre per l'intera lista (D3): sotto la scheda, con altri filtri attivi, non cambiano.
- Riga dettaglio sotto i toggle (non ripetuta): "24 adulti · 4 bambini · 2 neonati · 28 posti"; segmenti `whitespace-nowrap`, la riga va a capo tra i segmenti. Singolari: "1 adulto", "1 bambino", "1 neonato", "1 posto". Con Sì = 0 al posto della riga: "Ancora nessun sì".
- Nessun link esistente: riga "Non hai ancora mandato nessun link" + pulsante "Invia i link" (outline, 44 px; apre la coda al passo 1). In sola lettura la riga resta, senza pulsante.
- Riga scadenza **[PR2]**: pulsante-riga (min-h-11, chevron) per chi scrive, testo semplice in sola lettura. Testi: "Risposte aperte fino al 12 giu" · "Le risposte si chiudono stasera alle 23:59" · "Risposte chiuse il 12 giu" · senza scadenza: "Nessuna scadenza delle risposte · Imposta" (scrittore) / riga assente (sola lettura). Su schema vecchio (`writesReady` falso) la riga è assente.
- Dati RSVP non letti: la scheda non compare (come oggi per gli stati dei link) e la voce "Esporta CSV" non promette presenze (vedi 1.5, DES-97).

### 1.2 Filtri (`FiltersSheet.tsx`) [PR1]
Dopo Lato, Tipo, Gruppo, Tavolo, titolo sezione "Risposte":
- **Presenza**: chip radio Tutti / Sì / No / In attesa (stesso stato della scheda).
- **Con preferenze alimentari**: una checkbox 44 px, suggerimento "Solo persone che vengono." (con Presenza = No o In attesa l'elenco è vuoto: il messaggio di lista vuota esistente basta).
- **Link**: chip radio Tutti / Nessun link / Da condividere / Condiviso / Da rimandare / Scaduto (vanno a capo).
Chip rimovibili sotto la ricerca: "Presenza: Sì", "Con preferenze alimentari", "Link: Da condividere"; nome del pulsante "Rimuovi filtro Presenza: Sì". Contano nel numero di `Filtri`. Pulsante "Mostra N" sempre in fondo e visibile. Sezione assente senza dati RSVP. Tutto con tastiera e Tab in ordine di lettura.

### 1.3 Riepilogo alimentare (`DietSummary.tsx`) [PR1]
Disclosure chiusa di default sotto la scheda Presenze (stesso stile di "Per lato", `min-h-11`, `aria-expanded`). Dentro, dall'alto:
1. "9 persone su 30 con preferenze" (conta Sì, neonati compresi, D12).
2. Una riga per voce, ognuna disclosure annidata chiusa: "Vegetariano · 5", "Vegano · 1", "Senza glutine · 2", "Senza lattosio · 2": apre un `<ul>` di nomi (testo semplice, nessun troncamento, BR11). Una persona compare in ogni sua voce. Voce a 0: "Vegano · 0" come testo.
3. "Allergie o altro · 3": elenco "Nome: testo" (a capo, fino a 200 caratteri).
4. Nota: "Conta anche i neonati. Le note degli invitati sono a parte."
5. Pulsante "Mostra nell'elenco" (outline 44 px): imposta "Con preferenze alimentari" e lascia il riepilogo aperto; la live region dice "N di M persone".
Stati: nessun Sì → "Ancora nessun sì"; Sì senza preferenze → "Nessuna preferenza indicata" (senza pulsante). Visibile a sola lettura. Dato sanitario: chiuso all'apertura, mai ricordato tra le sessioni.

### 1.4 Altro (menu) [PR1 voce Invia, PR2 Scadenza]
Ordine: Seleziona · Eliminati di recente · Importa · Esporta CSV · Crea link per tutti · **Invia i link** · **Scadenza delle risposte** [PR2] · voci esistenti. "Invia i link" e "Crea link per tutti" adiacenti; entrambe nascoste senza `guests/write`; "Scadenza delle risposte" nascosta in sola lettura (la riga della scheda basta). "Invia i link" disattivata a link scaduti con `description` "I link sono scaduti: sposta la data per riattivarli." (come "Crea link per tutti").

### 1.5 CSV [PR1]
Voce "Esporta CSV" con `description`: "Include presenze e preferenze alimentari: custodiscilo con cura." Se i dati RSVP non sono stati letti il file ha 8 colonne (P10) e la descrizione diventa "Presenze non disponibili ora: il file avrà solo l'anagrafica." (PO-2, nessuna promessa falsa). In Opzioni il suggerimento resta "Include presenze e preferenze alimentari: custodiscilo con cura.": lì, se le risposte non si leggono, l'esportazione intera fallisce (REV-6). Anteprima di importazione con le due colonne: riga `role="note"` "Le colonne «presenza» e «preferenze alimentari» vengono ignorate: le risposte si cambiano dall'app." Senza intestazione e con 10 colonne: stessa frase.

## 2. Coda "Invia i link" (`QueueSheet.tsx`) [PR1; avvisi di scadenza PR2]
Sheet (`PanelContent`: sul telefono dal basso, da md laterale come `LinkSheet`). Titolo "Invia i link". Aperta da Altro e dalla scheda; alla chiusura il focus torna all'apritore (`useFocusReturn`, PR #7: `["Invia i link", "Altro"]`). L'ordine e M sono fissati all'apertura **dopo il passo 1**; lo stato di ognuno viene dal server (`router.refresh()`, BR10).
```
Passo 2 (320 px)
+------------------------------------------+
| Invia i link                          [x]|
| Appena segnato: Famiglia Rossi · [Annulla]|   role=status, senza timer (D12)
| Ne restano 13 su 20                      |   role=status
| ## Famiglia Bianchi          (focus)     |
| Anna, Marco e altre 2 persone            |
| (Link nuovo: il vecchio non funziona più)|   solo "Da rimandare"
| Messaggio: "Ciao Anna, ..." (3 righe)    |
| > Modifica il messaggio                  |
| [ WhatsApp ]                             |
| [ Condividi ]  (solo se navigator.share) |
| [ Copia link ]                           |
| [ Salta ]                                |
+------------------------------------------+
```
**Passo 1 (solo se mancano link funzionanti, D11)**: "12 destinatari non hanno un link che funziona." (+ "2 ne avevano uno che non funziona più." se ci sono "Da rimandare"), testo e avviso data di `CreateAllDialog` (una sola copia dei testi). Pulsanti: "Crea i link mancanti (12)" e "Continua con quelli pronti (8)" (solo se ce ne sono; altrimenti "Non ora" chiude). Dopo la creazione si passa da soli al passo 2; il focus va al titolo del primo destinatario. Occupato: "Un attimo…"; errore: `role="alert"` + "Riprova".
**Passo 2**: un destinatario "Da condividere" alla volta (gruppo = un destinatario, "Ne restano N su M" conta destinatari). Il tocco su WhatsApp, Condividi riuscito o Copia link riuscito registra "Condiviso il", **avanza** e mette il focus sul titolo del successivo; la striscia "Appena segnato: {nome} · Annulla" resta fino al segno successivo o alla chiusura. "Annulla" (44 px) toglie il segno e **riporta al destinatario annullato** (focus sul suo titolo, N sale di 1). "Modifica il messaggio" (disclosure con textarea, etichetta "Messaggio") vale solo per quel destinatario e si azzera al passo successivo. "Salta" non cambia lo stato, avanza, annuncia "Ne restano N su M" invariato. "Condividi" assente senza `navigator.share`. URL del corrente e del successivo precaricati: nessun `await` tra tocco e `share`/appunti.
**Passo 3**: "Hai mandato tutti i link" + "Chiudi"; con saltati "Ne restano 3 che hai saltato" + "Ricomincia dai saltati" + "Chiudi"; con destinatari scartati (link non funzionante o già condiviso) la riga "1 non si è potuto mandare: il suo link non funziona più o era già condiviso." / "N non si sono potuti mandare: il loro link non funziona più o era già condiviso." sotto il titolo, che senza saltati diventa "Fatto". Riaprendo la coda riparte da chi è ancora "Da condividere".
**Vuota**: "Non c'è nulla da mandare" + "Tutti hanno già ricevuto il loro link." **Link scaduti**: tutto disattivato, "I link sono scaduti: sposta la data per riattivarli."
**Errori**: URL non preparato → "Non riesco a preparare il link di {nome}." `role="alert"` + "Riprova" e "Salta"; segno fallito → resta sul destinatario, "Non sono riuscito a segnare il link come condiviso. Riprova." (non avanza); `link_not_working` → salta con `role="status"`: "Il link di {nome} non funziona più: l'ho saltato."; già "Condiviso" sul server quando arriva il suo turno → "{nome} ha già il link segnato come condiviso: l'ho saltato." (BR10); segno tolto con errore → messaggio nel foglio. Singolari: "Ne resta 1 su M", "Ne resta 1 che hai saltato" (REV-26). Caricamento: scheletro "Carico il link" come in `LinkSheet`.
**[PR2] D9**: a risposte chiuse, nota `role="note"` in alto: "Le risposte sono chiuse: chi apre il link vede solo le risposte." La coda resta usabile. Il messaggio WhatsApp, finché la scadenza non è passata, dice "Rispondi da qui entro il {data}, ci vuole un minuto: {link}" (una sola frase con "Rispondi", DES-113; articolo con `withArticle`, DES-110).
Tastiera: Esc chiude; Tab: Annulla (striscia) → titolo non tabbabile → Modifica → WhatsApp → Condividi → Copia → Salta. Contatore e striscia sono due `role="status"` separate, brevi.

## 3. Foglio dell'invitato: risposta a mano [PR2]
Sezione `fieldset` "Presenza" in fondo al form (dopo Altri dati), solo in modifica, per chi ha `guests/write` e `writesReady`; per i nuovi invitati assente (D13); in sola lettura resta `PresenceSection` di oggi (con "da voi / dall'invitato" secondo `source`).
```
Presenza
[ In attesa ] [  Sì  ] [  No  ]        radio a pulsante, grid-cols-3, min-h-11
Preferenze alimentari                  solo con Sì
[x] Vegetariano  [ ] Vegano  [ ] Senza glutine  [ ] Senza lattosio
Allergie o altro  [textarea]  12 / 200
Ultima risposta: 12 giu, da voi        o "dall'invitato"; assente se In attesa
Invito: link personale, condiviso      (esistente)
```
- Stato iniziale = risposta salvata. Cambiare In attesa/Sì/No e preferenze non scrive nulla finché non si preme "Salva".
- **Un solo Salva** (DES-65): scrive prima l'anagrafica (se cambiata), poi la risposta **solo se presenza o preferenze sono cambiate**. Correggere un cognome non tocca origine né data.
- Scelta No o In attesa con preferenze salvate: sotto il controllo, `role="status"` "Le preferenze di {nome} verranno cancellate." Se il partner deseleziona lui le preferenze, nessun avviso.
- Dopo il salvataggio: chiude e toast "Modifiche salvate." Se sono state cancellate preferenze: "Modifiche salvate. Le preferenze di {nome} sono state cancellate." + **Annulla** (≥ 10 s, 44 px) che ripristina risposta, preferenze, origine e data (D7) e dice "Risposta di {nome} ripristinata."
- **Salvataggio parziale**: il foglio resta aperto, `role="alert"` sopra i pulsanti: "I dati di {nome} sono salvati, la presenza no. Riprova a salvare." (il secondo tentativo riscrive solo la risposta). Errore sulla sola risposta: "Non sono riuscito a salvare la presenza. Riprova."; non c'è altro da dire.
- **Conflitto** (`ConflictDialog` esistente, `ResponseConflict.tsx`): intestazione "L'invitato" o "Il tuo partner" secondo `source` della risposta corrente (se la riga è sparita, "Il tuo partner"); righe "Presenza" (valore salvato / il tuo) e "Preferenze" (voci + testo; "Nessuna" se vuote); confronto sull'intera risposta; azioni del dialogo di oggi ("Salva comunque" riscrive col gettone corrente). Mai due dialoghi insieme: se l'anagrafica va in conflitto, quel dialogo si risolve per primo e poi la risposta viene scritta.
- Persona eliminata nel frattempo: errore `guest_deleted` → "Questa persona è stata eliminata: ripristinala prima di cambiare la presenza."
- Focus: errore o avviso parziale → sul messaggio; conflitto → sul titolo del dialogo, al ritorno sul "Salva".

### 3.1 Condivisione dei campi con il modulo pubblico (P5, DES-70)
Il foglio e `RsvpPersonCard` condividono **solo** costanti (`DIET_OPTIONS`, `NOTE_MAX`) e testi (etichette "Vegetariano…", "Allergie o altro", contatore "n / 200"); il markup resta separato. Condizioni: ordine delle voci, etichette e limite identici (un test li confronta); i controlli della coppia sono 44 px come quelli pubblici da 48.

## 4. "Segna presenza" (selezione) [PR2]
Barra della selezione: **[Segna presenza] [Assegna…] [Elimina] [Fine]**, stessa altezza di oggi (DES-72); nascosta senza `guests/write`. "Assegna…" apre l'`ActionMenu` con "Assegna a gruppo" e (se ci sono tavoli) "Assegna a tavolo": nomi invariati; i fogli esistenti non cambiano.
`MarkPresenceDialog.tsx` (AlertDialog come `ConfirmDialog`): titolo "Segna presenza di 7 persone"; radio **Sì / No / In attesa**, nessun predefinito; sotto, `aria-live="polite"` con le conseguenze del valore scelto (righe a zero omesse):
- iniziale: "Scegli cosa segnare."
- Sì: "Segno Sì per 4 persone." · "3 avevano già risposto, 2 dall'invitato." · "3 hanno già detto Sì: restano come sono."
- No: "Segno No per 5 persone." · "3 avevano già risposto, 2 dall'invitato. 2 preferenze verranno cancellate." · "2 hanno già detto No: restano come sono."
- In attesa: "Tolgo la risposta a 5 persone." · stesse righe · "2 sono già in attesa: restano come sono."
Pulsante primario "Segna Sì" / "Segna No" / "Segna in attesa" (disattivo finché non scegli, e se nessuna cambia: "Nessuna persona da cambiare."), annulla "Annulla". Calcolo sull'istantanea e dichiarato "in base a quello che vedi": l'esito vero è nel toast.
Durante il salvataggio (più lotti): pulsanti disattivi, `role="status"` "Segno… 2000 di 5000", il dialogo non si chiude con Esc o fuori. Alla fine il dialogo si chiude, il focus va su "Altro" (la barra sparisce, come le altre azioni).
**Toast** (≥ 10 s, azione 44 px): "7 persone segnate Sì." (+ " 3 erano già Sì, non toccate." se ce ne sono). Errore a metà: `toast.error` come R-03 "Ricarica la pagina e controlla" con quante sono state segnate. **Annulla**: "Ripristinate 6 persone." + " 1 è cambiata nel frattempo e non è stata toccata." durante il ripristino a blocchi il pulsante diventa "Ripristino…" (disattivo).

## 5. Scadenza delle risposte (`DeadlineSheet.tsx`) [PR2]
Aperta da Altro o dalla riga della scheda. Titolo "Scadenza delle risposte".
```
Scadenza delle risposte
Rispondono entro il   [ 12/06/2027 ]     input date nativo, min = oggi
Valgono fino alle 23:59 di quel giorno.
(Le risposte si chiudono stasera alle 23:59.)    se oggi, role=status
(È dopo la data del matrimonio: 5 giu.)          avviso non bloccante
I messaggi che hai già mandato restano come sono: chi apre il link vede sempre la scadenza aggiornata.
[ Salva ] [ Togli la scadenza ] [ Annulla ]
```
- Avvisi (`role="status"`, uno solo, vale il primo): "È dopo la data del matrimonio ({data})." · "I link scadono il {data}: vale quella data."
- Oggi: nessuna conferma extra, solo la riga "Le risposte si chiudono stasera alle 23:59." (DES-76 in parte, brief). Data passata: errore sul campo "Questa data è già passata. Scegline una da oggi in poi." (stesso testo per `deadline_past` del server, a mezzanotte).
- `deadline_invalid` (data oltre 3 anni o non valida): sul campo "Scegli una data entro i prossimi 3 anni." (REV-50 seguito, SEC-12)
- `deadline_changed`: "Il tuo partner ha appena cambiato la scadenza: ora è il {data}. Controlla e salva di nuovo." con il campo aggiornato. "Togli la scadenza" solo se esiste; riuscito: toast "Scadenza tolta."; salvato: "Scadenza salvata." Errore generico: `role="alert"` "Non sono riuscito a salvare la scadenza. Riprova."; il foglio resta aperto. "Un attimo…" durante il salvataggio. Focus: all'apertura sul campo data; alla chiusura sull'apritore. Sola lettura: nessun foglio, solo la riga.

## 6. Avviso data (`DateNotice.tsx`) [PR2]
Blocco in evidenza (bordo + icona Info, **non** `role="alert"`) sotto la scheda: "1 persona ha risposto prima che la data fosse scelta: forse non la conosceva, rimanda il link se serve." / "{N} persone hanno risposto prima che la data fosse scelta: forse non la conoscevano, rimanda il link se serve." Pulsante "Ho capito" (44 px; assente in sola lettura). Dopo il tocco: l'avviso sparisce, il focus va al titolo "Presenze" (`tabIndex=-1`), un `role="status"` dice "Avviso nascosto". Se il salvataggio fallisce: l'avviso resta e `toast.error("Non sono riuscito a nascondere l'avviso. Riprova.")`. Sparisce da solo a zero.

## 7. Pagina pubblica [PR2]
Tutto renderizzato dal server, testo 18 px, funziona senza JavaScript.
- **Aperta con scadenza**: sotto data e luogo, `<p class="font-medium">`: "Rispondi entro il 12 giugno." (nessuna ora). Il modulo non cambia.
- **Chiusa** (scadenza passata): niente `<details>`, niente modulo, niente "Modifica". In ordine: banner `role="note"` (bordo, icona Lock) "Le risposte si sono chiuse il 12 giugno. Per cambiare qualcosa scrivi a chi ti ha invitato." · `RsvpSummary` in sola lettura con "Nessuna risposta" per chi manca (non "In attesa") · il piè di pagina di oggi.
- **Invio rifiutato**: stessa vista, ma il banner è il **primo elemento** del contenuto, `role="alert"`, `tabIndex=-1`, con `TriangleAlert` e bordo doppio: "Le risposte si sono chiuse il 12 giugno. Quello che hai appena scelto non è stato salvato. Per cambiare qualcosa scrivi a chi ti ha invitato." Con JS il focus va sul banner; senza JS è il primo contenuto della pagina. Mostra le risposte salvate.
- Scadenza spostata o tolta: la pagina si riapre al caricamento successivo (il modulo aperto in un'altra scheda si invia normalmente). Dopo la scadenza dei link vale la pagina neutra di R-04.

## 8. Stati
| Componente | Caricamento | Vuoto | Errore | Successo | Permesso negato |
|---|---|---|---|---|---|
| Scheda Presenze [PR1] | nessuno (dati del server) | "Ancora nessun sì"; "Non hai ancora mandato nessun link" | scheda assente se i dati RSVP non si leggono | numeri + chip + "N di M" | visibile, senza "Invia i link" né scadenza modificabile |
| Filtri Risposte [PR1] | — | lista vuota esistente | — | chip rimovibili | visibili |
| Riepilogo alimentare [PR1] | — | "Ancora nessun sì" / "Nessuna preferenza indicata" | — | conteggi e nomi | visibile |
| CSV / import [PR1] | — | — | descrizione senza promesse se mancano i dati RSVP | file + anteprima "ignorate" | uguale |
| Coda [PR1/PR2] | scheletro "Carico il link"; "Un attimo…" al passo 1 | "Non c'è nulla da mandare" | "Riprova"/"Salta"; segno fallito non avanza; link non funzionante saltato | contatore, striscia Annulla, "Hai mandato tutti i link" | voce nascosta; link scaduti: disattivata |
| Foglio, risposta [PR2] | "Un attimo…" | In attesa | messaggio nel foglio; parziale dice cosa è salvato; conflitto | "Modifiche salvate." (+ Annulla) | sezione di sola lettura |
| Segna presenza [PR2] | "Segno… N di M" | nessuna persona da cambiare | toast.error con quante segnate | toast con Annulla | pulsante nascosto |
| Scadenza [PR2] | "Un attimo…" | "Nessuna scadenza delle risposte" | errore sul campo / `role="alert"` / `deadline_changed` | riga aggiornata per entrambi, toast | solo la riga |
| Avviso data [PR2] | — | assente a zero | toast.error | sparisce | testo senza "Ho capito" |
| Pagina pubblica [PR2] | server | "Nessuna risposta" | pagina neutra (link scaduto/revocato) | sola lettura + banner / alert | — |

## 9. Accessibilità
Focus: dialoghi e fogli riportano il focus all'apritore (PR #7, `useFocusReturn`); la coda mette il focus sul titolo del destinatario a ogni passo e dopo "Annulla"; avviso data → titolo "Presenze". Annunci: `Summary` live region per "N di M"; contatore della coda e striscia "Appena segnato" `role="status"` separate; conseguenze di "Segna presenza" `aria-live="polite"`; "Le preferenze … verranno cancellate" `role="status"`; solo gli errori e il banner dell'invio rifiutato sono `role="alert"`. Nomi: i toggle cominciano col testo visibile; ogni chip "Rimuovi filtro …". Bersagli ≥ 44 px (toast, striscia, toggle min-h-14); testo ≥ 16 px (pubblico 18). Tastiera: tutto raggiungibile; Esc chiude fogli e dialoghi (non durante un salvataggio). Contrasto di stato e di icone verificato nei 12 temi, chiaro e scuro. `prefers-reduced-motion`: nessuna animazione oltre allo scheletro già in uso.

## 10. Comportamento responsive
320 px: scheda a 3 colonne con parola a capo, riga dettaglio a capo tra i segmenti, barra della selezione con 4 pulsanti su al più due righe (stessa altezza di oggi), coda e fogli dal basso, niente scroll orizzontale. md+: scheda a tutta colonna, barra come pannello fluttuante (28 rem, 4 pulsanti), coda e scadenza come foglio laterale di `LinkSheet`.

## 11. Controlli visivi di accettazione (F3, nel browser)
**PR1**
- [ ] 320 px: scheda Presenze nei 3 toggle senza scroll orizzontale; "In attesa" a capo leggibile; la lista raggiungibile senza uno scroll lungo (scheda + 2 disclosure).
- [ ] Toggle: filtro, chip "Presenza: Sì" e "12 di 42" coerenti; tocco sull'attivo toglie; "No 0" è testo; numeri uguali con altri filtri; nomi accessibili ("Sì 30, mostra solo loro").
- [ ] Scheda senza link: "Non hai ancora mandato nessun link" + "Invia i link"; in sola lettura senza pulsante.
- [ ] Filtri: sezione "Risposte" a 320 px, "Mostra N" visibile, chip rimovibili, combinazione con Gruppo.
- [ ] Riepilogo alimentare: chiuso, voci annidate, "Mostra nell'elenco", stati vuoti, nota.
- [ ] CSV: descrizione nel menu; anteprima di importazione con l'avviso "ignorate".
- [ ] Coda su telefono: passo 1, passo 2 con WhatsApp/Condividi/Copia/Salta, striscia Annulla che resta, secondo giro dei saltati, fine, vuota, link scaduti, errori; focus sul titolo a ogni passo.
**PR2**
- [ ] Foglio: Presenza/preferenze, avviso di cancellazione, Salva di un altro campo non cambia origine/data, parziale, conflitto con "L'invitato" / "Il tuo partner".
- [ ] "Segna presenza": barra con 4 pulsanti a 320 px, dialogo con numeri e `aria-live`, progresso, toast con Annulla, ripristino.
- [ ] Scadenza: oggi → "stasera alle 23:59", passata rifiutata, avvisi, riga della scheda per i due partner.
- [ ] Avviso data con "Ho capito" visto dall'altro partner; sola lettura senza pulsante.
- [ ] Pagina pubblica 18 px, aperta/chiusa/invio rifiutato con e senza JavaScript (banner primo elemento).
- [ ] Tutto: 12 temi chiaro/scuro, axe pulito, sola lettura senza azioni di scrittura.
