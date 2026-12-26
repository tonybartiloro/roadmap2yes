import type { CostKind } from "../location-costs/types";

/**
 * One row of `other_costs` (FEAT-2026-013). Amounts are integer cents as `number` (0..1e11, checked
 * by the DB); only computed totals are `bigint`. Same shape rules as a location cost item:
 * `childAmountCents` only for `per_person`, `quantity` only for `per_unit`.
 */
export interface OtherCost {
  readonly id: string;
  readonly name: string;
  readonly categoryId: string;
  readonly kind: CostKind;
  /** For `per_unit` this is the unit price. */
  readonly amountCents: number;
  readonly childAmountCents: number | null;
  readonly quantity: number | null;
  /** `false` = optional ("Solo se lo vuoi"), outside the total. */
  readonly included: boolean;
}

/** One expense of the total: the chosen location or a counted cost, with what it is estimated today. */
export interface EstimateSource {
  /** Id of the location option or of the cost: what a Soldi item is linked to. */
  readonly id: string;
  readonly cents: number;
}

/** A supplier as the operator rules see it (FEAT-2026-015). `deleted` = soft-deleted cost. */
export interface OperatorSupplier {
  readonly id: string;
  readonly name: string;
  readonly included: boolean;
  readonly deleted: boolean;
}

/** One row of `other_cost_operators`: only the role, no person (D10). */
export interface OperatorRecord {
  readonly id: string;
  readonly otherCostId: string;
  readonly role: string;
  readonly deleted: boolean;
}

/** `hidden` = supplier deleted; `not_counted` = optional supplier; `counted` = in the total. */
export type OperatorStatus = "counted" | "not_counted" | "hidden";

/** Counted roles of one supplier, for the Scelte summary. */
export interface SupplierOperators {
  readonly supplierId: string;
  readonly name: string;
  readonly roles: readonly string[];
}
