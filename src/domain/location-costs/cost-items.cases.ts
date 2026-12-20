/**
 * Shared case list for `cost_items` validation (QA-10): consumed by `location-costs.test.ts`
 * against `validateCostItems`, and copied (commented) into the pgTAP of T1 against
 * `private.cost_items_ok`. `json` is the exact jsonb text to cast in SQL.
 * `valid` is the expected result in BOTH engines, with no per-engine override.
 * `sqlOnly`: the JSON text carries something JS cannot see after `JSON.parse` (`100.0`): the unit
 * test skips it, pgTAP must still refuse it.
 * `castError`: PG refuses the text already at `::jsonb` (U+0000, unpaired surrogates, SQLSTATE
 * 22P05/22P02), before the check runs: pgTAP asserts a cast error (`throws_ok`), not `false`.
 */
export interface CostItemsCase {
  readonly name: string;
  readonly json: string;
  readonly valid: boolean;
  readonly sqlOnly?: boolean;
  readonly castError?: boolean;
}

const ID_1 = "00000000-0000-4000-8000-000000000001";
const ID_2 = "00000000-0000-4000-8000-000000000002";

type Item = Record<string, unknown>;
const item = (over: Item = {}, id = ID_1): Item => ({
  id,
  name: "Open bar",
  kind: "per_person",
  amountCents: 1000,
  childAmountCents: 500,
  included: true,
  ...over,
});
/** A `per_unit` element: unit price in `amountCents`, 7 keys, `childAmountCents: null`. */
const unit = (over: Item = {}, id = ID_1): Item =>
  item({ kind: "per_unit", childAmountCents: null, quantity: 30, amountCents: 4000, ...over }, id);
const arr = (...items: unknown[]): string => JSON.stringify(items);
/** Raw jsonb text with a literal quantity, for numbers JSON.stringify would normalise. */
const rawQuantity = (literal: string): string =>
  `[{"id":"${ID_1}","name":"X","kind":"per_unit","amountCents":4000,"childAmountCents":null,"included":true,"quantity":${literal}}]`;
const many = (n: number): string =>
  JSON.stringify(
    Array.from({ length: n }, (_, i) =>
      item({}, `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`),
    ),
  );
/** Raw jsonb text with a literal amount, for numbers JSON.stringify would normalise. */
const rawAmount = (literal: string): string =>
  `[{"id":"${ID_1}","name":"X","kind":"one_off","amountCents":${literal},"childAmountCents":null,"included":true}]`;

const valid = (name: string, json: string): CostItemsCase => ({ name, json, valid: true });
const invalid = (
  name: string,
  json: string,
  sqlOnly = false,
  castError = false,
): CostItemsCase => ({
  name,
  json,
  valid: false,
  ...(sqlOnly ? { sqlOnly } : {}),
  ...(castError ? { castError } : {}),
});

export const COST_ITEMS_CASES: readonly CostItemsCase[] = [
  valid("empty array", "[]"),
  valid("per person with child amount", arr(item())),
  valid("per person, child amount null", arr(item({ childAmountCents: null }))),
  valid("one off", arr(item({ kind: "one_off", childAmountCents: null }))),
  valid("optional extra", arr(item({ included: false }))),
  valid("amount 0 is a price", arr(item({ amountCents: 0, childAmountCents: 0 }))),
  valid("amount written 1e2", rawAmount("1e2")), // jsonb normalises it to 100: accepted by both
  valid(
    "amount at the cap 1e11",
    arr(item({ amountCents: 100000000000, childAmountCents: 100000000000 })),
  ),
  valid("id with lowercase hex letters", arr(item({}, "abcdef01-0000-4000-8000-00000000000a"))),
  valid("two items, distinct ids", arr(item({}, ID_1), item({ name: "Fuochi" }, ID_2))),
  valid("exactly 30 items", many(30)),
  valid("per unit, quantity 30", arr(unit())),
  valid("per unit, quantity 0", arr(unit({ quantity: 0 }))),
  valid("per unit, quantity 9999", arr(unit({ quantity: 9999 }))),
  valid("per unit, unit price 0", arr(unit({ amountCents: 0 }))),
  valid("per unit, unit price at the cap 1e11", arr(unit({ amountCents: 100000000000 }))),
  valid("per unit, optional extra", arr(unit({ included: false }))),
  valid("per unit mixed with the other kinds", arr(item({}, ID_1), unit({}, ID_2))),
  valid("per unit, quantity written 1e2", rawQuantity("1e2")), // jsonb normalises it to 100
  valid("per unit, quantity with a leading space", rawQuantity(" 30")),
  valid("per person with quantity null", arr(item({ quantity: null }))),
  valid(
    "one off with quantity null",
    arr(item({ kind: "one_off", childAmountCents: null, quantity: null })),
  ),
  valid("name of 1 character", arr(item({ name: "a" }))),
  valid("name of 80 characters", arr(item({ name: "a".repeat(80) }))),
  valid("name of 80 emoji (160 UTF-16 units)", arr(item({ name: "😀".repeat(80) }))),
  valid("name of 16 ZWJ family emoji (80 code points)", arr(item({ name: "👨‍👩‍👧".repeat(16) }))),
  valid("NBSP inside the name", arr(item({ name: "Open bar" }))),
  valid("newline and tab inside the name", arr(item({ name: "Open\nbar\tx" }))),

  invalid("cost_items is an object", `{"a":1}`),
  invalid("cost_items is null", "null"),
  invalid("cost_items is a string", `"[]"`),
  invalid("31 items", many(31)),
  invalid("null element", "[null]"),
  invalid("element is an array", "[[]]"),
  invalid("element is a string", `["Open bar"]`),
  invalid("duplicate ids", arr(item({}, ID_1), item({ name: "Altro" }, ID_1))),
  invalid("id is not a uuid", arr(item({}, "not-a-uuid"))),
  invalid("id in uppercase", arr(item({}, "abcdef01-0000-4000-8000-00000000000a".toUpperCase()))),
  invalid("id without hyphens", arr(item({}, ID_1.replaceAll("-", "")))),
  invalid("id is a number", arr(item({ id: 1 }))),
  invalid("unknown extra key", arr(item({ note: "x" }))),
  invalid("missing key childAmountCents", arr({ ...item(), childAmountCents: undefined })),
  invalid("missing key included", arr({ ...item(), included: undefined })),
  invalid("name of 81 characters", arr(item({ name: "a".repeat(81) }))),
  invalid("name of 81 emoji", arr(item({ name: "😀".repeat(81) }))),
  invalid("empty name", arr(item({ name: "" }))),
  invalid("name of only spaces", arr(item({ name: "   " }))),
  invalid("name of only NBSP", arr(item({ name: "  " }))),
  invalid("name of only tab and newline", arr(item({ name: "\t\n" }))),
  invalid("name with leading space (stored untrimmed)", arr(item({ name: " Open bar" }))),
  invalid("name with trailing NBSP (stored untrimmed)", arr(item({ name: "Open bar " }))),
  invalid("name with trailing newline (stored untrimmed)", arr(item({ name: "Open bar\n" }))),
  invalid("name 80 characters plus a trailing space", arr(item({ name: `${"a".repeat(80)} ` }))),
  invalid("name is a number", arr(item({ name: 5 }))),
  invalid("name is null", arr(item({ name: null }))),
  invalid("kind unknown", arr(item({ kind: "per_head" }))),
  invalid("kind in another case", arr(item({ kind: "One_Off" }))),
  invalid("amount negative", arr(item({ amountCents: -1 }))),
  invalid("amount over the cap (1e11 + 1)", arr(item({ amountCents: 100000000001 }))),
  invalid("amount is a float 100.5", rawAmount("100.5")),
  invalid("amount written 100.0", rawAmount("100.0"), true),
  invalid(
    "name with U+0000",
    `[{"id":"${ID_1}","name":"a\\u0000b","kind":"one_off","amountCents":1,"childAmountCents":null,"included":true}]`,
    false,
    true,
  ),
  invalid(
    "name with an unpaired high surrogate",
    `[{"id":"${ID_1}","name":"a\\ud800b","kind":"one_off","amountCents":1,"childAmountCents":null,"included":true}]`,
    false,
    true,
  ),
  invalid(
    "name with an unpaired low surrogate",
    `[{"id":"${ID_1}","name":"a\\udc00b","kind":"one_off","amountCents":1,"childAmountCents":null,"included":true}]`,
    false,
    true,
  ),
  invalid("amount is a string", arr(item({ amountCents: "100" }))),
  invalid("amount is null", arr(item({ amountCents: null }))),
  invalid("amount is a boolean", arr(item({ amountCents: true }))),
  invalid("child amount negative", arr(item({ childAmountCents: -1 }))),
  invalid("child amount over the cap", arr(item({ childAmountCents: 100000000001 }))),
  invalid("child amount is a float", arr(item({ childAmountCents: 0.5 }))),
  invalid("child amount is a string", arr(item({ childAmountCents: "5" }))),
  invalid("child amount on a one_off", arr(item({ kind: "one_off", childAmountCents: 500 }))),
  invalid("per unit, quantity 10000", arr(unit({ quantity: 10000 }))),
  invalid("per unit, quantity -1", arr(unit({ quantity: -1 }))),
  invalid("per unit, quantity 3.5", arr(unit({ quantity: 3.5 }))),
  invalid("per unit, quantity is a string", arr(unit({ quantity: "30" }))),
  invalid("per unit, quantity is a boolean", arr(unit({ quantity: true }))),
  invalid("per unit, quantity absent (6 keys)", arr({ ...unit(), quantity: undefined })),
  invalid("per unit, quantity null", arr(unit({ quantity: null }))),
  invalid("per unit, quantity written 30.0", rawQuantity("30.0"), true),
  invalid("per unit, quantity written 0030", rawQuantity("0030"), false, true),
  invalid("per unit, quantity written +5", rawQuantity("+5"), false, true),
  invalid("per unit, child amount 500", arr(unit({ childAmountCents: 500 }))),
  invalid("per unit, child amount 0", arr(unit({ childAmountCents: 0 }))),
  invalid(
    "per unit, missing key childAmountCents",
    arr({ ...unit(), childAmountCents: undefined }),
  ),
  invalid("per unit, unit price over the cap", arr(unit({ amountCents: 100000000001 }))),
  invalid("per unit, unit price negative", arr(unit({ amountCents: -1 }))),
  invalid("per unit, kind in another case", arr(unit({ kind: "Per_Unit" }))),
  invalid("per unit, unknown extra key besides quantity", arr(unit({ note: "x" }))),
  invalid("per person with quantity 5", arr(item({ quantity: 5 }))),
  invalid("per person with quantity 0", arr(item({ quantity: 0 }))),
  invalid(
    "one off with quantity 5",
    arr(item({ kind: "one_off", childAmountCents: null, quantity: 5 })),
  ),
  invalid(
    "31 items with per unit",
    JSON.stringify([...JSON.parse(many(30)), unit({}, "00000000-0000-4000-8000-000000000099")]),
  ),
  invalid("per unit duplicate ids", arr(unit({}, ID_1), unit({ name: "Altro" }, ID_1))),
  invalid("included is a string", arr(item({ included: "true" }))),
  invalid("included is a number", arr(item({ included: 1 }))),
  invalid("included is null", arr(item({ included: null }))),
  // R-17: the optional key `alsoParty`, only `true` and only on per_person (absent = off)
  valid("also party on a per person", arr(item({ alsoParty: true }))),
  valid("also party, child amount null", arr(item({ alsoParty: true, childAmountCents: null }))),
  valid("also party, optional extra", arr(item({ alsoParty: true, included: false }))),
  valid("also party with quantity null", arr(item({ alsoParty: true, quantity: null }))),
  invalid(
    "also party on a one off",
    arr(item({ kind: "one_off", childAmountCents: null, alsoParty: true })),
  ),
  invalid("also party on a per unit", arr(unit({ alsoParty: true }))),
  invalid("also party false", arr(item({ alsoParty: false }))),
  invalid("also party null", arr(item({ alsoParty: null }))),
  invalid("also party is the string true", arr(item({ alsoParty: "true" }))),
  invalid("also party is a number", arr(item({ alsoParty: 1 }))),
  invalid("also party with an unknown 8th key", arr(item({ alsoParty: true, note: "x" }))),
  invalid("also party with quantity 5", arr(item({ alsoParty: true, quantity: 5 }))),
];
