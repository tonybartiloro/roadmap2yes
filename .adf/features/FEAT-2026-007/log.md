# FEAT-2026-007 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-11-29
- Request: roadmap R-09. Sviluppatore, 2026-11-29: "i costi aggiuntivi delle location sono solamente a persona o una volta sola, non ho la possibilità pero' di inserire un prezzo base e una quantità (mi serve ad esempio per gli ospiti che arrivano solo al party, che se metto a persona me li conteggia con gli ospiti invitati per tutto il matrimonio)". Proposta: terzo tipo "A quantità" (prezzo unitario × quantità propria del costo). Risposta: "si, fino in produzione".
- Autorizzazione permanente per questa feature (come D16 di FEAT-2026-006): Gate A (roadmap), Gate B, Gate C, PR, merge su main (= produzione) e migrazione additiva senza chiedere di nuovo.
- Housekeeping: FEAT-2026-006 chiusa (done) e R-08 done in 07c3ceb; roadmap con R-09, R-10 (invitati solo al party) e R-11 (costi oltre la location), richieste dallo sviluppatore, in un commit dedicato.
- Size: S — un nuovo tipo dentro `cost_items` già esistente: una migrazione che sostituisce il controllo `private.cost_items_ok`, dominio, modulo, calcolo, testi, export, documenti. Nessuna nuova tabella, nessun nuovo servizio.
- Team: product-owner (brief), architect (plan), qa-engineer, designer, developer, reviewer, technical-writer, release-manager.
- Evidenze: `src/domain/location-costs/types.ts:6` (`CostKind`), `supabase/migrations/20261205100000_location_costs.sql:41-64` (controllo con chiavi esatte e kind in per_person/one_off), `src/domain/location-costs/estimate.ts`, `src/features/location-costs/cost-form.ts`.

## F1 definizione — 2026-11-29
- product-owner: brief con AC1-AC11, BR1-BR3, D1-D12; nessuna domanda aperta per lo sviluppatore. Obiezione propria accolta: BR2 (il lettore R-08 scarta i costi sconosciuti e "Salva" riscrive la lista → rischio di perdita silenziosa con codice vecchio).
- Gate A: voce di roadmap R-09 approvata dallo sviluppatore (2026-11-29) + autorizzazione permanente D2; nessuna fermata (S, autorizzazione).

## F2 piano — 2026-11-29
- architect: plan.md, 3 step / 8 compiti; migrazione additiva `20261206100000_location_costs_per_unit.sql` (validatore esteso, colonna `cost_items_writer`, guardia nel trigger per BR2 con "stretta di mano"). Nessun nuovo servizio o dipendenza.
- designer: design.md finale (copy di "A quantità", "Costi fissi", messaggio 0 persone, `cost_items_outdated`); f2-designer DES-1..4 accolte.
- qa-engineer: f2-qa QA-1 (bloccante: regola della guardia) e QA-2..10; tutte accolte, QA-3 come taglio del proxy "schema R-08".
- Domanda di business P3 (rollback: totali più bassi e location con costi "A quantità" non modificabili finché si torna avanti) decisa dal coordinatore: sì, sotto D2.
- Gate B: approvato sotto l'autorizzazione permanente D2 ("si, fino in produzione"), senza fermata.

## F3 sviluppo — 2026-11-29
- S1 (T1 migrazione + pgTAP G1-G10, T2 dominio, QA lettore R-08 congelato): code-1 approvata; REV-1 (G9 con un membro in sola lettura vero), REV-2, REV-4, REV-5 chiuse; REV-3 (parità con valori attesi) rimandata come nota.
- S2 (T3 scrittura e stretta di mano, T4 esportazione, T6 HTTP con payload R-08, T8 checklist "Rilascio R-09"): code-2 approvata; REV-6 (testi reali nella checklist), REV-7, REV-9 chiuse; REV-8 nessuna azione.
- S3 (T5 foglio e viste, T6 e2e, T7 documenti): code-3 e code-4 approvate; bug trovato da T5 in `costLine` (Confronta 2 con lo stile "compare") corretto in fac1fb8; REV-10..15 chiuse (REV-13: test a 320 px con 30 costi e "A quantità" al massimo; REV-14: elenco migrazioni completo in modello-dati).
- Risposta del coordinatore al revisore: con "Numero non disponibile" nessun totale anche con soli costi "A quantità", come oggi (AC4).
- QA (qa-1): pgTAP 2618, unit 2026, integrazione+accettazione 1113 (2 saltati già prima), e2e 487 pass / 1 skip su tutti i progetti locali; poi 44/44 sulle spec toccate da REV-13. Nessun fallimento né instabilità.
- Design (design-1): approvato nel browser a 320 px scuro e 1280 px chiaro; DES-1 (errore vecchio dopo il cambio di tipo) corretto in df47068; DES-2 (intestazione "per 0 persone" in Costi a confronto, come R-08) lasciato come seguito.
- `adf verify` pass sul contenuto finale.

## F4 documentazione — 2026-11-29
- technical-writer: `docs/functional/{scelte,esportazione,budget}.md`, `docs/technical/modello-dati.md`; release-manager: `docs/technical/ambienti-e-rilascio.md` → "Rilascio R-09" (controlli 52-59). Testi verificati contro l'app dal revisore (code-4).
- Fermata "pronto al rilascio" saltata per l'autorizzazione D2 ("si, fino in produzione").

## F5 consegna — 2026-11-29
- PR #12 con etichetta `e2e-full`; il primo giro è stato annullato dall'etichetta (come in R-08), rilanciato con un commit vuoto: checks, db, e2e-mobile, e2e-full, secrets e Vercel verdi.
- Gate C approvato sotto l'autorizzazione D2; merge squash 480d66a; `migrate.yml` successo; Vercel produzione pronto; controlli anonimi verdi, nessun log di errore. Feature chiusa (done), R-09 done, nella F0 di FEAT-2026-008 (R-13).
