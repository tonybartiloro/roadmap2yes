# FEAT-2026-019 — Togliere le colonne di export e import: piano di implementazione

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (AC1-AC6, B1-B2, D1) | N/A (nessuna UI) | S | approvato (Gate A+B, 2026-12-20) |

## Critical points
| Area | Cosa cambia | Costo / rischio | Reversibile? |
|---|---|---|---|
| Servizi, dipendenze | nessuno, nessuna | gratis | — |
| Migrazione: **seconda eccezione alla regola "additiva"** (`migrate.yml:10,19`, `ambienti-e-rilascio.md:186`), decisa in D1 | `20261220300000_drop_export_import_columns.sql`: `touch_state` senza export, 2 trigger senza argomenti, 2 `drop index`, 3 `drop column`, **senza `cascade` né `if exists`**: una dipendenza imprevista o uno schema diverso fanno fallire la migrazione invece di togliere altro | lock brevissimo su 3 tabelle piccole; finestra di rilascio sicura in entrambi gli ordini (Release plan) | **no per i dati** (D1); lo schema si può ricreare con una migrazione nuova, i valori no (sono tutti vuoti, B1) |
| Dati personali | nessuno: le colonne sono un uuid tecnico e una data; 0 valori in produzione (log F0) | nessuna perdita | — |
| Sicurezza | RLS, policy e grant invariati; i grant di colonna spariscono con le colonne (nessuno le nominava: `guests.sql:247-256`) | nessuno | — |
| Impatto sul resto | `record_seen`/`dismiss_welcome` restituiscono 3 chiavi invece di 4 (B2: la Home ne legge 3, `home/data.ts:97-108`). **Rollback del codice solo verso un deploy R-18 o successivo**: il codice pre-R-18 legge `last_export_at` e la Home andrebbe in errore | basso | sì (codice) |
| Operazioni irreversibili | i 3 `drop column` (D1). Guardia B1 in sola lettura subito prima del merge: se un conteggio non è 0 ci si ferma | — | no |

## Stato attuale
- **Colonne e indici:** `guests.import_batch_id` (`20261202100000_guests.sql:40`), `guest_groups.import_batch_id` (:90), `user_wedding_state.last_export_at` (`20261201100000_core.sql:219`); indici parziali (`20261202200000_guests_import.sql:13-14`). Nessuna vista nello schema (grep `create view`: nessun risultato).
- **Trigger:** `guests_guard` e `guest_groups_guard` = `before update … private.guard_row('import_batch_id')` (`guests.sql:172-173,190-191`). `guard_row` confronta `to_jsonb(old/new)` sulle colonne `id`, `wedding_id`, `created_at`, `created_by` più `tg_argv` (`core.sql:74-91`): l'argomento è testo, Postgres non lo lega alla colonna, quindi il drop non fallirebbe ma lascerebbe un nome morto (AC1). Senza argomenti i trigger proteggono ancora le 4 colonne di base (AC2).
- **`private.touch_state(p_kind text) returns jsonb`**, plpgsql, `security definer`, `search_path = pg_catalog, pg_temp`, definita una volta sola (`core.sql:1155-1191`, nessuna ridefinizione nelle migrazioni). Ramo `'export'` (:1176-1178) irraggiungibile da R-18 (`record_export` tolta); il jsonb restituito contiene `last_export_at` (:1187). Nessun grant: schema `private` chiuso (`core.sql:30,37`); la chiamano `record_seen` (:1194) e `dismiss_welcome` (:1208), definer.
- **Corpi di funzione:** in `public`/`private` nessuno nomina `import_batch_id` (`guests_model.test.sql:335-338`); `last_export_at` solo in `touch_state`.
- **Codice in produzione (R-18, `main`):** `src/` nomina le colonne solo in `database.types.ts:342-389,782-789`; la Home legge `STATE_COLUMNS` senza `last_export_at` (`home/data.ts:85`) e valida solo 3 chiavi (:97-108). Nessun `select` esplicito delle colonne, nessuna scrittura (AC6).
- **Test che le nominano:** pgTAP `guests_model.test.sql:79,86-87,263-276,300,306,333-338`, `guests_rls.test.sql:122`, `qa_sala_sposi_security.test.sql:332`, `core_login.test.sql:81`; `old-client.contract.test.ts:924-933,957-1023`; e2e `home.time.spec.ts:8,93-120`.

## Soluzione
1. **Migrazione (T1)**, in quest'ordine, così ogni stato intermedio resta compatibile con il codice R-18:
   1. intestazione: perché (D1), seconda eccezione alla regola additiva, niente `cascade`, rollback;
   2. `create or replace function private.touch_state(p_kind text) returns jsonb`, stessi attributi; corpo identico senza il ramo `'export'` e senza la chiave `last_export_at` (`'seen'` → visita, altrimenti → benvenuto, come oggi). `create or replace` mantiene proprietario e privilegi; `record_seen`/`dismiss_welcome` non si toccano;
   3. `drop trigger` + `create trigger` con **lo stesso nome** per `guests_guard` e `guest_groups_guard`, `before update … execute function private.guard_row()`: stesso nome = stesso ordine di esecuzione dei trigger;
   4. `drop index public.guests_import_batch_idx`, `public.guest_groups_import_batch_idx`;
   5. `alter table … drop column` per le 3 colonne.
2. **Tipi:** `npm run db:types` (spariscono solo le 3 colonne).
3. **pgTAP, prima rossi e poi verdi:** `hasnt_column` ×3, `hasnt_index` ×2; nessun corpo in `public`/`private` nomina `import_batch_id|last_export_at` (estende `guests_model:333-338`); nessun argomento di trigger e nessuna vista/policy (`pg_views.definition`, `pg_policies.qual/with_check`) li nomina; `guests_guard` e `guest_groups_guard` esistono con `tgnargs = 0` e chiamano `guard_row`; da superutente `update … set created_by` / `wedding_id` su guests e guest_groups → `immutable_column` (AC2: il caso sostituisce quello di `import_batch_id`, `guests_model:86`); le chiavi di `record_seen()` e `dismiss_welcome()` sono esattamente le 3 di B2 (AC3).

## Alternative considerate
| Opzione | Pro | Contro | Perché no |
|---|---|---|---|
| Lasciare tutto (D4 di R-18) | zero rischio | schema e test con pezzi morti | D1 |
| Guardia B1 dentro la migrazione (`raise` se c'è un valore) | blocca anche un valore comparso dopo il controllo | lo staging (dati finti) potrebbe averne e resterebbe bloccato; da R-18 nessuno può scrivere le colonne (nessun grant, nessuna funzione) | controllo in sola lettura prima del merge, come chiede B1 |
| Solo `drop column`, trigger lasciati con l'argomento | migrazione più corta | nome morto nei trigger (AC1) | AC1 |

## Rischi
| Rischio | Prob. | Impatto | Mitigazione |
|---|---|---|---|
| Una dipendenza nascosta (vista, policy, statistica) | bassa | basso | niente `cascade`: la migrazione fallisce e non si toglie altro; catalogo controllato in pgTAP |
| Un valore compare prima del merge | molto bassa | medio | controllo B1 subito prima del merge |
| Rollback del codice verso un deploy pre-R-18 | bassa | medio | Release plan: solo deploy R-18 o successivi |
| CI rossa su `test:integration` non lanciato in locale (lezione R-17) | media | medio | obbligatorio in locale prima della PR |
| Un'asserzione tolta proteggeva anche altro | bassa | medio | ogni asserzione è sostituita o motivata (Tasks); QA le rilegge |

## Steps
| Step | Tasks | Cosa può verificare lo sviluppatore |
|---|---|---|
| S1 | T1 ∥ T2 | in locale: `db:test`, `test:integration`, e2e verdi; Home con Novità e benvenuto come prima |
| S2 | T3, poi T4 | documentazione allineata; report QA con il controllo `rg` di AC5 |

## Tasks
| # | Task | Owner | File (posseduti) | Dipende da | AC |
|---|---|---|---|---|---|
| T1 | Migrazione (Soluzione 1), `db:types`, pgTAP (Soluzione 3). **Ritocchi:** `guests_model` :79 commento, :86-87 → casi `immutable_column` su `created_by`/`wedding_id` di guests e guest_groups, :263-276 il marcatore delle 1200 righe diventa `last_name = 'Scala1200'`, :300 e :306 via `import_batch_id` dalle allowlist, :333-338 esteso ai controlli di catalogo; `guests_rls:122` tolta (la colonna non c'è più; l'immutabilità di `wedding_id` resta a :123); `qa_sala_sposi_security:332` via `import_batch_id`; `core_login:81` → `set welcome_dismissed_at = null` (stesso intento: lo stato non si scrive direttamente) + chiavi esatte di `record_seen`/`dismiss_welcome`; `plan(n)` aggiornati. `old-client.contract.test.ts`: nel blocco pre-R-18 (:926-955) `state()` conta le righe di `user_wedding_state` invece di leggere `last_export_at`; il blocco AC9 di R-18 (:957-1023) si **elimina** (la colonna non esiste più; modifica, elimina, ripristina, tavolo, link e regalo sono coperti dalle loro suite); nuovo blocco "client R-18 sullo schema senza colonne" (AC6): `select` di `STATE_COLUMNS`, risposte di `record_seen`/`dismiss_welcome` con le 3 chiavi, modifica ed eliminazione/ripristino di un invitato e di un gruppo | developer | `supabase/migrations/20261220300000_drop_export_import_columns.sql` (nuovo); `src/lib/supabase/database.types.ts`; i 4 file pgTAP; `tests/acceptance/old-client.contract.test.ts` | — | AC1-AC4, AC6 |
| T2 | E2E: **elimina** il test `home.time.spec.ts:93-120` e la riga :8 della mappa AC (l'input che variava non esiste più; l'assenza della riga export resta in `HomeScreen.test.tsx:313`); via `serviceClient` dall'import (:12) | qa-engineer | `e2e/home.time.spec.ts` | — | AC5 |
| T3 | Documentazione (piano sotto) | technical-writer | `docs/technical/modello-dati.md`, `ambienti-e-rilascio.md`, `sviluppo-locale-e-test.md` | T1 | AC5 |
| T4 | QA: suite complete, `rg` di AC5, rilettura delle asserzioni tolte o cambiate | qa-engineer | `reviews/` | T1-T3 | AC1-AC6 |

**In parallelo:** T1 ∥ T2 (file disgiunti); poi T3, poi T4.

## Test plan
| Livello | Cosa | Casi (anche limite) | AC | Owner |
|---|---|---|---|---|
| pgTAP | catalogo | 3 colonne e 2 indici assenti; 0 corpi di funzione, argomenti di trigger, viste e policy che li nominano; **visti rossi prima della migrazione** | AC1 | developer |
| pgTAP | guardie | `guests_guard`/`guest_groups_guard` con 0 argomenti; `created_by` e `wedding_id` immutabili da superutente su entrambe; casi esistenti di grant e RLS verdi | AC2 | developer |
| pgTAP + integration | stato utente | `core_login` (prima/seconda visita, benvenuto, chiavi esatte); `core.rls-api.test.ts:242-246`, `home.data.test.ts` invariati e verdi | AC3 | developer |
| Acceptance | `old-client.contract` | client pre-R-18 (`record_export` → `PGRST202`, nulla cambia); client R-18 come in T1 | AC6 | developer |
| E2E | `home.spec`, `home.time.spec` | Novità e card di benvenuto come prima; il test export tolto | AC3 | qa-engineer |
| Suite | tutto | prima della PR, in locale: `npm run db:reset`, `npm run db:test`, **`npm run test:integration`** (`adf verify` non lo lancia, la CI sì), `adf verify --with-e2e` | AC1-AC6 | developer |
| QA | testi | `rg -n "import_batch_id\|last_export_at\|import_batch_idx" src tests e2e supabase/tests docs`: solo righe di storia (changelog e elenco migrazioni di `modello-dati.md`, sezione R-18 di `ambienti-e-rilascio.md`) | AC5 | qa-engineer |
| Prod | conteggi e catalogo | Release plan | AC1, AC4 | sviluppatore |

## Documentation plan
| Tipo | Destinazione | Cosa cambia |
|---|---|---|
| Funzionale | — | nessuno (nessun cambio visibile) |
| Tecnico | `modello-dati.md` | riga nuova nell'elenco migrazioni (:21); `user_wedding_state` (:52) senza "ultimo export" né nota; `guests` (:96) senza la frase su `import_batch_id`; riga di changelog; righe di storia intatte |
| Tecnico | `ambienti-e-rilascio.md` | :186 "unica eccezione" → due eccezioni (R-18 e FEAT-2026-019); sezione "Rilascio FEAT-2026-019": controllo B1, conteggi, catalogo, rollback solo verso deploy R-18 o successivi; la sezione R-18 resta com'è (storia) |
| Tecnico | `sviluppo-locale-e-test.md` | riga di changelog (test aggiornati, test e2e export tolto). `architettura.md`, `sicurezza.md`: nessun cambio (nessun modulo né regola nuova) |
| ADR | — | non serve: la regola "un cambio distruttivo richiede un piano separato e revisionato" (`ambienti-e-rilascio.md:186`) è rispettata da questo piano |

## Release plan
- **Percorso:** una PR; PR → merge → produzione (il merge pubblica: **sì**, `project.md → deploy`). Il codice di questa PR cambia solo tipi, test e documentazione: l'app in produzione resta R-18. La Preview usa lo staging con lo schema vecchio: nessun effetto.
- **Subito prima del merge (B1, AC4),** lo sviluppatore esegue in sola lettura, dentro `begin read only;` … `rollback;`, solo aggregati, annotando l'ora:
  - `select now() as at, (select count(*) from public.guests) as guests, (select count(*) from public.guest_groups) as groups, (select count(*) from public.user_wedding_state) as states, (select count(*) from public.guests where import_batch_id is not null) as guests_batch, (select count(*) from public.guest_groups where import_batch_id is not null) as groups_batch, (select count(*) from public.user_wedding_state where last_export_at is not null) as states_export;` → le ultime 3 devono essere **0**, altrimenti **stop e si chiede allo sviluppatore** (B1).
  - Catalogo: `select (select count(*) from information_schema.columns where table_schema = 'public' and ((table_name in ('guests', 'guest_groups') and column_name = 'import_batch_id') or (table_name = 'user_wedding_state' and column_name = 'last_export_at'))) as cols, (select count(*) from pg_indexes where schemaname = 'public' and indexname in ('guests_import_batch_idx', 'guest_groups_import_batch_idx')) as idx, (select count(*) from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and prosrc ~* 'import_batch_id|last_export_at') as fn, (select count(*) from pg_trigger where encode(tgargs, 'escape') ~ 'import_batch_id') as trg;` → prima 3, 2, 1, 2.
- **Migrazioni:** `migrate.yml` al push su `main`, in parallelo al deploy. Entrambi gli ordini sono sicuri: il codice R-18 e quello nuovo non leggono né scrivono le colonne; ogni stato intermedio della migrazione è compatibile (ordine in Soluzione 1).
- **Feature flag:** nessuno.
- **Rollback:** codice con `vercel promote` (dallo sviluppatore) **solo verso un deploy R-18 o successivo** (dpl_FmGoveoaEh2U8qfvVkfkCzHMsg1H o dopo). Schema: una migrazione nuova può ridare colonne nullable, indici, argomenti dei trigger e ramo di `touch_state`; i valori non tornano (erano tutti vuoti).
- **Dopo il deploy:** `migrate` verde; la query dei conteggi con le prime 3 colonne uguali (differenze solo per righe create o eliminate dopo l'ora annotata); il catalogo → 0, 0, 0, 0; log Vercel puliti; lo sviluppatore apre la Home (Novità come prima).

## Decisions
| # | Decisione | Da | Data |
|---|---|---|---|
| P1 | Una migrazione: `touch_state`, trigger, indici, colonne in quest'ordine; niente `cascade` né `if exists` | architect (D1) | 2026-12-20 |
| P2 | Guardia B1 come controllo in sola lettura prima del merge, non dentro la migrazione | architect | 2026-12-20 |
| P3 | Il test e2e export di `home.time` e il blocco AC9 di R-18 nel contratto si eliminano; l'AC6 ha un blocco nuovo nel contratto | architect | 2026-12-20 |

## Change log
| Data | Cambio | Perché | Approvato da |
|---|---|---|---|

## Outcome
- **In produzione il 2026-12-20**: PR #28 (squash 77ef442). Prima del merge il controllo B1 era 0/0/0. Dopo: le colonne, gli indici e i riferimenti nelle funzioni non ci sono più e i conteggi sono identici. Deploy dpl_F8zMENNLVHELZGUfDUnkWaHB5ZH5 READY.
- **Fuori piano**: il job db della CI è fallito due volte su `gift-reservations` perché l'afterAll lanciava una `docker exec` per ogni chiave e superava i 30 s. Ora la pulizia usa una sola chiamata (378b54d).
- **Seguito**: `src/lib/access-code.test.ts` "is uniform over the alphabet (loose chi-square)" è instabile: una volta in locale ha dato 0.1535 contro una soglia di 0.15.
