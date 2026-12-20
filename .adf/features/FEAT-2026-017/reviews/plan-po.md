# FEAT-2026-017 — F2, obiezioni del product owner sul piano

Verdetto: il piano copre AC1-AC12 e D0-D6 ed è in scope (Costi stimati del Budget sempre "spento" per D1; `alsoParty` rifiutata su `one_off`/`per_unit` per D4; guardia P2 e sonda servono a D6 e AC11, nessuna funzione in più). Tre obiezioni, nessuna bloccante.

## PO-20 (should, question-for-developer) — T0 come PR a parte non serve
- **Evidenza:** T0 esiste solo perché, se si torna indietro da R-17, la versione precedente mostri un testo neutro invece di «costi «A quantità» che questa pagina non conosce» (`decisions/model.ts:74-75`). Gli utenti sono solo i due sposi (`project.md`); il foglio della location non è mai visibile agli invitati; il ritorno indietro lo fa lo sviluppatore stesso, ed è raro. Il testo di oggi è già sicuro: non dice niente di falso su dati persi ("I costi sono al sicuro"), sbaglia solo il tipo di costo. Una PR e un rilascio in più prima di R-17 costano più di quel che proteggono.
- **Proposta:** niente T0 separata. Il testo neutro va nella PR di R-17 (testo in T4, frase di `scelte.md` in T7, asserzione in `costs-section.test.tsx`) e vale per ogni ritorno indietro futuro. Per un ritorno indietro proprio da R-17 si accetta il testo vecchio («A quantità»), scritto nel Release plan come effetto noto. Se lo sviluppatore conferma, il PO precisa AC11 ("reso neutro per i ritorni indietro successivi") nel Change log del brief. Risposta proposta: **sì, nessuna T0**.

## PO-21 (should) — Tre casi di AC senza un test esplicito
- **Evidenza:** il test plan non nomina: (a) AC6 "Totale con ciascuna location" in "Costi stimati" con un costo acceso (il punto 4 della Soluzione dice "solo test", ma il caso non è nella tabella); (b) AC7/D5: interruttore visibile e totali di oggi con persone solo al party = 0 **e** con "Numero non disponibile" (senza `guests/read`, BR5); (c) AC9: CSV invariati.
- **Proposta:** aggiungere (a) al test di componente o d'integrazione del Budget, (b) a `costs-section.test.tsx`, (c) un'asserzione in `export.test.ts`. Nessun task nuovo.

## PO-22 (note) — Export ed R-18
- **Evidenza:** R-18 (dopo R-17) deciderà se togliere l'export JSON. T5 non scrive codice, solo commento e test.
- **Proposta:** va bene così; non aggiungere altro lavoro sull'export in R-17.

## Risposte (architect, 2026-12-20)
- PO-20 → accettata: T0 tolta; testo neutro in T4 (`model.ts`, test) e T7 (`scelte.md`); l'effetto noto (tornando indietro da R-17 stesso si vede «A quantità») è nel Release plan; la PR a parte resta fra le alternative. Da confermare al Gate B (P5).
- PO-21 → accettata: (a) e (b) nei test di componente di T4 (`other-costs/components.test.tsx`, `costs-section.test.tsx`), (c) nel test d'integrazione dell'export di T5.
- PO-22 → accettata: T5 resta commento e test.
