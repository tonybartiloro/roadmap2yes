import { hasTotal, sortByEstimate, type Estimate } from "../location-costs/estimate";
import type { OtherCostsTotal } from "./total";

/** The chosen location (or none, or one the user may not read: `decisions/read` missing). */
export type LocationInput =
  | { readonly kind: "chosen"; readonly name: string; readonly estimate: Estimate }
  | { readonly kind: "none" }
  | { readonly kind: "denied" };

export type GrandState =
  | "complete"
  | "incomplete"
  | "no_number"
  /** A counted per-person cost has nobody to count: no figure, like the location's no_people. */
  | "no_people"
  | "no_location_access"
  /** No location chosen: `total` is the counted costs alone (label it as such). */
  | "no_location"
  /** No location and nothing counted yet: the first-use state ("Da inserire"), `total` null. */
  | "to_enter";

/** What is known when the total is withheld (D8): shown separately and labelled, never added. */
export interface KnownParts {
  readonly locationCents: bigint | null;
  /** Counted costs with a known amount. */
  readonly othersCents: bigint;
  /** Counted "Una volta sola" + "A quantità". */
  readonly fixedCents: bigint;
}

export interface GrandTotal {
  readonly state: GrandState;
  /** `null` whenever the figure would be partial or a fallback: never "€ 0" by accident (D8). */
  readonly total: bigint | null;
  readonly locationCents: bigint | null;
  readonly othersCents: bigint | null;
  /** Total plus all optional extras (location and costs); `null` without any, or without a total. */
  readonly withExtras: bigint | null;
  readonly knownParts: KnownParts;
}

const sumLocationExtras = (est: Estimate): bigint =>
  est.withExtras === null ? 0n : est.withExtras - est.total;

function known(location: bigint | null, others: OtherCostsTotal): KnownParts {
  return { locationCents: location, othersCents: others.counted, fixedCents: others.fixedCounted };
}

const withheld = (state: GrandState, parts: KnownParts): GrandTotal => ({
  state,
  total: null,
  locationCents: parts.locationCents,
  othersCents: null,
  withExtras: null,
  knownParts: parts,
});

/**
 * Total of the page (AC7, AC10, BR2, BR6): chosen location estimate (without its optional extras)
 * plus counted costs. Incomplete, empty, unreadable or no-number cases give no figure (D8).
 */
export function grandTotal(location: LocationInput, others: OtherCostsTotal): GrandTotal {
  if (location.kind === "denied") return withheld("no_location_access", known(null, others));
  const est = location.kind === "chosen" ? location.estimate : null;
  if (others.perPersonUnavailable || est?.state === "unavailable") {
    return withheld("no_number", known(null, others));
  }
  if (est !== null && (est.state === "incomplete" || est.state === "empty" || !hasTotal(est))) {
    return withheld("incomplete", known(null, others));
  }
  if (others.perPersonNoPeople) return withheld("no_people", known(null, others));
  if (est === null && !others.hasCounted) return withheld("to_enter", known(null, others));
  const locationCents = est === null ? null : est.total;
  const total = (locationCents ?? 0n) + others.counted;
  const extras = (est === null ? 0n : sumLocationExtras(est)) + others.optional;
  const anyOptional = others.hasOptional || (est?.withExtras ?? null) !== null;
  return {
    state: est === null ? "no_location" : "complete",
    total,
    locationCents,
    othersCents: others.counted,
    withExtras: anyOptional && !others.optionalUnavailable ? total + extras : null,
    knownParts: known(locationCents, others),
  };
}

export type CandidateGroup = "complete" | "incomplete" | "costs_only" | "no_number";

/** A location still in the running (the caller drops discarded and deleted ones too: AC8). */
export interface Candidate {
  readonly id: string;
  readonly name: string;
  readonly estimate: Estimate;
  readonly discarded: boolean;
  readonly deleted: boolean;
}

export interface CandidateTotal {
  readonly id: string;
  readonly name: string;
  readonly group: CandidateGroup;
  /** Location + costs for `complete`; the costs alone for `costs_only`; `null` otherwise. */
  readonly total: bigint | null;
  readonly locationCents: bigint | null;
  readonly othersCents: bigint | null;
  readonly withExtras: bigint | null;
}

/**
 * "Totale con ciascuna location" (AC8): one entry per live candidate, complete first by total
 * (cheapest first), then incomplete, then "Costi da inserire" (location without prices: costs
 * only), then no number. Ties keep input order (`sortByEstimate`).
 */
export function perCandidate(
  candidates: readonly Candidate[],
  others: OtherCostsTotal,
): CandidateTotal[] {
  const entries = candidates
    .filter((c) => !c.discarded && !c.deleted)
    .map((c) => {
      const gt = grandTotal({ kind: "chosen", name: c.name, estimate: c.estimate }, others);
      const group: CandidateGroup =
        gt.state === "complete"
          ? "complete"
          : gt.state === "no_number"
            ? "no_number"
            : c.estimate.state === "empty" && !others.perPersonNoPeople
              ? "costs_only"
              : "incomplete";
      const costsOnly = group === "costs_only";
      const total =
        group === "complete" ? gt.total : costsOnly && others.hasCounted ? others.counted : null;
      const optionalOk = costsOnly && others.hasOptional && !others.optionalUnavailable;
      const row: CandidateTotal = {
        id: c.id,
        name: c.name,
        group,
        total,
        locationCents: gt.locationCents,
        othersCents: group === "complete" || costsOnly ? others.counted : null,
        withExtras: optionalOk ? others.counted + others.optional : gt.withExtras,
      };
      // Reuse the one ordering of "Costi a confronto": rank by state, cheapest total first.
      const rankState: Estimate["state"] =
        group === "complete" ? "complete" : group === "incomplete" ? "incomplete" : "empty";
      const sortable: Estimate = {
        state: rankState,
        missing: null,
        missingOperators: false,
        total: total ?? 0n,
        withExtras: null,
        lines: [],
        excluded: [],
      };
      return { estimate: sortable, row };
    });
  return sortByEstimate(entries).map((e) => e.row);
}
