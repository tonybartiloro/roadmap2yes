# FEAT-2026-007 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-11-29
- Request: roadmap R-09. Sviluppatore, 2026-11-29: "i costi aggiuntivi delle location sono solamente a persona o una volta sola, non ho la possibilità pero' di inserire un prezzo base e una quantità (mi serve ad esempio per gli ospiti che arrivano solo al party, che se metto a persona me li conteggia con gli ospiti invitati per tutto il matrimonio)". Proposta: terzo tipo "A quantità" (prezzo unitario × quantità propria del costo). Risposta: "si, fino in produzione".
- Autorizzazione permanente per questa feature (come D16 di FEAT-2026-006): Gate A (roadmap), Gate B, Gate C, PR, merge su main (= produzione) e migrazione additiva senza chiedere di nuovo.
- Housekeeping: FEAT-2026-006 chiusa (done) e R-08 done in 07c3ceb; roadmap con R-09, R-10 (invitati solo al party) e R-11 (costi oltre la location), richieste dallo sviluppatore, in un commit dedicato.
- Size: S — un nuovo tipo dentro `cost_items` già esistente: una migrazione che sostituisce il controllo `private.cost_items_ok`, dominio, modulo, calcolo, testi, export, documenti. Nessuna nuova tabella, nessun nuovo servizio.
- Team: product-owner (brief), architect (plan), qa-engineer, designer, developer, reviewer, technical-writer, release-manager.
- Evidenze: `src/domain/location-costs/types.ts:6` (`CostKind`), `supabase/migrations/20261205100000_location_costs.sql:41-64` (controllo con chiavi esatte e kind in per_person/one_off), `src/domain/location-costs/estimate.ts`, `src/features/location-costs/cost-form.ts`.
