# FEAT-2026-018 — Revisione del piano (designer)

Il piano copre tutti gli stati e i cambi di testo di `design.md`. Due note minori, nessun blocco.

| # | Gravità | Nota | Proposta |
|---|---|---|---|
| PD-1 | bassa | Il Test plan (riga QA) cita i controlli visivi solo per la Home a 320/768/1280. `design.md` ne elenca 7, anche chiaro/scuro, Opzioni, Invitati, Eliminati. | In T5: "tutti i controlli visivi di `design.md`, chiaro e scuro". |
| PD-2 | bassa | Il caso redirect da non loggato (308 poi login) non è nei test E2E; il Test plan copre solo il 308 e il caso loggato. | Facoltativo: un'asserzione sul solo 308 senza sessione, già prevista, basta; nessun test nuovo. |

## Risposte dell'architetto (2026-12-20)
- PD-1: accettata. In T5 si fanno tutti e 7 i controlli visivi di `design.md`, in chiaro e in scuro.
- PD-2: accettata. Il 308 senza sessione è già in `altro.spec.ts` (QA-6); non serve un test nuovo.

Verificato: ordine Opzioni (AC1), redirect (P2), Home (AC3), menu a 3 modalità (AC4), stato vuoto con zero invitati e solo sposi (AC5), "Non si può annullare." esatta e `after` opzionale (AC6/D5).
