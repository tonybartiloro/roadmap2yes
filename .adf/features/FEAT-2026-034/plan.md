# FEAT-2026-034 — Fornitori e pagamenti: implementation plan

| Brief | Design | Size | Status |
|---|---|---|---|
| brief.md (approved 2026-12-25) | design.md | M, two releases | approved 2026-12-25 |

Release 1 = everything except AC13. Release 2 = AC13 (reminder emails), second PR. Unless stated, this plan is about release 1.

## Critical points
| Area | What changes | Cost / risk | Reversible? |
|---|---|---|---|
| New services and infrastructure | none | € 0, no new limits touched. Release 2 adds no extra emails: payments join the daily one | — |
| New dependencies | none | — | — |
| Data model and migrations | One new table with the suppliers' contacts, and one new empty column in the Soldi items that says "who". No existing item, payment or figure is changed | The migration starts by itself at the merge, together with the new version | The app goes back to the previous version at any time; table and column stay, unused |
| Security and personal data | For the first time the app keeps contacts of suppliers (names, phones, emails, notes). Only who can open Soldi sees them. The change log records that a supplier was added, changed or deleted, never its data. The daily job can read the name only | A name typed by hand in a Soldi item, or sent in your emails, stays there: the Guida says so | — |
| Impact on the rest of the system | Soldi, Home and the Monday email show the supplier's name. The Monday email no longer lists payments of cancelled or not agreed items. On a computer "Tutti i pagamenti" replaces "Altri N pagamenti" | Soldi's totals are calculated as today | yes, with the previous version |
| Irreversible operations | Deleting a supplier erases its contacts for good. "Annulla" works for about 10 seconds, on the page where you deleted; reloading or closing it loses "Annulla". Items and payments stay | A confirmation says it. The database provider's own backups keep the data until they rotate, as for guests | no, by design |
| Release path | Two pull requests. Each merge goes to production, only after your yes. The PR preview does not have the new table: the trial is local, with invented data | For about a minute after the merge "Fornitori" may not be there: nothing is lost | — |

## Current state
- **Money:** items and payments with soft delete, versions, full audit (`supabase/migrations/20261201300000_budget_notifications.sql:54-95,245-253`). `remaining` = agreed − paid, floored **per category** (`src/domain/budget/totals.ts:69-75,93-117`). `upcomingPayments` lists only dated, unpaid payments of agreed items (`totals.ts:143-176`).
- **Links:** `budget_items.location_option_id` and `other_cost_id`: insert only, immutable, one live item per source, a cancelled one still counts (`20261205100000_location_costs.sql:357-370`, `20261210400000_other_costs_budget_link.sql:15-33`).
- **Real delete with `on delete set null (col)`** and audit without personal columns: guests (`20261202100000_guests.sql:100-103,198-203,220-240`). One RPC, `security invoker`, for a multi-row save: `create_other_cost_with_operators` (`20261212100000_operators.sql:159-184`).
- **Pages:** `(soldi)/layout.tsx` reads once for `/budget` and `/budget/[id]`; `MoneyShell` holds the two columns and takes every `/budget/*` link except `/budget/costi` for a category (`src/features/budget/MoneyShell.tsx:101-103`). `loadBudget` reads items with `select *` (`data.ts:135`): a new column needs no change and is `undefined` on the old schema.
- **Emails:** the job reads items without their status (`src/features/jobs/supabase-job-db.ts:274-292`), so the digest lists cancelled ones (`src/domain/reminders/digest.ts:67-76`); one failed read stops the wedding's emails (`run-daily-job.ts:179-186`). In production `service_role` reads only what a migration grants (`20261222100000_service_role_reads.sql`), and `tests/unit/service-role-grants.test.ts` compares grants with the code.

## Solution
Suppliers hold identity and contacts only; money stays in items and payments, joined by `budget_items.supplier_id`. All figures are pure functions over the snapshot Soldi already loads. One RPC saves supplier, item and payments together.

### Migration `20261227100000_suppliers.sql` (additive)
**`public.suppliers`** — optional texts are `null`, never blank:

| Column | Type and limit |
|---|---|
| `id` | uuid pk, always made by the database |
| `request_key` | uuid not null, default random, made by the page when the sheet opens; `unique (wedding_id, request_key)`. Only recognises a repeated save (QA-3) |
| `wedding_id` | uuid not null → `weddings(id)`; `unique (id, wedding_id)` |
| `name` | text not null, trimmed length 1..120 (as a location's title), length ≤ 120 |
| `contact_name` | text, 1..80 |
| `phone` | text, `^[0-9+()./ -]{6,20}$` (as guests) |
| `email` | text, ≤ 254, same expression as guests |
| `site` | text, ≤ 2000, `~* '^https?://[^[:space:]]+$'` |
| `notes` | text, 1..1000 |
| `version`, `created_at/by`, `updated_at/by` | as the other tables; **no `deleted_at`** |

- Index `(wedding_id, created_at, id)`.
- Triggers: `set_audit_cols` (insert), `bump_version` and `guard_row()` (update), `suppliers_guard` (before insert, DEFINER, only raises): (a) `budget/write` else `42501`; (b) advisory lock `suppliers:<wedding>`, then `too_many_suppliers` when 100 exist. `audit_row('name','contact_name','phone','email','site','notes')` after insert, update, delete.
- RLS, area `budget`: `select` with read; `insert` and `update` with write; **no delete policy or grant**: only `delete_supplier` deletes.
- Grants: `revoke all … from public, anon, authenticated, service_role`. To `authenticated`: `select`, `insert (wedding_id, request_key, name, contact_name, phone, email, site, notes)`, `update` of the six personal columns. To `service_role`: **only** `select (id, wedding_id, name)`. Nothing to `anon`.

**`budget_items.supplier_id`** — uuid null; FK `(supplier_id, wedding_id)` → `suppliers (id, wedding_id)` `on delete set null (supplier_id)`; partial index where not null. Grants to `authenticated`: `insert (supplier_id)`, `update (supplier_id)`. Not unique, not immutable (AC7). Existing triggers untouched: a link change bumps the item's version and is audited as an opaque id.

**RPCs** — `search_path = pg_catalog, pg_temp`; `revoke execute … from public, anon, authenticated, service_role`, then grant to `authenticated` (class `session`). Each first asks `has_permission(…, 'budget', 'write')`: `42501` if missing. Any failure rolls back everything. Save and restore are `security invoker` (RLS, guards and checks on each row); delete is `security definer`.

| Function | Behaviour |
|---|---|
| `save_supplier(p_supplier jsonb, p_item jsonb, p_payments jsonb) returns jsonb` → `{supplier_id, item_id, repeated}` | 1. Permission, then the wedding lock. 2. **New supplier** (no `id`): if its `request_key` is already there returns `repeated: true` and writes nothing; else inserts. **Existing one** (`id` and `version`, for "Aggiungi il prezzo"): missing → `supplier_gone`, other version → `supplier_changed`; the save raises its version. 3. The item (below). 4. At most one `deposit` and one `balance` |
| `delete_supplier(p_id uuid, p_version integer) returns jsonb` → `{supplier, item_ids}` | Row `for update`; missing, or not readable by the caller → `supplier_gone`; readable without write → `42501`; other version → `supplier_changed`; reads the ids of **all** linked items (cancelled and deleted too), physical `delete`; the FK frees the items. Returns what "Annulla" needs |
| `restore_supplier(p_supplier jsonb, p_item_ids uuid[]) returns jsonb` → `{supplier_id, relinked}` | Inserts it again with the same `request_key` (already there → no second one) and a **new id**, relinks only items whose `supplier_id` is still null. The 100 limit applies |

`p_item` is null (contacts only) or has a `mode`:

| Mode | When | Writes |
|---|---|---|
| `new` | not in Soldi | Item with category, description, `planned_cents`, `agreed_cents`, `supplier_id` and the source link if any. With a price: `status 'agreed'`. **Without a price: `'planned'`, only from a source with a complete estimate and with no payments** (P3), as "Porta in Soldi" does; else `invalid_item`. The existing guards refuse a location no longer chosen or a cost not counted; one per source as today |
| `agree` | a price written on a "Previsto" item, or on an "Annullata" the couple agrees again | With `id` and `version`: `status 'agreed'`, `agreed_cents`, `supplier_id`. **Previsto, category, description unchanged** |
| `link` | already "Concordato", or with payments; "Previsto" with the price left empty; cancelled and left so | With `id` and `version`: only `supplier_id` |

Payments: only with `new` or `agree`, else `invalid_payments`. If the item already has live payments (an old one agreed again) new ones are refused, `item_has_payments`: the old ones count again and AC8's line says what is missing. `agree` and `link` refuse with `item_changed` when the row is deleted, has another version or status, or belongs to another supplier. `new` on a source already in Soldi gives today's `23505` → "È già in Soldi": the page reloads the item and keeps what was typed.

**Repeated save.** New supplier: the key stays the same until the sheet closes, in every mode; `repeated: true` closes it with "Era già salvato: controllate le cifre." Existing supplier: the first save raised the version, so the second gets `supplier_changed` and writes nothing; the sheet reloads and shows the money already there.

**Changing contacts** uses `versionedUpdate` on `suppliers`; **changing or removing an item's supplier** uses it on `budget_items` (`updateItemSupplier`), with the item's version. `itemFields` gains `supplierId`; the dialog shows "Fornitore" with the **names**, never an id. If the current value is already the wanted one, it counts as saved.

### Compatibility (deploy and migration start together)
- **New code, old schema.** One probe rule: `PGRST205`/`42P01` (table), `42703`/`PGRST204` (column), `PGRST202` (function) mean "off". Fornitori's row and "Aggiungi come fornitore" are hidden, `/budget/fornitori` says "non ancora disponibili" as Costi stimati does, Pagamenti works without names. Any other error is "error": Fornitori's row without figures, no names. No existing select gets a new column: names come from a read of their own.
- **Old code, new schema.** It ignores table and column; its inserts leave `supplier_id` null; its restore of a deleted item keeps the link.
- **Rollback:** code only. Links and contacts reappear with the new code.

### Domain (pure)
`src/domain/budget/payment-groups.ts`, beside `totals.ts`:
- `itemMoney(item, payments)` → `{agreed, paid, left, planned, uncovered, excess}`; `planned` = unpaid payments, `left = max(0, agreed − paid)`, `uncovered = max(0, agreed − paid − planned)`, `excess = max(0, paid + planned − agreed)`; zeros when the item is not agreed.
- `paymentGroups(input, today)` → `{totals, late, months[], undated, uncovered[], paid, notCounted[], over, overItems[]}`. `totals` comes from `budgetTotals`; `notCounted` has the reason (`cancelled` or `planned`); live items of live categories only.
- **Overpaid item.** The rows add up to `totals.remaining` except when an item's payments exceed its price: Soldi nets it inside its category. The page always shows Soldi's figure, and `over` (rows − remaining, never negative) gives the line of design.md → "I pagamenti non tornano", with the item's name when `overItems` has one.
- `upcomingPayments` keeps rules and order; each row gains `kind` and `supplierName`. `BudgetItem` gains optional `supplierId`, `BudgetInput` optional `supplierNames`.

`src/domain/suppliers/`:
- `supplierFigures(id, items, payments, today)`: sums of `itemMoney` over its agreed items, next payment, settled, uncovered and excess per item, "Previsto" items still without a price, main category (highest agreed, else previsto). `orderSuppliers`: agreed descending, settled last. `firstToShow`: the first with a late payment, else the first.
- `deriveBalance(agreed, deposit)`: `null` without a price or when it is 0; not called again once the balance is edited by hand.
- `telHref`, `whatsappNumber`: strips spaces and `().-/`; `+` or `00` → international digits (8..15); `3` + 8 or 9 digits → `39…`; else `null` (no button).
- `normaliseSite`: no scheme → `https://`; `http(s)` kept; any other scheme, user info or a host without a dot refused; must parse with `URL`. `esempio.it:8080` is a port, not a scheme.

### Pages and components
- **Routes** (static segments win over `/budget/[id]`, as `/budget/costi` does): `budget/fornitori/{loading,error}.tsx` with `(elenco)/layout.tsx`, `(elenco)/page.tsx`, `(elenco)/[id]/page.tsx`; `budget/pagamenti/{page,loading,error}.tsx`. The layout is in a group, as `(soldi)` is, because a segment's own `loading` and `error` do not wrap its layout. A layout gets no `searchParams` and is not read again on navigation: the client shell uses `useSearchParams` and `router.refresh()` on a change of path, as `MoneyShell`.
- **One place for the sheet.** "Aggiungi come fornitore" on the chosen location and on a counted cost is a link: `/budget/fornitori?location=<id>` or `?costo=<id>`. That page has all the data and opens the sheet; closing it cleans the address. If the item already has a supplier the link reads "Vedi il fornitore".
- **`SuppliersShell`**: list left, supplier right (`SideColumn`, 420 px, narrower below 1280), its own page on a phone. An id no longer in the data shows the list, never a "not found" flash after a delete.
- **`SupplierSheet`** has one `start`: blank (with optional category) · location · cost · item (from "Voci senza fornitore") · price (existing supplier). "Aggiungi il prezzo" uses mode `agree` on that supplier's "Previsto" item, one command per item, and `new` only when it has none. The money block follows the item's state (modes above).
- **`planned_cents` of a new item** is decided by the server: the source's estimate when complete, else the agreed price. It is never taken from the page; if the estimate changed since the sheet opened and there is no price, `amount_changed` as today.
- **Deposit already paid:** its date is the payment date (today if untouched), with no due date.
- Screens, words, states and focus: `design.md`. Each task names the states it owns.
- **"Ancora da pagare"** in Fornitori's row and page is `budgetTotals.remaining`, the same as Soldi and Pagamenti; "Voci senza fornitore" shows its own money, so the parts explain the total.

### Reads
Soldi: `loadSupplierNames` (id and name only: no contacts sent to that page) joins the existing `Promise.all`. Home: names and item links, isolated. The job: `status` added to its item read, then two isolated reads (`budget_items: id, supplier_id`; `suppliers: id, name`); on error it logs the code only and the email leaves without names.

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Supplier fields on `budget_items` | no table, no join | one supplier with two items is written twice; contacts would enter the audit; no contacts without a price | breaks AC7, BR1, BR5 |
| Several calls from the server instead of an RPC | no SQL function | half-saved supplier if one fails, duplicates on retry | breaks AC3 |
| Soft delete with a nightly erase | "Annulla" survives a reload | contacts stay after "elimina"; automatic purges already refused (ADR-0002) | breaks AC11 |
| The sheet also inside Data e location and Costi stimati | no change of page | two more pages load items, payments, categories and date | cost without benefit |

## Impacts
Contracts: three new RPCs, none changed. `UpcomingPayment` and `BudgetSnapshot` gain optional fields; `PlanPayment` gains **required** `itemStatus` and `supplierName` (null when none). Performance: Soldi one more read in parallel; Fornitori reads what Soldi reads plus the suppliers. Configuration: none. Logs: codes only, never field values.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Contacts leak into log, News or emails | low | high | columns excluded in the trigger; `suppliers` not in `AUDIT_TABLES`; pgTAP looks for the values in `audit_log`; security review |
| A grant present locally and missing in production | medium | medium | explicit `revoke` and `grant`; the grants test extended; names isolated |
| A lost answer creates two suppliers | low | medium | `request_key` and version, tested in pgTAP and integration |
| Totals of the pages differ | medium | medium | one source (`budgetTotals`), tests on generated cases |
| Soldi's layout shifts (new row over "Categorie") | medium | low | e2e alignment updated in T9 |
| An estimate becomes an agreement by mistake | medium | low | D6 sentence under the field; the status can be changed in Soldi |

## Steps
| Step | Tasks | What the developer can see or check at the end |
|---|---|---|
| S1 foundations | T1, T2 | nothing on screen; database, email and calculation tests green |
| S2 sheet and Soldi | T3, T4, T5 | locally: Fornitori's row in Soldi, new "Prossimi pagamenti", names in Home |
| S3 pages | T6, T7, T8 | the whole flow on phone and computer, invented data |
| S4 checks and texts | T9, T10 | Guida, complete run, release checklist |

## Tasks
Within a step the files are disjoint: at most three developers (A, B, C). `sup/` = `src/features/suppliers/`. Each component comes with its test.

| # | Task | Owner | Files (owned) | Depends on | AC |
|---|---|---|---|---|---|
| T1 | Migration, pgTAP, oracles, generated types; Monday email with names and agreed items only (here, because the grants test wants a reader for each grant); reads (`loadSupplierNames`, `loadSuppliers`, `loadSupplierLinks` with write permission, `loadWeddingDay` for a chosen fixed date) and shared types | developer A | migration; `supabase/tests/{suppliers,core_schema,qa_catalog_matrix,qa_cross_wedding}*.sql`; `tests/acceptance/{support/matrix,rls-api.test}.ts` (rows seeded by a partner: the secret key cannot insert); `src/lib/supabase/database.types.ts`; `sup/{reads,types}.ts`; `src/features/jobs/supabase-job-db.ts`, `src/domain/reminders/{digest,types}.ts`, `tests/{unit,integration}/service-role-grants.test.ts`, `tests/integration/cron.job.test.ts`; new `PlanPayment` fields in `digest.test.ts`, `tests/unit/email-golden/callers.test.ts`, `tests/unit/email-preview-parity.test.ts` | — | AC3, AC5, AC7, AC10–AC12, BR5, BR7, BR8 |
| T2 | Domain functions with tests; own icons for the usual categories (DES-4) | developer B | `src/domain/budget/{payment-groups,totals,types,index}.ts` and tests, `src/domain/suppliers/*`, `src/components/category-icon.tsx` | — | AC4, AC6, AC8, AC9, BR1, BR6 |
| T3 | Writes: form parsing, schemas, `saveSupplier` (server decides `planned_cents`), update, delete, restore, error texts; actions with refresh | developer A | `sup/{model,schemas,data,offers,actions,field-labels}.ts`, `tests/integration/suppliers.test.ts` | T1, T2 | AC2, AC3, AC5, AC11, AC12, BR2 |
| T4 | Sheets: `SupplierSheet`, `MoneyFields`, `ContactFields`, `EditSheet`, `AssignSheet` (with its conflict dialog). States: item already in Soldi (previsto, concordato, with payments, cancelled with the box off and on), source with and without price, complete and incomplete estimate, price on an existing item, races, no supplier to choose, focus on the name and back. Starts on the signatures of T3 and T5, agreed first in `sup/types.ts` | developer B | those files in `sup/` | T1, T2 | AC2–AC5, AC7, AC12, BR2, BR3 |
| T5 | Soldi and Home: snapshot with names, `SuppliersLink`, `UpcomingCard`, supplier under each item, links that are not categories, `PaymentSheet` with starting values, `updateItemSupplier` with `itemFields` and its action, refresh of the new pages, shared `PaymentRow`; names in Home. States: zero suppliers, failed read, no table | developer C | `src/features/budget/*`, `src/app/(app)/budget/(soldi)/layout.tsx`, `src/features/home/{data,types,Tiles}.*` and tests, `tests/integration/budget.data.test.ts` | T1, T2 | AC1, AC10, BR8 |
| T6 | Fornitori: routes, `SuppliersShell`, `SuppliersList`, `SupplierDetail`, `ContactButtons`, `FirstVisit`, delete with "Annulla". States: first visit without location or costs, with the location already in Soldi, with items without supplier; one or several late, all paid; contacts only, previsto without a price; uncovered and excess per item; limit 100; read only; unknown address; focus after change, delete and undo | developer B | `src/app/(app)/budget/fornitori/**`, those files in `sup/` | T3, T4, T5 | AC1, AC6–AC8, AC11, AC14 |
| T7 | Pagamenti: route, `PaymentsPage` with groups, index on a computer. States: empty, all paid, several late, uncovered, rows above the total, "Pagati" and "Non contati" open, read only, no names | developer C | `src/app/(app)/budget/pagamenti/**`, `sup/PaymentsPage.tsx` | T5 | AC8, AC9, BR3, BR4, AC14 |
| T8 | "Aggiungi come fornitore" and "Vedi il fornitore" on the chosen location and counted costs, beside "Porta in Soldi" or "Vedi in Soldi"; hidden without table or write permission; wraps on a phone | developer A | `src/features/location-costs/BudgetLinkControl.tsx`, `src/features/decisions/{DecisionDetail.tsx,data.ts,model.ts,types.ts}`, `src/features/location-costs/types.ts`, `src/app/(app)/budget/costi/page.tsx`, `src/features/other-costs/{OtherCostsPage,OtherCostRow}.tsx` | T3 | AC5, BR8 |
| T9 | e2e, old-client contract, visual and axe checks | qa-engineer | `e2e/**` (suppliers seeded by a partner), `tests/acceptance/old-client.contract.test.ts` | T6–T8 | all |
| T10 | Documentation | technical-writer | `docs/**` | T6–T8 | AC11, BR5 |

T4 runs beside T3 and T5 once the signatures are agreed. Reviews: security on T1 and T3 at the end of S2; code at the end of S3.

### Release 2 (AC13), second PR, no migration
Release 1 leaves it ready: `PlanPayment` already has item status and supplier name; the ledger accepts any key; the audit rows of `payments` are already read.

| # | Task | Files (owned) | Depends on |
|---|---|---|---|
| E1 | Planner: payments due in 1..7 days and today, to both partners, keys `payment_7d:<id>:<date>` and `payment_due:<id>:<date>`; only unpaid, live, of agreed items; a date set inside the 7 days gets only the email of the day, as tasks do | `src/domain/reminders/{plan,types}.ts` and tests | release 1 live |
| E2 | Job and template: `kind` read, `dueChanges` for payments too, a "Pagamenti" block in the **same** email (same daily key), subject and button for payments only, default text no longer says "dal compito"; a text saved by the couple is not touched | `src/features/jobs/*`, `src/lib/email/templates/reminders.ts`, `src/domain/email-texts/definitions.ts`, golden files, `tests/integration/cron.job.test.ts`, `tests/acceptance/jobs.test.ts` | E1 |
| E3 | Words of the switch in Promemoria, Guida, release note | `src/app/(app)/altro/promemoria/*`, `docs/**` | E2 |

Tests: unit on the planner (new date, paid, deleted, cancelled item, switch off, tasks and payments together = one email), goldens, one job run on the local database. No e2e.

## Test plan
| Level | What | Cases (incl. edge cases) | AC covered | Owner |
|---|---|---|---|---|
| pgTAP | `suppliers.test.sql` and the three oracles, **no exception to "no system columns"** | RLS and the three RPCs as anon, other wedding, no permission, read only, write: error code, and no row changed in either wedding. Limits of each column. `save_supplier`: contacts only; new item with 0, 1, 2 payments; from location and cost, with and without a price; `agree` keeps previsto; cancelled with and without payments; `link` leaves money alone; for each mode, new and existing supplier: first call writes, second does not; each refusal leaves **no row**. 100 limit, also on restore. Delete frees all items and returns ids; restore skips an item given to someone else. No personal value in `audit_log`. `service_role` reads three columns, writes nothing | AC3, AC5, AC7, AC11, AC12, BR5, BR7 | developer A |
| Unit | domain | balance: no deposit, equal, by hand, emptied; groups on month and year change, undated, uncovered, cancelled, agreed without a price; rows = Soldi on generated cases, and `over` when overpaid; phones; sites (`javascript:`, `www.`, port); upcoming order unchanged | AC4, AC6, AC8, AC9, BR1–BR4, BR6 | developer B |
| Unit | digest, grants | cancelled and previsto left out; name present, absent, read failed; grant by columns = columns used | AC10, BR5, BR8 | developer A |
| Integration, API | `rls-api`, `service-role-grants` | matrix complete; as in production `service_role` reads `suppliers (id, wedding_id, name)`, is refused `phone` | BR5, BR8 | developer A |
| Component | links on location and costs (T8) | offer, "Vedi il fornitore", hidden when off or read only | AC5, BR8 | developer A |
| Component | sheets, Soldi, pages, Home | only the name is needed; errors beside the field; values kept after a failure; every state named in T4–T7 (incomplete estimate = empty price; cancelled with old payments sends no deposit or balance); read only without commands; Soldi with `off`, `error`, zero suppliers; "Tutti i pagamenti"; missing contacts; conflict dialogs, with names for the link | AC1, AC2, AC4–AC8, AC10, AC12 | developers B, C |
| Integration | `suppliers.test.ts`, `budget.data.test.ts` (link), `cron.job.test.ts` (one case) | same save sent twice; two partners on one supplier, and on one item's link; delete and undo, then a sheet left open before them cannot overwrite; estimate without a price, then "Aggiungi il prezzo" on the same item; `planned_cents` from the server; job with and without readable names | AC3, AC5, AC10–AC12 | developer A |
| Contract | old client | the previous Soldi code adds, changes, deletes, restores an item that has a supplier | BR8 | qa-engineer |
| E2E phone | `fornitori.mobile.spec.ts`, 2 tests | (1) Soldi → Fornitori → add with deposit and balance → "Segna pagato" → Pagamenti, same totals; delete, "Annulla". (2) from a cost to the sheet, already in Soldi; no sideways scroll at 320 px | AC1–AC6, AC9, AC11, AC14 | qa-engineer |
| E2E computer | `fornitori.desktop.spec.ts`, 2 tests | (1) list and column, give a supplier to an item, change it. (2) both pages, full and near-empty, 1024/1440/1680 px, light and dark, axe | AC6, AC7, AC14 | qa-engineer |
| E2E old schema | `degraded.spec.ts`, 1 test; option `suppliers` in `support/stub-supabase.ts` | Soldi and Home as today, no Fornitori row, Pagamenti without names | BR8 | qa-engineer |

**Existing tests to change:**
- `e2e/nuova-grafica-2.spec.ts`: `alignment()` expects "Categorie" level with the category and on its baseline; now Fornitori's row starts with it. The computer test taps "Altri 2 pagamenti" (`:312`), which is no longer there.
- `e2e/nuova-grafica.spec.ts` (`:105`) and `e2e/a11y.spec.ts` (`:134`): add the two routes to the lists instead of new tests.
- `budget.spec.ts:322` and `degraded.spec.ts:1382` should pass as they are: run them.
- `src/features/budget/{components,soldi}.test.tsx` (upcoming rows), `HomeScreen.test.tsx`; the files listed in T1. Email goldens and the preview sample must **not** change in release 1.

While developing, run single files; the complete e2e once, on a fresh `db:reset`, in the final QA run.

## Documentation plan
| Type | Destination | What changes |
|---|---|---|
| Functional (Guida) | `docs/functional/budget.md` | new sections "Fornitori" and "Pagamenti"; "Pagamenti in arrivo", "Una location in Soldi", "Porta in Soldi" updated; deleting is final; names typed by hand and names in emails stay; in "Operatori" the word "fornitore" becomes "costo" where it means a cost (ARC-20) |
| Technical | `docs/technical/modello-dati.md` | table, column, RPCs, error codes |
| Technical | `docs/technical/sicurezza.md` | permissions, audit exclusions, job's narrow grant, accepted residues |
| Technical | `docs/technical/ambienti-e-rilascio.md` | release checklist |
| ADR | `docs/adr/0002-dati-personali-invitati.md` | no new ADR: a dated note. The same rules cover suppliers; delete at once, without a bin; copies in sent emails |

## Release plan
- Path: PR (`e2e-full` label) → CI → developer's local trial → Gate C → squash merge. **Merge deploys production: yes.**
- Migration: `20261227100000_suppliers.sql`, started by `migrate.yml` at the merge, in parallel with the deploy.
- Feature flag: none; without the table everything new hides itself.
- Before the merge: green CI, security review closed, oracles updated, `db:types` in line with the migration.
- After, read only: `migrate` green; Soldi opens with the same totals as before; "Fornitori · Nessuno ancora" is there; Pagamenti shows Soldi's figure; Home opens; no errors in the logs. The day after: the daily job's heartbeat is `ok`; the first Monday email arrives.
- Then the couple adds the first supplier.
- Rollback: Vercel Instant Rollback, code only, never SQL in production. The schema is corrected with a new migration.
- Release 2: own PR, no migration, same path; the day after, check the heartbeat and that one email arrived.

## Decisions
| # | Decision | By | Date |
|---|---|---|---|
| P1 | New item's previsto = complete estimate, else the agreed price (so Previsto never falls under Concordato by itself) | architect, accepted by the coordinator | 2026-12-25 |
| P2 | "Ancora da pagare" in Fornitori = Soldi's total, items without a supplier included | architect, accepted by the coordinator | 2026-12-25 |
| P3 | From a location or cost with no price: with a complete estimate the linked "Previsto" item is made, or used, with the supplier; with an incomplete one only the contacts are saved and the sheet says so. Never matched by name. Settles DES-5 | coordinator | 2026-12-25 |
| P4 | "Aggiungi come fornitore" opens the Fornitori page with the sheet | architect | 2026-12-25 |
| P5 | Ids are made by the database; repeats are recognised by `request_key` (QA-3). "Annulla" gives a new id, so a sheet left open on the old one cannot overwrite (QA-5); an old address shows the list | architect | 2026-12-25 |

## Change log
| Date | Change | Why | Approved by |
|---|---|---|---|
| 2026-12-25 | QA-1..QA-10, final design states, P3 | plan challenge, coordinator's decision | developer (Gate B) |
| 2026-12-25 | Pagamenti rows are one line from 1280 px, not 1024: between the two they keep the phone's two lines | at 1024 px long names broke inside a word | coordinator |
| 2026-12-25 | `save_supplier`: the item block may carry `from_supplier_id`, the supplier it replaces (REV-5) | "Cambia fornitore" with a new supplier was always refused | coordinator |

## Outcome
