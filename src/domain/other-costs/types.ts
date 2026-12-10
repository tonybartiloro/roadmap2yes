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
