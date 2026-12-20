# FEAT-2026-018 — Togliere esportazione e importazione: piano di implementazione

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (AC1-AC11, B1-B5, D1-D5, approvato 2026-12-20) | design.md (finale: nessun redirect, 6 controlli visivi + e2e) | M | approvato al Gate B (2026-12-20) |

## Critical points
| Area | Cosa cambia | Costo / rischio | Reversibile? |
|---|---|---|---|
| Servizi, dipendenze | nessuno, nessuna (il CSV è codice nostro, nessun pacchetto da togliere) | gratis | — |
| Migrazione: **eccezione, una volta sola, alla regola "additiva"** (`migrate.yml:10,18-20`) | `20261220200000_drop_export_import.sql`, solo 3 righe: `drop function if exists public.import_guests(jsonb)`, `public.undo_guest_import(uuid)`, `public.record_export()`, **senza `cascade`** (una dipendenza nascosta fa fallire la migrazione invece di togliere altro). Motivo nell'intestazione del file: B5 | finestra di qualche minuto (migrate e Vercel in parallelo): il codice vecchio esporta comunque i file (`record_export` fallito è solo loggato, `export/data.ts:857-862`); importa e annulla mostrano `IMPORT_FAILED`/`UNDO_FAILED` e non scrivono (`import-actions.ts:125-137,151-155`). Codice nuovo su schema vecchio: non chiama le 3 funzioni. Entrambi gli ordini sono sicuri | sì, con una migrazione nuova che le ricrea dalle ultime definizioni (`party_only.sql:461`, `gift_reservations.sql:528`, `core.sql:1201`, grant `guests_import.sql:181-187`, `core.sql:1397`) |
| Contratto con il client vecchio | caso "client pre-R-18" in `old-client.contract.test.ts`: le 3 chiamate falliscono e i conteggi restano uguali (AC7) | — | — |
| Dati | **nessuna riga toccata.** Restano colonne `import_batch_id` (guests, guest_groups) e `last_export_at`, i 2 indici parziali (`guests_import.sql:13-14`), i trigger `guard_row('import_batch_id')` (`guests.sql:173,191`) e `private.touch_state` col ramo `'export'` ormai irraggiungibile (`core.sql:1155-1190`, D4) | nessun rischio per i dati; conteggi in prod prima e dopo (AC8) | — |
| Sicurezza e dati personali | 3 funzioni `SECURITY DEFINER` in meno; nessuna funzione cancella più invitati in modo definitivo (pgTAP senza eccezioni, AC9); l'app non produce più file con presenze e diete (dati sulla salute) | guadagno | — |
| Impatto sul resto | nessun dato né funzione condivisa; la Home smette di leggere `last_export_at` | basso | sì (codice) |
| Operazioni irreversibili | nessuna (B1: dopo il rilascio non c'è modo di scaricare i dati, scelta D1) | — | — |

## Stato attuale
- **Opzioni:** voce "Esportazione" (`src/app/(app)/altro/page.tsx:7,64-69`); pagina `altro/esporta/{page,loading,error}.tsx` su `src/features/export/*` (dati, azione `record_export`, `ExportPanel`, `download.ts`) e `src/domain/export/*` (`build.ts`, `csv.ts` `toCsv`, `last-export.ts`).
- **Home:** `STATE_COLUMNS` legge `last_export_at` (`home/data.ts:86,103,115,546`), `types.ts:2,27,69`, `model.ts:28,53,61`; riga finale con promemoria e link (`HomeScreen.tsx:78-92`).
- **Invitati:** menu Altro "Importa" ed "Esporta CSV" (`GuestsScreen.tsx:425-430`, `csvRsvp` :272-284), "Importa" nello stato vuoto (:649-665), foglio `ImportSheet` (:1026); `ExportButton.tsx`, `ImportSheet.tsx`, `ImportPreview.tsx`, `import-actions.ts`; prop `importNames` da `invitati/page.tsx:71`. Dominio `guests/csv-export.ts`, `csv-import.ts`, `gifts/csv-export.ts` (nessun altro uso, grep).
- **Eliminati di recente:** `after` obbligatorio, Persone = "Spariscono anche dalle esportazioni." (`RecentlyDeleted.tsx:81,131,200,211`).
- **DB:** le 3 funzioni (`guests_import.sql:53,146`, ridefinite in `rsvp.sql:571`, `party_only.sql:461`, `gift_reservations.sql:528`; `core.sql:1201`). Unica eccezione alla regola "nessuna funzione cancella invitati": `undo_guest_import` (`guests_model.test.sql:332-333`, `rsvp_model.test.sql:355`).
- **Indirizzo sconosciuto oggi:** da non loggati il proxy manda ogni pagina privata al login (`src/features/auth/guards.ts:120-123`, redirect a `/accesso`); da loggati Next risponde 404 con la sua pagina predefinita, perché non c'è un `not-found.tsx` di radice né in `(app)` (stesso comportamento già provato da `e2e/other-costs.spec.ts:498-502`).

## Soluzione
1. **DB (T1).** La migrazione dei Critical points; `npm run db:types` (spariscono solo le 3 funzioni). pgTAP: `hasnt_function` per le 3 firme in `core_schema`; una sola regola "nessuna funzione in `public`/`private` cancella invitati, gruppi o tavoli" **senza eccezioni** (`guests_model:329-333`, la più larga; quella di `rsvp_model:355` si toglie, QA-3); nessuna funzione cita `import_batch_id` nel corpo (il trigger lo riceve come argomento): prova strutturale che le righe importate sono uguali alle altre (AC9), **vista rossa prima della migrazione** perché non sia vuota.
2. **App (T2).** Si eliminano i moduli export/import elencati in Stato attuale (grep prima di ogni eliminazione, DES-10). Opzioni senza la voce e senza `Download`. `/altro/esporta` sparisce e basta: nessun redirect, nessuna modifica a `next.config.ts` (D2, Gate B). Home senza riga, campo `lastExport`/`lastExportAt` e colonna nella select. Invitati: menu senza le 2 voci, niente `sheet.kind "import"`, `csvRsvp`, `importNames`; stato vuoto "Aggiungili uno alla volta." con il solo "Aggiungi invitato" (D3). `RecentlyDeleted`: `after?: string`, Persone senza `after`, descrizione composta con `filter(Boolean).join(" ")` → "Non si può annullare." (D5). Si tengono `menuActions`/`emptyExtra` (DES-7: punti di estensione generici, toglierli non serve allo scopo). Commenti che parlano di CSV/import nei file toccati: riscritti.
3. **Test (T1-T3).** Si eliminano i file dedicati; negli altri test solo le asserzioni su export/import (ARC-3), elenco in Tasks.

## Alternative considerate
| Opzione | Pro | Contro | Perché no |
|---|---|---|---|
| Tenere le 3 funzioni (solo codice) | migrazione additiva | 3 `SECURITY DEFINER` morte, una che cancella invitati; regola pgTAP con eccezione | D4, sicurezza |
| Due PR (codice, poi drop) | nessuna finestra | doppio CI, deploy e review; la finestra non mette a rischio niente | ARC-1 |
| Togliere anche colonne, indici e `touch_state` | schema pulito | irreversibile; tocca trigger, test di immutabilità e allowlist (`guests_model.test.sql:86,263-276,300,306`, `guests_rls.test.sql:122`, `qa_sala_sposi_security.test.sql:332`) e la funzione dietro `record_seen` | ARC-2, D4 |
| Redirect 308 a `/altro` (piano F2) | nessun vicolo cieco per un segnalibro | una regola da tenere per una funzione mai usata | D2, cambiata al Gate B |
| Pagina "non trovata" per tutta l'app | serve a ogni URL sbagliato | funzione nuova, fuori scope | D2 |

## Rischi
| Rischio | Prob. | Impatto | Mitigazione |
|---|---|---|---|
| Si toglie un'asserzione che proteggeva altro (oracolo export in test RSVP/RLS) | media | medio | elenco puntuale in T1/T3; QA rilegge ogni asserzione tolta (T5) |
| Una dipendenza nascosta dalle 3 funzioni | bassa | basso | nessun `cascade`; grep: nessuna chiamata nelle migrazioni |
| Testo residuo che nomina export/import | media | basso | controllo di AC6 (Test plan) |
| Un'importazione della coppia proprio nella finestra | bassa | basso | messaggio d'errore, nulla scritto (B5) |
| Un segnalibro su `/altro/esporta` mostra la 404 di Next, in inglese | bassa (mai usata) | basso | accettato al Gate B; la barra del browser riporta all'app |
| CI rossa su `test:integration` non lanciato in locale (lezione R-17) | media | medio | obbligatorio in locale prima della PR |

## Steps
| Step | Tasks | Cosa può vedere o verificare lo sviluppatore |
|---|---|---|
| S1 | T1 ∥ T2 ∥ T3 | in locale: Opzioni senza Esportazione, `/altro/esporta` → 404, Home senza riga, menu e stato vuoto di Invitati, Eliminati senza la frase; `db:test`, `test:integration`, unit ed e2e verdi |
| S2 | T4, poi T5 | Guida senza pagina Esportazione; nota su ADR-0002; report QA con il controllo dei testi e delle asserzioni tolte |

## Tasks
| # | Task | Owner | File (posseduti) | Dipende da | AC |
|---|---|---|---|---|---|
| T1 | Migrazione, tipi, pgTAP, allowlist, test di integrazione e accettazione. **Elimina** `supabase/tests/guests_import.test.sql`, `tests/integration/export.data.test.ts`. **Ritocchi:** `rsvp_model.test.sql:314-355` (via la sezione undo, :355 compresa: QA-3), `rsvp_lifecycle.test.sql` (`lc_imp` :89-98 diventa un inserimento semplice di una persona nel gruppo; restano i casi :234, :319 e il controllo fra due matrimoni :356; si tolgono solo i casi con undo :239, :324: QA-2), `party_only.test.sql:184-202` (solo la metà import), `core_login.test.sql:80`, `guests_model.test.sql:329-333` (senza eccezione + asserzione `import_batch_id`), `core_schema.test.sql:24,26,36` (+ `hasnt_function`), `qa_catalog_matrix.test.sql:112,119`, `matrix.ts:509,520-521`, `old-client.contract.test.ts:337-351` (resta `create_guest_family`; nuovo blocco "client pre-R-18" + caso AC9 con scelta del regalo, PO-1), `rls-api.test.ts:825-845`, `location-costs.test.ts:1039`, `rsvp.couple.test.ts:495-498`, `rsvp.actions.test.ts:319-342`, `home.data.test.ts:397-411` (e la lettura di `last_export_at` :170), `core.rls-api.test.ts:247` | developer | `supabase/migrations/20261220200000_drop_export_import.sql` (nuovo); `src/lib/supabase/database.types.ts`; i file di test elencati | — | AC7-AC10 |
| T2 | Codice dell'app e test unitari. **Elimina** `src/app/(app)/altro/esporta/` (3), `src/features/export/` (8), `src/domain/export/` (6), `src/domain/guests/csv-export(.test).ts`, `csv-import(.test).ts`, `src/domain/gifts/csv-export(.test).ts`, `src/features/guests/` `ExportButton.tsx`, `ImportSheet.tsx`, `ImportPreview.tsx`, `import-actions(.test).ts`, `import.test.tsx`, `import-preview.test.tsx`. **Modifica** secondo Soluzione 2 | developer | `src/app/(app)/altro/page.tsx`, `invitati/page.tsx`; `src/features/home/` `data.ts`, `types.ts`, `model.ts`, `model.test.ts`, `HomeScreen.tsx`, `HomeScreen.test.tsx`; `src/features/guests/` `GuestsScreen.tsx`, `RecentlyDeleted.tsx`, `components.test.tsx` (mock :51, flusso :1397-1401, test nuovi AC4-AC6), `room.test.tsx` (mock :60) | — | AC1-AC6 |
| T3 | Spec e2e. **Elimina** `e2e/export.spec.ts`, `invitati.import.mobile.spec.ts`, il test `home.time.spec.ts:93-111` (sostituito dal caso AC3 a 3 stati, QA-1). **Ritocchi:** `altro.spec.ts:35` (+ casi AC1 ordine e AC2 404/login), `/altro/esporta` tolta dagli elenchi delle rotte `cache.spec.ts:25`, `a11y.spec.ts:140`, `login.spec.ts:36`, `guida.spec.ts:184`, `home.spec.ts:210-215`, `invitati.desktop.spec.ts:263-287`, `invitati.mobile.spec.ts:358` (conferma esatta "Non si può annullare."), `invitati.party.spec.ts:391-443`, `rsvp.tools.spec.ts:363-464`, `rsvp.invitati.spec.ts:374-400`, `location-costs.spec.ts:1083-1085`, `themes.spec.ts:234-241,441-447`, `degraded.spec.ts` (passi export in :347-388 e :753-790, test interi :496, :587, :702; helper `party` CSV :982-996 e i suoi usi in :1019, :1054, che tengono le altre asserzioni); commento `support/seed.ts:268` | qa-engineer | i file e2e elencati | — | AC1-AC6, AC10 |
| T4 | Documentazione (piano sotto) | technical-writer | `docs/functional/*` elencati, `docs/technical/*`, `docs/adr/0002-dati-personali-invitati.md`, `README.md` | T2 | AC11 |
| T5 | QA: suite complete, controllo testi (AC6), link della Guida (AC11), rilettura delle asserzioni tolte (AC10, in particolare `rsvp_lifecycle` e `rsvp_model`), i controlli visivi di `design.md` in chiaro e scuro (PD-1) | qa-engineer | `reviews/` | T1-T4 | AC1-AC11 |

**In parallelo:** T1 ∥ T2 ∥ T3 (file disgiunti; il typecheck passa solo con tutti e tre); poi T4, poi T5.

## Test plan
| Livello | Cosa | Casi (anche limite) | AC | Owner |
|---|---|---|---|---|
| Unit | Home | nessuna riga, promemoria o link `/altro/esporta` con dati completi e con "nessuna data" | AC3 | developer |
| Unit | Invitati (`components.test.tsx`) | menu Altro: voci esatte e in ordine con scrittura, con risposte e in sola lettura (2 voci); stato vuoto senza invitati e con solo i due sposi: titolo, "Aggiungili uno alla volta.", un solo pulsante; Eliminati: elemento Persone senza nota, conferma "Non si può annullare." esatta (niente spazio finale), gruppi e tavoli invariati | AC4-AC6 | developer |
| pgTAP | `guests_model`, `core_schema`, `qa_catalog_matrix` | `hasnt_function` per le 3 firme; una sola regola: nessuna funzione cancella invitati, gruppi o tavoli (zero eccezioni); nessun corpo cita `import_batch_id` (rossa prima della migrazione, verde dopo); una voce rimasta in un'allowlist fa fallire | AC7, AC9 | developer |
| Acceptance | `old-client.contract` (DB vero) | client pre-R-18: `import_guests`, `undo_guest_import`, `record_export` → `PGRST202` (funzione assente) su ciascuna; conteggi di invitati e gruppi e `last_export_at` uguali prima e dopo; riga con `import_batch_id` (inserita col service role, dati finti): modifica, elimina, ripristina, al tavolo, link, risposta e "Lo regalo io" col token del link (PO-1) | AC7, AC9 | developer |
| E2E | `altro.spec`, `home.time.spec`, `invitati.*`, `guida.spec` | voci di Opzioni nell'ordine di AC1; `/altro/esporta` da loggati → 404, da non loggati → il normale invio a `/accesso` (QA-6, D2 del Gate B); Home con `last_export_at` scritto col service role a null, oggi, 60 giorni fa → niente "ultimo export", promemoria o "Esporta i dati" (QA-1); Invitati come sopra | AC1-AC5, AC11 | qa-engineer |
| Suite | tutto | prima della PR, in locale: `adf verify --with-e2e`, `npm run db:test` e **`npm run test:integration`** (`adf verify` non lo lancia, la CI sì: lezione R-17), con `npm run db:reset` prima | AC10 | developer |
| QA | testi, link, letture (T5) | AC6: `rg -ni "esport\|importa([rtz]\|\b)\|\bcsv\b\|\bjson\b\|copia di sicurezza\|scarica\|file salvato" src docs/functional` senza `*.test.*`, `database.types.ts` e le tabelle di storico della Guida (PO-2); i `JSON` del codice sono attesi, resta solo testo visibile; il pattern esclude "importo", "importi", "importante". AC3: `rg last_export_at src` solo in `database.types.ts`. AC11: script una tantum nello scratchpad, ogni `](…md)` e `/guida/<slug>` di `docs/functional` esiste (QA-5). AC10: ogni asserzione tolta testava solo export/import. I controlli visivi di `design.md`, chiaro e scuro (PD-1) | AC3, AC6, AC10, AC11 | qa-engineer |
| Prod | conteggi (AC8) | vedi Release plan | AC8 | sviluppatore |

## Documentation plan
| Tipo | Destinazione | Cosa cambia |
|---|---|---|
| Funzionale (Guida) | elimina `esportazione.md`; allinea `README.md`, `panoramica.md`, `opzioni.md`, `invitati.md`, `percorso.md`, `conferme-di-presenza.md`, `lista-nozze.md` e anche `scelte.md:111` ("CSV degli invitati"); nessun link a `esportazione.md` o a sezioni sparite; righe di storico intatte, una riga nuova per la rimozione (B4); via anche le frasi sull'assenza di export/import (es. `lista-nozze.md:181`, PO-2); nessuna promessa di copia (B1) | AC6, AC11 |
| Tecnico | `modello-dati.md` (funzioni tolte; colonne e `touch_state` restano, non più scritte), `sicurezza.md` (DEFINER in meno, regola senza eccezioni), `architettura.md` (moduli tolti), `sviluppo-locale-e-test.md` (suite tolte), `ambienti-e-rilascio.md` (:221 non rimanda più all'export; sezione R-18 con l'eccezione additiva, i conteggi e il rollback); `README.md` del repo (:3, :26) | P1 |
| ADR | `0002-dati-personali-invitati.md`: nota datata "superata in parte da R-18 (2026-12-20)". Nessun ADR nuovo: l'eccezione è una volta sola, scritta qui, nella migrazione e in `ambienti-e-rilascio.md`; gli ADR 0003-0008 restano storia | — |

## Release plan
- **Percorso:** S1 e S2 in **una sola PR**; PR → merge → produzione (il merge pubblica: **sì**); la Preview ha lo schema vecchio ed è sicura (il codice nuovo non chiama le 3 funzioni).
- **Prima del merge (AC8),** lo sviluppatore (QA non tocca la produzione) esegue in sola lettura, dentro `begin read only;` … `rollback;`, solo aggregati (nessun dato personale nell'output), annotando l'ora:
  - `select now() as at, (select count(*) from public.guests) as guests, (select count(*) from public.guests where deleted_at is null) as guests_live, (select count(*) from public.guests where import_batch_id is not null) as guests_imported, (select count(*) from public.guest_groups) as groups, (select count(*) from public.guest_tables) as tables, (select count(*) from public.rsvp_links) as rsvp_links, (select count(*) from public.rsvp_responses) as responses, (select count(*) from public.tasks) as tasks, (select count(*) from public.budget_items) as budget_items, (select count(*) from public.payments) as payments, (select count(*) from public.other_costs) as other_costs, (select count(*) from public.gift_items) as gift_items, (select count(*) from public.gifts_received) as gifts_received, (select count(*) from public.gift_reservations) as gift_reservations, (select count(*) from public.user_wedding_state where last_export_at is not null) as last_export_set;`
  - `select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('import_guests', 'undo_guest_import', 'record_export');` → 3 righe.
- **Migrazioni:** `migrate.yml` al push su `main`, in parallelo al deploy; finestra in Critical points.
- **Feature flag:** nessuno.
- **Rollback:** `vercel promote` del deploy precedente (dallo sviluppatore): l'export funziona senza la data, importa e annulla danno errore. Per riaverli del tutto: una migrazione nuova che ricrea le 3 funzioni con i loro grant (Critical points). Nessun dato da ripristinare.
- **Dopo il deploy:** `migrate` verde; le 2 query: catalogo → 0 righe, conteggi uguali (se la coppia ha usato l'app nel frattempo, le differenze devono spiegarsi con righe create o eliminate dopo l'ora annotata); `/altro/esporta` → 404; log Vercel puliti; prova dello sviluppatore su Opzioni, Home e Invitati.

## Decisions
| # | Decisione | Da | Data |
|---|---|---|---|
| P1 | Una migrazione con i 3 `drop function if exists`, firme esatte, senza `cascade`: eccezione unica alla regola additiva | sviluppatore (D4), architect | 2026-12-20 |
| P2 | Nessun redirect: `/altro/esporta` risponde come ogni indirizzo sconosciuto (404 da loggati, login da non loggati) | sviluppatore (D2, Gate B) | 2026-12-20 |
| P3 | AC9 provato da pgTAP strutturale + un caso d'accettazione con una riga che ha `import_batch_id`, non da un'importazione | architect | 2026-12-20 |
| P4 | `menuActions`/`emptyExtra` restano (DES-7) | architect | 2026-12-20 |

## Change log
| Data | Cambio | Perché | Approvato da |
|---|---|---|---|
| 2026-12-20 | Round F2: `home.time` export test eliminato e sostituito dal caso AC3 a 3 stati; `lc_imp` riscritto, tolti solo i casi undo; una sola regola di cancellazione (in `guests_model`), asserzione `import_batch_id` vista rossa prima; `PGRST202`; 308 con e senza sessione; regalo nel caso AC9; controlli di testi, link e letture con `rg`; conteggi AC8 estesi e in transazione read-only; 7 controlli visivi | `reviews/plan-qa.md` (QA-1..8), `plan-designer.md` (PD-1, PD-2), `plan-po.md` (PO-1, PO-2) | architect |
| 2026-12-20 | Gate B: niente redirect da `/altro/esporta`, nessuna modifica a `next.config.ts`; e2e su 404 da loggati e login da non loggati; rotta tolta dagli elenchi; controllo visivo 2 tolto da `design.md` | la funzione non è mai stata usata (D2 cambiata) | sviluppatore |

## Outcome
- **In produzione il 2026-12-20**: PR #27 (squash 74ea29e); CI verde al primo giro. Migrate ok; le 3 funzioni non esistono più; i conteggi in sola lettura prima e dopo il rilascio sono identici (AC8). Deploy dpl_FmGoveoaEh2U8qfvVkfkCzHMsg1H READY, nessun errore runtime.
- **Modifiche rispetto al piano iniziale**: al Gate B lo sviluppatore ha tolto il redirect di `/altro/esporta` (funzione mai usata): ora l'indirizzo risponde 404.
- **Seguiti**: le colonne `import_batch_id` e `last_export_at` e il ramo `'export'` di `private.touch_state` restano inutilizzati; si possono togliere in una pulizia futura, che sarebbe irreversibile. Lo stato vuoto di Persone non è stato visto nel browser: è coperto dai test.
