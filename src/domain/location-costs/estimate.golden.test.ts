import { describe, expect, it } from "vitest";
import { estimate } from "./estimate";
import { resolvePeople } from "./people";
import type { CostItem, Headcount, People } from "./types";
import { ESTIMATE_CASES, PEOPLE_CASES, type GoldenItem } from "./estimate.golden";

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
