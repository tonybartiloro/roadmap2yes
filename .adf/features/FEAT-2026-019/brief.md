# FEAT-2026-019 — Togliere le colonne di export e import: requirements brief

<!-- Owner: product-owner. Written in the project's documentation language. Approved at Gate A. Keep it within the length target (method → Keep files short): each fact once. -->

| Request | Ticket | Size | Status |
|---|---|---|---|
| "prima di r-16 (che ti darò io il via) fai questo -> Pulizia futura: le colonne import_batch_id e last_export_at sono rimaste nel database ma non le usa più nessuno. Toglierle non si potrebbe annullare" | — | S | draft |

## Goal
Dopo R-18 (FEAT-2026-018, D4) nel database sono rimasti pezzi di export e import che nessuno scrive né legge. Lo sviluppatore chiede di toglierli, sapendo che non si può tornare indietro. Per la coppia non cambia niente: il database è più semplice e non resta codice morto.

## Scope
- **In:** una migrazione che toglie `guests.import_batch_id`, `guest_groups.import_batch_id`, `user_wedding_state.last_export_at`, i 2 indici parziali `guests_import_batch_idx` e `guest_groups_import_batch_idx`, la parte `import_batch_id` dei trigger `guard_row` su `guests` e `guest_groups`, il ramo `'export'` e la chiave `last_export_at` di `private.touch_state`; tipi generati, test e documentazione tecnica allineati.
- **Out:** qualsiasi cambio visibile (UI, testi, rotte); altre colonne o funzioni inutilizzate; le migrazioni già applicate, che restano come storia; R-16.

## Users and permissions
Nessun cambio: coppia e ospiti continuano a vedere e modificare esattamente quello che vedevano prima.

## Acceptance criteria
| # | Criterion |
|---|---|
| AC1 | Dopo la migrazione le 3 colonne e i 2 indici non esistono più, e nessuna funzione, trigger o vista del database li nomina ancora. |
| AC2 | I trigger `guard_row` di `guests` e `guest_groups` continuano a impedire, come prima, le modifiche alle altre colonne protette (stessi casi dei test pgTAP esistenti, verdi). |
| AC3 | `record_seen` e `dismiss_welcome` funzionano come prima e restituiscono `last_seen_at`, `previous_seen_at` e `welcome_dismissed_at`, le chiavi che la Home legge; la Home con le Novità e la card di benvenuto si comporta come prima. |
| AC4 | In produzione il numero di invitati, gruppi e righe di `user_wedding_state` (conteggi in sola lettura) è lo stesso prima e dopo la migrazione. |
| AC5 | Né `src/`, né `tests/`, né `e2e/`, né `supabase/tests/`, né `docs/` nominano più le colonne tolte, tranne la storia (migrazioni già applicate, changelog del modello dati, cartelle `.adf/`). |
| AC6 | Una pagina dell'app aperta prima del rilascio (versione R-18 in produzione) continua a funzionare dopo la migrazione: quella versione non legge né scrive le colonne tolte (verificato sul codice di `main`). |

## Business rules and edge cases
| # | Rule / case | Source |
|---|---|---|
| B1 | La perdita di dati è nulla: produzione il 2026-12-20 13:40 UTC ha 0 invitati con `import_batch_id` e 0 stati con `last_export_at`. Se al momento del rilascio uno dei due conteggi non è 0, ci si ferma e si chiede allo sviluppatore. | log F0; sviluppatore |
| B2 | La Home oggi legge da `record_seen` solo `last_seen_at`, `previous_seen_at` e `welcome_dismissed_at` (`src/features/home/data.ts`, `model.ts`): togliere `last_export_at` dalla risposta non cambia niente. | comportamento esistente |

## Non-functional requirements
Compatibilità: la migrazione va applicata con l'app R-18 in produzione senza finestra di errore (AC6). Nessun impatto su sicurezza (RLS invariata) e prestazioni.

## Decisions
| # | Question | Answer | Date |
|---|---|---|---|
| D1 | Togliere colonne, indici e il ramo export, sapendo che è irreversibile? | Sì: lo chiede lo sviluppatore conoscendo l'irreversibilità; supera D4 di FEAT-2026-018. | 2026-12-20 |

## Open questions
- **Q1 (question-for-developer):** serve una copia di sicurezza prima di togliere le colonne? Decisa il 2026-12-20 (sviluppatore, tappa A+B): no, perché i valori sono tutti vuoti (B1) e per R-18 avevi già detto che non serviva; la guardia di B1 copre il caso in cui nel frattempo compaia un valore.
