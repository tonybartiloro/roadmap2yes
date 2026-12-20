import { itemLine, type Line } from "../location-costs/estimate";
import type { CostItem, Headcount } from "../location-costs/types";
import type { OtherCost } from "./types";

/**
 * "unavailable": a per-person cost and the headcount cannot be read (never a fallback number).
 * "no_people": a per-person cost with nobody to count (adults and children both 0); its line is 0.
 */
export type CostLineState = "complete" | "unavailable" | "no_people";

export interface CostLineResult {
  readonly state: CostLineState;
  /** `null` only when `unavailable`. */
  readonly line: Line | null;
}

function toItem(cost: OtherCost): CostItem {
  const base = {
    id: cost.id,
    name: cost.name,
    amountCents: cost.amountCents,
    included: cost.included,
  };
  if (cost.kind === "per_unit") {
    return { ...base, kind: "per_unit", childAmountCents: null, quantity: cost.quantity ?? 0 };
  }
  return { ...base, kind: cost.kind, childAmountCents: cost.childAmountCents };
}

/**
 * One cost as a calculation row (AC4, AC5). "Una volta sola" and "A quantità" never depend on
 * the number, so they are always `complete`. Exact: `bigint` only.
 */
export function costLine(cost: OtherCost, headcount: Headcount | null): CostLineResult {
  const item = toItem(cost);
  if (cost.kind !== "per_person") {
    const none = { adults: 0, children: 0, infants: 0 };
    return { state: "complete", line: itemLine(item, none, none) };
  }
  if (headcount === null) return { state: "unavailable", line: null };
  const { main, party } = headcount;
  // Estimated costs never have `alsoParty` (D1): the party people only add the "a tutto" header.
  const line = itemLine(item, main, party);
  const nobody = main.adults + main.children === 0;
  return { state: nobody ? "no_people" : "complete", line };
}

export interface CostRow {
  readonly cost: OtherCost;
  readonly state: CostLineState;
  readonly line: Line | null;
  /** In the total: included, and its amount is known. */
  readonly counted: boolean;
}

export interface CostGroup {
  /** `null` = "Senza categoria" (category deleted or unknown), always last. */
  readonly categoryId: string | null;
  /** Insertion order, as given. */
  readonly rows: readonly CostRow[];
  /** Counted rows with a known amount. */
  readonly subtotal: bigint;
  /** Some counted per-person cost has no number: the subtotal is partial. */
  readonly unavailable: boolean;
}

export interface OtherCostsTotal {
  /** Sum of counted costs with a known amount. */
  readonly counted: bigint;
  /** Sum of optional costs with a known amount. */
  readonly optional: bigint;
  /** Counted `one_off` + `per_unit`: the part that never depends on the number. */
  readonly fixedCounted: bigint;
  /** A counted per-person cost cannot be calculated: `counted` is partial. */
  readonly perPersonUnavailable: boolean;
  /** An optional per-person cost cannot be calculated: `optional` is partial. */
  readonly optionalUnavailable: boolean;
  readonly hasOptional: boolean;
  /** At least one counted cost with a known amount (a counted per-person cost with nobody counts as 0). */
  readonly hasCounted: boolean;
  /** A counted per-person cost has nobody to count: its 0 is not a figure (REV-3, D8). */
  readonly perPersonNoPeople: boolean;
  readonly groups: readonly CostGroup[];
}

/**
 * Totals of the costs (AC4, AC5, BR2, BR5). `liveCategoryIds` are the live categories in Budget
 * order; costs of any other category go to "Senza categoria", last, and still count. Costs
 * keep the input (insertion) order inside a group. Empty groups are not returned.
 */
export function otherCostsTotal(
  costs: readonly OtherCost[],
  liveCategoryIds: readonly string[],
  headcount: Headcount | null,
): OtherCostsTotal {
  const rows: CostRow[] = costs.map((cost) => {
    const { state, line } = costLine(cost, headcount);
    return { cost, state, line, counted: cost.included && line !== null };
  });
  const live = new Set(liveCategoryIds);
  const bucket = (ids: (string | null)[]): CostGroup[] =>
    ids.flatMap((categoryId) => {
      const own = rows.filter((r) =>
        categoryId === null ? !live.has(r.cost.categoryId) : r.cost.categoryId === categoryId,
      );
      if (own.length === 0) return [];
      return [
        {
          categoryId,
          rows: own,
          subtotal: own.reduce((a, r) => (r.counted ? a + (r.line?.cents ?? 0n) : a), 0n),
          unavailable: own.some((r) => r.cost.included && r.state === "unavailable"),
        },
      ];
    });
  const groups = bucket([...new Set(liveCategoryIds), null]);

  let counted = 0n;
  let optional = 0n;
  let fixedCounted = 0n;
  for (const r of rows) {
    if (r.line === null) continue;
    if (r.cost.included) {
      counted += r.line.cents;
      if (r.cost.kind !== "per_person") fixedCounted += r.line.cents;
    } else {
      optional += r.line.cents;
    }
  }
  return {
    counted,
    optional,
    fixedCounted,
    perPersonUnavailable: rows.some((r) => r.cost.included && r.state === "unavailable"),
    optionalUnavailable: rows.some((r) => !r.cost.included && r.state === "unavailable"),
    hasOptional: rows.some((r) => !r.cost.included),
    hasCounted: rows.some((r) => r.counted),
    perPersonNoPeople: rows.some((r) => r.cost.included && r.state === "no_people"),
    groups,
  };
}
