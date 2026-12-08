# FEAT-2026-008 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-11-29
- Request: roadmap R-13. Sviluppatore, 2026-11-29: "no, va bene cosi ma li chiamerei solo gruppi perche altrimenti sembrano due cose diverse"; poi "si, fino in produzione anche quella" (autorizzazione permanente per questa feature: passo XS, Gate C, PR, merge su main senza chiedere di nuovo).
- Size: XS — solo testi: interfaccia di Invitati ("Una famiglia" → "Un gruppo", "Nuova famiglia" → "Nuovo gruppo", "Lato di tutto il gruppo", "Salva il gruppo", "Gruppo aggiunto: N persone.", "Un gruppo può avere al massimo 100 persone."), test e Guida. Nessun dato, schema o comportamento cambia; i nomi d'esempio come "Famiglia Rossi" restano.
- Team: coordinatore (modifica), reviewer (un giro), release.
- XS path: la fermata prima del lavoro è coperta dal "si, fino in produzione"; Gate A e B saltati (XS, autorizzazione).

## Revisione e consegna — 2026-11-29
- reviewer (code-1): approvata, 0 bloccanti; REV-1 (testo ridondante in invitati.md) corretto; REV-2 (modello-dati.md parla ancora di "Famiglie e gruppi" e "RPC di famiglia": documento tecnico, fuori ambito) lasciato come seguito.
- Unit Invitati 141/141, e2e `invitati.mobile.spec.ts` 10/10, `adf verify` pass.
- Gate A e B saltati (XS, autorizzazione dello sviluppatore "si, fino in produzione anche quella").
- Consegna: PR #13, CI verde (checks, db, e2e-mobile, secrets, Vercel; e2e-full non richiesta per un cambio di soli testi). Gate C sotto l'autorizzazione dello sviluppatore; merge squash ff1a3c2; deploy Vercel pronto; controlli anonimi verdi, nessun log di errore. Feature chiusa (done), R-13 done.
- Seguito: REV-2, allineare `docs/technical/modello-dati.md` ("Famiglie e gruppi", "RPC di famiglia").
