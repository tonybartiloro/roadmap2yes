import { describe, expect, it } from "vitest";
import type { BudgetItem, Payment } from "@/domain/budget";
import {
  deriveBalance,
  firstToShow,
  normaliseSite,
  orderSuppliers,
  supplierFigures,
  telHref,
  whatsappNumber,
} from ".";

const TODAY = "2026-12-20";

const item = (id: string, extra: Partial<BudgetItem> = {}): BudgetItem => ({
  id,
  categoryId: "c1",
  description: `Voce ${id}`,
  status: "agreed",
  plannedCents: 0,
  agreedCents: 1000,
  supplierId: "s",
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

describe("supplierFigures (AC6, AC8, BR1)", () => {
  it("sums the agreed items of the supplier only", () => {
    const figures = supplierFigures(
      "s",
      [
        item("a"),
        item("b", { categoryId: "c2", agreedCents: 3000 }),
        item("other", { supplierId: "x" }),
        item("off", { status: "cancelled" }),
        item("gone", { deleted: true }),
        item("plan", { status: "planned", agreedCents: null }),
      ],
      [
        pay("1", "a", { amountCents: 1200, paid: true }),
        pay("2", "b", { amountCents: 500, dueDate: "2027-01-01" }),
        pay("3", "b", { amountCents: 500, dueDate: "2026-12-01" }),
        pay("4", "b"),
        pay("5", "off", { dueDate: "2026-01-01" }),
        pay("6", "other"),
      ],
      TODAY,
    );
    expect(figures).toMatchObject({
      agreed: 4000,
      paid: 1200,
      left: 3000,
      late: 1,
      settled: false,
      uncovered: [{ itemId: "b", cents: 1900 }],
      excess: [{ itemId: "a", cents: 200 }],
      categoryId: "c2",
    });
    expect(figures.next?.id).toBe("3");
    expect(figures.unpriced.map((i) => i.id)).toEqual(["plan"]);
  });

  it("gives an undated next payment only when none has a date", () => {
    const next = (payments: Payment[]) =>
      supplierFigures("s", [item("a")], payments, TODAY).next?.id;
    expect(next([pay("u", "a"), pay("d", "a", { dueDate: "2027-05-01" })])).toBe("d");
    expect(next([pay("u", "a")])).toBe("u");
  });

  it("is settled once all is paid and nothing waits", () => {
    const paid = pay("1", "a", { amountCents: 1000, paid: true });
    expect(supplierFigures("s", [item("a")], [paid], TODAY).settled).toBe(true);
    expect(supplierFigures("s", [item("a")], [paid, pay("2", "a")], TODAY).settled).toBe(false);
    expect(supplierFigures("s", [], [], TODAY)).toMatchObject({
      settled: false,
      next: null,
      categoryId: null,
    });
  });

  it("takes the planned amounts when nothing is agreed", () => {
    const planned = (id: string, categoryId: string, plannedCents: number) =>
      item(id, { categoryId, plannedCents, status: "planned", agreedCents: null });
    const items = [planned("a", "c1", 100), planned("b", "c2", 200)];
    expect(supplierFigures("s", items, [], TODAY).categoryId).toBe("c2");
  });
});

describe("the list", () => {
  const row = (id: string, agreed: number, settled = false, late = 0) => ({
    id,
    figures: { agreed, settled, late },
  });

  it("orders by agreed, settled last", () => {
    const rows = [row("paid", 900, true), row("small", 100), row("big", 500), row("none", 0)];
    expect(orderSuppliers(rows).map((r) => r.id)).toEqual(["big", "small", "none", "paid"]);
  });

  it("shows the first late one, else the first", () => {
    expect(firstToShow([row("a", 2), row("b", 1, false, 1)])?.id).toBe("b");
    expect(firstToShow([row("a", 2), row("b", 1)])?.id).toBe("a");
    expect(firstToShow([])).toBeNull();
  });
});

describe("deriveBalance (AC4, BR2)", () => {
  it.each([
    [1900, null, 1900],
    [1900, 600, 1300],
    [1900, 1900, null],
    [1900, 2000, null],
    [null, null, null],
    [null, 600, null],
    [0, null, null],
  ])("price %s, deposit %s gives %s", (agreed, deposit, balance) => {
    expect(deriveBalance(agreed, deposit)).toBe(balance);
  });
});

describe("phones (BR6)", () => {
  it.each([
    ["+39 333 000 0000", "393330000000"],
    ["0044 (20) 7946-0000", "442079460000"],
    ["333.000.0000", "393330000000"],
    ["333/000000", "39333000000"],
    ["06 0000 0000", null],
    ["33300000", null],
    ["33300000000", null],
    ["+39 123", null],
    ["+1234567890123456", null],
  ])("WhatsApp number of %s", (phone, expected) => {
    expect(whatsappNumber(phone)).toBe(expected);
  });

  it("dials any number, but nothing that is not one", () => {
    expect(telHref("06 0000-0000")).toBe("tel:0600000000");
    expect(telHref("+39 (333) 000.0000")).toBe("tel:+393330000000");
    expect(telHref("-- / --")).toBeNull();
    expect(telHref("12+34")).toBeNull();
  });
});

describe("normaliseSite (BR6)", () => {
  it.each([
    ["esempio.it", "https://esempio.it"],
    [" www.esempio.it/menu ", "https://www.esempio.it/menu"],
    ["esempio.it:8080", "https://esempio.it:8080"],
    ["esempio.it:8080/a", "https://esempio.it:8080/a"],
    ["http://esempio.it", "http://esempio.it"],
    ["HTTPS://esempio.it?a=1", "HTTPS://esempio.it?a=1"],
  ])("accepts %s", (typed, site) => {
    expect(normaliseSite(typed)).toBe(site);
  });

  it.each([
    "",
    "javascript:alert(1)",
    "javascript:1",
    "data:text/html,x",
    "mailto:info@example.test",
    "ftp://esempio.it",
    "http:esempio.it",
    "https://nome@example.test",
    "nome:segreto@example.test",
    "info@example.test",
    "localhost",
    "esempio.",
    "due parole.it",
    "https://",
    `esempio.it/${"a".repeat(2000)}`,
  ])("refuses %s", (typed) => {
    expect(normaliseSite(typed)).toBeNull();
  });
});
