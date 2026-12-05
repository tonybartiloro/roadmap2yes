# FEAT-2026-009 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-05
- Request: roadmap R-05 "Lista nozze". Sviluppatore, 2026-12-05: "Procedi con r 05".
- Housekeeping: FEAT-2026-008 chiusa (done) e R-13 done, copiate dal branch locale `chore/close-FEAT-2026-008` (13924f6) nel primo commit di questo branch.
- Size: M — nuova area dell'app (voci, quote, stato dei regali, ringraziamenti, riepilogo), nuove tabelle con RLS, esportazione; la visibilità agli invitati (pagina pubblica di R-04) è da decidere in F1 e può portarla a L per il rischio (dati e pagina pubblica).
- Team: product-owner, architect, designer, qa-engineer, developer, reviewer, technical-writer, release-manager.
- Evidenze: navigazione `src/components/AppNav.tsx`; aree `src/app/(app)/*`; pagina pubblica RSVP in `src/app/(public)`; Budget `src/features/budget`; esportazione `src/features/export`, `src/domain/export`.
- Nessuna autorizzazione permanente: Gate A (via roadmap, con domande), Gate B e Gate C chiedono allo sviluppatore.
