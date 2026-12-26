import { describe, expect, it } from "vitest";
import { formatEuroBig, MAX_CENTS, NBSP } from "@/lib/money";
import { COST_ITEMS_CASES } from "./cost-items.cases";
import {
  BUDGET_CAP,
  BRING_BLOCK_TEXT,
  COST_NAME_TRIM_CHARS,
  bandPrefill,
  canBring,
  canBringCents,
  estimateChangedCents,
  compositionText,
  costItemsFromJson,
  doubleCountText,
  estimate as estimateFull,
  agreedChange,
  countsPeople,
  estimateChanged,
  hasTotal,
  incompleteText,
  forPeopleText,
  itemsSummary as rawItemsSummary,
  lineText as rawLineText,
  linkState,
  peopleText,
  normalizeCostName,
  pricesSummary as rawPricesSummary,
  resolvePeople,
  sortByEstimate,
  validateCostItems,
  withExtrasText as rawWithExtrasText,
  type CostItem,
  type Estimate,
  type EstimateCounts,
  type EstimateSetting,
  type Headcount,
  type People,
  type PerPersonPrices,
  type PerUnitCostItem,
  type PersonCostItem,
  fixedCents,
  itemText,
  toStoredItems,
  NO_PEOPLE_MESSAGE,
} from "./index";

const NO_PRICES: PerPersonPrices = { adultCents: null, childCents: null, infantCents: null };
const prices = (
  adultCents: number | null,
  childCents: number | null = null,
  infantCents: number | null = null,
): PerPersonPrices => ({ adultCents, childCents, infantCents });
const people = (adults: number, children = 0, infants = 0): People => ({
  adults,
  children,
  infants,
});
const NOBODY: People = { adults: 0, children: 0, infants: 0 };
/** Everyone comes to everything: a `Headcount` with no party people. */
const everyone = (p: People): Headcount => ({ main: p, party: NOBODY });
/** The estimate with no party people and no party prices: the tests below are the main rules. */
const estimate = (p: PerPersonPrices, items: readonly CostItem[], n: People | null): Estimate =>
  estimateFull(p, NO_PRICES, items, n === null ? null : everyone(n));
let seq = 0;
const cost = (over: Partial<PersonCostItem> = {}): CostItem => {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    name: `Costo ${seq}`,
    kind: "one_off",
    amountCents: 0,
    childAmountCents: null,
    included: true,
    ...over,
  };
};
const unitCost = (quantity: number, amountCents: number, over: Partial<PerUnitCostItem> = {}) => {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    name: `Unità ${seq}`,
    kind: "per_unit",
    amountCents,
    childAmountCents: null,
    quantity,
    included: true,
    ...over,
  } satisfies PerUnitCostItem;
};

/** Naive reference written straight from AC4: no lines, no states, plain bigint. */
function reference(p: PerPersonPrices, items: readonly CostItem[], n: People) {
  const A = BigInt(n.adults);
  const C = BigInt(n.children);
  const I = BigInt(n.infants);
  const adult = BigInt(p.adultCents ?? 0);
  let counted =
    A * adult + C * BigInt(p.childCents ?? p.adultCents ?? 0) + I * BigInt(p.infantCents ?? 0);
  let extras = 0n;
  for (const it of items) {
    const v =
      it.kind === "one_off"
        ? BigInt(it.amountCents)
        : it.kind === "per_unit"
          ? BigInt(it.quantity) * BigInt(it.amountCents)
          : A * BigInt(it.amountCents) + C * BigInt(it.childAmountCents ?? it.amountCents);
    if (it.included) counted += v;
    else extras += v;
  }
  return { counted, extras };
}

const sumLines = (e: Estimate) => e.lines.reduce((a, l) => a + l.cents, 0n);

describe("estimate: states", () => {
  it("empty: no price and no cost (never 0)", () => {
    const e = estimate(NO_PRICES, [], people(80));
    expect(e).toMatchObject({
      state: "empty",
      total: 0n,
      withExtras: null,
      lines: [],
      excluded: [],
    });
  });

  it("empty wins over unavailable people; unavailable once there is something to count", () => {
    expect(estimate(NO_PRICES, [], null).state).toBe("empty");
    expect(estimate(prices(9500), [], null)).toMatchObject({ state: "unavailable", total: 0n });
    expect(estimate(NO_PRICES, [cost({ amountCents: 1 })], null).state).toBe("unavailable");
  });

  it("incomplete: costs but no adult price and people > 0 (partial total)", () => {
    const e = estimate(NO_PRICES, [cost({ amountCents: 200000 })], people(80));
    expect(e.state).toBe("incomplete");
    expect(e.total).toBe(200000n);
    expect(estimate(prices(null, 500), [], people(0, 0, 3)).state).toBe("incomplete");
  });

  it("no_people: 0 people count only the one-off costs", () => {
    const e = estimate(
      prices(9500),
      [cost({ amountCents: 200000 }), cost({ kind: "per_person", amountCents: 1000 })],
      people(0),
    );
    expect(e.state).toBe("no_people");
    expect(e.total).toBe(200000n);
    expect(sumLines(e)).toBe(e.total);
  });

  it("complete: adult price present", () => {
    expect(estimate(prices(0), [], people(10)).state).toBe("complete");
  });

  it("0 is a price, different from empty", () => {
    const e = estimate(prices(0), [], people(10));
    expect(e.state).toBe("complete");
    expect(e.total).toBe(0n);
    expect(estimate(NO_PRICES, [cost({ amountCents: 0 })], people(10)).state).toBe("incomplete");
  });
});

describe("estimate: AC4 rules", () => {
  it("child price empty = adults; infants empty = free", () => {
    const e = estimate(prices(9500), [], people(80, 10, 2));
    expect(e.total).toBe(80n * 9500n + 10n * 9500n);
    expect(e.lines.map((l) => l.id)).toEqual(["price-adults", "price-children"]);
  });

  it("own child price and infant price", () => {
    const e = estimate(prices(9500, 4000, 1000), [], people(80, 10, 2));
    expect(e.total).toBe(760000n + 40000n + 2000n);
    expect(e.lines).toHaveLength(3);
  });

  it("child price 0 is free, not 'as adults'", () => {
    expect(estimate(prices(9500, 0), [], people(1, 10)).total).toBe(9500n);
  });

  it("per-person costs count adults and children, never infants; child amount optional", () => {
    const withChild = cost({ kind: "per_person", amountCents: 1000, childAmountCents: 500 });
    const same = cost({ kind: "per_person", amountCents: 1000 });
    expect(estimate(prices(0), [withChild], people(80, 10, 2)).total).toBe(85000n);
    expect(estimate(prices(0), [same], people(80, 10, 2)).total).toBe(90000n);
  });

  it("one-off costs ignore the people", () => {
    expect(estimate(prices(0), [cost({ amountCents: 200000 })], people(80, 10, 2)).total).toBe(
      200000n,
    );
  });

  it("optional extras are outside the total and reported apart", () => {
    const fuochi = cost({ name: "Fuochi", amountCents: 150000, included: false });
    const openBar = cost({
      name: "Open bar",
      kind: "per_person",
      amountCents: 1000,
      included: false,
    });
    const e = estimate(
      prices(9500),
      [cost({ amountCents: 200000 }), fuochi, openBar],
      people(80, 10, 2),
    );
    expect(e.total).toBe(80n * 9500n + 10n * 9500n + 200000n);
    expect(e.withExtras).toBe(e.total + 150000n + 90000n);
    expect(e.excluded.map((l) => l.name)).toEqual(["Fuochi", "Open bar"]);
    expect(e.excluded.every((l) => l.optional)).toBe(true);
    expect(e.lines.every((l) => !l.optional)).toBe(true);
    expect(estimate(prices(9500), [], people(1)).withExtras).toBeNull();
  });

  it("the sum of the lines is the total, in every state", () => {
    const items = [
      cost({ amountCents: 5 }),
      cost({ kind: "per_person", amountCents: 7, childAmountCents: 3 }),
    ];
    for (const p of [people(0), people(3, 2, 1), people(0, 4, 0), people(5)]) {
      for (const pr of [NO_PRICES, prices(100), prices(100, 50, 25)]) {
        const e = estimate(pr, items, p);
        expect(sumLines(e)).toBe(e.total);
      }
    }
  });

  it("rejects non-integer inputs instead of guessing", () => {
    expect(() => estimate(prices(1.5), [], people(1))).toThrow(RangeError);
  });
});

describe("estimate: bigint precision (QA-2)", () => {
  it("hard-coded literals", () => {
    // 9999 adults + 9999 children at the 1e11 cap, plus 30 per-person costs at the cap.
    const items = Array.from({ length: 30 }, () =>
      cost({ kind: "per_person", amountCents: 100_000_000_000 }),
    );
    const e = estimate(prices(100_000_000_000), items, people(9999, 9999));
    // (1 + 30) * 1e11 * 19998 = 61993800000000000
    expect(e.total).toBe(61_993_800_000_000_000n);
    expect(formatEuroBig(e.total)).toBe("€\u00a0619.938.000.000.000");
  });

  it("30 one-off costs at 1e11", () => {
    const items = Array.from({ length: 30 }, () => cost({ amountCents: 100_000_000_000 }));
    expect(estimate(prices(0), items, people(1)).total).toBe(3_000_000_000_000n);
  });

  it("exactly 2^53 and 2^53 + 1 cents", () => {
    // 2^20 adults x 2^33 cents = 2^53; the list can go beyond 9999.
    const base = estimate(prices(8_589_934_592), [], people(1_048_576));
    expect(base.total).toBe(9_007_199_254_740_992n);
    const plus = estimate(prices(8_589_934_592), [cost({ amountCents: 1 })], people(1_048_576));
    expect(plus.total).toBe(9_007_199_254_740_993n);
    expect(formatEuroBig(plus.total)).toBe("€\u00a090.071.992.547.409,93");
  });

  it("list beyond 9999 people", () => {
    expect(estimate(prices(1), [], people(123_456, 7, 0)).total).toBe(123_463n);
  });

  it("matches a naive reference on 500 seeded random cases", () => {
    let s = 20261129;
    const rnd = (): number => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const int = (max: number) => Math.floor(rnd() * (max + 1));
    const cents = () => (rnd() < 0.3 ? int(100_000) : int(MAX_CENTS));
    const maybe = () => (rnd() < 0.4 ? null : cents());
    for (let i = 0; i < 500; i += 1) {
      const p = prices(maybe(), maybe(), maybe());
      const items = Array.from({ length: int(30) }, () =>
        cost({
          kind: rnd() < 0.5 ? "per_person" : "one_off",
          amountCents: cents(),
          childAmountCents: rnd() < 0.5 ? null : cents(),
          included: rnd() < 0.7,
        }),
      ).map((c) => (c.kind === "one_off" ? { ...c, childAmountCents: null } : c));
      const n = people(int(20_000), int(20_000), int(500));
      const e = estimate(p, items, n);
      const ref = reference(p, items, n);
      if (e.state === "empty") continue;
      expect(e.total).toBe(ref.counted);
      expect(sumLines(e)).toBe(ref.counted);
      if (e.withExtras !== null) expect(e.withExtras).toBe(ref.counted + ref.extras);
    }
  });
});

describe("sortByEstimate (AC9)", () => {
  const entry = (name: string, e: Estimate) => ({ name, estimate: e });
  const complete = (name: string, adult: number) =>
    entry(name, estimate(prices(adult), [], people(10)));
  const incomplete = (name: string) =>
    entry(name, estimate(NO_PRICES, [cost({ amountCents: 5 })], people(10)));
  const empty = (name: string) => entry(name, estimate(NO_PRICES, [], people(10)));

  it("complete cheapest first, then incomplete, then empty; stable", () => {
    const sorted = sortByEstimate([
      empty("e1"),
      incomplete("i1"),
      complete("c-mid", 200),
      complete("c-low", 100),
      incomplete("i2"),
      empty("e2"),
      complete("c-tie", 200),
    ]);
    expect(sorted.map((x) => x.name)).toEqual(["c-low", "c-mid", "c-tie", "i1", "i2", "e1", "e2"]);
  });

  it("totals one cent apart above 2^53 keep their order", () => {
    const hi = entry(
      "hi",
      estimate(prices(8_589_934_592), [cost({ amountCents: 1 })], people(1_048_576)),
    );
    const lo = entry("lo", estimate(prices(8_589_934_592), [], people(1_048_576)));
    expect(Number(hi.estimate.total)).toBe(Number(lo.estimate.total));
    expect(sortByEstimate([hi, lo]).map((x) => x.name)).toEqual(["lo", "hi"]);
    expect(sortByEstimate([lo, hi]).map((x) => x.name)).toEqual(["lo", "hi"]);
  });

  it("with 0 people a per-person-only location is not ranked first as € 0 (DES-F3)", () => {
    const none = people(0);
    const perPerson = entry(
      "per-person",
      estimate(prices(9500), [cost({ kind: "per_person", amountCents: 1000 })], none),
    );
    const oneOff = entry("one-off", estimate(prices(9500), [cost({ amountCents: 200000 })], none));
    const dearer = entry(
      "one-off-dear",
      estimate(prices(9500), [cost({ amountCents: 300000 })], none),
    );
    expect(perPerson.estimate.state).toBe("no_people");
    expect(hasTotal(perPerson.estimate)).toBe(false);
    expect(hasTotal(oneOff.estimate)).toBe(true);
    expect(sortByEstimate([perPerson, dearer, oneOff, empty("e")]).map((x) => x.name)).toEqual([
      "one-off",
      "one-off-dear",
      "per-person",
      "e",
    ]);
  });

  it("hasTotal by state", () => {
    expect(hasTotal(estimate(prices(1), [], people(1)))).toBe(true);
    expect(hasTotal(estimate(NO_PRICES, [cost({ amountCents: 5 })], people(1)))).toBe(true);
    expect(hasTotal(estimate(NO_PRICES, [], people(1)))).toBe(false);
    expect(hasTotal(estimate(prices(1), [], null))).toBe(false);
  });

  it("does not mutate the input", () => {
    const input = [complete("b", 2), complete("a", 1)];
    sortByEstimate(input);
    expect(input.map((x) => x.name)).toEqual(["b", "a"]);
  });
});

describe("people (D1, D2, BR3, BR5)", () => {
  const counts: EstimateCounts = {
    guestList: { adult: 80, child: 10, infant: 2 },
    yes: { adult: 50, child: 5, infant: 1 },
  };
  const manual = (over: Partial<EstimateSetting> = {}): EstimateSetting => ({
    source: "manual",
    manualAdults: 70,
    manualChildren: 4,
    manualInfants: null,
    updatedBy: "u1",
    ...over,
  });

  it("bandPrefill", () => {
    expect(bandPrefill("up_to_50")).toEqual({ people: people(50), needsReview: false });
    expect(bandPrefill("50_80")?.people).toEqual(people(80));
    expect(bandPrefill("80_120")?.people).toEqual(people(120));
    expect(bandPrefill("over_120")).toEqual({ people: people(120), needsReview: true });
    expect(bandPrefill("unknown")).toBeNull();
    expect(bandPrefill(null)).toBeNull();
  });

  it("default: the list if it has people", () => {
    expect(resolvePeople(null, counts, "50_80")).toEqual({
      people: everyone(people(80, 10, 2)),
      source: "guest_list",
      isDefault: true,
      writerId: null,
      needsReview: false,
    });
  });

  it("default: empty list falls back to the band, as manual numbers", () => {
    const zero: EstimateCounts = {
      guestList: { adult: 0, child: 0, infant: 0 },
      yes: { adult: 0, child: 0, infant: 0 },
    };
    expect(resolvePeople(null, zero, "50_80")).toMatchObject({
      people: everyone(people(80)),
      source: "manual",
      isDefault: true,
    });
    expect(resolvePeople(null, zero, "over_120")).toMatchObject({
      people: everyone(people(120)),
      needsReview: true,
    });
    expect(resolvePeople(null, zero, "unknown")).toMatchObject({
      people: everyone(people(0)),
      source: "manual",
    });
  });

  it("default with unreadable counts: people null", () => {
    expect(resolvePeople(null, null, "50_80")).toMatchObject({ people: null, isDefault: true });
  });

  it("explicit sources", () => {
    expect(resolvePeople({ ...manual(), source: "rsvp_yes" }, counts, "50_80")).toMatchObject({
      people: everyone(people(50, 5, 1)),
      source: "rsvp_yes",
      isDefault: false,
      writerId: "u1",
    });
    expect(resolvePeople({ ...manual(), source: "guest_list" }, counts, null).people).toEqual(
      everyone(people(80, 10, 2)),
    );
  });

  it("manual keeps its own numbers whatever the counts (BR5); null = 0", () => {
    expect(resolvePeople(manual(), counts, "50_80").people).toEqual(everyone(people(70, 4, 0)));
    expect(resolvePeople(manual(), null, null).people).toEqual(everyone(people(70, 4, 0)));
    expect(
      resolvePeople(manual({ manualAdults: null, manualChildren: null }), counts, null).people,
    ).toEqual(everyone(people(0)));
  });

  it("list and yes split the party-only subset out of everyone (AC11, BR10)", () => {
    const withParty: EstimateCounts = {
      ...counts,
      guestListParty: { adult: 30, child: 2, infant: 1 },
      yesParty: { adult: 10, child: 0, infant: 0 },
    };
    expect(resolvePeople(null, withParty, null).people).toEqual({
      main: people(50, 8, 1),
      party: people(30, 2, 1),
    });
    expect(resolvePeople({ ...manual(), source: "rsvp_yes" }, withParty, null).people).toEqual({
      main: people(40, 5, 1),
      party: people(10),
    });
    // The band default never has party people, even when the counts do.
    const emptyList: EstimateCounts = {
      guestList: { adult: 0, child: 0, infant: 0 },
      yes: { adult: 0, child: 0, infant: 0 },
      guestListParty: { adult: 0, child: 0, infant: 0 },
    };
    expect(resolvePeople(null, emptyList, "50_80").people).toEqual(everyone(people(80)));
  });

  it("manual has three party numbers of its own; null = 0, whatever the source (BR5)", () => {
    const m = manual({ manualPartyAdults: 30, manualPartyInfants: 2 });
    expect(resolvePeople(m, counts, null).people).toEqual({
      main: people(70, 4, 0),
      party: people(30, 0, 2),
    });
    expect(resolvePeople(manual({ manualPartyAdults: null }), null, null).people?.party).toEqual(
      people(0),
    );
  });

  it("list or yes source with unreadable counts: people null", () => {
    expect(resolvePeople({ ...manual(), source: "guest_list" }, null, null).people).toBeNull();
    expect(resolvePeople({ ...manual(), source: "rsvp_yes" }, null, null).people).toBeNull();
  });
});

describe("cost_items validation (QA-10, shared cases)", () => {
  const jsCases = COST_ITEMS_CASES.filter((c) => !c.sqlOnly);
  it.each(jsCases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(c.json);
    } catch (error) {
      // `0030`, `+5`: not JSON at all, so PG refuses them already at the cast (castError).
      expect(c.castError).toBe(true);
      expect(error).toBeInstanceOf(SyntaxError);
      return;
    }
    expect(validateCostItems(parsed).ok).toBe(c.valid);
  });

  it("has valid and invalid cases, with unique names", () => {
    expect(COST_ITEMS_CASES.some((c) => c.valid)).toBe(true);
    expect(COST_ITEMS_CASES.filter((c) => !c.valid).length).toBeGreaterThan(30);
    expect(new Set(COST_ITEMS_CASES.map((c) => c.name)).size).toBe(COST_ITEMS_CASES.length);
  });

  it("reports the issue and the index", () => {
    const bad = JSON.parse(`[${JSON.stringify(cost())},{"x":1}]`);
    expect(validateCostItems(bad)).toEqual({ ok: false, issue: "keys", index: 1 });
  });

  it("returns the parsed items", () => {
    const c = cost({
      name: "Open bar",
      kind: "per_person",
      amountCents: 1000,
      childAmountCents: 500,
    });
    expect(validateCostItems([c])).toEqual({ ok: true, items: [c] });
  });

  it("normalizeCostName trims exactly the String.trim set, by code point", () => {
    expect(normalizeCostName("  Open bar\n\t")).toBe("Open bar");
    expect(normalizeCostName("😀 x 😀")).toBe("😀 x 😀");
    expect(normalizeCostName(" 　﻿")).toBe("");
    expect(normalizeCostName("a b")).toBe("a b");
    for (const ch of COST_NAME_TRIM_CHARS) expect(ch.trim()).toBe("");
    expect(COST_NAME_TRIM_CHARS.length).toBe(25);
    for (let code = 0; code < 0x10000; code += 1) {
      const ch = String.fromCharCode(code);
      expect(COST_NAME_TRIM_CHARS.includes(ch)).toBe(ch.trim() === "");
    }
  });

  it("costItemsFromJson never throws: drops what it does not know", () => {
    const good = cost({ name: "Fuochi" });
    expect(costItemsFromJson(null)).toEqual([]);
    expect(costItemsFromJson({ a: 1 })).toEqual([]);
    expect(costItemsFromJson([null, 5, "x", { id: 1 }, good, good])).toEqual([good]);
  });
});

describe("budget link (PO-1, DES-17, AC10-AC12)", () => {
  const e = (adult: number | null, items: CostItem[] = [], n: People | null = people(10)) =>
    estimate(prices(adult), items, n);
  const item = (plannedCents: number, status: "planned" | "agreed" | "cancelled" = "planned") => ({
    status,
    plannedCents,
  });
  const chosen = { status: "chosen", deletedAt: null } as const;

  it("canBring: states", () => {
    expect(canBring(e(100), true)).toEqual({ ok: true });
    expect(canBring(e(null, [cost({ amountCents: 5 })]), true)).toEqual({ ok: true });
    expect(canBring(e(100, [], people(0)), true)).toEqual({ ok: true });
    expect(canBring(e(null), true)).toEqual({ ok: false, reason: "empty" });
    expect(canBring(e(100, [], null), true)).toEqual({ ok: false, reason: "unavailable" });
  });

  it("canBring: writesReady and the 1e11 cap", () => {
    expect(canBring(e(100), false)).toEqual({ ok: false, reason: "no_schema" });
    const atCap = estimate(NO_PRICES, [cost({ amountCents: MAX_CENTS })], people(0));
    expect(atCap.total).toBe(BUDGET_CAP);
    expect(canBring(atCap, true)).toEqual({ ok: true });
    const over = estimate(
      NO_PRICES,
      [cost({ amountCents: MAX_CENTS }), cost({ amountCents: 1 })],
      people(0),
    );
    expect(canBring(over, true)).toEqual({ ok: false, reason: "too_large" });
    expect(BRING_BLOCK_TEXT.too_large).toBe(
      "Il totale supera il limite del budget (€ 1 miliardo).",
    );
  });

  it("estimateChanged: only planned items with complete or incomplete estimates and a different total", () => {
    expect(estimateChanged(item(1000), e(100))).toBe(false);
    expect(estimateChanged(item(999), e(100))).toBe(true);
    expect(estimateChanged(item(999, "agreed"), e(100))).toBe(false);
    expect(estimateChanged(item(999, "cancelled"), e(100))).toBe(false);
    expect(estimateChanged(null, e(100))).toBe(false);
    expect(estimateChanged(item(1), e(null))).toBe(false);
    expect(estimateChanged(item(1), e(100, [], null))).toBe(false);
    expect(estimateChanged(item(1), e(100, [], people(0)))).toBe(false);
    expect(estimateChanged(item(1), e(null, [cost({ amountCents: 5 })]))).toBe(true);
  });

  it("agreedChange: an agreed price whose estimate moved, with the same difference proposed", () => {
    const agreed = (plannedCents: number, agreedCents: number | null) => ({
      status: "agreed" as const,
      plannedCents,
      agreedCents,
    });
    expect(agreedChange(agreed(1000, 1200), 1300n)).toEqual({
      estimateCents: 1300,
      beforeCents: 1000,
      agreedCents: 1200,
      suggestedCents: 1500,
    });
    // fewer people: never below zero
    expect(agreedChange(agreed(1000, 300), 100n)?.suggestedCents).toBe(0);
    // same estimate, price already equal to the new one, no price, a gift, above the cap
    expect(agreedChange(agreed(1000, 1200), 1000n)).toBeNull();
    expect(agreedChange(agreed(1000, 1200), 1200n)).toBeNull();
    expect(agreedChange(agreed(1000, null), 1300n)).toBeNull();
    expect(agreedChange(agreed(1000, 0), 1300n)).toBeNull();
    expect(agreedChange(agreed(1000, 1200), BUDGET_CAP + 1n)).toBeNull();
    expect(agreedChange({ ...agreed(1000, 1200), status: "planned" }, 1300n)).toBeNull();
    expect(agreedChange({ ...agreed(1000, 1200), status: "cancelled" }, 1300n)).toBeNull();
    expect(agreedChange(null, 1300n)).toBeNull();
  });

  it("countsPeople: only when people enter the total", () => {
    expect(countsPeople(e(100))).toBe(true);
    expect(countsPeople(e(null, [cost({ amountCents: 5 })]))).toBe(false);
    expect(countsPeople(e(null, [cost({ kind: "per_person", amountCents: 5 })]))).toBe(true);
    expect(countsPeople(e(null))).toBe(false);
    expect(countsPeople(e(100, [], null))).toBe(false);
  });

  it("estimateChanged: cap 1e11 and 1e11 + 1", () => {
    const at = estimate(prices(0), [cost({ amountCents: MAX_CENTS })], people(1));
    const over = estimate(
      prices(0),
      [cost({ amountCents: MAX_CENTS }), cost({ amountCents: 1 })],
      people(1),
    );
    expect(estimateChanged(item(5), at)).toBe(true);
    expect(estimateChanged(item(5), over)).toBe(false);
    expect(estimateChanged(item(MAX_CENTS), at)).toBe(false);
  });

  it("estimateChangedCents and canBringCents: the shared rules in cents", () => {
    expect(estimateChangedCents(item(1000), 1000n)).toBe(false);
    expect(estimateChangedCents(item(1000), 999n)).toBe(true);
    expect(estimateChangedCents(item(1000, "agreed"), 1n)).toBe(false);
    expect(estimateChangedCents(item(1000, "cancelled"), 1n)).toBe(false);
    expect(estimateChangedCents(null, 1n)).toBe(false);
    expect(estimateChangedCents(item(5), BUDGET_CAP)).toBe(true);
    expect(estimateChangedCents(item(5), BUDGET_CAP + 1n)).toBe(false);
    expect(canBringCents(0n)).toEqual({ ok: true });
    expect(canBringCents(BUDGET_CAP)).toEqual({ ok: true });
    expect(canBringCents(BUDGET_CAP + 1n)).toEqual({ ok: false, reason: "too_large" });
  });

  it("linkState: the five states", () => {
    const est = e(100);
    expect(linkState(null, chosen, est)).toBe("none");
    expect(linkState(item(1000), chosen, est)).toBe("linked");
    expect(linkState(item(1000), chosen)).toBe("linked");
    expect(linkState(item(999), chosen, est)).toBe("stale");
    expect(linkState(item(999, "agreed"), chosen, est)).toBe("linked");
    expect(linkState(item(999), { status: "candidate", deletedAt: null }, est)).toBe("not_chosen");
    expect(linkState(item(999), { status: "discarded", deletedAt: null }, est)).toBe("not_chosen");
    expect(linkState(item(999), { status: "chosen", deletedAt: "2026-11-29T10:00:00Z" }, est)).toBe(
      "deleted",
    );
    expect(
      linkState(item(999), { status: "candidate", deletedAt: "2026-11-29T10:00:00Z" }, est),
    ).toBe("deleted");
  });
});

describe("text (AC5, AC13)", () => {
  // The texts use a no-break space after "€" (DES-F1); the expectations below are written with a
  // plain space and the dedicated test checks the NBSP itself.
  const plain = (s: string | null): string | null => (s === null ? null : s.replaceAll(NBSP, " "));
  const lineText = (l: Parameters<typeof rawLineText>[0]) => plain(rawLineText(l));
  const withExtrasText = (e: Estimate) => plain(rawWithExtrasText(e));
  const pricesSummary = (p: PerPersonPrices) => plain(rawPricesSummary(p));
  const itemsSummary = (i: readonly CostItem[]) => plain(rawItemsSummary(i));

  it("never wraps after the euro sign: no-break space (DES-F1)", () => {
    const est = estimate(prices(9500), [cost({ amountCents: 200000 })], people(80));
    for (const l of est.lines) expect(rawLineText(l)).toMatch(/€ \d/);
    expect(rawLineText(est.lines[0]!)).not.toContain("€ ");
    expect(rawLineText(est.lines[0]!)).toBe(`80 adulti × €${NBSP}95 = €${NBSP}7.600`);
    expect(
      rawWithExtrasText(
        estimate(prices(1), [cost({ included: false, amountCents: 5 })], people(1)),
      ),
    ).toBe(`Con gli extra a scelta: €${NBSP}0,06`);
    expect(rawPricesSummary(prices(9500))).not.toContain("€ ");
    expect(rawItemsSummary([cost({ amountCents: 5 })])).not.toContain("€ ");
  });

  const openBar = cost({
    name: "Open bar",
    kind: "per_person",
    amountCents: 1000,
    childAmountCents: 500,
  });
  const sala = cost({ name: "Affitto sala", amountCents: 200000 });
  const fuochi = cost({ name: "Fuochi", amountCents: 150000, included: false });

  it("calculation rows follow the design copy", () => {
    const est = estimate(prices(9500), [openBar, sala, fuochi], people(80, 0, 2));
    expect(est.lines.map(lineText)).toEqual([
      "80 adulti × € 95 = € 7.600",
      "Open bar · 80 adulti × € 10 = € 800",
      "Affitto sala · una volta sola · € 2.000",
    ]);
    expect(est.excluded.map(lineText)).toEqual(["Fuochi · solo se lo vuoi · € 1.500"]);
    const withKids = estimate(NO_PRICES, [openBar], people(80, 10));
    expect(lineText(withKids.lines[0]!)).toBe(
      "Open bar · 80 adulti × € 10 + 10 bambini × € 5 = € 850",
    );
  });

  it("singular forms, cents, optional per-person, no people", () => {
    const est = estimate(prices(9550, 1, 100), [{ ...openBar, included: false }], people(1, 1, 1));
    expect(est.lines.map(lineText)).toEqual([
      "1 adulto × € 95,50 = € 95,50",
      "1 bambino × € 0,01 = € 0,01",
      "1 neonato × € 1 = € 1",
    ]);
    expect(lineText(est.excluded[0]!)).toBe(
      "Open bar · solo se lo vuoi · 1 adulto × € 10 + 1 bambino × € 5 = € 15",
    );
    expect(lineText(estimate(prices(1), [openBar], people(0)).lines[0]!)).toBe(
      "Open bar · a persona · € 0",
    );
  });

  it("optional per-person cost with nobody counted is readable (REV-2)", () => {
    const optional = cost({
      name: "Open bar",
      kind: "per_person",
      amountCents: 1000,
      included: false,
    });
    const est = estimate(prices(9500), [optional], people(0, 0, 2));
    expect(lineText(est.excluded[0]!)).toBe("Open bar · solo se lo vuoi · a persona · € 0");
  });

  it("prices at exactly the cap and 0 are exact", () => {
    const cap = estimate(prices(MAX_CENTS, MAX_CENTS, MAX_CENTS), [], people(2, 3, 4));
    expect(cap.total).toBe(5n * BigInt(MAX_CENTS) + 4n * BigInt(MAX_CENTS));
    expect(estimate(prices(0, 0, 0), [], people(2, 3, 4)).total).toBe(0n);
  });

  it("amounts beyond 2^53 are exact in the text, counts are grouped", () => {
    const est = estimate(prices(8_589_934_592), [cost({ amountCents: 1 })], people(1_048_576));
    expect(lineText(est.lines[0]!)).toBe(
      "1.048.576 adulti × € 85.899.345,92 = € 90.071.992.547.409,92",
    );
    expect(peopleText(people(1200, 10, 2))).toBe("1.200 adulti, 10 bambini, 2 neonati");
    expect(withExtrasText(est)).toBeNull();
  });

  it("people, composition and extras", () => {
    expect(compositionText(people(80, 10, 2), "guest_list")).toBe(
      "80 adulti, 10 bambini, 2 neonati · dalla lista invitati",
    );
    expect(forPeopleText(people(80, 10, 2))).toBe("per 92 persone");
    expect(forPeopleText(people(1))).toBe("per 1 persona");
    const est = estimate(prices(9500), [fuochi], people(1));
    expect(withExtrasText(est)).toBe("Con gli extra a scelta: € 1.595");
  });

  it("conflict summaries", () => {
    expect(pricesSummary(prices(9500))).toBe(
      "Adulti € 95 · Bambini come gli adulti · Neonati gratis",
    );
    expect(pricesSummary(prices(9500, 4000, 0))).toBe("Adulti € 95 · Bambini € 40 · Neonati € 0");
    expect(pricesSummary(NO_PRICES)).toBe("Nessun prezzo a persona");
    expect(itemsSummary([])).toBe("Nessun costo");
    expect(itemsSummary([openBar, sala, fuochi])).toBe(
      "3 costi: Open bar € 10 a persona (bambini € 5), Affitto sala € 2.000 una volta sola, Fuochi € 1.500 una volta sola (solo se lo vuoi)",
    );
    expect(itemsSummary([openBar, sala, fuochi, openBar])).toMatch(/^4 costi: .*, …$/);
    expect(itemsSummary([sala])).toBe("1 costo: Affitto sala € 2.000 una volta sola");
  });
});

describe("per_unit costs (FEAT-2026-007: AC2-AC6, AC8, AC10, BR1, BR3)", () => {
  const plain = (s: string): string => s.replaceAll(NBSP, " ");
  const party = unitCost(30, 4000, { name: "Ospiti solo al party" });

  it("30 x € 40 = 120000n, whatever the people (BR3)", () => {
    for (const n of [people(0), people(1), people(80, 10, 2), people(5000, 5000, 5000)]) {
      const e = estimate(NO_PRICES, [party], n);
      expect(e.total).toBe(120000n);
      expect(e.lines[0]).toMatchObject({
        kind: "per_unit",
        parts: [{ who: "units", count: 30, unitCents: 4000 }],
        cents: 120000n,
      });
    }
  });

  it("quantity 0 and unit price 0 are € 0, not an error", () => {
    expect(estimate(NO_PRICES, [unitCost(0, 4000)], people(1)).total).toBe(0n);
    expect(estimate(NO_PRICES, [unitCost(30, 0)], people(1)).total).toBe(0n);
  });

  it("switched off: outside the total, inside withExtras", () => {
    const off = { ...party, included: false };
    const e = estimate(prices(9500), [off], people(10));
    expect(e.total).toBe(95000n);
    expect(e.withExtras).toBe(95000n + 120000n);
    expect(e.excluded).toHaveLength(1);
    expect(e.excluded[0]).toMatchObject({ kind: "per_unit", optional: true, cents: 120000n });
  });

  it("changing the number of people changes only the per-person rows (row text is equal)", () => {
    const a = estimate(prices(9500), [party], people(10));
    const b = estimate(prices(9500), [party], people(200, 4, 1));
    const row = (e: Estimate) => lineTextPlain(e.lines.find((l) => l.kind === "per_unit")!);
    expect(row(a)).toBe(row(b));
    expect(a.total - 10n * 9500n).toBe(b.total - 204n * 9500n);
  });

  it("state table: people x adult price x kind of cost, also at € 0 (QA-5)", () => {
    const kinds = {
      counted: (cents: number) => ({
        items: [unitCost(30, cents)],
        total: BigInt(30 * cents),
        extras: null,
      }),
      off: (cents: number) => ({
        items: [unitCost(30, cents, { included: false })],
        total: 0n,
        extras: BigInt(30 * cents),
      }),
      oneOff: (cents: number) => ({
        items: [cost({ amountCents: cents })],
        total: BigInt(cents),
        extras: null,
      }),
    };
    for (const n of [people(0), people(10)]) {
      for (const adult of [9500, null]) {
        for (const make of Object.values(kinds)) {
          for (const cents of [4000, 0]) {
            const { items, total, extras } = make(cents);
            const e = estimate(prices(adult), items, n);
            const priced = adult !== null && n.adults > 0 ? BigInt(adult * n.adults) : 0n;
            const expectedState =
              n.adults === 0 ? "no_people" : adult === null ? "incomplete" : "complete";
            expect(e.state).toBe(expectedState);
            expect(e.total).toBe(priced + total);
            expect(e.withExtras).toBe(extras === null ? null : priced + total + extras);
            expect(sumLines(e)).toBe(e.total);
            expect(hasTotal(e)).toBe(expectedState !== "no_people" || e.total > 0n);
          }
        }
      }
    }
  });

  it("with 0 people a counted per-unit cost > € 0 is a figure; at € 0 it is not", () => {
    expect(hasTotal(estimate(prices(9500), [party], people(0)))).toBe(true);
    expect(hasTotal(estimate(prices(9500), [unitCost(0, 4000)], people(0)))).toBe(false);
    expect(hasTotal(estimate(NO_PRICES, [party], null))).toBe(false);
    expect(estimate(NO_PRICES, [party], null).state).toBe("unavailable");
  });

  it("30 x 9999 x 1e11 is exact beyond 2^53 (literal)", () => {
    const items = Array.from({ length: 30 }, () => unitCost(9999, 100_000_000_000));
    const e = estimate(NO_PRICES, items, people(0));
    // 30 * 9999 * 1e11 = 29997000000000000 (> 2^53 = 9007199254740992)
    expect(e.total).toBe(29_997_000_000_000_000n);
    expect(formatEuroBig(e.total)).toBe(`€${NBSP}299.970.000.000.000`);
  });

  it("fixedCents sums counted one-off and per-unit rows only", () => {
    const e = estimate(
      prices(9500),
      [
        party,
        cost({ amountCents: 200000 }),
        cost({ kind: "per_person", amountCents: 1000 }),
        unitCost(2, 100, { included: false }),
      ],
      people(10),
    );
    expect(fixedCents(e)).toBe(320000n);
    expect(fixedCents(estimate(prices(9500), [], people(10)))).toBe(0n);
  });

  it("calculation rows follow the design copy, with U+00A0 after the euro sign", () => {
    const e = estimate(
      prices(9500),
      [party, { ...party, included: false, name: "Extra" }],
      people(1),
    );
    expect(plain(rawLineText(e.lines[1]!))).toBe("Ospiti solo al party · 30 × € 40 = € 1.200");
    expect(rawLineText(e.lines[1]!)).toBe(`Ospiti solo al party · 30 × €${NBSP}40 = €${NBSP}1.200`);
    expect(plain(rawLineText(e.excluded[0]!))).toBe(
      "Extra · solo se lo vuoi · 30 × € 40 = € 1.200",
    );
    const edge = (q: number, c: number, name = "X") =>
      plain(rawLineText(estimate(NO_PRICES, [unitCost(q, c, { name })], people(1)).lines[0]!));
    expect(edge(1, 4000)).toBe("X · 1 × € 40 = € 40");
    expect(edge(0, 4000)).toBe("X · 0 × € 40 = € 0");
    expect(edge(30, 0)).toBe("X · 30 × € 0 = € 0");
    expect(edge(9999, 100_000_000_000)).toBe("X · 9.999 × € 1.000.000.000 = € 9.999.000.000.000");
  });

  it("with 0 people the per-unit row is still a full calculation row", () => {
    const e = estimate(NO_PRICES, [party], people(0));
    expect(plain(rawLineText(e.lines[0]!))).toBe("Ospiti solo al party · 30 × € 40 = € 1.200");
  });

  it("one helper for the conflict summary and Confronta 2 (DES-3, AC6, AC8)", () => {
    const off = { ...party, included: false };
    expect(plain(itemText(party))).toBe("Ospiti solo al party 30 × € 40");
    expect(plain(itemText(party, "compare"))).toBe("Ospiti solo al party · 30 × € 40");
    expect(plain(itemText(off))).toBe("Ospiti solo al party 30 × € 40 (solo se lo vuoi)");
    expect(plain(itemText(off, "compare"))).toBe(
      "Ospiti solo al party · 30 × € 40 (solo se lo vuoi)",
    );
    expect(itemText(party)).toContain(`€${NBSP}40`);
    const openBar = cost({
      name: "Open bar",
      kind: "per_person",
      amountCents: 1000,
      childAmountCents: 500,
    });
    const sala = cost({ name: "Affitto sala", amountCents: 200000 });
    expect(plain(rawItemsSummary([openBar, party, sala]))).toBe(
      "3 costi: Open bar € 10 a persona (bambini € 5), Ospiti solo al party 30 × € 40, Affitto sala € 2.000 una volta sola",
    );
    expect(plain(itemText(openBar, "compare"))).toBe("Open bar € 10 a persona (bambini € 5)");
  });

  it("0-people message is the design copy", () => {
    expect(NO_PEOPLE_MESSAGE).toBe(
      "Nessuna persona nel numero scelto: contano solo i costi che non dipendono dal numero.",
    );
  });

  it("toStoredItems writes the exact keys of each kind (AC2, AC10)", () => {
    const openBar = cost({ kind: "per_person", amountCents: 1000, childAmountCents: 500 });
    const sala = cost({ amountCents: 200000 });
    const stored = toStoredItems([openBar, sala, party]);
    expect(Object.keys(stored[0]!).sort()).toEqual(
      ["amountCents", "childAmountCents", "id", "included", "kind", "name"].sort(),
    );
    expect(Object.keys(stored[1]!)).toHaveLength(6);
    expect(stored[2]).toEqual({ ...party, childAmountCents: null, quantity: 30 });
    expect(Object.keys(stored[2]!)).toHaveLength(7);
    // What we write is what we accept back, unchanged.
    expect(validateCostItems(JSON.parse(JSON.stringify(stored)))).toEqual({
      ok: true,
      items: [openBar, sala, party],
    });
  });

  it("old kinds with quantity null are normalised to six keys on read", () => {
    const raw = { ...cost({ name: "Fuochi" }), quantity: null };
    const read = costItemsFromJson([raw]);
    expect(Object.keys(read[0]!)).toHaveLength(6);
    expect(read[0]).toMatchObject({ name: "Fuochi", kind: "one_off" });
    expect(costItemsFromJson([{ ...raw, quantity: 5 }])).toEqual([]);
  });

  it("the tolerant reader keeps per-unit costs and drops invalid ones", () => {
    const bad = { ...party, id: "00000000-0000-4000-8000-0000000000ff", quantity: 10000 };
    expect(costItemsFromJson([party, bad])).toEqual([party]);
  });

  it("estimateChanged follows a per-unit price or quantity change (AC7)", () => {
    const e1 = estimate(prices(0), [party], people(1));
    expect(estimateChanged(item1(120000), e1)).toBe(false);
    const e2 = estimate(prices(0), [{ ...party, quantity: 31 }], people(1));
    expect(estimateChanged(item1(120000), e2)).toBe(true);
  });
});

const lineTextPlain = (l: Parameters<typeof rawLineText>[0]): string =>
  rawLineText(l).replaceAll(NBSP, " ");
const item1 = (plannedCents: number) => ({ status: "planned", plannedCents }) as const;

describe("party headcount and party prices (FEAT-2026-012: AC11, AC13, AC14)", () => {
  const hc = (main: People, party: People): Headcount => ({ main, party });
  const run = (
    p: PerPersonPrices,
    pp: PerPersonPrices,
    items: readonly CostItem[],
    h: Headcount | null,
  ) => estimateFull(p, pp, items, h);
  const lineIds = (e: Estimate) => e.lines.map((l) => l.id);

  it("party adults, children (empty = adults) and infants (empty = free)", () => {
    const e = run(NO_PRICES, prices(4000), [], hc(people(0), people(30, 5, 2)));
    expect(e.total).toBe(30n * 4000n + 5n * 4000n);
    expect(lineIds(e)).toEqual(["party-adults", "party-children", "party-infants"]);
    expect(e.lines.map((l) => l.cents)).toEqual([120000n, 20000n, 0n]);
    expect(e.state).toBe("complete");
    const own = run(NO_PRICES, prices(4000, 2000, 500), [], hc(people(0), people(30, 5, 2)));
    expect(own.total).toBe(120000n + 10000n + 1000n);
  });

  it("0 is a price, empty is not: party adults at € 0 is complete, empty is incomplete", () => {
    const zero = run(NO_PRICES, prices(0), [], hc(people(0), people(30)));
    expect(zero).toMatchObject({ state: "complete", missing: null, total: 0n });
    const empty = run(NO_PRICES, NO_PRICES, [cost({ amountCents: 5 })], hc(people(0), people(30)));
    expect(empty).toMatchObject({ state: "incomplete", missing: "party" });
    // party children with no price at all (adults empty too) have nothing to charge
    expect(lineIds(run(NO_PRICES, prices(null, 100), [], hc(people(0), people(0, 4))))).toEqual([
      "party-children",
    ]);
  });

  it("per-person prices and 'A persona' costs count only the main people (D4)", () => {
    const openBar = cost({ kind: "per_person", amountCents: 1000, childAmountCents: 500 });
    const e = run(prices(9500), prices(4000), [openBar], hc(people(80, 10, 2), people(30, 0, 0)));
    expect(e.total).toBe(80n * 9500n + 10n * 9500n + 80n * 1000n + 10n * 500n + 30n * 4000n);
    const row = e.lines.find((l) => l.id === openBar.id)!;
    expect(row.fullCount).toBe(92);
    expect(lineTextPlain(row)).toBe(
      `${openBar.name} · 92 persone a tutto: 80 adulti × € 10 + 10 bambini × € 5 = € 850`,
    );
    expect(sumLines(e)).toBe(e.total);
  });

  it("one-off and per-unit costs ignore both parts", () => {
    const items = [cost({ amountCents: 700 }), unitCost(3, 100)];
    const a = run(NO_PRICES, NO_PRICES, items, hc(people(1), people(0)));
    const b = run(NO_PRICES, NO_PRICES, items, hc(people(1), people(500, 5, 5)));
    expect(a.total).toBe(1000n);
    expect(b.total).toBe(1000n);
  });

  it("missing: main, party, both, none; the three messages", () => {
    const m = (p: PerPersonPrices, pp: PerPersonPrices, h: Headcount) =>
      run(p, pp, [cost({ amountCents: 1 })], h);
    expect(m(NO_PRICES, prices(1), hc(people(5), people(5)))).toMatchObject({
      state: "incomplete",
      missing: "main",
    });
    expect(m(prices(1), NO_PRICES, hc(people(5), people(5)))).toMatchObject({
      state: "incomplete",
      missing: "party",
    });
    expect(m(NO_PRICES, NO_PRICES, hc(people(5), people(5)))).toMatchObject({
      state: "incomplete",
      missing: "both",
    });
    expect(m(prices(1), prices(1), hc(people(5), people(5)))).toMatchObject({
      state: "complete",
      missing: null,
    });
    // a missing price of a part with nobody in it is not missing
    expect(m(NO_PRICES, prices(1), hc(people(0), people(5)))).toMatchObject({
      state: "complete",
      missing: null,
    });
    expect(incompleteText("main")).toBe("Incompleta: manca il prezzo a persona");
    expect(incompleteText("party")).toBe("Incompleta: manca il prezzo party");
    expect(incompleteText("both")).toBe(
      "Incompleta: mancano il prezzo a persona e il prezzo party",
    );
  });

  it("no_people only with both parts at 0; empty only without prices of both kinds", () => {
    expect(run(prices(1), prices(1), [], hc(people(0), people(0))).state).toBe("no_people");
    expect(run(prices(1), prices(1), [], hc(people(0), people(0, 0, 1))).state).toBe("complete");
    expect(run(NO_PRICES, NO_PRICES, [], hc(people(5), people(5))).state).toBe("empty");
    expect(run(NO_PRICES, prices(0), [], hc(people(0), people(5))).state).toBe("complete");
    expect(run(NO_PRICES, NO_PRICES, [cost()], null).state).toBe("unavailable");
  });

  it("fixed costs and the sum of the rows stay consistent with party rows", () => {
    const e = run(prices(100), prices(40), [cost({ amountCents: 900 })], hc(people(2), people(3)));
    expect(fixedCents(e)).toBe(900n);
    expect(sumLines(e)).toBe(e.total);
  });

  it("texts: party row, the 'a tutto' scope, headcount and composition", () => {
    const e = run(prices(10000), prices(4000, null, 0), [], hc(people(2), people(30, 0, 2)));
    expect(e.lines.map(lineTextPlain)).toEqual([
      "2 adulti × € 100 = € 200",
      "Party · 30 adulti × € 40 = € 1.200",
      "Party · 2 neonati × gratis = € 0",
    ]);
    const h = hc(people(80, 10, 2), people(30));
    expect(forPeopleText(h).replaceAll(NBSP, " ")).toBe("per 92 persone + 30 solo al party");
    expect(forPeopleText(hc(people(80, 10, 2), people(0)))).toBe("per 92 persone");
    expect(forPeopleText(hc(people(1), people(1)))).toBe("per 1 persona + 1 solo al party");
    expect(peopleText(hc(people(1), people(0)))).toBe(peopleText(people(1)));
    expect(compositionText(h, "guest_list")).toContain("solo al party");
    expect(compositionText(everyone(people(3)), "manual")).toBe(
      compositionText(people(3), "manual"),
    );
  });

  it("with no party people the rows carry no 'a tutto' scope (BR6)", () => {
    const openBar = cost({ kind: "per_person", amountCents: 1000 });
    const e = run(prices(100), prices(40), [openBar], hc(people(10), people(0)));
    expect(e.lines.every((l) => l.fullCount === undefined)).toBe(true);
    expect(lineIds(e)).toEqual(["price-adults", openBar.id]);
  });

  it("every line at its maximum at once: exact bigint cents (QA-6)", () => {
    const M = BigInt(MAX_CENTS);
    const N = 9999n;
    const all = people(9999, 9999, 9999);
    const openBar = cost({
      kind: "per_person",
      amountCents: MAX_CENTS,
      childAmountCents: MAX_CENTS,
    });
    const oneOff = cost({ amountCents: MAX_CENTS });
    const perUnit = unitCost(9999, MAX_CENTS);
    const extra = cost({ amountCents: MAX_CENTS, included: false });
    const top = prices(MAX_CENTS, MAX_CENTS, MAX_CENTS);
    const e = run(top, top, [openBar, oneOff, perUnit, extra], hc(all, all));
    // main: 3 price rows + per-person (adults + children); party: 3 rows; one-off; per-unit (QA-6)
    const expected = 3n * N * M + 2n * N * M + 3n * N * M + M + N * M;
    expect(e.total).toBe(expected);
    expect(sumLines(e)).toBe(expected);
    expect(e.withExtras).toBe(expected + M);
    // Within a rounding error of 2^53 for JS numbers: this is why the sum must stay bigint.
    expect(e.total > 8_000_000_000_000_000n).toBe(true);
    expect(e.state).toBe("complete");
  });
});

describe("operators line (FEAT-2026-015: AC6, AC7, AC12, BR3, BR4)", () => {
  const ops = (count: number, priceCents: number | null) => ({ count, priceCents });
  const run = (
    p: PerPersonPrices,
    party: PerPersonPrices,
    items: readonly CostItem[],
    h: Headcount | null,
    o: { count: number; priceCents: number | null },
  ) => estimateFull(p, party, items, h, o);
  const hcParty = (main: People, party: People): Headcount => ({ main, party });

  it("N = 0 is identical to the call without operators (BR3), whatever P is", () => {
    const items = [cost({ amountCents: 500 }), cost({ amountCents: 70, included: false })];
    const base = estimateFull(prices(1000), NO_PRICES, items, everyone(people(10)));
    for (const price of [null, 0, 3500]) {
      const got = run(prices(1000), NO_PRICES, items, everyone(people(10)), ops(0, price));
      expect(got).toEqual(base);
    }
    expect(base.missingOperators).toBe(false);
    expect(base.lines.some((l) => l.kind === "operators")).toBe(false);
  });

  it("adds N x P as a line and to the total", () => {
    const e = run(prices(1000), NO_PRICES, [], everyone(people(10)), ops(5, 3500));
    const line = e.lines.find((l) => l.kind === "operators");
    expect(line?.cents).toBe(17_500n);
    expect(line?.parts).toEqual([{ who: "operators", count: 5, unitCents: 3500 }]);
    expect(lineTextPlain(line!)).toBe("Operatori · 5 × € 35 = € 175");
    expect(e.total).toBe(10_000n + 17_500n);
    expect(e.state).toBe("complete");
    expect(e.missingOperators).toBe(false);
  });

  it("P = 0 still shows the line, free", () => {
    const e = run(prices(1000), NO_PRICES, [], everyone(people(2)), ops(5, 0));
    const line = e.lines.find((l) => l.kind === "operators");
    expect(line?.cents).toBe(0n);
    expect(lineTextPlain(line!)).toBe("Operatori · 5 × gratis = € 0");
    expect(e.state).toBe("complete");
  });

  it.each([
    ["main", prices(null, 500), NO_PRICES, everyone(people(3)), "main"],
    ["party", prices(1000), NO_PRICES, hcParty(people(3), people(2)), "party"],
    ["both", prices(null, 500), NO_PRICES, hcParty(people(3), people(2)), "both"],
    ["none", prices(1000), NO_PRICES, everyone(people(3)), null],
  ] as const)("P empty with N > 0 is incomplete, combined with %s", (_n, p, party, h, missing) => {
    const e = run(p, party, [], h, ops(4, null));
    expect(e.state).toBe("incomplete");
    expect(e.missingOperators).toBe(true);
    expect(e.missing).toBe(missing);
    expect(e.lines.some((l) => l.kind === "operators")).toBe(false);
    expect(hasTotal(e)).toBe(true);
  });

  it("only an empty P is `empty`; a filled P alone is not", () => {
    expect(run(NO_PRICES, NO_PRICES, [], everyone(people(3)), ops(4, null)).state).toBe("empty");
    expect(run(NO_PRICES, NO_PRICES, [], everyone(people(3)), ops(0, 0)).state).toBe("incomplete");
    expect(run(NO_PRICES, NO_PRICES, [], everyone(NOBODY), ops(0, 0)).state).toBe("no_people");
  });

  it("0 people: the no-people state wins and operators still count (hasTotal)", () => {
    const withPrice = run(prices(1000), NO_PRICES, [], everyone(NOBODY), ops(5, 3500));
    expect(withPrice.state).toBe("no_people");
    expect(withPrice.total).toBe(17_500n);
    expect(hasTotal(withPrice)).toBe(true);
    const noPrice = run(prices(null, 500), NO_PRICES, [], everyone(NOBODY), ops(5, null));
    expect(noPrice.state).toBe("no_people");
    expect(noPrice.missingOperators).toBe(true);
    expect(hasTotal(noPrice)).toBe(false);
    const free = run(prices(1000), NO_PRICES, [], everyone(NOBODY), ops(5, 0));
    expect(hasTotal(free)).toBe(false);
  });

  it("unavailable headcount stays unavailable (BR4)", () => {
    const e = run(prices(1000), NO_PRICES, [], null, ops(5, 3500));
    expect(e.state).toBe("unavailable");
    expect(e.total).toBe(0n);
    expect(e.missingOperators).toBe(false);
  });

  it("does not change the fixed costs", () => {
    const e = run(
      prices(1000),
      NO_PRICES,
      [cost({ amountCents: 200 })],
      everyone(people(1)),
      ops(5, 3500),
    );
    expect(fixedCents(e)).toBe(200n);
  });

  it("max values sum exactly (QA-9)", () => {
    const N = 99n;
    const M = BigInt(MAX_CENTS);
    const e = run(
      prices(MAX_CENTS),
      NO_PRICES,
      [cost({ amountCents: MAX_CENTS })],
      everyone(people(9999)),
      ops(99, MAX_CENTS),
    );
    const line = e.lines.find((l) => l.kind === "operators");
    expect(line?.cents).toBe(N * M);
    expect(Number.isSafeInteger(Number(line?.cents))).toBe(true);
    expect(e.total).toBe(9999n * M + M + N * M);
    expect(sumLines(e)).toBe(e.total);
  });

  it("texts: incomplete combinations, summary suffix, double count (4 variants)", () => {
    expect(incompleteText(null, true)).toBe("Incompleta: manca il prezzo operatori");
    expect(incompleteText("main", true)).toBe(
      "Incompleta: mancano il prezzo a persona e il prezzo operatori",
    );
    expect(incompleteText("party", true)).toBe(
      "Incompleta: mancano il prezzo party e il prezzo operatori",
    );
    expect(incompleteText("both", true)).toBe(
      "Incompleta: mancano il prezzo a persona, il prezzo party e il prezzo operatori",
    );
    expect(incompleteText("both")).toBe(
      "Incompleta: mancano il prezzo a persona e il prezzo party",
    );
    expect(incompleteText("main")).toBe("Incompleta: manca il prezzo a persona");
    const hc = hcParty(people(92), people(30));
    expect(forPeopleText(hc, 5)).toBe("per 92 persone + 30 solo al party · 5 operatori");
    expect(forPeopleText(hc, 1)).toBe("per 92 persone + 30 solo al party · 1 operatore");
    expect(forPeopleText(hc, 0)).toBe(forPeopleText(hc));
    expect(forPeopleText(people(92), 5)).toBe("per 92 persone · 5 operatori");
    expect(doubleCountText(5, 0)).toBe(
      "Hai 5 operatori. Se un costo a quantità li conta già, non contarli due volte.",
    );
    expect(doubleCountText(1, 0)).toBe(
      "Hai 1 operatore. Se un costo a quantità lo conta già, non contarlo due volte.",
    );
    expect(doubleCountText(0, 30)).toBe(
      "Hai 30 persone solo al party. Se un costo a quantità le conta già, non contarle due volte.",
    );
    expect(doubleCountText(0, 1)).toBe(
      "Hai 1 persona solo al party. Se un costo a quantità la conta già, non contarla due volte.",
    );
    expect(doubleCountText(5, 30)).toBe(
      "Hai 30 persone solo al party e 5 operatori. Se un costo a quantità li conta già, non contarli due volte.",
    );
    expect(doubleCountText(0, 0)).toBeNull();
  });
});

describe("'A persona' also for party-only people (R-17: AC2-AC5, AC7, BR1, BR4)", () => {
  const hc = (main: People, party: People): Headcount => ({ main, party });
  const confettata = (over: Partial<PersonCostItem> = {}) =>
    cost({
      kind: "per_person",
      name: "Confettata",
      amountCents: 500,
      childAmountCents: 300,
      alsoParty: true,
      ...over,
    });
  const run = (item: CostItem, h: Headcount) => estimateFull(NO_PRICES, NO_PRICES, [item], h);
  const row = (item: CostItem, h: Headcount) => run(item, h).lines.find((l) => l.id === item.id)!;

  it("adds party adults and children at the amounts: 400 + 36 + 125 + 15 = 576 (AC2, AC3)", () => {
    const r = row(confettata(), hc(people(80, 12, 0), people(25, 5, 0)));
    expect(r.cents).toBe(57600n);
    expect(r.partyCount).toBe(30);
    expect(lineTextPlain(r)).toBe(
      "Confettata · 92 persone a tutto + 30 solo al party: 80 adulti × € 5 + 12 bambini × € 3 + " +
        "25 adulti party × € 5 + 5 bambini party × € 3 = € 576",
    );
  });

  it("infants are never a price part but are counted in both headers (P3)", () => {
    const r = row(confettata(), hc(people(80, 12, 3), people(25, 5, 2)));
    expect(r.cents).toBe(57600n);
    expect(r.parts.map((p) => p.who)).toEqual([
      "adults",
      "children",
      "party_adults",
      "party_children",
    ]);
    expect(lineTextPlain(r)).toBe(
      "Confettata · 95 persone a tutto + 32 solo al party: 80 adulti × € 5 + 12 bambini × € 3 + " +
        "25 adulti party × € 5 + 5 bambini party × € 3 = € 576",
    );
  });

  it("only infants at the party: the row of today, nothing to pay (AC3)", () => {
    const item = confettata();
    const h = hc(people(10, 2, 0), people(0, 0, 4));
    const off = confettata({ alsoParty: undefined });
    expect(row(item, h)).toEqual({ ...row(off, h), id: item.id, name: item.name });
    expect(row(item, h).partyCount).toBeUndefined();
    expect(lineTextPlain(row(item, h))).toBe(
      "Confettata · 12 persone a tutto: 10 adulti × € 5 + 2 bambini × € 3 = € 56",
    );
  });

  it("empty child amount = the amount, for party children too", () => {
    const r = row(confettata({ childAmountCents: null }), hc(people(1), people(25, 5)));
    expect(r.cents).toBe(500n + 25n * 500n + 5n * 500n);
    expect(lineTextPlain(r)).toBe(
      "Confettata · 1 persona a tutto + 30 solo al party: 1 adulto × € 5 + " +
        "25 adulti party × € 5 + 5 bambini party × € 5 = € 155",
    );
  });

  it("0 at everything: '0 persone a tutto + 30 solo al party' = € 140 (AC3)", () => {
    const r = row(confettata(), hc(people(0), people(25, 5, 0)));
    expect(r.cents).toBe(14000n);
    expect(lineTextPlain(r)).toBe(
      "Confettata · 0 persone a tutto + 30 solo al party: 25 adulti party × € 5 + " +
        "5 bambini party × € 3 = € 140",
    );
  });

  it("singular party parts and zero parts are not shown", () => {
    const r = row(confettata(), hc(people(2), people(1, 0, 0)));
    expect(lineTextPlain(r)).toBe(
      "Confettata · 2 persone a tutto + 1 solo al party: 2 adulti × € 5 + 1 adulto party × € 5 = € 15",
    );
  });

  it("party = 0: the row of today even with the switch on (AC7)", () => {
    const item = confettata();
    const off = confettata({ alsoParty: undefined });
    const h = hc(people(80, 12), people(0));
    expect(row(item, h)).toEqual({ ...row(off, h), id: item.id, name: item.name });
    expect(lineTextPlain(row(item, h))).toBe(
      "Confettata · 80 adulti × € 5 + 12 bambini × € 3 = € 436",
    );
  });

  it("the switch off ignores party people like before (BR2)", () => {
    const off = confettata({ alsoParty: undefined });
    const r = row(off, hc(people(80, 12), people(25, 5)));
    expect(r.cents).toBe(43600n);
    expect(lineTextPlain(r)).toBe(
      "Confettata · 92 persone a tutto: 80 adulti × € 5 + 12 bambini × € 3 = € 436",
    );
  });

  it("optional extra: outside the total, in 'Con gli extra' (BR4)", () => {
    const fuochi = confettata({ name: "Fuochi", included: false });
    const e = run(fuochi, hc(people(80, 12), people(25, 5)));
    expect(e.total).toBe(0n);
    expect(e.withExtras).toBe(57600n);
    expect(lineTextPlain(e.excluded[0]!)).toBe(
      "Fuochi · solo se lo vuoi · 92 persone a tutto + 30 solo al party: 80 adulti × € 5 + " +
        "12 bambini × € 3 + 25 adulti party × € 5 + 5 bambini party × € 3 = € 576",
    );
  });

  it("states, missing and the sum of the rows stay as they are (AC4)", () => {
    const e = estimateFull(
      prices(1000),
      prices(400),
      [confettata(), cost({ amountCents: 900 })],
      hc(people(10), people(5)),
    );
    expect(e).toMatchObject({ state: "complete", missing: null });
    expect(sumLines(e)).toBe(e.total);
    expect(fixedCents(e)).toBe(900n);
    const noParty = estimateFull(
      prices(1000),
      NO_PRICES,
      [confettata()],
      hc(people(10), people(5)),
    );
    expect(noParty).toMatchObject({ state: "incomplete", missing: "party" });
    expect(noParty.total).toBe(10n * 1000n + 10n * 500n + 5n * 500n);
  });

  it("maximum amounts and counts stay exact in bigint", () => {
    const all = people(9999, 9999, 9999);
    const r = row(
      confettata({ amountCents: MAX_CENTS, childAmountCents: MAX_CENTS }),
      hc(all, all),
    );
    expect(r.cents).toBe(4n * 9999n * BigInt(MAX_CENTS));
  });

  it("itemText: one parenthesis, in both styles, and in the conflict summary (AC5)", () => {
    const plainText = (s: string) => s.replaceAll(NBSP, " ");
    const both = confettata();
    expect(plainText(itemText(both))).toBe(
      "Confettata € 5 a persona (bambini € 3, anche solo al party)",
    );
    expect(plainText(itemText(both, "compare"))).toBe(
      "Confettata € 5 a persona (bambini € 3, anche solo al party)",
    );
    const noChild = confettata({ childAmountCents: null });
    expect(plainText(itemText(noChild))).toBe("Confettata € 5 a persona (anche solo al party)");
    const extra = confettata({ included: false });
    expect(plainText(itemText(extra))).toBe(
      "Confettata € 5 a persona (bambini € 3, anche solo al party) (solo se lo vuoi)",
    );
    expect(plainText(rawItemsSummary([both, noChild]))).toBe(
      "2 costi: Confettata € 5 a persona (bambini € 3, anche solo al party), " +
        "Confettata € 5 a persona (anche solo al party)",
    );
  });

  it("read and write: the key is written only when on, and read back (P1)", () => {
    const on = confettata();
    const off = confettata({ alsoParty: undefined });
    const stored = toStoredItems([on, off]);
    expect(Object.keys(stored[0]!)).toHaveLength(7);
    expect(stored[0]).toMatchObject({ alsoParty: true });
    expect(Object.keys(stored[1]!)).toHaveLength(6);
    expect("alsoParty" in stored[1]!).toBe(false);
    expect(validateCostItems(JSON.parse(JSON.stringify(stored)))).toEqual({
      ok: true,
      items: [on, off],
    });
    expect(costItemsFromJson([{ ...stored[0]!, alsoParty: false }])).toEqual([]);
  });
});
