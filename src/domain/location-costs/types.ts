/**
 * Pure types for location costs (FEAT-2026-006). Amounts are integer cents as `number`
 * (0..MAX_CENTS, validated by the DB); only computed totals are `bigint` (ARC-6).
 */

export type CostKind = "per_person" | "one_off";

/** The three optional per-person prices of a location. `null` = not filled in (0 is a price). */
export interface PerPersonPrices {
  readonly adultCents: number | null;
  readonly childCents: number | null;
  readonly infantCents: number | null;
}

/** One element of `decision_options.cost_items` (same keys as the jsonb). */
export interface CostItem {
  readonly id: string;
  readonly name: string;
  readonly kind: CostKind;
  readonly amountCents: number;
  /** Only for `per_person`; `null` = same as adults. */
  readonly childAmountCents: number | null;
  /** `false` = optional extra, outside the total. */
  readonly included: boolean;
}

export interface People {
  readonly adults: number;
  readonly children: number;
  readonly infants: number;
}

export type EstimateSource = "guest_list" | "rsvp_yes" | "manual";

/** Row of `location_estimates` (one per wedding). */
export interface EstimateSetting {
  readonly source: EstimateSource;
  readonly manualAdults: number | null;
  readonly manualChildren: number | null;
  readonly manualInfants: number | null;
  /** Who wrote it last ("Cambiato da {nome}"). */
  readonly updatedBy: string | null;
}

/** Result of the `location_estimate_counts()` RPC. */
export interface EstimateCounts {
  readonly guestList: CountTriple;
  readonly yes: CountTriple;
}

export interface CountTriple {
  readonly adult: number;
  readonly child: number;
  readonly infant: number;
}

/** `weddings.guest_band`. */
export type GuestBandValue = "up_to_50" | "50_80" | "80_120" | "over_120" | "unknown";
