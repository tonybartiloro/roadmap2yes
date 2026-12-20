import type {
  CostItem,
  EstimateCounts,
  EstimateSetting,
  EstimateSource,
  GuestBandValue,
  PartyPrices,
  PerPersonPrices,
} from "@/domain/location-costs";
import type { SupplierOperators } from "@/domain/other-costs";

export type { ActionResult, VersionedResult } from "@/features/decisions/types";

/** No party price (below `partyReady`, or an option that has none): the party part prices at nothing. */
export const NO_PARTY_PRICES: PartyPrices = {
  adultCents: null,
  childCents: null,
  infantCents: null,
};

/**
 * Everything the estimates need besides the option itself (T5). Plain JSON, no bigint: totals are
 * computed where they are shown (ARC-6).
 */
export interface EstimateContext {
  /** `null` = no choice saved yet: the default of D2 applies. */
  readonly setting: EstimateSetting | null;
  /** `null` = numbers not readable (no `guests/read`, or the RPC is not there yet). */
  readonly counts: EstimateCounts | null;
  readonly band: GuestBandValue | null;
  /** `false` only when the migration is missing (table absent): costs are read-only. */
  readonly writesReady: boolean;
  /**
   * `false` while the party columns are missing (second migration not applied): party numbers and
   * prices are not read or written, the party fields stay hidden. Independent of the guests `m3`.
   * Absent = `false` (a context built before the probe existed).
   */
  readonly partyReady?: boolean;
  /**
   * `false` only when `location_cost_items_level` is absent (R-17 migration missing): the switch
   * "Conta anche chi viene solo al party" is hidden and the sheet saves as before. Absent = `false`.
   */
  readonly partyCostsReady?: boolean;
  /**
   * `false` only when the operators migration is missing (`location_operator_count` absent, FEAT-2026-015):
   * operators and their price are hidden and the totals are as before. Absent = `false`.
   */
  readonly operatorsReady?: boolean;
  /**
   * The counted operators (N), the same for every location: 0 when the RPC says `null` (no
   * `decisions/read`), below `operatorsReady` or absent.
   */
  readonly operators?: number;
}

/**
 * The read-only operators summary of Scelte → Location (AC5): `count` is the counted number (from
 * the RPC, always); `bySupplier` only with `budget/read` (`null` otherwise: just the number).
 */
export interface OperatorsSummaryData {
  readonly count: number;
  readonly bySupplier: readonly SupplierOperators[] | null;
}

export interface SetEstimateInput {
  weddingId: string;
  source: EstimateSource;
  /** Optional: the saved manual numbers stay when omitted (BR5). */
  manual?: { adults: number; children: number; infants: number };
  /** The manual numbers of "solo al party"; written only when `partyReady`, else ignored. */
  manualParty?: { adults: number; children: number; infants: number };
}

export interface BringInput {
  optionId: string;
  /** From the dialog (live categories already loaded); omitted = "Location" else the first live. */
  categoryId?: string | null;
  description: string;
  /** The amount the user saw and confirmed (BR6): never recomputed by the server. */
  plannedCents: number;
}

export interface BudgetLink {
  readonly id: string;
  readonly version: number;
  readonly status: "planned" | "agreed" | "cancelled";
  /** The item's own description and agreed amount: the Budget's conflict dialog shows them. */
  readonly description: string;
  readonly agreedCents: number | null;
  readonly plannedCents: number;
  readonly categoryId: string;
  readonly locationOptionId: string;
}

export interface LinkedLocation {
  readonly id: string;
  readonly title: string;
  readonly status: "candidate" | "chosen" | "discarded";
  readonly deletedAt: string | null;
  readonly prices: PerPersonPrices;
  /** All `null` below `partyReady`; absent = all `null`. */
  readonly partyPrices?: PartyPrices;
  /** The per-operator price; `null` or absent = not filled in (or below `operatorsReady`). */
  readonly operatorPriceCents?: number | null;
  readonly costItems: CostItem[];
}

export interface LiveCategory {
  readonly id: string;
  readonly name: string;
  readonly defaultKey: string | null;
}
