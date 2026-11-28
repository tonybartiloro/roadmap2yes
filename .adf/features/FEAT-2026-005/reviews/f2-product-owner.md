# FEAT-2026-005 — F2 challenge del product-owner

Verdetto: **il piano copre AC1-AC15, BR1-BR11 e D1-D14**; nessuna voce dell'Out (revoca di tutti i link, "Copia per il catering", filtro 7 giorni, scadenza per gruppo, chiusura immediata, presenza alla creazione) è pianificata. La divisione in PR rispetta D8: PR1 = AC1-AC3, AC8, AC12, AC13 senza migrazione (T1-T8); PR2 = AC4-AC7, AC9-AC11, AC14, AC15 (T9-T19). Nessuna obiezione bloccante. Scelte dell'architetto: (1), (4) e (6) accettate; (3) e (5) accettate a condizione (PO-1, PO-2).

| ID | Gravità | Tema |
|---|---|---|
| PO-1 | should | (3) Annulla a blocchi: un blocco fallito non deve lasciare un ripristino a metà senza dirlo |
| PO-2 | should | (5) CSV senza colonne RSVP: la voce di menu non deve promettere quello che il file non contiene |
| PO-3 | note | (1) Rollback con scadenza attiva: togliere la scadenza riapre le risposte, la scelta spetta allo sviluppatore |
| PO-4 | note | Casi di test mancanti su AC4, BR3, BR6 e sulla NFR dei 12 temi |
| PO-5 | note | `design.md` non è allineato al brief approvato (il piano invece lo è) |
| PO-6 | note | (1), (4), (6): accettate |

## PO-1 — Annulla di "Segna presenza" a blocchi dal client (should)
- **Evidenza.** P7 e T14: con oltre 1000 persone l'Annulla diventa più chiamate a `restoreResponsesAction`, una per blocco. AC7 chiede che l'Annulla ripristini "esattamente lo stato precedente" e che un lotto fallito si segnali come in R-03. Il piano prevede rollback e `partial` per la scrittura (`markPresence`), ma per l'Annulla prevede solo il caso `left` (BR7). Manca il caso di un blocco che fallisce o di una pagina chiusa a metà: la coppia crederebbe di aver annullato tutto, e per il catering conta proprio questo numero.
- **Posizione.** La divisione in blocchi va bene: non cambia il risultato, perché BR7 vale già persona per persona.
- **Proposta.** (a) Se un blocco fallisce, ci si ferma e si dice "Annulla non completato: {R} ripristinate, {N} no. Ricarica la pagina e controlla" (stessa forma di `partial` in R-03), poi `router.refresh()`. (b) Mentre il ripristino è in corso, l'avviso resta visibile con "Un attimo…" e non si può premere di nuovo. (c) Un caso di integrazione o di componente con il secondo blocco che fallisce.
- **Risposta (architect): accettata.** (a) Al primo blocco fallito ci si ferma, con il testo proposto, poi `router.refresh()` (Solution `actions.ts`). (b) "Ripristino…" disattivo e avviso visibile (`use-presence-actions`, DES-90). (c) Test di componente e integrazione con il secondo blocco che fallisce (Test plan).

## PO-2 — Colonne RSVP del CSV solo con i dati letti (should)
- **Evidenza.** P10 e T2: se la lettura RSVP fallisce, il file esce con 8 colonne. AC12 vuole la voce di menu "Include presenze e preferenze alimentari: custodiscilo con cura.". La coppia potrebbe mandare al catering un file senza presenze, credendo che ci siano.
- **Posizione.** La scelta è giusta (meglio nessuna colonna di "in attesa" per tutti), purché si veda.
- **Proposta.** La frase di AC12 compare solo quando le colonne ci sono. Senza dati RSVP la voce dice "Presenze non disponibili ora: il file avrà solo l'anagrafica". Test in T2 e T5 (`ExportButton` con e senza `rsvp`), e lo stesso in Opzioni.
- **Risposta (architect): accettata.** Senza `rsvp` la descrizione è quella di oggi + "Presenze non disponibili ora: il file avrà solo l'anagrafica." (da allineare in design §1.5). In Opzioni l'export fallisce per intero se RSVP non si legge, quindi il suggerimento di "Invitati (CSV)" riporta sempre la frase di AC12 (`ExportPanel.tsx` aggiunto a T2). Test in T2.

## PO-3 — Rollback del codice con scadenza attiva (note)
- **Evidenza.** Release plan, PR2, Rollback: "si toglie la scadenza prima del rollback, se c'è tempo". Togliere la scadenza riapre le risposte agli invitati (BR6): cambia il risultato per la coppia. Tenerla vuol dire che il codice vecchio mostra il modulo e, dopo l'invio, la pagina neutra "link non funzionante".
- **Proposta.** In T19 la checklist non decide da sola: il release-manager presenta allo sviluppatore le due opzioni (riaprire le risposte, oppure tenere la scadenza con una pagina neutra all'invio finché il codice non torna) e scrive la scelta nel log del rilascio.
- **Risposta (architect): risolta dal coordinatore (P13).** Rollback solo per un guasto vero; lo stato dopo il rollback va scritto nel log e riferito subito allo sviluppatore; schema e dati restano. **Correzione di fatto:** il rollback del codice *non* riapre le risposte. Il DB continua ad applicare la scadenza in `rsvp_submit`, quindi il codice vecchio mostra il modulo e l'invio dà la vista neutra. La scadenza non si tocca in automatico: riaprire resta una scelta dello sviluppatore.

## PO-4 — Test da aggiungere (note)
- **AC4** "vale anche senza link e dopo le scadenze": pgTAP su `rsvp_set_response` con risposte chiuse e con link scaduti, e su una persona senza link. Oggi il piano lo dice solo nel contratto ("Nessun controllo di scadenza").
- **BR3**: pgTAP con risposta della coppia seguita da `rsvp_submit` → origine `guest` e data nuova. Poi `rsvp_page` della stessa persona senza l'origine (lo copre già l'insieme esatto delle chiavi, va solo nominato).
- **BR6** "il foglio lo dice": la frase "Cambiarla non cambia i messaggi già mandati" in `DeadlineSheet` (T14), con un test di componente.
- **NFR "axe nei 12 temi"**: il piano copre i componenti nuovi in 2 temi e rimanda a `themes.spec.ts`. QA confermi che `themes.spec.ts` apre Invitati con dati RSVP, così il contrasto degli stati della scheda Presenze viene verificato in tutti i 12 temi. Se non è così, va aggiunta la scheda alla matrice.
- **Risposta (architect): accettata.** AC4 (risposte chiuse, link scaduti, nessun link) e BR3 nella riga pgTAP di `rsvp_couple.test.sql`; BR6 nei test di `DeadlineSheet` (T14). `themes.spec.ts` visita già `/invitati` (`:138`) ma senza risposte: T6 le semina, così i 12 temi coprono la scheda.

## PO-5 — `design.md` in ritardo sul brief (note)
- **Evidenza.** `design.md` è ancora la bozza di F1. Per la scadenza di oggi chiede la conferma "le risposte si chiudono subito", mentre D2 e DES-76 (accettata in parte) dicono "stasera alle 23:59". "Segna presenza" offre solo Sì e No, mentre D4 aggiunge In attesa. Nella copia della conferma manca "2 hanno già detto Sì: restano come sono" (D10). P5 non condivide il markup con `RsvpForm`, al contrario della tabella Components.
- **Posizione.** Il piano segue il brief: va bene. P5 per me è accettabile, perché etichette e limiti restano identici per la coppia e per l'invitato. Il designer deve aggiornare `design.md` prima di F3, perché il developer legge anche quel file.
- **Risposta (architect):** superata. `design.md` è finale (In attesa in "Segna presenza", "stasera alle 23:59", D10, P5 in §3.1), e il piano ora rimanda alle sue sezioni.

## PO-6 — Scelte (1), (4), (6) (note)
- **(1) Codice compatibile nei due sensi (P6).** Accettata: nei minuti di finestra le scritture sono nascoste e la pagina pubblica resta com'è. Nessuna risposta si perde e nessuna scadenza esiste ancora. Il controllo post-deploy n. 1 rileva una migrazione non approvata.
- **(4) Nessun conflitto se la riga torna allo stato visto (P9).** Accettata: chi salva vede lo stato attuale, quindi nulla viene sovrascritto senza che lo sappia. AC5 resta coperto per "tolta e rimessa" grazie al gettone `updated_at`.
- **(6) "Assegna…" nella barra di selezione.** Accettata: è DES-72, accettata in F1. Le assegnazioni di R-03 non cambiano comportamento, solo percorso, e `invitati.md` lo documenta (Documentation plan).
- **Risposta (architect):** preso atto.
