# FEAT-2026-018 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-20
- Request: roadmap R-18 (sviluppatore 2026-12-20: "aggiungi una voce in roadmap che rimuove tutte le funzionalità di export e import che non servono a niente"); all'avvio: "parti con r-18 e non serve copia di sicurezza".
- Contesto: Opzioni > Esporta (`src/app/(app)/altro/esporta`, `src/features/export/`, `src/domain/export/`: JSON + 4 CSV), stato "ultimo export" (`public.record_export()` → `private.touch_state('export')`, `20261201100000_core.sql:1201`), Invitati: Esporta CSV (`src/features/guests/ExportButton.tsx`) e Importa (`ImportSheet.tsx`, `ImportPreview.tsx`, `import-actions.ts`; RPC `import_guests`, `undo_guest_import` in `20261202200000_guests_import.sql`). Guida: `docs/functional/esportazione.md`, `invitati.md` §Importare/Esportare.
- Housekeeping: FEAT-2026-017 chiusa su `chore/close-FEAT-2026-017` (0b5fbb4), base di questo branch.
- Size: M — rimozione trasversale (Opzioni, Invitati, Home/promemoria export, Guida, test, eventuale migrazione che toglie funzioni), nessuna funzione nuova.
- Team: product-owner, architect, designer (menu e stati vuoti), developer, qa-engineer, reviewer, technical-writer.
