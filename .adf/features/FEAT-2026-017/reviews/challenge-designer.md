# FEAT-2026-017 — Sfida del designer al brief (F1)

Esaminati: `CostsSection.tsx` (righe 197-230, 427-483), `cost-form.ts`, `sheet-form.ts` (KIND_HELP, COST_FIELD_LABELS), `domain/location-costs/text.ts` (`lineText`, `itemText`, `doubleCountText`), `docs/functional/budget.md`. Il brief regge: Q1-Q6 sono coerenti con R-10 D4. Obiezioni, per gravità.

## DES-1 (alta) "(party € 5)" in `itemText` è ambiguo e doppia la parentesi
Evidenza: AC7 propone "Confettata € 5 a persona (bambini € 3) (party € 5)". Nel dialogo di conflitto la stessa schermata mostra "Prezzo party, adulti/bambini" della location e il campo "Importo party": "(party € 5)" si legge come prezzo party. Due parentesi di fila e, con "(solo se lo vuoi)", tre: lo screen reader le legge come tre incisi.
Proposta: una sola parentesi: "Confettata € 5 a persona (bambini € 3, solo al party € 5)"; senza bambini "Confettata € 5 a persona (solo al party € 5)". Con "solo se lo vuoi" in coda come oggi. Etichetta del dialogo di conflitto: "Importo solo al party", non "Importo party".
Domanda: vedi DES-2.

## DES-2 (media) Etichetta "Importo party" vicina a "Importo bambini" e a "Prezzo party"
Evidenza: nei fogli ci sono già "Importo", "Importo bambini" e, nella location, i "Prezzo party a persona". "Importo party" si può leggere come "importo del party" (un costo del party) o "importo bambini al party"; la distinzione sta solo nell'aiuto.
Proposta (`question-for-developer` Q7): etichetta **"Importo solo al party"** (adulti e bambini). Alternativa se si vuole restare corti: "Importo party". L'etichetta lunga a 320 px va a capo senza problemi (il campo è a tutta larghezza sotto 768 px).

## DES-3 (media) Aiuto lungo ripetuto in ogni riga di costo
Evidenza: la location mostra più costi; l'aiuto di AC1 ha 3 frasi e verrebbe ripetuto per ogni costo "A persona", con la frase sul prezzo party. Il foglio ha già due avvisi (R-10 e R-14) e il testo "Conta solo chi viene a tutto." (riga 481).
Proposta: per riga solo il suggerimento breve sotto il campo, come "Vuoto: come gli adulti" di "Importo bambini": quando vuoto "Vuoto: chi viene solo al party non conta"; scritto, niente. La frase "Si aggiunge al prezzo party della location." una volta sola, nel testo di aiuto del gruppo "Prezzo party a persona" (`-party-help`), non per riga. Nel Budget (un solo foglio per costo) l'aiuto sta tutto sotto il campo, collegato con `aria-describedby`.

## DES-4 (media) Il campo vuoto sottostima in silenzio, a differenza del prezzo party
Evidenza: il prezzo party vuoto dà "Incompleta" e un hint; "Importo party" vuoto non conta nessuno (Q3) senza segnale, anche con 30 persone solo al party. Il partner che mette la confettata e lascia il campo vuoto crede di aver coperto il party.
Proposta: nessun avviso di foglio (Q4 resta), ma un suggerimento nel campo che dipende dai dati: con persone solo al party > 0 e P vuoto "Vuoto: i 30 solo al party non contano"; con 0 solo al party "Vuoto: nessuno viene solo al party, per ora"; P scritto con 0 solo al party "Nessuno viene solo al party: non cambia il totale". È un'informazione passiva nel `describedby`, non un avviso: AC9 resta rispettato nello spirito (righe e stati invariati). Da decidere in Q8.

## DES-5 (media) Bambini solo al party pagano P, non "Importo bambini"
Evidenza: con "Importo" € 5 e "Importo bambini" € 3, un bambino solo al party costa P (€ 5): la riga "12 bambini × € 5" dopo "12 bambini × € 3" nello stesso testo sembra un errore.
Proposta: Q2 resta (un solo campo) ma l'aiuto lo dice: "Per chi viene solo al party, adulti e bambini allo stesso importo. Neonati mai." e la riga raggruppa "30 solo al party × € 5" (come AC4), mai "bambini" per la parte party.

## DES-6 (media) Il prezzo party resta richiesto anche se tutto è nei costi
Evidenza: Q4 mantiene "Manca il prezzo party: senza, il totale è incompleto." (riga 209). Chi ha messo l'importo party su ogni costo non capisce perché resti "Incompleta".
Proposta: ampliare l'hint esistente solo quando almeno un costo "A persona" ha P: "Manca il prezzo party. Se è già tutto nei costi, scrivi 0." Senza P il testo non cambia. Nessuna logica nuova, solo testo.

## DES-7 (media) Riga di calcolo con 0 persone a tutto
Evidenza: AC6 chiede la cifra con 0 a tutto e solo al party > 0, ma `lineText` oggi dice "0 persone a tutto: " con parti vuote. Il testo non è definito nel brief.
Proposta: "Confettata · 0 persone a tutto + 30 solo al party: 30 solo al party × € 5 = € 150" (vedi `design.md`). La parte "a tutto" a 0 si dice sempre, per coerenza con "persone a tutto" di R-10.

## DES-8 (bassa) Cambio di tipo cancella P in silenzio
Evidenza: come per "Importo bambini" (`rowForKind`), tornando a "A persona" il valore è perso. Accettabile (stesso comportamento già documentato), ma `docs/functional/scelte.md` deve dirlo accanto all'importo bambini.

## DES-9 (bassa) Il "foglio" del Budget non mostra il numero di persone
Evidenza: l'aiuto per sé dice "i 30 solo al party" ma il foglio dei costi stimati non ha il numero in vista. Proposta: il suggerimento di DES-4 usa il numero già calcolato per il matrimonio; senza `guests/read` ("Numero non disponibile") torna a "Vuoto: chi viene solo al party non conta".

## Domande per lo sviluppatore (con proposta)
- **Q7 Etichetta.** Proposta: "Importo solo al party" (DES-2).
- **Q8 Suggerimento dipendente dal numero.** Proposta: sì, passivo, nel campo (DES-4); nessun nuovo avviso né banner.
- **Q9 Frase sul prezzo party.** Proposta: una volta sola nel gruppo "Prezzo party a persona", non in ogni costo (DES-3).

## Accessibilità e mobile (verifica in F3)
Il campo è un `MoneyInput` come gli altri: etichetta visibile, `inputMode` decimale, 44 px. Nome accessibile distinto per riga grazie al `li aria-label="Costo n: nome"`; nel Budget il nome del foglio. La riga di calcolo lunga va a capo (`break-words`), nessuno scorrimento a 320 px. Errore sotto il campo, mai solo colore.

## Risposte (product owner, 2026-12-20)
- DES-1 → accettata: AC7, una sola parentesi "(bambini € 3, solo al party € 5)"; nel conflitto "Importo solo al party".
- DES-2 → accettata: etichetta "Importo solo al party" in tutto il brief (D2, proposta).
- DES-3 → accettata: aiuto breve per riga (AC1); la frase sulla somma una volta sola nel gruppo "Prezzo party a persona" (AC5, D4).
- DES-4 → accettata: suggerimento passivo che segue il numero (AC1, D6), nessun nuovo avviso.
- DES-5 → accettata: aiuto "adulti e bambini allo stesso importo. Neonati mai."; la parte party resta un solo fattore (AC4).
- DES-6 → accettata: AC5, "Manca il prezzo party. Se è già tutto nei costi, scrivi 0." solo se almeno un costo ha l'importo.
- DES-7 → accettata: AC4, riga con 0 a tutto.
- DES-8 → accettata: AC1 e Scope (`scelte.md`).
- DES-9 → accettata: AC1, senza numero leggibile "Vuoto: chi viene solo al party non conta".
- Q7-Q9 → confluite in D2, D6, D4 del brief.
- Nota: nell'esempio di `design.md` "80 × € 5 + 12 × € 3 + 30 × € 5" il totale è € 586, non € 670 (AC4).

**Aggiornamento dopo la correzione dello sviluppatore (2026-12-20, D0):** interruttore sì/no sui soli costi della location, stesso importo.
- DES-1 → resta: una parentesi, "(bambini € 3, anche solo al party)" (AC5).
- DES-2 → superata: niente campo importo; etichetta "Conta anche chi viene solo al party" (D2).
- DES-3 → resta: aiuto breve per riga, frase sulla somma una volta sola nel gruppo prezzo party (AC1, AC4).
- DES-4, DES-9 → non più applicabili: niente campo vuoto; interruttore spento = come oggi, detto nell'aiuto del tipo.
- DES-5 → superata: i bambini solo al party usano l'importo bambini (BR1); la riga li separa ("5 bambini party × € 3", AC3).
- DES-6, DES-7, DES-8 → restano (AC4, AC3, AC1).
