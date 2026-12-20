import { describe, expect, it } from "vitest";
import { estimate, sortByEstimate } from "./estimate";
import { resolvePeople } from "./people";
import { lineText, totalText, withExtrasText } from "./text";
import { otherCostsTotal } from "../other-costs/total";
import type { CostItem, Headcount, People } from "./types";
import {
  ESTIMATE_CASES,
  OTHER_COSTS_PARTY_CASES,
  PARTY_COMPARE_ORDER,
  PARTY_ESTIMATE_CASES,
  PEOPLE_CASES,
  type GoldenItem,
} from "./estimate.golden";

// BR6: frozen golden of the estimate behaviour on main. Only the adapters below may change when
// T11 changes the signatures; `estimate.golden.ts` stays untouched.

const NO_PRICES = { adultCents: null, childCents: null, infantCents: null };
const everyone = (main: People): Headcount => ({
  main,
  party: { adults: 0, children: 0, infants: 0 },
});

const toItem = (g: GoldenItem): CostItem =>
  g.kind === "per_unit"
    ? {
        id: g.id,
        name: g.name,
        kind: "per_unit",
        amountCents: g.amountCents,
        childAmountCents: null,
        included: g.included,
        quantity: g.quantity ?? 0,
      }
    : {
        id: g.id,
        name: g.name,
        kind: g.kind,
        amountCents: g.amountCents,
        childAmountCents: g.childAmountCents,
        included: g.included,
      };

describe("BR6 golden: estimate()", () => {
  it("has the frozen cases", () => {
    expect(ESTIMATE_CASES).toHaveLength(14);
  });
  it.each(ESTIMATE_CASES.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    // Adapter: no party prices, everyone "a tutto"; `missing` is new, so it is checked apart.
    const got = estimate(c.prices, NO_PRICES, c.items.map(toItem), c.people && everyone(c.people));
    const { missing, missingOperators, ...rest } = got;
    expect(rest).toEqual(c.expected);
    expect(missingOperators).toBe(false);
    expect(missing).toBe(got.state === "incomplete" ? "main" : null);
  });
});

// FEAT-2026-017 T1: golden with party-only people (AC10, BR2). Read-only after T3: with the switch
// off, rows, texts, totals and order must stay identical to main.
describe("FEAT-2026-017 golden: estimate() with party people", () => {
  it("has the frozen cases", () => {
    expect(PARTY_ESTIMATE_CASES).toHaveLength(4);
    expect(OTHER_COSTS_PARTY_CASES).toHaveLength(3);
  });
  it.each(PARTY_ESTIMATE_CASES.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const got = estimate(c.prices, c.partyPrices, c.items.map(toItem), c.headcount);
    const { state, missing, total, withExtras, lines, excluded } = c.expected;
    expect(got.missingOperators).toBe(false);
    expect({ ...got, lines: [...got.lines], excluded: [...got.excluded] }).toEqual({
      state,
      missing,
      missingOperators: false,
      total,
      withExtras,
      lines,
      excluded,
    });
    expect(got.lines.map(lineText)).toEqual(c.expected.lineTexts);
    expect(got.excluded.map(lineText)).toEqual(c.expected.excludedTexts);
    expect(totalText(got)).toBe(c.expected.totalText);
    expect(withExtrasText(got)).toBe(c.expected.withExtrasText);
  });
  it("keeps the 'Costi a confronto' order", () => {
    const entries = PARTY_ESTIMATE_CASES.map((c) => ({
      id: c.id,
      estimate: estimate(c.prices, c.partyPrices, c.items.map(toItem), c.headcount),
    }));
    expect(sortByEstimate(entries).map((e) => e.id)).toEqual(PARTY_COMPARE_ORDER);
  });
});

describe("FEAT-2026-017 golden: otherCostsTotal() with party people", () => {
  it.each(OTHER_COSTS_PARTY_CASES.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const got = otherCostsTotal(c.costs, ["cat-1"], c.headcount);
    const { counted, optional, fixedCounted, perPersonNoPeople, hasCounted, hasOptional } =
      c.expected;
    expect({
      counted: got.counted,
      optional: got.optional,
      fixedCounted: got.fixedCounted,
      perPersonNoPeople: got.perPersonNoPeople,
      hasCounted: got.hasCounted,
      hasOptional: got.hasOptional,
    }).toEqual({ counted, optional, fixedCounted, perPersonNoPeople, hasCounted, hasOptional });
    const rows = got.groups.flatMap((g) => g.rows);
    expect(rows.map((r) => (r.line ? lineText(r.line) : null))).toEqual(c.expected.rowTexts);
  });
});

describe("BR6 golden: resolvePeople()", () => {
  it("has the frozen cases", () => {
    expect(PEOPLE_CASES).toHaveLength(18);
  });
  it.each(PEOPLE_CASES.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    // Adapter: `people` is now `{ main, party }`; with no party in the data, main is the old value.
    const got = resolvePeople(c.setting, c.counts, c.band);
    if (got.people) expect(got.people.party).toEqual({ adults: 0, children: 0, infants: 0 });
    expect({ ...got, people: got.people && got.people.main }).toEqual(c.expected);
  });
});
