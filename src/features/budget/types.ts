import type { BudgetCategory, BudgetItem, ItemStatus, Payment, PaymentKind } from "@/domain/budget";
import type { EstimateContext, LinkedLocation } from "@/features/location-costs/types";
import type { SupplierNames } from "@/features/suppliers/types";
import type { PlainDate } from "@/lib/dates/plain-date";
import type { Cents } from "@/lib/money";

export type {
  ActionFailure,
  ActionResult,
  ConflictInfo,
  VersionedResult,
} from "@/features/decisions/types";

/**
 * View models of the Budget screens (T13). Plain JSON only (no `Date`, no class): the server
 * components hand them to the client components as props. They extend the pure domain shapes, so
 * the totals, warnings and bars are computed with `@/domain/budget` straight on them.
 */

export interface CategoryView extends BudgetCategory {
  readonly version: number;
  /** Key of a predefined category, `null` for one the couple added. */
  readonly defaultKey: string | null;
}

export interface ItemView extends BudgetItem {
  readonly version: number;
  /** The location this item came from ("Porta nel Budget"); absent or `null` for a plain item. */
  readonly locationOptionId?: string | null;
  /** The cost this item came from (FEAT-2026-013); absent or `null` for a plain item. */
  readonly otherCostId?: string | null;
}

/** The cost behind a linked item, as the category page needs it (FEAT-2026-013, AC12). */
export interface LinkedCostView {
  readonly id: string;
  readonly name: string;
  readonly included: boolean;
  /** Soft-deleted (or no longer readable): the item keeps its figure, the notice says why. */
  readonly deletedAt: string | null;
  /** The amount the cost has now, in cents as a string (a bigint is not plain JSON); `null` = none. */
  readonly cents: string | null;
}

export interface PaymentView extends Payment {
  readonly version: number;
}

export interface VersionView {
  readonly id: string;
  readonly totalCents: Cents;
  readonly createdAt: string;
  readonly reason: string | null;
  /** Already resolved: first name or "Il sistema"; never an id. */
  readonly authorName: string;
}

export interface BudgetSnapshot {
  readonly weddingId: string;
  /** Newest first (the first one is the current total). */
  readonly versions: readonly VersionView[];
  /** Live categories only, in display order. */
  readonly categories: readonly CategoryView[];
  /** Live items of live categories. */
  readonly items: readonly ItemView[];
  /** Live payments of live items. */
  readonly payments: readonly PaymentView[];
  readonly partnerName: string;
  /** Supplier id -> name; absent when they cannot be read (`withSupplierNames` of `./model`). */
  readonly supplierNames?: SupplierNames;
  /**
   * The locations behind linked items and the estimate context, for "La stima della location è
   * cambiata" (FEAT-2026-006). Plain JSON: the estimate is computed where it is shown.
   */
  readonly linkedLocations?: readonly LinkedLocation[];
  readonly estimateContext?: EstimateContext | null;
  /** The costs behind linked items (FEAT-2026-013); loaded with `withLinkedLocations`. */
  readonly linkedCosts?: readonly LinkedCostView[];
  /**
   * Live estimated costs per live category id (FEAT-2026-013, BR5): only categories with costs
   * appear. Opt-in (`withCostCounts`); absent = not loaded or old schema.
   */
  readonly costCounts?: Readonly<Record<string, number>>;
}

export type { ItemStatus, PaymentKind, PlainDate };

export interface ItemInput {
  description: string;
  status: ItemStatus;
  plannedCents: Cents;
  agreedCents: Cents | null;
}

export interface PaymentInput {
  kind: PaymentKind;
  amountCents: Cents;
  dueDate: PlainDate | null;
  paid: boolean;
  paidOn: PlainDate | null;
}
