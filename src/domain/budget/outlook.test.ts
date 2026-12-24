import { describe, expect, it } from "vitest";
import { categoryAmount, moneyEstimate, moneyOutlook, type MoneyEstimate } from "./outlook";
import type { BudgetItem } from "./types";

const BUDGET = 1_000_000;
const ready = (cents: number): MoneyEstimate => ({ state: "ready", cents });
const none = { paid: 0, remaining: 0 };

describe("moneyEstimate", () => {
  it.each([
    ["complete", 500, { state: "ready", cents: 500 }],
    ["to_enter", null, { state: "none" }],
    ["incomplete", null, { state: "partial" }],
    ["no_people", null, { state: "partial" }],
    ["no_location_access", null, { state: "partial" }],
    ["no_location", 500, { state: "no_location" }],
  ] as const)("%s", (state, totalCents, expected) => {
    expect(moneyEstimate({ state, totalCents })).toEqual(expected);
  });
});

describe("moneyOutlook", () => {
  it.each([
    [0, "ok", 0],
    [949_900, "ok", 95], // 94,99 %
    [950_000, "near", 95],
    [1_000_000, "near", 100],
    [1_000_100, "over", 101], // 100,01 %: never 100 when over
    [1_500_000, "over", 150],
  ] as const)("an estimate of %i is %s", (cents, state, percent) => {
    const o = moneyOutlook(BUDGET, none, ready(cents));
    expect(o.state).toBe(state);
    expect(o.percent).toBe(percent);
    expect(o.over).toBe(Math.max(0, cents - BUDGET));
    expect(o.free).toBe(Math.max(0, BUDGET - cents));
  });

  it.each([
    ["below", 200_000, 600_000, false],
    ["equal", 300_000, 600_000, false],
    ["above", 700_000, 800_000, true],
  ] as const)("committed %s the estimate", (_, paid, spent, wins) => {
    const o = moneyOutlook(
      BUDGET,
      { paid, remaining: paid === 700_000 ? 100_000 : 300_000 },
      ready(600_000),
    );
    expect(o.spent).toBe(spent);
    expect(o.committedWins).toBe(wins);
    expect(o.paid + o.toPay + o.estimated + o.free).toBe(BUDGET);
  });

  it("counts who paid more than agreed (remaining is never negative)", () => {
    const o = moneyOutlook(BUDGET, { paid: 700_000, remaining: 0 }, ready(500_000));
    expect(o).toMatchObject({ spent: 700_000, estimated: 0, free: 300_000, committedWins: true });
  });

  it.each(["partial", "no_location", "none"] as const)(
    "without a complete estimate (%s) there is no spent figure",
    (state) => {
      const o = moneyOutlook(BUDGET, { paid: 100_000, remaining: 200_000 }, { state });
      expect(o).toMatchObject({
        state: "unknown",
        spent: null,
        percent: null,
        estimated: 0,
        free: 700_000,
        over: 0,
      });
    },
  );

  it("is over when what is committed alone exceeds the budget", () => {
    const o = moneyOutlook(BUDGET, { paid: 100_000, remaining: 950_000 }, { state: "partial" });
    expect(o).toMatchObject({ state: "over", over: 50_000, spent: null, free: 0, percent: null });
  });

  it("never warns 'near' on commitments alone", () => {
    expect(moneyOutlook(BUDGET, { paid: 990_000, remaining: 0 }, { state: "none" }).state).toBe(
      "unknown",
    );
  });

  it("without a budget there is nothing to compare", () => {
    expect(moneyOutlook(null, { paid: 10, remaining: 0 }, ready(500))).toMatchObject({
      state: "no_budget",
      spent: 500,
      free: 0,
      over: 0,
      percent: null,
    });
  });

  it("a budget of zero", () => {
    expect(moneyOutlook(0, none, ready(100))).toMatchObject({ state: "over", over: 100 });
    expect(moneyOutlook(0, none, ready(0))).toMatchObject({ state: "near", percent: 100 });
  });
});

describe("categoryAmount", () => {
  const item = (over: Partial<BudgetItem>): BudgetItem => ({
    id: "i",
    categoryId: "c",
    description: "voce",
    status: "planned",
    plannedCents: 100,
    agreedCents: null,
    ...over,
  });

  it("agreed at the agreed amount, the others at the planned one, never cancelled or deleted", () => {
    const items = [
      item({ plannedCents: 100 }),
      item({ status: "agreed", plannedCents: 999, agreedCents: 20 }),
      item({ status: "agreed", plannedCents: 999, agreedCents: null }),
      item({ status: "cancelled", plannedCents: 999 }),
      item({ deleted: true, plannedCents: 999 }),
      item({ categoryId: "other", plannedCents: 999 }),
    ];
    expect(categoryAmount(items, "c")).toBe(120);
  });
});
