# FEAT-2026-019 — decision log

<!-- One section per phase transition, stop, step update or discussion round: who decided what, and why, in a few lines. Details stay in reviews/ and in the commits. Length target: method → Keep files short. -->

## F0 intake — 2026-12-20
- Request: sviluppatore 2026-12-20, dopo R-18: "prima di r-16 (che ti darò io il via) fai questo -> Pulizia futura: le colonne import_batch_id e last_export_at sono rimaste nel database ma non le usa più nessuno. Toglierle non si potrebbe annullare". Lo sviluppatore chiede la rimozione sapendo che è irreversibile.
- Contesto: colonne `guests.import_batch_id`, `guest_groups.import_batch_id` (`20261202100000_guests.sql:40,90`), indici parziali `guests_import_batch_idx`, `guest_groups_import_batch_idx` (`20261202200000_guests_import.sql:13-14`), trigger `guard_row('import_batch_id')` (`20261202100000_guests.sql:173,191`), `user_wedding_state.last_export_at` (`20261201100000_core.sql:219`) e il ramo `'export'` di `private.touch_state` che restituisce anche `last_export_at` (`:1176-1187`, usata da `record_seen`, `dismiss_welcome`). Riferimenti nei test: `database.types.ts`, `old-client.contract.test.ts`, pgTAP `qa_sala_sposi_security`, `guests_rls`, `guests_model`, `core_login`, e2e `home.time.spec.ts`. Produzione (sola lettura 2026-12-20 13:40 UTC): 0 invitati con `import_batch_id`, 0 stati con `last_export_at` → nessun dato reale perso.
- Fuori roadmap (pulizia richiesta direttamente); R-16 parte solo al via dello sviluppatore.
- Housekeeping: FEAT-2026-018 chiusa su `chore/close-FEAT-2026-018` (608b989), base di questo branch.
- Size: S — una migrazione che toglie 3 colonne, 2 indici, sistema 2 trigger e `touch_state`; test del database; nessuna UI.
- Team: product-owner, architect, developer, reviewer, qa-engineer, technical-writer.
- F1-F2 (S): brief (product-owner, AC1-AC6, D1, B1, Q1 proposta: nessuna copia) e piano (architect, nessuna obiezione di fattibilità). Coordinatore: copertura AC verificata sul piano; la sezione R-18 di ambienti-e-rilascio conta come storico per AC5. Tappa unica requisiti + piano.
- Gate A+B 2026-12-20 (S): lo sviluppatore approva requisiti e piano ("Sì, approvo"); Q1 decisa: nessuna copia.
- F3: T1 b0d936a (migrazione, tipi, pgTAP, contratto; 13 asserzioni rosse prima della migrazione), T2 bb69959 (e2e), review code-1 approvata (3 note), T3 docs 1617dd5, T4 QA qa-1 1e234bb (nessun finding). adf verify --with-e2e pass (contenuto e8e577ff6827): e2e 690 pass. Pronto al rilascio; B1 da controllare in prod prima del merge.
- Gate C 2026-12-20: lo sviluppatore approva PR e merge su main se la CI è verde ("Sì, PR e merge"), con il controllo B1 prima del merge.
- CI PR #28: job db fallito 2 volte (anche al re-run) su tests/acceptance/gift-reservations.test.ts: tutti i 25 test passano, scade l'afterAll (30 s) che faceva una `docker exec psql` per ogni chiave. Già visto al primo giro di R-17. Il coordinatore raggruppa le delete in una sola chiamata (cleanupAttempts e afterAll dei regali); i 6 file che lo usano passano in locale (126).
