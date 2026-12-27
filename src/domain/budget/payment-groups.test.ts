import { describe, expect, it } from "vitest";
import {
  budgetTotals,
  itemMoney,
  paymentGroups,
  upcomingPayments,
  type BudgetInput,
  type BudgetItem,
  type ItemStatus,
  type Payment,
  type PaymentGroups,
} from ".";

const TODAY = "2026-12-20";

const item = (id: string, extra: Partial<BudgetItem> = {}): BudgetItem => ({
  id,
  categoryId: "c1",
  description: `Voce ${id}`,
  status: "agreed",
  plannedCents: 1000,
  agreedCents: 1000,
  ...extra,
});
const pay = (id: string, itemId: string, extra: Partial<Payment> = {}): Payment => ({
  id,
  itemId,
  kind: "other",
  amountCents: 100,
  dueDate: null,
  paid: false,
  ...extra,
});
const input = (
  items: BudgetItem[],
  payments: Payment[],
  extra: Partial<BudgetInput> = {},
): BudgetInput => ({
  versions: [],
  categories: [
    { id: "c1", name: "Catering", assignedCents: null },
    { id: "c2", name: "Fiori", assignedCents: null },
  ],
  items,
  payments,
  ...extra,
});

const ids = (rows: readonly { paymentId: string }[]) => rows.map((r) => r.paymentId);
const toPay = (g: PaymentGroups) =>
  [...g.late, ...g.months.flatMap((m) => m.rows), ...g.undated, ...g.uncovered].reduce(
    (sum, row) => sum + row.amountCents,
    0,
  );

describe("itemMoney", () => {
  it("splits an agreed price into paid, planned and uncovered", () => {
    const payments = [
      pay("a", "i", { amountCents: 300, paid: true }),
      pay("b", "i", { amountCents: 200 }),
      pay("c", "i", { amountCents: 999, deleted: true }),
    ];
    expect(itemMoney(item("i"), payments)).toEqual({
      agreed: 1000,
      paid: 300,
      left: 700,
      planned: 200,
      uncovered: 500,
      excess: 0,
    });
  });

  it("reports the payments beyond the price", () => {
    const payments = [pay("a", "i", { amountCents: 1100, paid: true }), pay("b", "i")];
    expect(itemMoney(item("i"), payments)).toMatchObject({
      left: 0,
      uncovered: 0,
      excess: 200,
    });
  });

  it.each([{ status: "cancelled" as const }, { deleted: true }])("is all zeros for %o", (extra) => {
    const money = itemMoney(item("i", extra), [pay("a", "i", { paid: true })]);
    expect(Object.values(money).every((v) => v === 0)).toBe(true);
  });

  it('a "Previsto" item: what was paid and what is written to pay', () => {
    const deposit = [pay("a", "i", { paid: true }), pay("b", "i", { amountCents: 50 })];
    expect(
      itemMoney(item("i", { status: "planned", plannedCents: 1000, agreedCents: null }), deposit),
    ).toMatchObject({ agreed: 0, paid: 100, left: 50, planned: 50, uncovered: 0, excess: 0 });
  });
});

describe("paymentGroups (AC9, BR3, BR4)", () => {
  it("groups late first, then by month across the year, then undated", () => {
    const g = paymentGroups(
      input(
        [item("i", { agreedCents: 600 })],
        [
          pay("jan", "i", { dueDate: "2027-01-05" }),
          pay("late", "i", { dueDate: "2026-12-19" }),
          pay("today", "i", { dueDate: TODAY }),
          pay("none", "i"),
          pay("dec", "i", { dueDate: "2026-12-31" }),
          pay("older", "i", { dueDate: "2026-11-30" }),
        ],
      ),
      TODAY,
    );
    expect(ids(g.late)).toEqual(["older", "late"]);
    expect(g.months.map((m) => [m.month, ids(m.rows)])).toEqual([
      ["2026-12", ["today", "dec"]],
      ["2027-01", ["jan"]],
    ]);
    expect(ids(g.undated)).toEqual(["none"]);
    expect(g.late[0]).toMatchObject({ daysUntil: -20, overdue: true });
    expect(g.undated[0]).toMatchObject({ daysUntil: null, overdue: false });
    expect(g.uncovered).toEqual([]);
    expect(g.over).toBe(0);
  });

  it("has one uncovered row per agreed item not covered, none without a price", () => {
    const g = paymentGroups(
      input(
        [item("i"), item("free", { agreedCents: null }), item("plan", { status: "planned" })],
        [pay("a", "i", { amountCents: 400 })],
      ),
      TODAY,
    );
    expect(g.uncovered).toMatchObject([{ itemId: "i", amountCents: 600 }]);
  });

  it("lists paid ones apart, most recent first", () => {
    const g = paymentGroups(
      input(
        [item("i")],
        [
          pay("old", "i", { paid: true, paidOn: "2026-10-01" }),
          pay("new", "i", { paid: true, paidOn: "2026-12-01", dueDate: "2026-11-01" }),
        ],
      ),
      TODAY,
    );
    expect(ids(g.paid)).toEqual(["new", "old"]);
    expect(g.paid[0]!.overdue).toBe(false);
  });

  it('counts the payments of a "Previsto" item, not those of a cancelled one', () => {
    const g = paymentGroups(
      input(
        [item("off", { status: "cancelled" }), item("plan", { status: "planned" })],
        [
          pay("a", "off", { paid: true }),
          pay("b", "plan", { dueDate: "2026-01-01" }),
          pay("d", "plan", { paid: true, paidOn: "2026-01-02" }),
          pay("c", "plan", { deleted: true }),
        ],
      ),
      TODAY,
    );
    expect(ids(g.notCounted)).toEqual(["a"]);
    expect(ids(g.late)).toEqual(["b"]);
    expect(ids(g.paid)).toEqual(["d"]);
    // no agreed price: the page total is what is written, nothing is uncovered or in excess
    expect(toPay(g)).toBe(g.totals.remaining);
    expect(g.uncovered).toEqual([]);
    expect(g.over).toBe(0);
  });

  it("leaves out deleted items and categories", () => {
    const g = paymentGroups(
      input(
        [item("gone", { deleted: true }), item("orphan", { categoryId: "nope" })],
        [pay("a", "gone"), pay("b", "orphan")],
      ),
      TODAY,
    );
    expect(toPay(g)).toBe(0);
    expect(g.notCounted).toEqual([]);
  });

  it("names the supplier when its name is known", () => {
    const g = paymentGroups(
      input(
        [item("i", { supplierId: "s1" }), item("j", { supplierId: "unread" })],
        [pay("a", "i"), pay("b", "j")],
        { supplierNames: { s1: "Fiori Prova" } },
      ),
      TODAY,
    );
    expect(g.undated.map((r) => r.supplierName)).toEqual(["Fiori Prova", null]);
  });

  it("says which overpaid item makes the rows exceed the total", () => {
    const g = paymentGroups(
      input(
        [item("paid-more"), item("open")],
        [pay("a", "paid-more", { amountCents: 1200, paid: true })],
      ),
      TODAY,
    );
    expect(g.totals.remaining).toBe(800);
    expect(toPay(g)).toBe(1000);
    expect(g.over).toBe(200);
    expect(g.overItems.map((i) => i.itemId)).toEqual(["paid-more"]);
  });

  it("counts planned payments beyond the price as over", () => {
    const g = paymentGroups(input([item("i")], [pay("a", "i", { amountCents: 1200 })]), TODAY);
    expect(g.over).toBe(200);
    expect(g.overItems.map((i) => i.itemId)).toEqual(["i"]);
  });

  it("says nothing when an overpaid item changes no figure", () => {
    const g = paymentGroups(
      input([item("i")], [pay("a", "i", { amountCents: 1200, paid: true })]),
      TODAY,
    );
    expect(g).toMatchObject({ over: 0, overItems: [] });
  });
});

/** Small seeded generator: the same cases on every run. */
function random(seed: number) {
  let state = seed;
  return (n: number) => {
    state = (state * 48271) % 2147483647;
    return state % n;
  };
}

function generated(seed: number, withinPrice: boolean): BudgetInput {
  const next = random(seed);
  const statuses: ItemStatus[] = ["agreed", "agreed", "agreed", "planned", "cancelled"];
  const items: BudgetItem[] = [];
  const payments: Payment[] = [];
  for (let i = 0; i < 1 + next(8); i++) {
    const agreedCents = next(6) === 0 ? null : next(5000);
    items.push(
      item(`i${i}`, {
        categoryId: next(2) ? "c1" : "c2",
        status: statuses[next(statuses.length)]!,
        agreedCents,
        deleted: next(10) === 0,
      }),
    );
    let room = agreedCents ?? 0;
    for (let j = 0; j < next(4); j++) {
      const amountCents = withinPrice ? next(room + 1) : next(4000);
      room -= amountCents;
      payments.push(
        pay(`p${i}-${j}`, `i${i}`, {
          amountCents,
          paid: next(2) === 0,
          dueDate: next(3) === 0 ? null : `202${6 + next(2)}-${next(2) ? "12" : "01"}-1${next(9)}`,
          deleted: next(10) === 0,
        }),
      );
    }
  }
  return input(items, payments);
}

describe("Pagamenti and Soldi agree on generated cases", () => {
  const seeds = Array.from({ length: 500 }, (_, i) => i + 1);

  it("adds the rows up to Soldi's remaining when no item is overpaid", () => {
    for (const seed of seeds) {
      const data = generated(seed, true);
      const g = paymentGroups(data, TODAY);
      expect(toPay(g), `seed ${seed}`).toBe(budgetTotals(data).remaining);
      expect(g.over, `seed ${seed}`).toBe(0);
    }
  });

  it("differs by exactly `over` when payments exceed a price", () => {
    let overpaid = 0;
    for (const seed of seeds) {
      const data = generated(seed, false);
      const g = paymentGroups(data, TODAY);
      expect(toPay(g) - g.over, `seed ${seed}`).toBe(budgetTotals(data).remaining);
      expect(g.overItems.length > 0, `seed ${seed}`).toBe(g.over > 0);
      for (const { itemId } of g.overItems) {
        const found = data.items.find((i) => i.id === itemId)!;
        expect(itemMoney(found, data.payments).excess, `seed ${seed}`).toBeGreaterThan(0);
      }
      if (g.over > 0) overpaid++;
    }
    expect(overpaid).toBeGreaterThan(50);
  });
});

describe("upcomingPayments with suppliers (AC10)", () => {
  it("adds the kind and the supplier's name, in the same order", () => {
    const rows = upcomingPayments(
      input(
        [item("i", { supplierId: "s1" }), item("j")],
        [
          pay("b", "j", { dueDate: "2027-01-01" }),
          pay("a", "i", { dueDate: "2026-12-01", kind: "deposit" }),
        ],
        { supplierNames: { s1: "Fiori Prova" } },
      ),
      TODAY,
    );
    expect(rows.map((r) => [r.paymentId, r.kind, r.supplierName])).toEqual([
      ["a", "deposit", "Fiori Prova"],
      ["b", "other", null],
    ]);
  });
});
