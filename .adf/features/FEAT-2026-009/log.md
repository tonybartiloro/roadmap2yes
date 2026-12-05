# FEAT-2026-009 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-05
- Request: roadmap R-05 "Lista nozze". Sviluppatore, 2026-12-05: "Procedi con r 05".
- Housekeeping: FEAT-2026-008 chiusa (done) e R-13 done, copiate dal branch locale `chore/close-FEAT-2026-008` (13924f6) nel primo commit di questo branch.
- Size: M — nuova area dell'app (voci, quote, stato dei regali, ringraziamenti, riepilogo), nuove tabelle con RLS, esportazione; la visibilità agli invitati (pagina pubblica di R-04) è da decidere in F1 e può portarla a L per il rischio (dati e pagina pubblica).
- Team: product-owner, architect, designer, qa-engineer, developer, reviewer, technical-writer, release-manager.
- Evidenze: navigazione `src/components/AppNav.tsx`; aree `src/app/(app)/*`; pagina pubblica RSVP in `src/app/(public)`; Budget `src/features/budget`; esportazione `src/features/export`, `src/domain/export`.
- Nessuna autorizzazione permanente: Gate A (via roadmap, con domande), Gate B e Gate C chiedono allo sviluppatore.

## F1 definizione — 2026-12-05
- product-owner: brief con AC1-AC14, BR1-BR9, decisioni proposte D1-D12.
- Sfida: architect (f1-architect, ARC-1..11: eliminazione morbida con legame, area `gifts` solo read/write, guardie nel database per le regole tra le due tabelle, date, letture a pagine oltre 1000 righe, audit) e designer (f1-designer, DES-1..8: settima voce a 320 px da misurare, schede "Lista"/"Ricevuti", stati vuoti, "Segna ringraziato" con un tocco); tutte accolte dal product-owner.
- Domande per lo sviluppatore: 12 (D1-D12), con risposte proposte, presentate in una sola fermata (voce di roadmap).
- Gate A (via roadmap R-05): lo sviluppatore ha confermato le 12 risposte proposte ("Confermo", 2026-12-05). R-15 aggiunta in roadmap (D1).

## F2 piano — 2026-12-05
- architect: plan.md (4 step, 13 compiti), migrazione additiva `20261207100000_gifts.sql` (due tabelle, area `gifts` read/write, guardie con codici stabili, audit senza dati di terzi). Nessuna nuova dipendenza o servizio.
- Sfida: qa-engineer (f2-qa, QA-1 e QA-2 bloccanti: matrice AC/BR con nomi tracciabili; casi delle guardie e concorrenza senza deadlock), designer (f2-designer, DES-9 regola della barra misurata, DES-10, DES-11; design.md finale; P8 confermato), product-owner (f2-product-owner, PO-1 esportazione a pagine oltre 1000 righe, PO-2, PO-3). Tutte accolte dall'architetto (22).
- Proposte per lo sviluppatore al Gate B: Q1 (nessun dato finto in produzione), P8 (Quota con obiettivo € 0 come senza obiettivo).
- Gate B: approvato dallo sviluppatore il 2026-12-05 ("Vai senza fermarti" alla domanda "Approvi l'architettura con Q1 e P8 come proposti?"): Q1 e P8 confermate; aggiornamenti a ogni step senza pause. Gate C resta da chiedere prima del merge.
