import { describe, expect, it } from "vitest";
import { MONEY_ERROR_MESSAGE } from "@/lib/money";
import { costsToFormState, EMPTY_COSTS, lenientCosts, parseCosts } from "./cost-form";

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
