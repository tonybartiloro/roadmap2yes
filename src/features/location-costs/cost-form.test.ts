import { describe, expect, it } from "vitest";
import { MONEY_ERROR_MESSAGE } from "@/lib/money";
import {
  costsToFormState,
  EMPTY_COSTS,
  lenientCosts,
  newCostRow,
  parseCosts,
  rowForKind,
} from "./cost-form";
import { loadEstimateContext, LocationCostsLoadError } from "./reads";

const withOperator = (operator: string) => ({ ...EMPTY_COSTS, operator });

describe("operator price in the costs form (FEAT-2026-015, AC1)", () => {
  it("empty is null, 0 is 0 (0 is not empty)", () => {
    expect(parseCosts(withOperator(""))).toMatchObject({ ok: true, operatorPriceCents: null });
    expect(parseCosts(withOperator("   "))).toMatchObject({ ok: true, operatorPriceCents: null });
    expect(parseCosts(withOperator("0"))).toMatchObject({ ok: true, operatorPriceCents: 0 });
    expect(parseCosts(withOperator("35"))).toMatchObject({ ok: true, operatorPriceCents: 3500 });
    expect(parseCosts(withOperator("35,50"))).toMatchObject({
      ok: true,
      operatorPriceCents: 3550,
    });
  });

  it("an invalid or too large price is an error next to the field, like the other prices", () => {
    for (const bad of ["abc", "-5", "1.000.000.000,01"]) {
      const parsed = parseCosts(withOperator(bad));
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(parsed.errors.prices.operator).toBe(MONEY_ERROR_MESSAGE);
    }
  });

  it("accepts the maximum amount", () => {
    expect(parseCosts(withOperator("1000000000"))).toMatchObject({
      ok: true,
      operatorPriceCents: 100_000_000_000,
    });
  });

  it("a state without the field (an older form) is not filled in", () => {
    const { operator: _operator, ...old } = EMPTY_COSTS;
    void _operator;
    expect(parseCosts(old)).toMatchObject({ ok: true, operatorPriceCents: null });
    expect(lenientCosts(old).operatorPriceCents).toBeNull();
  });

  it("costsToFormState round-trips the price, including 0 and null", () => {
    const none = { adultCents: null, childCents: null, infantCents: null };
    for (const cents of [null, 0, 3500, 3550]) {
      const state = costsToFormState(none, [], none, cents);
      expect(parseCosts(state)).toMatchObject({ ok: true, operatorPriceCents: cents });
    }
    expect(costsToFormState(none, []).operator).toBe("");
    expect(costsToFormState(none, [], none, 0).operator).not.toBe("");
  });

  it("the lenient parse skips a half-typed price and keeps 0", () => {
    expect(lenientCosts(withOperator("")).operatorPriceCents).toBeNull();
    expect(lenientCosts(withOperator("abc")).operatorPriceCents).toBeNull();
    expect(lenientCosts(withOperator("0")).operatorPriceCents).toBe(0);
    expect(lenientCosts(withOperator("12,5")).operatorPriceCents).toBe(1250);
  });
});

describe("rowForKind and the 'also party' switch (R-17, AC1)", () => {
  it("every kind switches it off, so it never survives a change of type", () => {
    for (const kind of ["per_person", "one_off", "per_unit"] as const) {
      expect(rowForKind(kind)).toMatchObject({ kind, alsoParty: false });
    }
  });

  it("a new row starts with the switch off", () => {
    expect(newCostRow().alsoParty).toBe(false);
  });
});

// QA-3: the probe `location_cost_items_level` hides the switch only when the function is absent.
type Result = { data: unknown; error: { code: string; message: string } | null };
function fakeDb(level: Result) {
  const query = (result: Result) => {
    const chain: Record<string, unknown> = {};
    for (const name of ["select", "eq", "limit"]) chain[name] = () => chain;
    chain["maybeSingle"] = () => Promise.resolve(result);
    return chain;
  };
  const ok: Result = { data: null, error: null };
  return {
    from: () => query(ok),
    rpc: (name: string) =>
      Promise.resolve(name === "location_cost_items_level" ? level : { data: null, error: null }),
  } as unknown as Parameters<typeof loadEstimateContext>[0];
}

describe("loadEstimateContext: the party-costs probe (R-17, AC11, QA-3)", () => {
  const WEDDING = "6f0c0000-0000-4000-8000-0000000000aa";

  it("the function answers: partyCostsReady", async () => {
    const context = await loadEstimateContext(fakeDb({ data: 3, error: null }), WEDDING);
    expect(context.partyCostsReady).toBe(true);
  });

  it.each(["PGRST202", "42883"])(
    "function absent (%s): no, and nothing else changes",
    async (code) => {
      const context = await loadEstimateContext(
        fakeDb({ data: null, error: { code, message: "missing" } }),
        WEDDING,
      );
      expect(context.partyCostsReady).toBe(false);
      expect(context.writesReady).toBe(true);
    },
  );

  it("any other error is a loading error, never a silent 'no'", async () => {
    await expect(
      loadEstimateContext(
        fakeDb({ data: null, error: { code: "57014", message: "timeout" } }),
        WEDDING,
      ),
    ).rejects.toBeInstanceOf(LocationCostsLoadError);
    await expect(
      loadEstimateContext(
        fakeDb({ data: null, error: { code: "42501", message: "denied" } }),
        WEDDING,
      ),
    ).rejects.toBeInstanceOf(LocationCostsLoadError);
  });
});
