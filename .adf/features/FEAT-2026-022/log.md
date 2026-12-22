# FEAT-2026-022 — decision log

## F0 intake — 2026-12-22
- Richiesta: riparare `keepalive.yml`, rosso a ogni run dal 2026-11-30. Lo sviluppatore: "Entrambi", poi "Si entrambe" (PR e merge in produzione a CI verde).
- Tipo bugfix, taglia S con una migrazione di permessi. Team: coordinatore (sviluppo), revisore con giro di sicurezza.

## Causa
- Produzione (sola lettura, 2026-12-22): `service_role` non ha SELECT, INSERT, UPDATE né DELETE su nessuna tabella di `public`; in locale li ha tutti per i privilegi predefiniti. Le RPC sono a posto.
- Colpiti: `keepalive-check` (42501), `peekInviteToken` (nome e email mascherata assenti), e con le email accese tutto il job dei promemoria e i testi nel recupero.
- Staging: progetto Supabase in pausa, host non risolto.

## Decisione — Gate A e B, 2026-12-22
- Sola lettura su 14 tabelle, `invitations` per colonne senza `token_hash`; nessuna scrittura, nessun privilegio predefinito. Scartati: RPC dedicate per ogni lettura (molto codice, stesso potere) e il ripristino di tutti i privilegi.
- Via il ping dello staging; il progetto non viene cancellato.

## F3 build
- Riprodotto in locale in una transazione annullata: senza grant `42501`, con i grant le letture passano, `token_hash` e scritture restano rifiutati.
- Guardia: il test unit confronta le tabelle lette dal codice con i grant delle migrazioni.
