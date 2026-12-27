import { describe, expect, it } from "vitest";
import {
  categoryAmount,
  EMPTY_LEDGER as none,
  moneyEstimate,
  moneyLedger,
  moneyOutlook,
  type LedgerItem,
  type MoneyEstimate,
  type MoneyLedger,
} from "./outlook";
import type { BudgetItem } from "./types";

const BUDGET = 1_000_000;
/** One expense, or the named ones. */
const ready = (costs: number | Record<string, number>): MoneyEstimate => {
  const sources = Object.entries(typeof costs === "number" ? { villa: costs } : costs).map(
    ([id, cents]) => ({ id, cents }),
  );
  return { state: "ready", cents: sources.reduce((sum, s) => sum + s.cents, 0), sources };
};

/** An item of Soldi: "Concordato" when it has a price, else "Previsto". */
const line = (over: Partial<LedgerItem>): LedgerItem => ({
  status: typeof over.agreedCents === "number" ? "agreed" : "planned",
  sourceId: null,
  plannedCents: 0,
  agreedCents: null,
  paidCents: 0,
  scheduledCents: 0,
  ...over,
});
const ledger = (...items: LedgerItem[]): MoneyLedger => ({
  paid: items.reduce((sum, i) => sum + i.paidCents, 0),
  remaining: items.reduce(
    (sum, i) => sum + Math.max(0, (i.agreedCents ?? 0) - i.paidCents) + i.scheduledCents,
    0,
  ),
  items,
});

const SOURCES = [{ id: "villa", cents: 500 }];

describe("moneyEstimate", () => {
  it.each([
    ["complete", 500, { state: "ready", cents: 500, sources: SOURCES }],
    ["to_enter", null, { state: "none" }],
    ["incomplete", null, { state: "partial" }],
    ["no_people", null, { state: "partial" }],
    ["no_location_access", null, { state: "partial" }],
    ["no_location", 500, { state: "no_location" }],
  ] as const)("%s", (state, totalCents, expected) => {
    expect(moneyEstimate({ state, totalCents, sources: SOURCES })).toEqual(expected);
  });
});

describe("moneyLedger", () => {
  const item = (id: string, over: Partial<BudgetItem> = {}): BudgetItem => ({
    id,
    categoryId: "c",
    description: "voce",
    status: "agreed",
    plannedCents: 100,
    agreedCents: 80,
    ...over,
  });

  it("the totals of the page and the live items behind them", () => {
    const ledger = moneyLedger({
      categories: [
        { id: "c", name: "C", assignedCents: null },
        { id: "gone", name: "Via", assignedCents: null, deleted: true },
      ],
      items: [
        item("a", { locationOptionId: "villa" }),
        item("b", { status: "planned", agreedCents: 70, otherCostId: "foto" }),
        item("deleted", { deleted: true }),
        item("elsewhere", { categoryId: "gone" }),
      ],
      payments: [
        { id: "p", itemId: "a", kind: "deposit", amountCents: 30, dueDate: null, paid: true },
        { id: "q", itemId: "a", kind: "balance", amountCents: 50, dueDate: null, paid: false },
      ],
    });
    expect(ledger).toEqual({
      paid: 30,
      remaining: 50,
      items: [
        {
          status: "agreed",
          sourceId: "villa",
          plannedCents: 100,
          agreedCents: 80,
          paidCents: 30,
          scheduledCents: 0,
        },
        // a price left on an item gone back to "Previsto" is not agreed
        {
          status: "planned",
          sourceId: "foto",
          plannedCents: 100,
          agreedCents: null,
          paidCents: 0,
          scheduledCents: 0,
        },
      ],
    });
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

  const sources = { villa: 400_000, foto: 200_000 };
  const of = (...items: LedgerItem[]) => moneyOutlook(BUDGET, ledger(...items), ready(sources));

  it.each<[string, LedgerItem[], { spent: number; estimated: number; outside: number }]>([
    ["nothing in Soldi", [], { spent: 600_000, estimated: 600_000, outside: 0 }],
    [
      "brought to Soldi, still Previsto: not twice",
      [line({ sourceId: "villa", plannedCents: 400_000 })],
      { spent: 600_000, estimated: 600_000, outside: 0 },
    ],
    [
      "still Previsto with a deposit paid and one to pay: once, inside the estimate",
      [
        line({
          sourceId: "villa",
          plannedCents: 400_000,
          paidCents: 100_000,
          scheduledCents: 50_000,
        }),
      ],
      { spent: 600_000, estimated: 450_000, outside: 0 },
    ],
    [
      "Previsto written by hand with a deposit paid",
      [line({ plannedCents: 70_000, paidCents: 20_000 })],
      { spent: 670_000, estimated: 650_000, outside: 70_000 },
    ],
    [
      "a deposit paid to a location no longer chosen: only what was paid",
      [line({ sourceId: "old", plannedCents: 390_000, paidCents: 30_000 })],
      { spent: 630_000, estimated: 600_000, outside: 30_000 },
    ],
    [
      "agreed for more than its estimate, the others still estimated",
      [line({ sourceId: "villa", agreedCents: 450_000 })],
      { spent: 650_000, estimated: 200_000, outside: 0 },
    ],
    [
      "agreed for less",
      [line({ sourceId: "villa", agreedCents: 300_000 })],
      { spent: 500_000, estimated: 200_000, outside: 0 },
    ],
    [
      "agreed for nothing: a present",
      [line({ sourceId: "foto", agreedCents: 0 })],
      { spent: 400_000, estimated: 400_000, outside: 0 },
    ],
    [
      "agreed, price still empty, a deposit paid: the estimate, deposit included",
      [line({ status: "agreed", sourceId: "foto", paidCents: 50_000 })],
      { spent: 600_000, estimated: 550_000, outside: 0 },
    ],
    [
      "cancelled in Soldi but still among the costs",
      [line({ status: "cancelled", sourceId: "foto", plannedCents: 200_000 })],
      { spent: 600_000, estimated: 600_000, outside: 0 },
    ],
    [
      "agreed outside the estimate",
      [line({ agreedCents: 100_000 })],
      { spent: 700_000, estimated: 600_000, outside: 100_000 },
    ],
    [
      "Previsto written by hand",
      [line({ plannedCents: 70_000 })],
      { spent: 670_000, estimated: 670_000, outside: 70_000 },
    ],
    [
      "cancelled, written by hand",
      [line({ status: "cancelled", plannedCents: 70_000 })],
      { spent: 600_000, estimated: 600_000, outside: 0 },
    ],
    [
      "Previsto of a location no longer chosen",
      [line({ sourceId: "old", plannedCents: 390_000 })],
      { spent: 600_000, estimated: 600_000, outside: 0 },
    ],
    [
      "agreed with a location no longer chosen: still owed",
      [line({ sourceId: "old", agreedCents: 390_000 })],
      { spent: 990_000, estimated: 600_000, outside: 390_000 },
    ],
  ])("%s", (_, items, expected) => {
    const o = of(...items);
    expect(o).toMatchObject(expected);
    expect(o.paid + o.toPay + o.estimated + o.free).toBe(BUDGET);
  });

  it("counts who paid more than agreed (remaining is never negative)", () => {
    const o = moneyOutlook(
      BUDGET,
      ledger(line({ sourceId: "villa", agreedCents: 500_000, paidCents: 700_000 })),
      ready({ villa: 500_000 }),
    );
    expect(o).toMatchObject({ spent: 700_000, toPay: 0, estimated: 0, free: 300_000 });
  });

  it.each(["partial", "no_location", "none"] as const)(
    "without a complete estimate (%s) there is no spent figure",
    (state) => {
      const o = moneyOutlook(
        BUDGET,
        ledger(line({ agreedCents: 300_000, paidCents: 100_000 }), line({ plannedCents: 5 })),
        { state },
      );
      expect(o).toMatchObject({
        state: "unknown",
        spent: null,
        percent: null,
        estimated: 0,
        outside: 0,
        free: 700_000,
        over: 0,
      });
    },
  );

  it("is over when what is committed alone exceeds the budget", () => {
    const o = moneyOutlook(BUDGET, ledger(line({ agreedCents: 1_050_000, paidCents: 100_000 })), {
      state: "partial",
    });
    expect(o).toMatchObject({ state: "over", over: 50_000, spent: null, free: 0, percent: null });
  });

  it("never warns 'near' on commitments alone", () => {
    const paid = ledger(line({ agreedCents: 990_000, paidCents: 990_000 }));
    expect(moneyOutlook(BUDGET, paid, { state: "none" }).state).toBe("unknown");
  });

  it("without a budget there is nothing to compare", () => {
    expect(moneyOutlook(null, none, ready(500))).toMatchObject({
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
