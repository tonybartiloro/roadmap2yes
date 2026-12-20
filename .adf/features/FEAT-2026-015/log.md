# FEAT-2026-015 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-12
- Request: `/adf:feature R-14` — roadmap R-14 "Location: operatori (fotografo, DJ, …) nel totale con prezzo agevolato, senza essere invitati" (sviluppatore 2026-11-29: prezzo agevolato scritto a mano per tutta la categoria, gli operatori non risultano invitati).
- Housekeeping: FEAT-2026-014 (R-12) chiusa su questo branch (Gate C e produzione 2026-12-12, PR #20 3971a53); R-12 done.
- Code: prezzi della location e costi in `decision_options` (price_*, party_price_*, `cost_items` jsonb con per_person/one_off/per_unit, `supabase/migrations/20261205100000_location_costs.sql:91`, `20261206100000_location_costs_per_unit.sql`, `20261210200000_party_prices.sql`); numero condiviso in `location_estimates` (`20261205100000_location_costs.sql:270`); calcolo in `src/domain/location-costs/estimate.ts` (`estimate()` :163, righe party :74, `itemLine` :126); UI `src/features/location-costs/`. I costi di R-11 (`other_costs`, `20261210300000_other_costs.sql:19`) non hanno un numero di persone: "operatori presi dai fornitori" non esiste ancora come dato.
- Size: S — una voce dedicata nel calcolo esistente (prezzo per location + numero condiviso), probabilmente una migrazione additiva, nessun nuovo servizio; la roadmap la stima S.
- Team: product-owner, architect, designer (UI), developer, reviewer, qa-engineer, technical-writer. S: nessun challenge in F1, un solo stop requisiti + architettura dopo F2 (voce di roadmap: Gate A via roadmap).

## F1 brief — 2026-12-12
- PO: brief 12 AC, BR1-BR4, D1-D5 proposte (voce dedicata invece del solo costo R-09; prezzo vuoto = "Incompleta"; numero operatori unico in "Per quante persone?" 0-99; niente collegamento ai fornitori R-11; un solo prezzo, niente prezzo party). S: nessun challenge in F1, stop unico dopo F2.

## F2 piano e challenge — 2026-12-12
- Architetto: plan.md, 1 step / 7 task, migrazione additiva `20261212100000_operators.sql` (2 colonne nullable), trigger ridefiniti come R-10. Brief aggiornato dal PO (AC11/D6, AC5/BR5, AC12).
- Challenge: QA-1..10 (qa-plan.md) e DES-P1..P5 (design-plan.md), tutte accettate dall'architetto (Change log). design.md scritto. Stop requisiti + architettura (S).

## Cambio di perimetro — 2026-12-12
- Sviluppatore: D1, D2, D5, D6 ok; operatori come elenco con ruoli (D3), collegati ai fornitori R-11 (D4), inseriti dalla riga del fornitore, sempre legati a un fornitore (D9), fornitore eliminato = non contano (D7), "Solo se lo vuoi" = non contati (D8), ruolo libero (D10). Size S → M.
- Architetto: tabella `other_cost_operators` (area budget) + funzione DEFINER per il conteggio (decisions/read), prezzo per location; 2 step, 10 task. Round 2: QA-11..19, DES-P6..P11, PO-1..5 tutte accettate; regola del limite D11-D12 allineata in brief, design e piano. Stop requisiti + architettura (M, voce di roadmap).

## Gate A (roadmap) e Gate B — 2026-12-12
- Sviluppatore: D3, D11-D13, D15 ok; D14 cambiata (sezione Operatori subito anche su un costo nuovo, salvata col primo "Salva" → RPC `create_other_cost_with_operators`, atomica). Due step, un solo rilascio. Brief approvato, plan approvato (Change log D14).

## F3 step S1 — 2026-12-12
- T1 eddaee8 (+oracoli, seq per l'ordine, casi jsonb ostili), T2 77055c9, T3 e402174, T4 76d1cc5 (+ordine per seq, niente doppione dopo la creazione, 23503→category_deleted), T5 d71f4f7 + 8cb9f89 (canWrite) + dc804a6, QA 8d92276 (matrice di sicurezza 167, accettazione 8). ADR-0007 5c4bf53 (proposed).
- code-1 approvata al round 2 (REV-1..5 chiuse, REV-6 → S2); security-1 approvata al round 2 (SEC-1..5 chiuse, SEC-6 accettata). Coordinatore: dopo la creazione il foglio si chiude con "Costo salvato" (accettato); AC7 riformulata (solo prezzo operatori → chiede il prezzo a persona), da far vedere allo sviluppatore prima del Gate C.
- adf verify S1: pass (content a8a31d99bf0c). Avvio S2: T6 ∥ T7; QA esegue i test di S1.

## F3 integrazione e F4 — 2026-12-12
- S2: T6 9d1b234+8775b84, T7 fa6ef39, T8 1b86a5f, REV-6 revalidate Scelte; code-2 approvata al round 2 (REV-7..9 chiuse; avviso "stima cambiata" basato sul totale come il party, decisione del coordinatore). QA 617a4a7 (+QA-20 risolto bf692b9).
- Design check: design-1 round 2, V1-V7 chiusi (c500013, 0a47111). Riepilogo Scelte dentro "Costi a confronto" (numero sulla riga persone anche nella card).
- Integrazione: adf verify --with-e2e pass (content 2cbb694fece7), e2e 684 passati, 20 saltati per scelta. Docs T10 f7c9271 + allineamento alla UI finale; ADR-0007 accepted.
- 2026-12-12 Ready-to-release: lo sviluppatore conferma AC7 riformulata e chiede di procedere ("Sì, procedi"). F5.

## F5 — 2026-12-12
- PR #21 (fix CI 9e015d9: operatore finto nel seed di rls-api). Gate C esplicito ("Sì, approvo"); merge squash 1ee5576 dal coordinatore.
- Migrate prod OK (db push 28s). Deploy dpl_FR5auwq5QaVmqUeoh9CHZmpumayh READY; rollback dpl_3tY7eUTHvgsTCuFaKt5NhA1Qyj8e. DB: tabella con RLS e 3 policy, seq, colonna operator_price_cents, funzioni DEFINER/INVOKER, 0 righe. Smoke /accesso 200, /favicon.ico 200, nessun 5xx, nessun errore runtime.
- CI main 48982296130 verde (5 job). Follow-up: 3 test e2e passati solo al secondo tentativo, non di R-14 (anteprima.spec.ts:156 desktop; cross-browser.spec.ts:143 e :271 webkit-smoke).
