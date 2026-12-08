# FEAT-2026-010 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-08
- Request: {sentence or ticket link}
- Size: {XS|S|M|L} — {reason}
- Team: {roles}

## F0 intake — 2026-12-08
- Request: roadmap R-06 "Sala: disposizione visuale dei tavoli". Sviluppatore, 2026-12-08: "Procedi con r 06".
- Housekeeping: FEAT-2026-009 chiusa (done) e R-05 done, dal branch locale `chore/close-FEAT-2026-009` (c42f207) nel primo commit di questo branch.
- Size: M — una nuova vista interattiva (mappa della sala con trascinamento e alternativa da tastiera) sui tavoli già esistenti di R-03; il modello ha già `shape`, `pos_x`, `pos_y` (`supabase/migrations/20261202100000_guests.sql:54-71`), mai usati (`src/features/guests/tables-data.ts:11`). Al massimo una migrazione additiva (es. rotazione, dimensioni della sala). Nessun servizio nuovo.
- Team: product-owner, architect, designer, qa-engineer, developer, reviewer, technical-writer, release-manager.
- Evidenze: tavoli in `src/features/guests/{TablesTab,TableCard,TableSheet,TableAddPeople}.tsx`, `tables-data.ts`, `tables-actions.ts`; Guida `docs/functional/invitati.md:114-125`; grant di colonna su `guest_tables` (`20261202100000_guests.sql:250-251`).
- Nessuna autorizzazione permanente: Gate A (via roadmap, con domande), Gate B e Gate C si chiedono allo sviluppatore.
