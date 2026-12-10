import type { CostKind, Headcount } from "@/domain/location-costs";
import type { GrandState, OtherCost } from "@/domain/other-costs";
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
      /** Step B: linked items whose estimate changed. */
      staleCount: number;
    };
