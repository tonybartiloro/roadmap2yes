import {
  NO_OPERATORS,
  type CostItem,
  type Headcount,
  type OperatorsInput,
  type PartyPrices,
  type People,
  type PerPersonPrices,
} from "./types";

export type EstimateState = "empty" | "incomplete" | "complete" | "no_people" | "unavailable";

/** One factor of a calculation row: `count` people (or units) at `unitCents` each. */
export interface LinePart {
  readonly who:
    | "adults"
    | "children"
    | "infants"
    | "units"
    | "party_adults"
    | "party_children"
    | "party_infants"
    | "operators";
  readonly count: number;
  readonly unitCents: number;
}

/**
 * One row of the breakdown. `kind: "price"` rows are the per-person prices (no name, one part);
 * `per_person`, `one_off` and `per_unit` (one `units` part) rows come from the costs. `cents` is exactly the sum of
 * `count * unitCents` of the parts (or the amount, for `one_off`).
 */
export interface Line {
  readonly id: string;
  readonly name: string | null;
  readonly kind: "price" | "party" | "operators" | "per_person" | "one_off" | "per_unit";
  readonly parts: readonly LinePart[];
  readonly cents: bigint;
  /**
   * Only on `per_person` rows, and only when someone is at the party only: the people counted
   * ("a tutto"), so the row can say "92 persone a tutto" (D4). Absent otherwise.
   */
  readonly fullCount?: number;
  /**
   * Only on `per_person` rows with `alsoParty` on and a party part to pay: the party-only people
   * counted in the header (infants included, like `fullCount`). Absent otherwise.
   */
  readonly partyCount?: number;
  /** `true` for extras left out of the total ("Solo se lo vuoi"). */
  readonly optional: boolean;
}

export interface Estimate {
  readonly state: EstimateState;
  /**
   * Which price is missing when `state` is `incomplete` (AC14): the per-person price ("main"),
   * the party price ("party") or both; `null` otherwise.
   */
  readonly missing: "main" | "party" | "both" | null;
  /** `true` when operators are counted (N > 0) but the operator price is empty (AC7). */
  readonly missingOperators: boolean;
  /** Sum of `lines` (counted rows only). 0n for `empty` and `unavailable`. */
  readonly total: bigint;
  /** Total plus the optional extras; `null` when there are none. */
  readonly withExtras: bigint | null;
  readonly lines: readonly Line[];
  /** Optional extras (`included: false`). */
  readonly excluded: readonly Line[];
}

function big(n: number): bigint {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(`Not a non-negative integer: ${n}`);
  return BigInt(n);
}

const sum = (lines: readonly Line[]): bigint => lines.reduce((acc, l) => acc + l.cents, 0n);

const part = (who: LinePart["who"], count: number, unitCents: number): LinePart => ({
  who,
  count,
  unitCents,
});

const partCents = (p: LinePart): bigint => big(p.count) * big(p.unitCents);

/**
 * Party rows ("Party · 30 adulti × € 40"): same rules as the per-person prices (empty child =
 * adults, 0 ≠ empty). A party infant with no price is free: the row is shown (count > 0) at 0 cents.
 */
function partyLines(prices: PartyPrices, people: People): Line[] {
  const rows: { id: string; part: LinePart }[] = [];
  if (prices.adultCents !== null && people.adults > 0) {
    rows.push({
      id: "party-adults",
      part: part("party_adults", people.adults, prices.adultCents),
    });
  }
  const childUnit = prices.childCents ?? prices.adultCents;
  if (childUnit !== null && people.children > 0) {
    rows.push({ id: "party-children", part: part("party_children", people.children, childUnit) });
  }
  if (people.infants > 0) {
    rows.push({
      id: "party-infants",
      part: part("party_infants", people.infants, prices.infantCents ?? 0),
    });
  }
  return rows.map(({ id, part: p }) => ({
    id,
    name: null,
    kind: "party",
    parts: [p],
    cents: partCents(p),
    optional: false,
  }));
}

function priceLines(prices: PerPersonPrices, people: People): Line[] {
  const rows: { id: string; part: LinePart }[] = [];
  if (prices.adultCents !== null && people.adults > 0) {
    rows.push({ id: "price-adults", part: part("adults", people.adults, prices.adultCents) });
  }
  // Empty child price = same as adults (D5); with no adult price there is nothing to charge.
  const childUnit = prices.childCents ?? prices.adultCents;
  if (childUnit !== null && people.children > 0) {
    rows.push({ id: "price-children", part: part("children", people.children, childUnit) });
  }
  // Empty infant price = free (D4).
  if (prices.infantCents !== null && people.infants > 0) {
    rows.push({ id: "price-infants", part: part("infants", people.infants, prices.infantCents) });
  }
  return rows.map(({ id, part: p }) => ({
    id,
    name: null,
    kind: "price",
    parts: [p],
    cents: partCents(p),
    optional: false,
  }));
}

const sizeOf = (p: People): number => p.adults + p.children + p.infants;

/**
 * One cost as a row. `main` = people at everything, `party` = people only at the party. A
 * per-person cost with `alsoParty` on also charges party adults and children (never infants, D6).
 */
export function itemLine(item: CostItem, main: People, party: People): Line {
  const base = { id: item.id, name: item.name, optional: !item.included };
  if (item.kind === "one_off") {
    return { ...base, kind: "one_off", parts: [], cents: big(item.amountCents) };
  }
  // Per-unit costs do not depend on the people: quantity x unit price, always one part.
  if (item.kind === "per_unit") {
    const p = part("units", item.quantity, item.amountCents);
    return { ...base, kind: "per_unit", parts: [p], cents: partCents(p) };
  }
  // Per-person costs count adults and children, never infants (D6).
  const parts: LinePart[] = [];
  const childUnit = item.childAmountCents ?? item.amountCents;
  if (main.adults > 0) parts.push(part("adults", main.adults, item.amountCents));
  if (main.children > 0) parts.push(part("children", main.children, childUnit));
  const partyParts: LinePart[] = [];
  if (item.alsoParty) {
    if (party.adults > 0) partyParts.push(part("party_adults", party.adults, item.amountCents));
    if (party.children > 0) partyParts.push(part("party_children", party.children, childUnit));
  }
  parts.push(...partyParts);
  return {
    ...base,
    kind: "per_person",
    parts,
    cents: parts.reduce((a, p) => a + partCents(p), 0n),
    // D4: only "a tutto" people count; with party people around the row says how many (AC13).
    ...(sizeOf(party) > 0 ? { fullCount: sizeOf(main) } : {}),
    // P3: with a party part to pay, the header counts the party people, infants included.
    ...(partyParts.length > 0 ? { partyCount: sizeOf(party) } : {}),
  };
}

/** "Operatori · 5 × € 35": N counted operators at the location's price P (0 = free, still shown). */
function operatorLines(operators: OperatorsInput): Line[] {
  if (operators.count <= 0 || operators.priceCents === null) return [];
  const p = part("operators", operators.count, operators.priceCents);
  return [
    {
      id: "operators",
      name: null,
      kind: "operators",
      parts: [p],
      cents: partCents(p),
      optional: false,
    },
  ];
}

const NONE: Omit<Estimate, "state" | "missing"> = {
  missingOperators: false,
  total: 0n,
  withExtras: null,
  lines: [],
  excluded: [],
};

/**
 * Estimated total of a location (AC4-AC7, BR2, BR3). Exact: all arithmetic is `bigint`.
 * `people === null` means the numbers cannot be read (no `guests/read`).
 */
export function estimate(
  prices: PerPersonPrices,
  partyPrices: PartyPrices,
  items: readonly CostItem[],
  headcount: Headcount | null,
  operators: OperatorsInput = NO_OPERATORS,
): Estimate {
  const noPrices = (p: PerPersonPrices) =>
    p.adultCents === null && p.childCents === null && p.infantCents === null;
  if (
    noPrices(prices) &&
    noPrices(partyPrices) &&
    items.length === 0 &&
    operators.priceCents === null
  ) {
    return { ...NONE, state: "empty", missing: null };
  }
  if (headcount === null) return { ...NONE, state: "unavailable", missing: null };
  const { main, party } = headcount;
  const mainCount = main.adults + main.children + main.infants;
  const partyCount = party.adults + party.children + party.infants;

  const itemLines = items.map((item) => ({ item, line: itemLine(item, main, party) }));
  const lines = [
    ...priceLines(prices, main),
    ...partyLines(partyPrices, party),
    ...operatorLines(operators),
    ...itemLines.filter((x) => x.item.included).map((x) => x.line),
  ];
  const excluded = itemLines.filter((x) => !x.item.included).map((x) => x.line);
  const total = sum(lines);
  const lacksMain = mainCount > 0 && prices.adultCents === null;
  const lacksParty = partyCount > 0 && partyPrices.adultCents === null;
  const missing: Estimate["missing"] =
    lacksMain && lacksParty ? "both" : lacksMain ? "main" : lacksParty ? "party" : null;
  const missingOperators = operators.count > 0 && operators.priceCents === null;
  const state: EstimateState =
    mainCount + partyCount === 0
      ? "no_people"
      : missing !== null || missingOperators
        ? "incomplete"
        : "complete";
  return {
    state,
    missing,
    missingOperators,
    total,
    withExtras: excluded.length > 0 ? total + sum(excluded) : null,
    lines,
    excluded,
  };
}

/**
 * "Costi fissi" of "Costi a confronto" (AC6): counted `one_off` + `per_unit` rows, the costs that
 * do not depend on the number of people. Optional extras are not in `lines`, so never in here.
 */
export const fixedCents = (est: Estimate): bigint =>
  est.lines.reduce(
    (acc, l) => (l.kind === "one_off" || l.kind === "per_unit" ? acc + l.cents : acc),
    0n,
  );

/** Compares two bigints without ever going through `Number`. */
export const compareBig = (a: bigint, b: bigint): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Whether the total is a real figure to show and to rank (DES-F3). With 0 people a location whose
 * costs are all per-person has total 0 only because nobody is counted: no "€ 0", the view shows
 * the "Nessuna persona nel numero scelto" message (no "per 0 persone") instead. `empty` and
 * `unavailable` never have a total.
 */
export function hasTotal(est: Estimate): boolean {
  if (est.state === "complete" || est.state === "incomplete") return true;
  return est.state === "no_people" && est.total > 0n;
}

// Groups: 0 = a real total (complete, or no_people with one-off costs), 1 = incomplete and
// no_people without a figure (like "Incompleta"), 2 = the rest. `unavailable` shares the last
// group on purpose: the guest number is shared, so it applies to every location with costs at
// once and there is nothing to order. The view (T8) may label it "Numero non disponibile".
const rank = (est: Estimate): number => {
  if (est.state === "complete" || (est.state === "no_people" && est.total > 0n)) return 0;
  return est.state === "incomplete" || est.state === "no_people" ? 1 : 2;
};

/**
 * "Costi a confronto" order (AC9): complete (and no_people with a figure) cheapest first, then
 * incomplete (and no_people without a figure), then the ones with nothing to compare. Stable: equal totals and the last two groups keep input order.
 */
export function sortByEstimate<T extends { readonly estimate: Estimate }>(
  entries: readonly T[],
): T[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const byRank = rank(a.entry.estimate) - rank(b.entry.estimate);
      if (byRank !== 0) return byRank;
      const byTotal =
        rank(a.entry.estimate) === 0
          ? compareBig(a.entry.estimate.total, b.entry.estimate.total)
          : 0;
      return byTotal !== 0 ? byTotal : a.index - b.index;
    })
    .map((x) => x.entry);
}
