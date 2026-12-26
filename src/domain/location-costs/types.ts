/**
 * Pure types for location costs (FEAT-2026-006). Amounts are integer cents as `number`
 * (0..MAX_CENTS, validated by the DB); only computed totals are `bigint` (ARC-6).
 */

export type CostKind = "per_person" | "one_off" | "per_unit";

/** Quantity of a `per_unit` cost: an integer 0..9999 (BR1). */
export const MAX_QUANTITY = 9999;

/** The three optional per-person prices of a location. `null` = not filled in (0 is a price). */
export interface PerPersonPrices {
  readonly adultCents: number | null;
  readonly childCents: number | null;
  readonly infantCents: number | null;
}

/** One element of `decision_options.cost_items` (same keys as the jsonb). */
export type CostItem = PersonCostItem | PerUnitCostItem;

interface CostItemBase {
  readonly id: string;
  readonly name: string;
  /** For `per_unit` this is the unit price. */
  readonly amountCents: number;
  /** `false` = optional extra, outside the total. */
  readonly included: boolean;
}

/** `per_person` and `one_off`: the six keys of FEAT-2026-006 (no `quantity`). */
export interface PersonCostItem extends CostItemBase {
  readonly kind: "per_person" | "one_off";
  /** Only for `per_person`; `null` = same as adults. */
  readonly childAmountCents: number | null;
  /**
   * R-17, only `per_person`: also count people who come only to the party. Present only when
   * on (`true`); absent = off, so every existing cost is unchanged.
   */
  readonly alsoParty?: true;
}

/** "A quantità" (FEAT-2026-007): unit price × quantity, independent of the people. */
export interface PerUnitCostItem extends CostItemBase {
  readonly kind: "per_unit";
  readonly childAmountCents: null;
  readonly quantity: number;
}

export interface People {
  readonly adults: number;
  readonly children: number;
  readonly infants: number;
}

/** Everyone in a group, infants included. */
export const sizeOf = (p: People): number => p.adults + p.children + p.infants;

/**
 * The numbers behind an estimate (FEAT-2026-012): `main` = people who come to everything,
 * `party` = people who come only to the party. Spouses are always `main`.
 */
export interface Headcount {
  readonly main: People;
  readonly party: People;
}

/** The three optional per-person prices of the party; same rules as `PerPersonPrices`. */
export type PartyPrices = PerPersonPrices;

/**
 * Operators of the chosen location (FEAT-2026-015): `count` = counted operators (N, the same for
 * every location), `priceCents` = the location's per-operator price (P); `null` = not filled in.
 */
export interface OperatorsInput {
  readonly count: number;
  readonly priceCents: number | null;
}

/** No operators and no price: the estimate behaves exactly as before (BR3). */
export const NO_OPERATORS: OperatorsInput = { count: 0, priceCents: null };

export type EstimateSource = "guest_list" | "rsvp_yes" | "manual";

/** Row of `location_estimates` (one per wedding). */
export interface EstimateSetting {
  readonly source: EstimateSource;
  readonly manualAdults: number | null;
  readonly manualChildren: number | null;
  readonly manualInfants: number | null;
  /** Party-only numbers written by hand; absent (old schema) or `null` = 0. */
  readonly manualPartyAdults?: number | null;
  readonly manualPartyChildren?: number | null;
  readonly manualPartyInfants?: number | null;
  /** Who wrote it last ("Cambiato da {nome}"). */
  readonly updatedBy: string | null;
}

/** Result of the `location_estimate_counts()` RPC. */
export interface EstimateCounts {
  readonly guestList: CountTriple;
  readonly yes: CountTriple;
  /** Party-only subsets of `guestList` and `yes` (the triples above stay "everyone"); absent = 0. */
  readonly guestListParty?: CountTriple;
  readonly yesParty?: CountTriple;
  /** Who answered no, already inside `guestList` and `guestListParty`; absent (old schema) = 0. */
  readonly no?: CountTriple;
  readonly noParty?: CountTriple;
  /** Live spouses, already inside both triples (M2); absent below M2 = 0. */
  readonly spouses?: number;
}

export interface CountTriple {
  readonly adult: number;
  readonly child: number;
  readonly infant: number;
}

/** `weddings.guest_band`. */
export type GuestBandValue = "up_to_50" | "50_80" | "80_120" | "over_120" | "unknown";
