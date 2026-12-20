import { describe, expect, it } from "vitest";

/**
 * FEAT-2026-007 / QA-7: frozen oracle of the R-08 reader. `parseItem` and `costItemsFromJson` below are a
 * copy of `src/domain/location-costs/items.ts` at commit f147919 (R-08). It must NOT import the current
 * code and must never be updated: it models what an old deployment reads from the DB after the new
 * `per_unit` kind / `quantity` key exist (BR2 premise: the old reader hides them, never crashes).
 * Only deviation from the original: the trim set is `/\s/` (identical to String.prototype.trim), and
 * MAX_CENTS is inlined (1e11).
 */
const MAX_COST_ITEMS = 30;
const MAX_COST_NAME_LENGTH = 80;
const MAX_AMOUNT_CENTS = 100_000_000_000;

type R08Item = {
  id: string;
  name: string;
  kind: "per_person" | "one_off";
  amountCents: number;
  childAmountCents: number | null;
  included: boolean;
};

function normalizeCostName(raw: string): string {
  const chars = [...raw];
  let start = 0;
  let end = chars.length;
  while (start < end && /\s/.test(chars[start]!)) start += 1;
  while (end > start && /\s/.test(chars[end - 1]!)) end -= 1;
  return chars.slice(start, end).join("");
}

const costNameLength = (name: string): number => [...name].length;
const UNPAIRED_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEYS = ["id", "name", "kind", "amountCents", "childAmountCents", "included"] as const;

const isCents = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= MAX_AMOUNT_CENTS;

function parseItem(raw: unknown): R08Item | string {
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

function r08CostItemsFromJson(value: unknown): R08Item[] {
  if (!Array.isArray(value)) return [];
  const items: R08Item[] = [];
  const ids = new Set<string>();
  for (const raw of value.slice(0, MAX_COST_ITEMS)) {
    const parsed = parseItem(raw);
    if (typeof parsed === "string" || ids.has(parsed.id)) continue;
    ids.add(parsed.id);
    items.push(parsed);
  }
  return items;
}

const ID_A = "00000000-0000-4000-8000-00000000000a";
const ID_B = "00000000-0000-4000-8000-00000000000b";
const ID_C = "00000000-0000-4000-8000-00000000000c";
const ID_D = "00000000-0000-4000-8000-00000000000d";

const person = {
  id: ID_A,
  name: "Menu",
  kind: "per_person",
  amountCents: 9000,
  childAmountCents: 4500,
  included: true,
};
const oneOff = {
  id: ID_B,
  name: "Affitto",
  kind: "one_off",
  amountCents: 150000,
  childAmountCents: null,
  included: false,
};

describe("frozen R-08 reader (QA-7)", () => {
  it("reads 6-key per_person and one_off items as before", () => {
    expect(r08CostItemsFromJson([person, oneOff])).toEqual([person, oneOff]);
  });

  it("hides an item with kind per_unit, with or without a 7th key quantity", () => {
    const sixKeys = { id: ID_C, name: "Torta", kind: "per_unit", amountCents: 500, childAmountCents: null, included: true };
    const sevenKeys = { ...sixKeys, quantity: 12 };
    expect(parseItem(sixKeys)).toBe("kind");
    expect(parseItem(sevenKeys)).toBe("keys");
    expect(r08CostItemsFromJson([sixKeys])).toEqual([]);
    expect(r08CostItemsFromJson([sevenKeys])).toEqual([]);
  });

  it("hides a 7th key quantity even on an old kind", () => {
    for (const base of [person, oneOff]) {
      const withQuantity = { ...base, quantity: null };
      expect(parseItem(withQuantity)).toBe("keys");
      expect(r08CostItemsFromJson([withQuantity])).toEqual([]);
    }
  });

  it("drops only the hidden items and keeps the rest, in order, without crashing", () => {
    const perUnit = { id: ID_D, name: "Fiori", kind: "per_unit", amountCents: 2000, childAmountCents: null, included: true, quantity: 3 };
    expect(r08CostItemsFromJson([person, perUnit, oneOff])).toEqual([person, oneOff]);
  });

  it("hides a lit cost (7th key alsoParty, FEAT-2026-017) and keeps the others in order: nothing crashes (D6)", () => {
    const lit = { ...person, alsoParty: true };
    expect(parseItem(lit)).toBe("keys");
    expect(r08CostItemsFromJson([oneOff, lit, person])).toEqual([oneOff, person]);
    expect(r08CostItemsFromJson([lit])).toEqual([]);
  });

  it("keeps refusing the R-08 invalid kind per_head", () => {
    const perHead = { ...person, kind: "per_head" };
    expect(parseItem(perHead)).toBe("kind");
    expect(r08CostItemsFromJson([perHead])).toEqual([]);
  });
});
