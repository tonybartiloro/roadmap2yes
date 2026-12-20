import { MAX_CENTS } from "@/lib/money";
import { MAX_QUANTITY, type CostItem } from "./types";

/**
 * Validation of `cost_items`, aligned with the DB check `private.cost_items_ok` (QA-10). The shared
 * case table `cost-items.cases.ts` is what both engines must agree on. Rules:
 * - an array of at most 30 elements with unique ids;
 * - each element has the keys id, name, kind, amountCents, childAmountCents, included, plus
 *   `quantity`: required for `per_unit` (integer 0..9999, childAmountCents null), absent or null
 *   for the other kinds (normalised to six keys on read; `toStoredItems` writes them as six);
 * - optionally `alsoParty` (R-17): only the value `true`, only on `per_person`;
 * - id: lowercase canonical uuid text (8-4-4-4-12);
 * - name: stored already trimmed (COST_NAME_TRIM_CHARS at both ends), 1..80 code points
 *   (`char_length` in PG, `[...s].length` here);
 * - amounts: integers 0..1e11 (`^[0-9]+$` on the jsonb text). `100.0` is refused by the DB (jsonb
 *   keeps its scale; JS cannot see it: sqlOnly), `1e2` is ACCEPTED by the DB (jsonb normalises it
 *   to `100`) and by JS (`JSON.parse`), `"100"` and `100.5` are refused by both;
 * - a name never holds U+0000 or an unpaired surrogate (the jsonb cast itself fails: `castError`);
 * - childAmountCents: integer or null, and null for `one_off`; included: boolean.
 */
export const MAX_COST_ITEMS = 30;
export const MAX_COST_NAME_LENGTH = 80;
export const MAX_AMOUNT_CENTS = MAX_CENTS;

/**
 * Characters trimmed from both ends of a name: exactly the set of `String.prototype.trim`.
 * PG must use `btrim(name, <this set>)`: its default `btrim` only strips the plain space.
 */
export const COST_NAME_TRIM_CHARS = "\t\n\v\f\r              " + "    　﻿";

const trimSet = new Set(COST_NAME_TRIM_CHARS);

/** What the form stores: the name without the surrounding blanks. */
export function normalizeCostName(raw: string): string {
  const chars = [...raw];
  let start = 0;
  let end = chars.length;
  while (start < end && trimSet.has(chars[start]!)) start += 1;
  while (end > start && trimSet.has(chars[end - 1]!)) end -= 1;
  return chars.slice(start, end).join("");
}

export const costNameLength = (name: string): number => [...name].length;

/** jsonb refuses U+0000 and unpaired surrogates at cast time (22P05/22P02): refuse them here. */
const UNPAIRED_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEYS = ["id", "name", "kind", "amountCents", "childAmountCents", "included"] as const;

export const isCents = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= MAX_AMOUNT_CENTS;

/** Quantity of a `per_unit` cost: an integer 0..MAX_QUANTITY (`^[0-9]{1,4}$` in the DB). */
export const isQuantity = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_QUANTITY;

export type CostItemIssue =
  | "not_array"
  | "too_many"
  | "duplicate_id"
  | "not_object"
  | "keys"
  | "id"
  | "name"
  | "kind"
  | "amount"
  | "child_amount"
  | "quantity"
  | "also_party"
  | "included";

function parseItem(raw: unknown): CostItem | CostItemIssue {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return "not_object";
  const o = raw as Record<string, unknown>;
  const keys = Object.keys(o);
  const hasQuantity = keys.includes("quantity");
  const hasAlsoParty = keys.includes("alsoParty");
  const extra = (hasQuantity ? 1 : 0) + (hasAlsoParty ? 1 : 0);
  if (keys.length !== KEYS.length + extra || !KEYS.every((k) => keys.includes(k))) {
    return "keys";
  }
  // R-17: only the JSON value `true`, only on `per_person` (absent = off).
  if (hasAlsoParty && (o.alsoParty !== true || o.kind !== "per_person")) return "also_party";
  if (typeof o.id !== "string" || !UUID.test(o.id)) return "id";
  const name = o.name;
  if (
    typeof name !== "string" ||
    name !== normalizeCostName(name) ||
    costNameLength(name) < 1 ||
    costNameLength(name) > MAX_COST_NAME_LENGTH ||
    name.includes("\u0000") ||
    UNPAIRED_SURROGATE.test(name)
  ) {
    return "name";
  }
  if (o.kind !== "per_person" && o.kind !== "one_off" && o.kind !== "per_unit") return "kind";
  if (!isCents(o.amountCents)) return "amount";
  const child = o.childAmountCents;
  if (child !== null && !isCents(child)) return "child_amount";
  if (child !== null && o.kind !== "per_person") return "child_amount";
  if (typeof o.included !== "boolean") return "included";
  if (o.kind === "per_unit") {
    if (!isQuantity(o.quantity)) return "quantity";
    return {
      id: o.id,
      name,
      kind: "per_unit",
      amountCents: o.amountCents,
      childAmountCents: null,
      quantity: o.quantity,
      included: o.included,
    };
  }
  // The other kinds accept `quantity: null` (or no key) and normalise to six keys.
  if (hasQuantity && o.quantity !== null) return "quantity";
  return {
    id: o.id,
    name,
    kind: o.kind,
    amountCents: o.amountCents,
    childAmountCents: child,
    included: o.included,
    ...(hasAlsoParty ? { alsoParty: true as const } : {}),
  };
}

export type CostItemsResult =
  | { readonly ok: true; readonly items: CostItem[] }
  | { readonly ok: false; readonly issue: CostItemIssue; readonly index: number | null };

/** Strict check of the stored form (what the DB accepts). */
export function validateCostItems(value: unknown): CostItemsResult {
  if (!Array.isArray(value)) return { ok: false, issue: "not_array", index: null };
  if (value.length > MAX_COST_ITEMS) return { ok: false, issue: "too_many", index: null };
  const items: CostItem[] = [];
  const ids = new Set<string>();
  for (const [index, raw] of value.entries()) {
    const parsed = parseItem(raw);
    if (typeof parsed === "string") return { ok: false, issue: parsed, index };
    if (ids.has(parsed.id)) return { ok: false, issue: "duplicate_id", index };
    ids.add(parsed.id);
    items.push(parsed);
  }
  return { ok: true, items };
}

/** One element as stored in the jsonb: six keys, seven (with `quantity`) for `per_unit`. */
export interface StoredCostItem {
  readonly id: string;
  readonly name: string;
  readonly kind: CostItem["kind"];
  readonly amountCents: number;
  readonly childAmountCents: number | null;
  readonly included: boolean;
  readonly quantity?: number;
  /** Only written when on (R-17): absent = off, so old readers keep seeing six keys. */
  readonly alsoParty?: true;
}

/** What is written to `cost_items`: exactly the keys of each kind, never extra ones. */
export function toStoredItems(items: readonly CostItem[]): StoredCostItem[] {
  return items.map((item): StoredCostItem => {
    const base = {
      id: item.id,
      name: item.name,
      kind: item.kind,
      amountCents: item.amountCents,
      childAmountCents: item.kind === "per_person" ? item.childAmountCents : null,
      included: item.included,
    };
    if (item.kind === "per_unit") return { ...base, quantity: item.quantity };
    return item.kind === "per_person" && item.alsoParty ? { ...base, alsoParty: true } : base;
  });
}

/**
 * Tolerant read of what the DB returned: anything that is not a valid element is dropped, so an
 * unknown shape never crashes the page. Not for writing: use `validateCostItems`.
 */
export function costItemsFromJson(value: unknown): CostItem[] {
  if (!Array.isArray(value)) return [];
  const items: CostItem[] = [];
  const ids = new Set<string>();
  for (const raw of value.slice(0, MAX_COST_ITEMS)) {
    const parsed = parseItem(raw);
    if (typeof parsed === "string" || ids.has(parsed.id)) continue;
    ids.add(parsed.id);
    items.push(parsed);
  }
  return items;
}
