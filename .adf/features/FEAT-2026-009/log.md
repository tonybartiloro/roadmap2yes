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

## F3 costruzione — 2026-12-05 / 2026-12-08
- S1 (T1-T4): migrazione, dominio, matrice di sicurezza. Review code-1: REV-1 import di riferimento client, REV-2 controllo `found`; chiusa.
- S2 (T5-T7): dati e azioni, esportazione JSON+CSV, barra a 7 voci. Review code-2: chiave `giftItems` nella checklist, REV-3/4, REV-6 export con date anomale; chiusa.
- S3 (T8-T10): route `/regali`, Lista, Ricevuti, riepilogo. Review code-3: 3 should (doppio tocco su "Segna ringraziato", focus del dialogo data, test mancanti) e 5 note, tutte corrette (f89ad80); un solo formato di data anche nel conflitto (9590e8f); approvata.
- S4 (T11-T13): e2e e accettazione HTTP (QA), Guida "Lista nozze" e documenti tecnici (c2cc871), checklist di rilascio (già in S2). "Aiuto" via `HelpLink` `/regali`.
- Controllo visivo (design-1): barra a 7 voci a 320/360/375 senza overflow; DESV-1..5 corretti (099b089) e riverificati; DESV-6 accettato.
- QA-17 (sicurezza, bassa): le guardie DEFINER rispondevano con un codice di stato a un partner di un altro matrimonio; ora controllano prima il permesso e danno 42501 (7dafdf5, migrazione modificata sul posto perché non ancora su main). Review code-4 approvata; REV-1 spazio nel prezzo e REV-2 focus solo senza input dell'utente corretti dal coordinatore (476ae46).
- QA completo (qa-1): pgTAP 2880, unit 2141, e2e-full 514 verdi, accettazione 17/17, flake del focus 10/10. Fuori feature: 7 test di integrazione dipendono da Mailpit (giù in locale); due test con la data di oggi cablata corretti (3396025).
- Agenti T11 e T12 interrotti una volta da un token scaduto (nessun file lasciato), rilanciati.
- `adf verify` pass su 3396025 (lint, typecheck, test, build). Uscita da F3.

## F4 documentazione — 2026-12-08
- technical-writer (T12): Guida `docs/functional/lista-nozze.md`, README, panoramica, esportazione; tecnici modello-dati, sicurezza, architettura, sviluppo-locale-e-test. Checklist "Rilascio R-05" in ambienti-e-rilascio (T13, S2).
- Fermata "pronto al rilascio": in attesa dello sviluppatore.

## F5 consegna — 2026-12-08
- PR #14 aperta con `e2e-full` (commit vuoto per la corsa completa). CI: checks, db (pgTAP, integrazione, accettazione), secrets, Vercel preview verdi; e2e in corso.
- Gate C: lo sviluppatore ha approvato il merge in produzione "Sì, se è verde" (2026-12-08), cioè solo con tutti i controlli verdi.
- CI della PR, tre giri:
  1. Rossi un test RSVP con l'"l'8" (data del giorno) e, in e2e-full, i test temi della Lista nozze: tab cercate su desktop, dove non ci sono; contrasto del filtro attivo in hover; testo sr-only preso per "tagliato".
  2. Rosso un solo test axe che leggeva i colori a metà transizione.
  3. Tutto verde su a79b263.
- Merge squash `735d742` (2026-12-08), con il via del Gate C. `migrate` verde, Vercel READY, controlli anonimi ok, nessun errore nei log. FEAT-2026-009 e R-05 chiuse.
