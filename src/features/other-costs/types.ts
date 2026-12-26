import type { CostKind, Headcount } from "@/domain/location-costs";
import type { EstimateSource, GrandState, OperatorRecord, OtherCost } from "@/domain/other-costs";
import type {
  EstimateContext,
  LinkedLocation,
  LiveCategory,
} from "@/features/location-costs/types";

export type { ActionResult, VersionedResult } from "@/features/decisions/types";
export type { Db } from "@/features/location-costs/reads";

/** A cost as the page holds it: the domain cost plus the `version` that update, delete and restore need. */
export interface CostRecord extends OtherCost {
  readonly version: number;
}

/** A live operator as the page holds it: the domain record plus the `version` that edit, delete and restore need. */
export interface OperatorItem extends OperatorRecord {
  readonly version: number;
}

/** A cost sheet to create with its operators: `roles` already trimmed; none = today's single insert. */
export interface CostWithRolesInput extends CostInput {
  roles?: string[];
}

/** What the sheet sends for one cost (the shape rules of BR1 are in `schemas.ts` and in the database). */
export interface CostInput {
  name: string;
  categoryId: string;
  kind: CostKind;
  amountCents: number;
  /** Only `per_person`; `null` = same as the adult price. */
  childAmountCents: number | null;
  /** Only `per_unit`. */
  quantity: number | null;
  included: boolean;
}

/** A live Budget item that comes from a cost; the Budget's conflict dialog reads description and agreed. */
export interface CostBudgetLink {
  readonly id: string;
  readonly version: number;
  readonly status: "planned" | "agreed" | "cancelled";
  readonly description: string;
  readonly agreedCents: number | null;
  readonly plannedCents: number;
  readonly categoryId: string;
  readonly otherCostId: string;
}

/** A live item already in a category (anti-duplicates list of the confirmation, PO-2). */
export interface CategoryItem {
  readonly id: string;
  readonly description: string;
  readonly status: "planned" | "agreed" | "cancelled";
  readonly plannedCents: number;
  readonly agreedCents: number | null;
}

/**
 * What "Porta nel Budget" sends: the description is the cost's name and the amount is recomputed by
 * the server, which refuses (`amount_changed`) when it differs from `expectedCents`, the amount shown.
 */
export interface BringCostInput {
  costId: string;
  expectedCents: number;
  /** A LIVE category, chosen in the dialog (it can differ from the cost's own, P8). */
  categoryId: string;
}

/**
 * Everything the page needs, plain JSON (no bigint: totals are computed where they are shown).
 * Without `decisions/read` (`canReadDecisions = false`) there is no context, no headcount and no
 * location: never a fallback number (D5, P4).
 */
export interface CostsSnapshot {
  /** Live costs in insertion order. */
  costs: CostRecord[];
  /** Live categories in the order of the Budget. */
  categories: LiveCategory[];
  canReadDecisions: boolean;
  /** `null` without `decisions/read`. */
  context: EstimateContext | null;
  /** The people the estimates use; `null` = numbers not readable. */
  headcount: Headcount | null;
  /** Live options of the `location` decision (candidates, chosen, discarded); `[]` without permission. */
  locations: LinkedLocation[];
  /** `costLinkReady`: the Budget has the link column (false = "Porta nel Budget" disabled). */
  costLinkReady: boolean;
  /** Live Budget items linked to a cost. Empty without the column or `budget/read`. */
  links: CostBudgetLink[];
  /**
   * `operatorsReady`: the operators table exists (false = everything about operators is hidden).
   * Optional only so older fixtures still type-check; absent = not ready.
   */
  operatorsReady?: boolean;
  /** Live operators of the wedding (all costs, for the limit); `[]` when not ready. */
  operators?: OperatorItem[];
}

/** `ready = false`: the table is not there (old schema), the page says "non ancora disponibili". */
export type CostsPage = ({ ready: true } & CostsSnapshot) | { ready: false };

/** For the Budget card: isolated, so a failed read never takes the Budget down. */
export type CostsSummary =
  | { status: "off" }
  | { status: "error" }
  | {
      status: "ready";
      count: number;
      state: GrandState;
      /** Bigint as a decimal string (plain JSON); `null` = no figure to show (D8). */
      totalCents: string | null;
      /** The expenses behind `totalCents`; empty without a figure. */
      sources: readonly EstimateSource[];
      /** Linked "Previsto" items of counted costs whose amount changed (PO-3). */
      staleCount: number;
    };
