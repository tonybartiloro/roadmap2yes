# FEAT-2026-018 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-20
- Request: roadmap R-18 (sviluppatore 2026-12-20: "aggiungi una voce in roadmap che rimuove tutte le funzionalità di export e import che non servono a niente"); all'avvio: "parti con r-18 e non serve copia di sicurezza".
- Contesto: Opzioni > Esporta (`src/app/(app)/altro/esporta`, `src/features/export/`, `src/domain/export/`: JSON + 4 CSV), stato "ultimo export" (`public.record_export()` → `private.touch_state('export')`, `20261201100000_core.sql:1201`), Invitati: Esporta CSV (`src/features/guests/ExportButton.tsx`) e Importa (`ImportSheet.tsx`, `ImportPreview.tsx`, `import-actions.ts`; RPC `import_guests`, `undo_guest_import` in `20261202200000_guests_import.sql`). Guida: `docs/functional/esportazione.md`, `invitati.md` §Importare/Esportare.
- Housekeeping: FEAT-2026-017 chiusa su `chore/close-FEAT-2026-017` (0b5fbb4), base di questo branch.
- Size: M — rimozione trasversale (Opzioni, Invitati, Home/promemoria export, Guida, test, eventuale migrazione che toglie funzioni), nessuna funzione nuova.
- Team: product-owner, architect, designer (menu e stati vuoti), developer, qa-engineer, reviewer, technical-writer.
- F1: brief (product-owner) e challenge di architect (ARC-1..6) e designer (DES-1..10, design.md bozza); tutte le obiezioni accettate (DES-2 in parte: redirect invece di una pagina 404). Proposte D2-D5 nel brief; D1 (nessuna copia di sicurezza) già decisa dallo sviluppatore. Stop requisiti (voce di roadmap).
- Gate A (voce di roadmap) 2026-12-20: lo sviluppatore conferma D2-D5 e i requisiti ("Sì, confermo").
- F2: piano (architect), challenge di QA (QA-1..8), designer (PD-1..2, design.md finalizzato) e product owner (PO-1..2). Tutte le obiezioni accettate, due in parte (QA-1: nessuna costante esportata solo per il test, basta il controllo con rg; QA-4: il pattern corretto è `importa([rtz]|\b)`). Coordinatore: rifiuti tecnici accettati. Piano pronto per il Gate B.
- Gate B 2026-12-20: lo sviluppatore approva il piano e l'eccezione una tantum alla regola delle migrazioni additive, con una modifica: niente redirect per `/altro/esporta` ("non serve in quanto la funzionalità non è mai stata utilizzata"). D2 cambiata; brief, design e piano allineati (architect).
- S1 (T1 237e6e2, T2 6fae2d2, T3 a0da091; fix review b8b38c0, 1b30092). Review code-1 approvata al round 2 (REV-1..3 corretti, REV-4/5 nit chiusi). Locale: db:test 4327, test:integration 1494, unit 2876, build ok. E2E dello step: 371 pass, 2 fail su themes.spec:408 (clic su una sposa): il run completo è partito prima del fix REV-2 (1b30092, 12:58); dopo il fix 6/6 con repeat-each=3 e themes.spec 32/32. Conferma finale nel verify --with-e2e.
