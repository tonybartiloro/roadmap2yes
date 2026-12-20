# QA-1 — FEAT-2026-019 (HEAD 1617dd5)

## Esecuzione (una volta, locale)
| Comando | Esito |
|---|---|
| `npm run db:reset` | ok, migrazione `20261220300000` applicata |
| `npm run db:test` | 41 file, 4341 test, PASS |
| `npm run test:integration` (comando CI) | 64 file, 1495 passati, 2 skipped (preesistenti), exit 0 |
| e2e | non lanciati (li lancia il coordinatore con `adf verify --with-e2e`) |

Nessun test instabile osservato.

## Copertura AC
| AC | Prova |
|---|---|
| AC1 | `guests_model`: 3 `hasnt_column`, 2 `hasnt_index`, 0 corpi/argomenti trigger/viste/policy (regression guard, REV-1) ✅ |
| AC2 | `guests_model`: `guests_guard`/`guest_groups_guard` con `tgnargs = 0` su `guard_row`; `created_by`/`wedding_id` immutabili su guests e guest_groups; `guests_rls` `wedding_id` non scrivibile ✅ |
| AC3 | `core_login`: chiavi esatte di `record_seen`/`dismiss_welcome`; contratto: `STATE_COLUMNS` ✅ |
| AC4 | controllo B1 e catalogo prod: nel Release plan, a carico dello sviluppatore, non eseguibile qui (nessuna prova locale) |
| AC5 | `rg` sotto ✅ |
| AC6 | `old-client.contract`: blocco "R-18 client sullo schema senza colonne" (state, RPC, modifica/elimina/ripristina guest e gruppo) ✅ |

## AC5: `rg -n "import_batch_id|last_export_at|import_batch_idx" src tests e2e supabase/tests scripts docs`
Nessun hit in `src`, `tests`, `e2e`, `scripts`. Hit giudicati:
- `supabase/tests/guests_model.test.sql:341-358`: asserzioni di assenza (volute).
- `supabase/tests/core_login.test.sql:82`: commento "last_export_at is gone" (storia).
- `docs/.../modello-dati.md:22,571,572`: elenco migrazioni e changelog (storia).
- `docs/.../ambienti-e-rilascio.md:565,582,594,651`: sezioni R-18 e FEAT-019, rollback, changelog (storia).
Tutti ammessi. Nessun hit residuo da correggere.

## Rilettura asserzioni tolte o cambiate
- `guests_model` import_batch_id immutabile: sostituita da 4 casi `immutable_column` (created_by/wedding_id, guests e guest_groups). Non indebolita; `plan` 154 -> 167 coerente.
- Marcatore 1200 righe `last_name = 'Scala1200'`: stessa logica, stessi conteggi e limiti (1000/200/1001).
- Allowlist colonne di guests, guest_groups e audit keys: tolta solo `import_batch_id`; il test continua a fallire per ogni colonna nuova non classificata.
- `guests_rls`: tolta solo la riga `import_batch_id` non scrivibile (colonna assente); `wedding_id` resta.
- `core_login`: `last_export_at` -> `welcome_dismissed_at` (stesso intento 42501) + 2 chiavi esatte.
- Contratto: `state()` conta le righe di stato invece del timbro (il test PGRST202 pre-R-18 resta). Blocco AC9 R-18 eliminato per P3: i flussi table/link/risposta/regalo non dipendevano più dalla colonna e hanno suite proprie. Nessun indebolimento oltre le colonne.

## Finding
- QA-1 (info): AC4 e la guardia B1 restano da eseguire in produzione prima del merge, come da Release plan.

Nessun finding bloccante o maggiore.
