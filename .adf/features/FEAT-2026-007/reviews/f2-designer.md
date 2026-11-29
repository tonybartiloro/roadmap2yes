# FEAT-2026-007 — design review, F2 (plan.md)

Verdict: approved with notes
Scope reviewed: plan.md (T2, T3, T5, test plan) against design.md

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| DES-1 | should | plan Test plan, riga Componenti (T5) | Nessun caso per l'annuncio del totale (`liveTotalText`, `cost-form.ts:205`): "per N persone" con costi a quantità e il nuovo testo di 0 persone | Difetto CI di R-08 sul conteggio persone; il testo di 0 persone cambia in tre posti (EstimateSummary, `cost-form.ts:221`, annuncio) | Aggiungere ai test di T5 un caso su `liveTotalText` (complete: "Totale stimato € X per N persone"; no_people: nuovo messaggio) e aggiornare i test esistenti che citano il vecchio testo | Accettata (architect, 2026-11-29): caso `liveTotalText` in T5 e aggiornamento dei test col vecchio testo (plan → Test plan) | ❌ |
| DES-2 | should | plan T3 `mapDbError`; T5 | `cost_items_outdated` ha il testo (design.md, Copy) ma il piano non dice dove compare né il test | Senza test il foglio potrebbe chiudersi e perdere il testo | T3: errore → `errors.general` del foglio (`role=alert`, foglio aperto, testo conservato); T5: caso come `invalid_costs` | Accettata: T3 mappa in `errors.general`, T5 testa foglio aperto e testo conservato (plan → Solution, Test plan) | ❌ |
| DES-3 | note | plan T2 `text.ts` e T3 `model.ts:817` | Due helper del riassunto conflitto (`itemsSummary` in `text.ts`, `itemSummary` in `decisions/model.ts`) | Testo diverso tra dialogo e Confronta 2 | Un solo formato "Nome 30 × € 40"; test su entrambi | Accettata: un solo helper in `text.ts` (T2); `model.ts` lo usa (T3); test su dialogo e Confronta 2 | ❌ |
| DES-4 | note | plan T5 test di componente | "Costi fissi" e Confronta 2 coperti; mancano `inputmode="numeric"` e le etichette "Prezzo unitario"/"Quantità" | Requisito di accessibilità/mobile (NFR) | Un'asserzione nel test del foglio | Accettata: asserzione in `costs-section.test.tsx` (T5) | ❌ |

## AC coverage (design)
Stati e testi di design.md coperti dai task: 0 persone (T5), "Costi fissi" (T5), conflitto (T3/T2), cambio tipo (T5), errori (T5), riga dal vivo (T5), errore nuovo (T3/T5, vedi DES-2), annuncio (T5, vedi DES-1).

## Questions for the developer
Nessuna.
