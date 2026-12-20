# FEAT-2026-017 — code review, round 1

Verdict: approved (no blocking, no should; 3 nits and 1 question)
Scope reviewed: step S1, `6ca9df8..b5a04cf` (T1 `403d700`, T2 `5b7f714` + `27590c8`, T3 `b5a04cf`). Read by diff and surrounding code; the test suite was not run (the coordinator runs `adf verify`).

| ID | Severity | Evidence | Finding | Why it matters | Proposal | Response (author) | Closed |
|---|---|---|---|---|---|---|---|
| REV-1 | nit | `src/domain/location-costs/text.ts:144-147` | The party parts of a cost row are made by `partText(p).replace(" × ", " party × ")`, string surgery on already built text. | It depends on the exact wording of `partText` (separator and spaces); a later change to that text breaks it with no type error. | Give `partText` a small `party: boolean` argument (or a map `party_adults` → "adulti party") and build "25 adulti party × € 5" directly. Test `location-costs.test.ts` already pins the output, so the change is safe. | | |
| REV-2 | nit | `src/domain/location-costs/estimate.ts:142` and `text.ts:99` | `sizeOf(People)` is defined twice with the same body. | Two copies drift. | Export it once from `people.ts` (or `types.ts`) and import it in both. | | |
| REV-3 | nit | `src/domain/location-costs/estimate.ts:177` vs `estimate.ts:229` | `Line.partyCount` (party people in the header) and the local `partyCount` of `estimate()` (all party people) have the same name and a different meaning: here it is also only set when a party part exists. | Easy to confuse when T4 reads `line.partyCount`. | Rename the field `partyHeaderCount` or document in the type that it is absent when nothing is charged (the comment is already close to this). | | |

## Checked and found correct
- **Migration** `20261220100000_location_costs_also_party.sql`: `cost_item_ok` is the previous body plus the key count and one clause (only `per_person`, only `true`); every list valid before stays valid. `options_before_write` is byte-identical to `20261212100000_operators.sql:197-286` except the new guard (lines 122-135) and the comment; the `per_unit` guard and `cost_items_writer := 1` reset are untouched. Both functions keep `security definer` and `search_path = pg_catalog, pg_temp`; `create or replace` keeps owner and grants. No column, no table grant, no row read or written.
- **Guard bypass**: a lit cost is "lost" when the new list has no element with the same `id` and `alsoParty = true`. That covers removal, switching off, `[]`, replacing the whole list, reorder (allowed, same ids) and a kind change (the CHECK refuses `alsoParty` on non-`per_person`, so the key cannot survive it). `null` writer is treated as 1. A non-array list is left to the CHECK like the `per_unit` guard. Creating a lit cost with writer 1 is allowed (an old client cannot create one). Writer level is client-asserted, exactly as level 2 today: it is a data-safety handshake, not an authorization boundary, and RLS and `decisions/write` are unchanged.
- **Probe**: `create function ... security invoker, immutable, search_path fixed`, `revoke all from public, anon, authenticated`, `grant execute to authenticated`, same pattern as `location_operator_count`. It reads nothing. pgTAP checks 3 for a partner and a member without `decisions/write`, `anon` refused, INVOKER, `search_path`, immutable, ACL without PUBLIC. `core_schema` allowlist and `qa_catalog_matrix` updated; `database.types.ts` has the function.
- **pgTAP plan counts** add up: `location_costs` 312 → 360 = 12 shape cases + 36 in section 14. Shared cases (`cost-items.cases.ts`) and the SQL cases carry the same labels and order, as the parity test needs.
- **Domain**: amounts stay `bigint` through `part`/`partCents`; party adults × amount, party children × (child amount ?? amount), infants never a part. Header counts infants on both sides (`fullCount`, `partyCount`), as P3. Switch off or party = 0 gives the same `Line` as before (`fullCount` condition `sizeOf(party) > 0` equals the old `partyPresent`); `estimate()` states, `missing`, `fixedCents` and order are unchanged. `parseItem` and the DB agree on the key (only `true`, only `per_person`); `toStoredItems` writes it only when on. `total.ts` passes `party`, and the Costi stimati never have the key (tested).
- **T1**: the golden is a separate commit before T3, with literal hand-written values; the golden files are not touched by `b5a04cf` (verified by `git log --name-only`), so it ran as a read-only guard of T3. Cases cover per-person with and without child amount, extra, one-off, 0 at everything, only infants at the party, and the Costi stimati total.
- **Tests of T3** cover AC2-AC5, AC7, BR1, BR4, max values (9999 × 1e11), `itemText` in both styles and in `itemsSummary`, read and write of the key.

## AC coverage
AC2 ✅ (`location-costs.test.ts`, 576 case) · AC3 ✅ (header text, 0 a tutto, infants) · AC4 ✅ (states, missing, sum = total) · AC5 ✅ (`itemText` parenthesis) · AC7 ✅ (party = 0) · AC10 ✅ (golden unchanged, pgTAP old lists valid) · AC11 db side ✅ (probe; the client probe is T4) · BR1, BR2, BR4 ✅ · AC1, AC6, AC8, AC9, AC12 belong to S2.

## Questions for the developer
- Q1: with the switch on and only infants at the party, the header stays "N persone a tutto" (no "+ M solo al party"), because `partyCount` is set only when a party part exists (tested: "only infants at the party: the row of today"). `plan.md` P3 reads "solo se acceso e > 0". Is it intended that the header shows no party people when there is nothing to pay for them? I think it is right (a header that counts people nobody is charged for would mislead), but please confirm it matches `design.md` and add the case to the Guida (T7) if so.

## Risposte
- REV-1 fixed: `partText(p, inCost)` builds "25 adulti party × € 5" directly, no string replace (1c8f552).
- REV-2 fixed: one `sizeOf` exported from `types.ts`, imported in `estimate.ts` and `text.ts` (1c8f552).
- REV-3 fixed: the local variable in `estimate()` is now `partyPeople`; the `Line.partyCount` field keeps its name and its comment (absent when nothing is charged) (1c8f552).
- Q1: intended, as design.md says (only infants at the party: the row stays as today). To be added to the Guida in T7.
