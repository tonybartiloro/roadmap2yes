# ADR-0020 — La pagina di prova legge la pagina del matrimonio

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-12-27 | developer (proposta); sviluppatore (sì del 2026-12-27) | FEAT-2026-039 (seguito), FEAT-2026-030 | ADR-0015, solo il punto 2 "Nessun database" |

## Context
- La prova (ADR-0015) mostrava solo ciò che è scritto nel biglietto. Con la pagina del matrimonio (ADR-0019) l'invitato vede mappa, storia, vestiti, programma, calendario, regali e foto: la prova no, e chi la prova non sa che cosa vedranno gli invitati.
- Una prova deve mostrare quello che vede un invitato, senza scrivere nulla e senza diventare un modo per leggere un altro matrimonio.

## Decision
1. **Il biglietto `page` porta l'identificativo del matrimonio** (16 byte, dentro il testo cifrato). Non compare nell'indirizzo, nella pagina o nei log. I biglietti mandati prima non lo hanno e aprono la pagina di prima.
2. **Due funzioni in sola lettura, solo per `service_role`**: `test_page` e `test_page_image`. Condividono con le funzioni dell'invitato le stesse funzioni private, così non possono mostrare cose diverse. Migrazione `20270107100000_test_page.sql`, solo aggiuntiva nei risultati.
3. **La chiave segreta resta in `src/features/rsvp/public-rpc.ts`**: nessun ambito nuovo.
4. **Foto e calendario sotto il percorso del biglietto**, che viene ricontrollato a ogni richiesta, con le stesse intestazioni delle route dei link veri.
5. **La risposta di prova continua a non importare Supabase né `public-rpc`.** Il programma, che appare dopo il "sì", è letto dalla pagina e passato alla risposta in una chiusura che Next cifra.
6. **Senza le funzioni** (codice pubblicato prima della migrazione, o database non raggiungibile) la pagina è quella del solo biglietto.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Copiare i contenuti nel biglietto | nessun database | non ci stanno (foto, mappa, testi); mostrerebbero il momento dell'invio e non quello di adesso |
| Biglietto con una riga nel database | revocabile | scritture per una prova, che ADR-0015 voleva evitare |
| Invitato finto nel database | la pagina vera senza codice nuovo | è il modo che ADR-0015 ha tolto |

## Consequences
- **Positive.** La prova mostra la pagina di adesso, con gli stessi interruttori, le stesse regole sul luogo e sul dopo matrimonio.
- **Negative.** La pagina di prova dipende dal database. Chi ha un link di prova valido vede, per 72 ore, ciò che gli sposi hanno scritto sulla pagina, comprese le modifiche fatte dopo l'invio.
- Le letture di un biglietto valido non sono contate. Un biglietto alterato o scaduto è rifiutato prima del database.
- La risposta di prova usa la scadenza letta quando la pagina è stata disegnata, passata nella stessa chiusura del programma.
- Un membro tolto dal matrimonio continua a leggere con un biglietto che ha, fino alla scadenza (72 ore).
- Il rollback è quello del codice: le due funzioni possono restare.
