# ADR-0018 — Compiti chiusi dall'app: calcolati in lettura, mai scritti

| Status | Date | Deciders | Related feature | Supersedes |
|---|---|---|---|---|
| accepted | 2026-12-25 | coordinatore, su mandato dello sviluppatore per la notte (`log.md`, 2026-12-25) | FEAT-2026-036 (`.adf/features/FEAT-2026-036/plan.md`) | — |

Il numero 0017 è riservato all'ADR delle foto degli ospiti (FEAT-2026-035).

## Context
- Dodici tappe generate dall'app si possono dimostrare con i dati che l'app ha già: decisioni, Soldi, inviti, risposte, tavoli, regali.
- I dati in produzione sono veri. Nessun compito può cambiare senza un motivo visibile e un modo per tornare indietro.
- I fatti stanno in cinque aree con permessi diversi. Percorso, Home, pagina delle date e job giornaliero devono dare la stessa risposta.

## Decision
1. **Lo stato si calcola quando si legge.** `auto_done_tasks` restituisce gli id dei compiti aperti il cui fatto è vero; ogni lettore li tratta come fatti. `tasks.status` non viene mai scritto dall'app.
2. **Si salva solo la volontà della coppia.** `tasks.keep_open` dice che un compito è stato riaperto a mano. Le riaperture di prima del rilascio stanno in una tabella a parte, così la migrazione non aggiorna nessun compito.
3. **Una sola funzione legge fra le aree**, `security definer`, e restituisce solo id. Chi ha solo il Percorso sa che un fatto è vero, non i nomi né gli importi.
4. **Solo fatti certi.** Se un fatto copre metà del compito, il compito resta alla coppia.

## Alternatives considered
| Option | Pros | Cons |
|---|---|---|
| Trigger che scrivono `done` quando il fatto accade | data del completamento, nessuna lettura in più | trigger su una decina di tabelle; cambia righe vere il giorno del rilascio; per riaprire serve sapere chi ha chiuso |
| Fatti calcolati in TypeScript dai lettori delle pagine | niente SQL | ogni pagina caricherebbe invitati, inviti, regali e Soldi; chi non ha quei permessi vedrebbe un altro stato |
| Job giornaliero che chiude i compiti | semplice | fino a un giorno di ritardo; scrive righe |

## Consequences
- **Positive.** Se il fatto torna falso, il compito torna da fare da solo, con la scadenza giusta. Tornare alla versione precedente riapre i compiti e basta.
- **Negative.** Una lettura in più per Percorso, Home e date. Per un compito chiuso dall'app non c'è una data di completamento.
- **Più difficile.** Chi cambia il significato di "invito mandato", "risposta" o "concordato" deve aggiornare anche `private.task_facts`.

## Compliance
`supabase/tests/auto_done_tasks.test.sql` prova ogni fatto vero, incompleto e di nuovo falso. `tests/integration/auto-done.test.ts` confronta la funzione con il conteggio della pagina Inviti.
