# FEAT-2026-013 — registro decisioni

<!-- Una sezione per transizione di fase, stop, aggiornamento di step o round di discussione: chi ha deciso cosa e perché, in poche righe. Dettagli in reviews/ e nei commit. -->

## F0 intake — 2026-12-10
- Richiesta: "Procedi con R-11" → roadmap R-11 "Costi oltre la location: fotografo e altri fornitori, inclusi o facoltativi" (`.adf/roadmap.md → R-11`). Roadmap approvata il 2026-12-05: Gate A passa dalla roadmap.
- Obiettivo: la coppia raccoglie in un posto i costi che non dipendono dalla location (fotografo, musica, fiori, abiti, …) e vede quanto spende in tutto.
- Dimensione: M — nuova sezione con sua tabella (migrazione solo additiva, RLS come le altre) e calcolo dei costi già fatto per la location; precedente R-05 (M, nuova tabella). Diventa L se F1 porta collegamenti che cambiano contratti condivisi (Budget, esportazione).
- Team: product-owner, architect, designer, developer, qa-engineer, reviewer, technical-writer, release-manager.
- Housekeeping: FEAT-2026-012 (R-10) chiusa (done, Gate C e produzione 2026-12-10).

## F1 — obiezioni designer
Verdetto: il brief regge (riuso alto, copy coerente con la location). 0 blocking, 6 should, 3 note. Bozza in `design.md`.
- DES-1 (should) — Ingresso: link fuori da `hasTotal`, riga-card intera sotto l'intestazione; in più link "Altri costi della coppia" da Scelte. Accettata (AC1, D1).
- DES-2 (should) — Totale con location incompleta ambiguo: nessun numero grande, parti note separate. Accettata (AC10, D8).
- DES-3 (should) — Pagina densa a 320 px: ordine fisso totale → persone → candidate → costi → gruppi; "Aggiungi" accanto al titolo, niente FAB. Accettata (AC2-AC4).
- DES-4 (should) — "Porta nel Budget" solo sui costi contati, testo di stato per gli altri, niente menu kebab. Accettata (AC11).
- DES-5 (should) — Focus e annunci dopo salva/elimina/porta, totale in `role=status`. Accettata (NFR).
- DES-6 (should) — Categoria e tipo senza preselezione, righe d'aiuto; categoria eliminata → "Scegli una nuova categoria". Accettata (AC2, BR5).
- DES-7 (note) — "N stime cambiate" sulla riga-card, testo non Novità. Accettata (AC1, D9).
- DES-8 (note) — Percorso `/budget/costi` accanto a `/budget/[id]`, "← Budget", e2e su `/budget/{id}`. Accettata (AC1, NFR).
- DES-9 (note) — Sottotitolo per evitare confusione con "Previsto", copy invariata. Accettata (design.md).

## F1 — obiezioni architect
Verdetto: fattibile nell'architettura attuale (tabella per riga più colonna sulle voci, stesso schema della location), nessun servizio nuovo. 0 blocking, 7 should, 2 note. Taglia M al limite superiore.
- ARC-1 (should) — `estimate()` non riusabile così com'è per costi senza location: serve un modello puro `other-costs` con stati espliciti e `grandTotal`. Accettata (NFR; AC5 invariato).
- ARC-2 (should) — Numero condiviso: senza `decisions/read` la RLS darebbe "nessuna riga" e il ripiego sulla lista invitati cambierebbe il numero in silenzio. Persone = "Numero non disponibile", nessun ripiego, "Cambia" solo con `decisions/write`. Accettata (AC6, AC10, D5).
- ARC-3 (should) — Collegamento al Budget con lo schema completo della location (FK, indice unico, guard, trigger, check). Lato Budget in scope. Accettata (Scope, AC12, AC14).
- ARC-4 (should) — Limite 100 sicuro in concorrenza (lock advisory, poi conteggio). Accettata (AC3, AC14).
- ARC-5 (should) — BR5: eliminazione categoria ammessa, costi restano in "Senza categoria", avviso nella conferma. Proposta BR5 invece del blocco. Accettata (BR5, D7).
- ARC-6 (should) — Esportazione di tutti i costi con `deletedAt`, categoria per id; `schemaVersion` resta 1. Accettata (AC15, BR7, D10).
- ARC-7 (should) — Taglia: due step separabili A (costi, totali, export) e B (collegamento al Budget), ognuno con migrazione additiva. Due PR no: una PR come per R-10 (alternativa in D11). Accettata in parte.
- ARC-8 (note) — Riuso dei calcoli della location, ordine con `sortByEstimate`. Nessuna modifica.
- ARC-9 (note) — Riuso di parser e testi, non del componente della location. Accettata (AC2 invariato).

## F1 round 1 — product-owner, 2026-12-10
- Tutte le obiezioni DES-1…DES-9 e ARC-1…ARC-9 accettate come sopra (ARC-7 in parte).
- Brief: 15 AC, D1-D11 proposte da confermare dallo sviluppatore.

## Gate A (via roadmap R-11) — 2026-12-10
- Lo sviluppatore conferma D1-D11 così come proposte ("Sì, confermo"). Requisiti approvati tramite la roadmap. Dimensione M, due step A/B in una PR.

## F2 — 2026-12-10
- Architect scrive `plan.md`; challenge di qa-engineer, designer (allinea `design.md` al brief: comandi visibili in sola lettura, il DB rifiuta, R-08 D14) e product-owner.

## F2 — obiezioni qa
Verdetto: piano proporzionato (nessuna matrice nuova, 12 temi solo in F4, un solo spec e2e per step), ma T7/T14 non eseguibili come scritti. 1 blocking, 5 should, 3 note, 2 domande allo sviluppatore.
- QA-1 (blocking) — File di supporto non posseduti (`e2e/support/stub-supabase.ts`, seed): T7 li possiede, T14 li usa. Accettata.
- QA-2 (should) — AC senza test al livello giusto: casi aggiunti (due insert vivi, update dopo delete, restore al 100°, `updatePlannedFromCost`, "Cambiato da", menu a 7 voci); tabella AC → caso in F3. Accettata.
- QA-3 (should) — Concorrenza: tre gare in acceptance, un ciclo, solo invarianti finali. Accettata.
- QA-4 (should) — pgTAP possibile: toglie `budget/write` e `decisions/read` al partner in transazione. Accettata.
- QA-5 (should) — Compatibilità: stato solo-A, schema vecchio, sonde con altri errori, client vecchio. Accettata.
- QA-6 (should) — `/budget/costi` vs `/budget/[id]`: 404 per percorsi annidati e id non uuid, `/budget/{id}` intatto, ancora a freddo, `revalidatePath`. Accettata.
- QA-7 (note) — Proporzione giusta; casi axe fissati; 100° costo da seed. Accettata.
- QA-8 (note) — Confini numerici esatti in unit e pgTAP. Accettata.
- QA-9 (domanda) — Costo in categoria eliminata: risposta del coordinatore = P8 (il dialogo "Porta" non preseleziona una categoria eliminata). Gate B.
- QA-10 (domanda) — Nome del costo in `audit_log`: P7, come la descrizione delle voci del Budget (già nell'audit, nessun dato invitati). Gate B.

## F2 — obiezioni designer
design.md finale. 0 blocking, 4 should, 3 note.
- DES-10 (should) — Gruppo "Senza categoria" nel piano (`OtherCostsPage`, ultimo, contato). Accettata.
- DES-11 (should) — Messaggi per 42501 (sola lettura). Accettata.
- DES-12 (should) — Stato "non ancora disponibili" per `/budget/costi` con `costsReady` falso. Accettata.
- DES-13 (should) — Conferma di eliminazione di un costo già nel Budget ("La voce nel Budget resta"). Accettata (T11).
- DES-14 (note) — Testo completo nella riga di "Sposta in…". Accettata.
- DES-15 (note) — Testi propri `COST_BRING_BLOCK_TEXT`; quelli della location non cambiano. Accettata con modifica.
- DES-16 (note) — `id="cost-{id}"` e focus sul nome con l'hash. Accettata.

## F2 — obiezioni product-owner
Verdetto: il piano copre AC1-AC15, BR1-BR7 e D1-D11, nulla fuori dal brief. 0 blocking, 1 should, 4 note.
- PO-1 (should) — Costi in categoria eliminata visibili e contati. Accettata (come DES-10).
- PO-2 (note) — Le voci seguono la categoria scelta nel dialogo, il costo non cambia. Accettata.
- PO-3 (note) — "N stime cambiate" conta solo le voci collegate a costi. Accettata.
- PO-4 (note) — Costo eliminato: testo senza link al costo. Accettata.
- PO-5 (note) — E2e "l'altro elimina, io salvo". Accettata.
- Risposte alle domande dell'architetto: nome del costo nell'audit sì (P7); `otherCosts: []` sullo schema vecchio accettato (P6), perché per la coppia "nessun costo" è vero; AC15 dice "vuoto".

## F2 round 1 — architect, 2026-12-10
- 22 obiezioni: 22 accettate, 0 respinte. `plan.md` 28,8 KB.
- QA-1 blocking: T7 possiede i file di supporto di test; T14 li usa senza modificarli.
- Tutte le altre QA, DES-10…16 e PO-1…5 accettate come sopra, con i casi in T4, T5, T7, T10-T12 e T14.

## Gate B — 2026-12-10
- Lo sviluppatore approva architettura e punti critici; P6-P8 confermati ("Sì, approvo"). Copre commit, push del branch, PR e correzioni CI (repo pubblico). AC15 allineato a P6 dal coordinatore (parola "vuoto", nessun cambio di sostanza). Aggiornamenti per step senza pause.

## F3 — 2026-12-10
- Step A: T1 ∥ T2 ∥ T7 (solo supporto di test) → T3 → T4 ∥ T5 ∥ T6 → T7 (test) → review.
- Step A review: code-1 approvata al round 2 (REV-1..REV-11 chiusi). Proprietà estese dal coordinatore: T5 su `budget/[id]/page.tsx`, `scelte/[key]/page.tsx`, `decisions/components.test.tsx`; T4 aggiunge `other-costs/sheet-form.ts`; `version` nello snapshot (T3) per update/delete.
- AC13: il dialogo di conflitto esistente elenca i campi cambiati; il coordinatore lo accetta come lettura di AC13, nessun cambio.
- QA step A: difetti QA-1 (sonda su schema vecchio → T3) e QA-2 (aria-label della card → T5) corretti.
- Step A chiuso — 2026-12-10: QA-1 (65e5f55) e QA-2 (41052f2) chiusi; e2e other-costs 36/36, degraded 27/27, a11y step A 2/2, acceptance 18/18, rls+grants 516/516, old-client 29/29; `adf verify` pass.
- Prossimo: step B (T8 ∥ T9 → T10 → T11 → T12; T13 dopo T8; T14 QA).
- Step B review code-2: 0 blocking, REV-12 should. Decisioni del coordinatore: REV-12 e REV-17 → `expectedCents` confermato dal client, il server ricalcola e rifiuta con `amount_changed` se diverso (BR4), sia per "Porta" sia per "Aggiorna il previsto"; REV-14 piano corretto (guardia DEFINER). REV-19: fuori lista file, accettati: T11 su OtherCostsPage.tsx e types.ts (cablaggio), T10 importa budget/data.ts (updateItemPlanned, nessun ciclo).
- Step B chiuso — 2026-12-10: code-2 approvata al round 2 (REV-12..REV-19 chiusi; `keepOpen` solo per i costi, location invariata 32bc8ee); QA-3 chiuso; e2e other-costs 54/54, degraded 6/6, a11y 3/3, acceptance 32/32, caso `amount_changed` aggiunto; adf verify pass. Docs T15 62a9897. Prossimo: QA integrato completo + controllo design.
- Integrazione e verifica — 2026-12-10: QA integrato (qa-1 "Run integrato"): e2e tutti i server 648 ok/16 skip, integrazione+acceptance 1379 ok, pgTAP 38 file 3592 dopo QA-4 (6dab416, isolamento test). Design-1: DES-V1..V7 chiusi (6ef80a4, 0e7ae02, bd3c43e, 5c8ba08 intestazione gruppo senza € 0); V3 bottone già bloccato, era il testo. V5: "Con gli extra a scelta" dai soli facoltativi quando nulla è contato, accettato. Docs T15 62a9897.
- F3 chiusa, F4 — 2026-12-10: rerun dopo design-1 sulla build finale: e2e other-costs/budget/a11y/temi 143 ok/7 skip/0 flaky, degraded 6/6 (c8421f3). Docs già fatti in T15 (62a9897), link registrati. Stop "pronto al rilascio".
