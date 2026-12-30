# FEAT-2026-039: code review of the supplier sheet opened from the location (code and security)

Verdict: changes requested (round 1: one should-fix, two nits). No security defect found.
Scope reviewed: `origin/main..eafd36b5` on `feat/fornitore-acconti`.

| ID    | Severity   | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
| ----- | ---------- | -------- | ------- | -------------- | -------- | ----------------- | ------ |
| REV-1 | should-fix | `MoneyFields.tsx:269, 324`; `SupplierSheet.tsx:223, 226-227`; `model.ts:238-240` | [read] Deposit errors are kept by position and are only recomputed on Salva. "Togli" filters the rows by key and leaves `errors.deposits` as it was. Price 1000, deposits 600 and 500, Salva: row 2 says "Gli acconti superano il prezzo concordato". Togli acconto 2, then "Aggiungi un altro acconto": the new empty row is already invalid with that message. Rows "tanto" and 300, Salva, Togli acconto 1: no error left on screen but the footer still says to check the marked fields. In general the error of a removed row passes to the one that takes its place. | A correct amount is shown, and announced (`aria-invalid`), as wrong, on the fields that carry money; the couple changes a figure that was fine. | Keep the errors with their row: key them by `DepositValues.key`, or drop the removed position from `errors.deposits` in the same handler that removes the row. Add a sheet test: save with an error on the first of two rows, remove it, the other row is not marked (no component test renders a per-deposit error today). | Fixed: adding or removing a deposit drops all the deposit errors, which are worked out again on Salva; sheet test added. |  |
| REV-2 | nit        | `model.ts:186-197, 228-229`; `docs/functional/budget.md:119` | [read] With the price empty (the starting state from the location), a deposit row with only "Entro il" or "Già pagato" and no amount is dropped on save without a word: `depositTyped` looks at amounts only and `parseDeposits` runs only when there is a price. | The docs say "Un acconto senza importo ma con una data chiede l'importo". The typed date and the "paid" tick are lost. Same behaviour as before for one deposit, but the promise is new. | Count a row with `paid` or `due` as typed in `depositTyped` (it then asks for the price), or say in the docs that this applies once the price is written. | Fixed: a row with only a date or "Già pagato" counts as typed and asks for the price; parser cases added. |  |
| REV-3 | nit        | `SupplierSheet.tsx:193-200, 232-233, 346` | [read] After a refresh that loses the location (the partner chooses another one, Salva answers `location_not_chosen`, the page is read again) `named` keeps the field hidden, but the line under the title is computed from the current data and disappears. The sheet then shows no name at all, and a second Salva creates a supplier with the old location's name (and, with a price, an item not linked to it). | The comment at 232 means to avoid a sheet without a name; the user cannot see or change what is being saved. | Keep the title from the opening (`useState(location?.title)`) and use it for the line, or show the name field again when the location is gone. | Fixed: when the location is gone the name field comes back, already filled; sheet test with a refresh while open. |  |

## Requests covered

1. Words under the empty price: yes (`sheets.test.tsx`, "starts from a complete estimate" and "agrees a previsto item"). The "si aggiorna da solo" part appears for a linked item only when it really follows (`followsEstimate` comes from `loadBudget`).
2. Several deposits: yes (sheet, parse, integration, pgTAP and e2e cases). Per-row errors are tested in the parser only, see REV-1.
3. Name fixed from the location and from its item without a supplier: yes (sheet tests, e2e). No test for a refresh while open, see REV-3.
4. Site from the location link: yes (sheet test, integration case for a link that is not a supplier site and for no link).

## Checked and fine

- [read] `save_supplier`: compared line by line with `20261227100000_suppliers.sql`; only the payment-kind check differs, and no migration in between had replaced it. `security invoker`, `search_path = pg_catalog, pg_temp`, the permission check, lock and request key are unchanged; `create or replace` keeps the grants (`authenticated` only). Null, unknown kind and a second balance are refused. The database does not cap the number of deposits (zod and the sheet cap 10); this gives nothing beyond what `budget/write` already allows.
- [read] zod and database agree (amounts 1..`MAX_CENTS`, paid/date rules); deposits and balance within the price are checked again on the server.
- [read] Old and new code: old code with the new function works; new code with the old function writes nothing with two deposits. `deposits` has no default in zod, so an old tab sending `deposit` is refused, never saved without it.
- [read] Hidden modes send no deposits; "paid" sends no due date and "not paid" no payment date. Item with payments: deposits not parsed. Balance follows the sum of the readable amounts until typed by hand.
- [read] Focus after add and remove, group and button names, removal by key (values stay with their row).
- [read] `aria-describedby`: the only `MoneyInput` caller that passes it is the new one.
- [read] `normaliseSite` on the link refuses user info, other schemes and hosts without a dot; what it returns passes the zod and table checks.
- [read] `ambienti-e-rilascio.md`, `modello-dati.md` and the other `budget.md` changes match the code; "Registra un pagamento" exists. Test data is invented.
- [run] `tsc --noEmit` clean; `vitest --project unit src/features/suppliers`: 83 passed.

## Noted, not findings

- Not run: integration, acceptance, pgTAP, e2e, build, lint, a browser, a screen reader (shared stack in use).
