# FEAT-2026-023 — decision log

## F0 intake — 2026-12-22
- Richiesta: "sistema il confronto tra location a 320 pixel e vai avanti con le piccole migliorie" (elencate al messaggio precedente: anteprima della lista nozze come invitato, "Mandami una prova"). Taglia S, nessuna migrazione né dipendenza.
- Gate A e B: il messaggio dello sviluppatore approva le tre voci. PR e merge restano da chiedere.

## Scelte
- Confronto: l'intestazione va a capo (QA-7: titolo e pulsante sporgevano di 20 px). La tabella scorre ancora nel suo riquadro, come da design.
- Anteprima: stessa `GiftSection` degli invitati con `preview`; pulsanti `aria-disabled` e non di invio.
- Prova: destinatario solo dalla sessione, serve `email_texts/write`, nessun link attivo, prefisso "[Prova]". Riapre Q5 di FEAT-2026-020. Nessun limite proprio: la usano solo i due partner.
- Review code-1 (0 bloccanti, 3 should): corretti S1 e S2, S3 accettato con motivo. e2e completa 714 pass e 36 saltati prima dei ritocchi; dopo, rilanciati i file toccati.

## F5 — 2026-12-22
- Gate C: "per le migliorie vai pure con pr e merge a ci verde".
- PR #35 unita (4cfaf78) con la CI tutta verde.
