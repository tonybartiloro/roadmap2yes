import { describe, expect, it } from "vitest";
import { estimate } from "./estimate";
import { resolvePeople } from "./people";
import type { CostItem } from "./types";
import { ESTIMATE_CASES, PEOPLE_CASES, type GoldenItem } from "./estimate.golden";

// BR6: frozen golden of the estimate behaviour on main. Only the adapters below may change when
// T11 changes the signatures; `estimate.golden.ts` stays untouched.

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
    const got = estimate(c.prices, c.items.map(toItem), c.people);
    expect(got).toEqual(c.expected);
  });
});

describe("BR6 golden: resolvePeople()", () => {
  it("has the frozen cases", () => {
    expect(PEOPLE_CASES).toHaveLength(18);
  });
  it.each(PEOPLE_CASES.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    expect(resolvePeople(c.setting, c.counts, c.band)).toEqual(c.expected);
  });
});
