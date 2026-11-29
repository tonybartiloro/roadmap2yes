import { MAX_CENTS } from "@/lib/money";
import type { CostItem } from "./types";

/**
 * Validation of `cost_items`, aligned with the DB check `private.cost_items_ok` (QA-10). The shared
 * case table `cost-items.cases.ts` is what both engines must agree on. Rules:
 * - an array of at most 30 elements with unique ids;
 * - each element has EXACTLY the keys id, name, kind, amountCents, childAmountCents, included;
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
export const COST_NAME_TRIM_CHARS =
  "\t\n\v\f\r              " +
  "    　﻿";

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

const UUID =/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEYS = ["id", "name", "kind", "amountCents", "childAmountCents", "included"] as const;

export const isCents = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= MAX_AMOUNT_CENTS;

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
  | "included";

function parseItem(raw: unknown): CostItem | CostItemIssue {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return "not_object";
  const o = raw as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length !== KEYS.length || !KEYS.every((k) => keys.includes(k))) return "keys";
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
  if (o.kind !== "per_person" && o.kind !== "one_off") return "kind";
  if (!isCents(o.amountCents)) return "amount";
  const child = o.childAmountCents;
  if (child !== null && !isCents(child)) return "child_amount";
  if (child !== null && o.kind === "one_off") return "child_amount";
  if (typeof o.included !== "boolean") return "included";
  return {
    id: o.id,
    name,
    kind: o.kind,
    amountCents: o.amountCents,
    childAmountCents: child,
    included: o.included,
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
