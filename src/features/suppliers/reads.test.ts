import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadSupplierLinks, loadSupplierNames, loadSuppliers, loadWeddingDay } from "./reads";

type Result = { data: unknown; error: { code: string; message: string } | null };
type Db = Parameters<typeof loadSupplierNames>[0];

const ok = (data: unknown): Result => ({ data, error: null });
const broken = (code: string): Result => ({
  data: null,
  error: { code, message: "Fiorista Prova 333" },
});

/** A client that answers each table (and the RPC) with a fixed result, whatever the filters. */
function fake(tables: Record<string, Result>, rpc: Result = ok(true)): Db {
  const chain = (result: Result): unknown =>
    new Proxy(
      {},
      {
        get: (_t, prop) =>
          prop === "then" ? (resolve: (r: Result) => void) => resolve(result) : () => chain(result),
      },
    );
  return { from: (table: string) => chain(tables[table]!), rpc: () => chain(rpc) } as unknown as Db;
}

const supplier = {
  id: "s1",
  version: 2,
  created_at: "2027-01-01T00:00:00Z",
  name: "Fiorista Prova",
  contact_name: null,
  phone: "333 0000000",
  email: null,
  site: null,
  notes: null,
};
const link = { id: "i1", supplier_id: "s1", location_option_id: null, other_cost_id: "c1" };
const wedding = ok({ id: "w1" });

let logged: string[];
beforeEach(() => {
  logged = [];
  vi.spyOn(console, "error").mockImplementation((...args) => void logged.push(args.join(" ")));
});
afterEach(() => vi.restoreAllMocks());

describe("supplier reads: ready", () => {
  it("names by id, the list in the page's shape, the links with the write permission", async () => {
    expect(await loadSupplierNames(fake({ suppliers: ok([supplier]) }))).toEqual({
      status: "ready",
      data: { s1: "Fiorista Prova" },
    });
    expect(await loadSuppliers(fake({ suppliers: ok([supplier]) }))).toMatchObject({
      status: "ready",
      data: [
        {
          id: "s1",
          version: 2,
          createdAt: "2027-01-01T00:00:00Z",
          phone: "333 0000000",
          contactName: null,
        },
      ],
    });
    const db = fake({ weddings: wedding, budget_items: ok([link]) }, ok(false));
    expect(await loadSupplierLinks(db)).toEqual({
      status: "ready",
      data: {
        canWrite: false,
        links: [{ itemId: "i1", supplierId: "s1", locationOptionId: null, otherCostId: "c1" }],
      },
    });
  });
});

describe("supplier reads: off and error (BR8)", () => {
  it.each(["PGRST205", "42P01", "42703", "PGRST204", "PGRST202"])(
    "%s: the old schema is off, silently",
    async (code) => {
      expect(await loadSupplierNames(fake({ suppliers: broken(code) }))).toEqual({ status: "off" });
      expect(await loadSuppliers(fake({ suppliers: broken(code) }))).toEqual({ status: "off" });
      expect(
        await loadSupplierLinks(fake({ weddings: wedding, budget_items: broken(code) })),
      ).toEqual({
        status: "off",
      });
      expect(logged).toEqual([]);
    },
  );

  it("any other failure is an error, and only its code is logged", async () => {
    expect(await loadSupplierNames(fake({ suppliers: broken("57014") }))).toEqual({
      status: "error",
    });
    expect(await loadSuppliers(fake({ suppliers: broken("42501") }))).toEqual({ status: "error" });
    expect(
      await loadSupplierLinks(fake({ weddings: broken("57014"), budget_items: ok([]) })),
    ).toEqual({
      status: "error",
    });
    expect(
      await loadSupplierLinks(fake({ weddings: wedding, budget_items: ok([]) }, broken("57014"))),
    ).toEqual({
      status: "error",
    });
    expect(logged).toHaveLength(4);
    expect(logged.join()).not.toMatch(/Fiorista|333/);
  });
});

describe("the wedding day", () => {
  const taken = ok({ chosen_option_id: "o1" });
  const day = (scenario: Result, decision: Result = taken) =>
    loadWeddingDay(fake({ decisions: decision, date_scenarios: scenario }));

  it("is the chosen single day; nothing for a period, no choice or a failed read", async () => {
    expect(await day(ok({ kind: "fixed", date_from: "2027-09-03" }))).toBe("2027-09-03");
    expect(await day(ok({ kind: "period", date_from: "2027-09-01" }))).toBeNull();
    expect(await day(ok(null), ok(null))).toBeNull();
    expect(await day(ok(null), broken("57014"))).toBeNull();
    expect(await day(broken("57014"))).toBeNull();
  });
});
