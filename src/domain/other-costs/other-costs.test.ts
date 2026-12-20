import { describe, expect, it } from "vitest";
import { estimate, type Estimate } from "../location-costs/estimate";
import type { Headcount, People } from "../location-costs/types";
import {
  COST_BRING_BLOCK_TEXT,
  canBringCost,
  costChangedText,
  costLinkNote,
  costLinkState,
  costUpdatedText,
  costLine,
  costRowText,
  grandBreakdownText,
  grandReasonText,
  grandTotal,
  grandTotalText,
  grandWithExtrasText,
  fixedPartText,
  otherCostsTotal,
  perCandidate,
  type Candidate,
  type OtherCost,
  type OperatorRecord,
  type OperatorSupplier,
  canAddOperator,
  countedBySupplier,
  countedOperators,
  limitCount,
  limitText,
  operatorStatus,
  operatorsByCost,
  operatorsCountText,
  operatorsRowText,
  operatorsSummaryText,
  rolesShownText,
  validateRole,
} from "./index";

const people = (adults: number, children = 0, infants = 0): People => ({
  adults,
  children,
  infants,
});
const NOBODY = people(0);
const hc = (main: People, party: People = NOBODY): Headcount => ({ main, party });
let seq = 0;
const cost = (over: Partial<OtherCost> = {}): OtherCost => ({
  id: `c${++seq}`,
  name: "Fiori",
  categoryId: "cat1",
  kind: "one_off",
  amountCents: 250_000,
  childAmountCents: null,
  quantity: null,
  included: true,
  ...over,
});
const perPerson = (amount: number, child: number | null = null, over: Partial<OtherCost> = {}) =>
  cost({ kind: "per_person", amountCents: amount, childAmountCents: child, ...over });
const perUnit = (quantity: number, amount: number, over: Partial<OtherCost> = {}) =>
  cost({ kind: "per_unit", quantity, amountCents: amount, ...over });
const NBSP = String.fromCharCode(0xa0);
const plain = (s: string) => s.split(NBSP).join(" ");

const NO_PRICES = { adultCents: null, childCents: null, infantCents: null };
const est = (adultCents: number | null, head: Headcount | null = hc(people(10))): Estimate =>
  estimate({ ...NO_PRICES, adultCents }, NO_PRICES, [], head);
const chosen = (e: Estimate) => ({ kind: "chosen", name: "Villa", estimate: e }) as const;
const total = (costs: OtherCost[], head: Headcount | null = hc(people(10))) =>
  otherCostsTotal(costs, ["cat1", "cat2"], head);

describe("costLine (AC4, AC5)", () => {
  it("per person: adults, children (empty = adults, 0 is a price), no infants", () => {
    const r = costLine(perPerson(600, 400), hc(people(80, 10, 5)));
    expect(r.state).toBe("complete");
    expect(r.line?.cents).toBe(80n * 600n + 10n * 400n);
    expect(costLine(perPerson(600), hc(people(80, 10))).line?.cents).toBe(90n * 600n);
    expect(costLine(perPerson(600, 0), hc(people(80, 10))).line?.cents).toBe(80n * 600n);
  });

  it("party-only people are not counted but the row says how many come to everything", () => {
    const r = costLine(perPerson(100), hc(people(10, 2, 1), people(30)));
    expect(r.line?.cents).toBe(1200n);
    expect(r.line?.fullCount).toBe(13);
    // R-17 (D1): estimated costs never have the "also party" switch, so no party part either.
    expect(r.line?.partyCount).toBeUndefined();
    expect(r.line?.parts.map((p) => p.who)).toEqual(["adults", "children"]);
  });

  it("one-off and per-unit are complete even without the number", () => {
    expect(costLine(cost(), null)).toMatchObject({ state: "complete" });
    expect(costLine(cost(), null).line?.cents).toBe(250_000n);
    expect(costLine(perUnit(12, 4000), null).line?.cents).toBe(48_000n);
  });

  it("per person without the number is unavailable, with nobody is no_people (0 cents)", () => {
    expect(costLine(perPerson(100), null)).toEqual({ state: "unavailable", line: null });
    const r = costLine(perPerson(100), hc(people(0, 0, 4)));
    expect(r.state).toBe("no_people");
    expect(r.line?.cents).toBe(0n);
  });

  it("text of the calculation row", () => {
    const row = (c: OtherCost, head: Headcount | null = hc(people(80, 10))) => {
      const [g] = otherCostsTotal([c], ["cat1"], head).groups;
      return plain(costRowText(g!.rows[0]!));
    };
    expect(row(cost({ name: "Fotografo" }))).toBe("Fotografo · una volta sola · € 2.500");
    expect(row(perPerson(600, 400, { name: "Bomboniere" }))).toBe(
      "Bomboniere · 80 adulti × € 6 + 10 bambini × € 4 = € 520",
    );
    expect(row(perUnit(12, 4000, { name: "Fiori ai tavoli" }))).toBe(
      "Fiori ai tavoli · 12 × € 40 = € 480",
    );
    expect(row(cost({ name: "Fuochi", included: false }))).toBe(
      "Fuochi · solo se lo vuoi · € 2.500",
    );
    expect(row(perPerson(600, null, { name: "Torta" }), null)).toBe(
      "Torta · a persona · Numero non disponibile",
    );
  });
});

describe("otherCostsTotal (AC4, BR2, BR5)", () => {
  it("counts only included costs; optional ones apart", () => {
    const t = total([cost(), cost({ amountCents: 100, included: false }), perUnit(2, 50)]);
    expect(t.counted).toBe(250_100n);
    expect(t.optional).toBe(100n);
    expect(t.fixedCounted).toBe(250_100n);
    expect(t.hasOptional).toBe(true);
    expect(total([cost()]).hasOptional).toBe(false);
  });

  it("groups in Budget order, insertion order inside, with subtotals", () => {
    const a = cost({ categoryId: "cat2", amountCents: 5 });
    const b = cost({ categoryId: "cat1", amountCents: 7 });
    const c = cost({ categoryId: "cat2", amountCents: 11, included: false });
    const t = total([a, b, c]);
    expect(t.groups.map((g) => g.categoryId)).toEqual(["cat1", "cat2"]);
    expect(t.groups[1]!.rows.map((r) => r.cost.id)).toEqual([a.id, c.id]);
    expect(t.groups.map((g) => g.subtotal)).toEqual([7n, 5n]);
  });

  it("'Senza categoria' goes last and still counts", () => {
    const t = total([cost({ categoryId: "gone", amountCents: 9 }), cost({ amountCents: 1 })]);
    expect(t.groups.map((g) => g.categoryId)).toEqual(["cat1", null]);
    expect(t.groups[1]!.subtotal).toBe(9n);
    expect(t.counted).toBe(10n);
  });

  it("no number: per-person unavailable, one-off and per-unit complete", () => {
    const t = total([cost({ amountCents: 100 }), perUnit(3, 10), perPerson(500)], null);
    expect(t.perPersonUnavailable).toBe(true);
    expect(t.counted).toBe(130n);
    expect(t.fixedCounted).toBe(130n);
    expect(t.groups[0]!.unavailable).toBe(true);
    const optionalOnly = total([perPerson(500, null, { included: false })], null);
    expect(optionalOnly.perPersonUnavailable).toBe(false);
    expect(optionalOnly.optionalUnavailable).toBe(true);
  });

  it("0 people: a counted per-person cost is flagged (its 0 is not a figure)", () => {
    const t = total([perPerson(500), cost({ amountCents: 10 })], hc(NOBODY));
    expect(t.counted).toBe(10n);
    expect(t.perPersonUnavailable).toBe(false);
    expect(t.perPersonNoPeople).toBe(true);
    expect(total([perPerson(500, null, { included: false })], hc(NOBODY)).perPersonNoPeople).toBe(
      false,
    );
    expect(total([], hc(NOBODY)).hasCounted).toBe(false);
  });

  it("is exact beyond 2^53 (100 costs at 1e11, quantity 9999 x 1e11)", () => {
    const max = 100_000_000_000;
    const hundred = Array.from({ length: 100 }, () => cost({ amountCents: max }));
    expect(total(hundred).counted).toBe(100n * 100_000_000_000n);
    const big = total(Array.from({ length: 100 }, () => perUnit(9999, max)));
    expect(big.counted).toBe(100n * 9999n * 100_000_000_000n);
    expect(big.counted > BigInt(Number.MAX_SAFE_INTEGER)).toBe(true);
    const pp = total([perPerson(max, max)], hc(people(9999, 9999)));
    expect(pp.counted).toBe(2n * 9999n * 100_000_000_000n);
  });
});

describe("grandTotal (AC7, AC9, AC10, D8)", () => {
  const others = total([cost({ amountCents: 100 }), cost({ amountCents: 40, included: false })]);

  it("chosen location: estimate without its optional extras + counted costs", () => {
    const e = estimate(
      { ...NO_PRICES, adultCents: 1000 },
      NO_PRICES,
      [
        {
          id: "x",
          name: "Fuochi",
          kind: "one_off",
          amountCents: 500,
          childAmountCents: null,
          included: false,
        },
      ],
      hc(people(10)),
    );
    const g = grandTotal(chosen(e), others);
    expect(g).toMatchObject({ state: "complete", total: 10_100n, locationCents: 10_000n });
    expect(g.othersCents).toBe(100n);
    expect(g.withExtras).toBe(10_100n + 500n + 40n);
    expect(grandWithExtrasText(g)).toContain("Con gli extra a scelta:");
    expect(plain(grandBreakdownText(g, "Villa")!)).toBe("Location Villa € 100 · Altri costi € 1");
  });

  it("no optionals anywhere: no withExtras", () => {
    const g = grandTotal(chosen(est(1000)), total([cost({ amountCents: 100 })]));
    expect(g.withExtras).toBeNull();
    expect(grandWithExtrasText(g)).toBeNull();
  });

  it("incomplete and empty location: no figure, known parts apart", () => {
    const incomplete = estimate(NO_PRICES, NO_PRICES, [], hc(people(10)));
    const g = grandTotal(chosen(incomplete), others);
    expect(g).toMatchObject({ state: "incomplete", total: null, othersCents: null });
    expect(g.knownParts).toEqual({ locationCents: null, othersCents: 100n, fixedCents: 100n });
    expect(plain(fixedPartText(g))).toBe("Una volta sola e a quantità € 1");
    expect(grandReasonText(g, incomplete)).toBe(
      "Incompleta: manca il prezzo a persona della location",
    );
    const empty = estimate(NO_PRICES, NO_PRICES, [], hc(people(10)));
    expect(grandTotal(chosen(empty), others).state).toBe("incomplete");
  });

  it("the reason names the operator price, alone or combined (AC7)", () => {
    const ops = { count: 5, priceCents: null };
    const reason = (adultCents: number | null) => {
      // A child price keeps the estimate from being "empty" when the adult price is missing.
      const prices = { ...NO_PRICES, adultCents, childCents: 500 };
      const e = estimate(prices, NO_PRICES, [], hc(people(10)), ops);
      return grandReasonText(grandTotal(chosen(e), others), e);
    };
    expect(reason(1000)).toBe("Incompleta: manca il prezzo operatori");
    expect(reason(null)).toBe("Incompleta: mancano il prezzo a persona e il prezzo operatori");
  });

  it("no number: per-person costs or location without the headcount", () => {
    const pp = total([perPerson(100), cost({ amountCents: 7 })], null);
    const g = grandTotal(chosen(est(1000, hc(people(1)))), pp);
    expect(g).toMatchObject({ state: "no_number", total: null });
    expect(g.knownParts.fixedCents).toBe(7n);
    expect(grandReasonText(g, null)).toBe("Numero non disponibile");
    const locUnavailable = grandTotal(chosen(est(1000, null)), others);
    expect(locUnavailable.state).toBe("no_number");
  });

  it("denied: no figure, 'Location non disponibile'", () => {
    const g = grandTotal({ kind: "denied" }, others);
    expect(g).toMatchObject({ state: "no_location_access", total: null });
    expect(grandReasonText(g, null)).toBe("Location non disponibile");
    expect(g.knownParts.othersCents).toBe(100n);
  });

  it("counted per-person cost with nobody: no figure, reason and known parts (REV-3)", () => {
    const nobody = total([perPerson(500), cost({ amountCents: 10 })], hc(NOBODY));
    for (const loc of [{ kind: "none" }, chosen(est(1000, hc(NOBODY)))] as const) {
      const g = grandTotal(loc, nobody);
      expect(g.total).toBeNull();
      expect(g.state).not.toBe("complete");
      expect(g.knownParts.fixedCents).toBe(10n);
    }
    const g = grandTotal({ kind: "none" }, nobody);
    expect(g.state).toBe("no_people");
    expect(grandReasonText(g, null)).toContain("Nessuna persona");
  });

  it("first use (no costs, no location): to_enter, never a 0 figure (REV-1)", () => {
    const g = grandTotal({ kind: "none" }, total([]));
    expect(g).toMatchObject({ state: "to_enter", total: null });
    const optionalOnly = grandTotal({ kind: "none" }, total([cost({ included: false })]));
    expect(optionalOnly).toMatchObject({ state: "to_enter", total: null });
    expect(grandTotalText(g)).toBeNull();
  });

  it("no location: costs alone, labelled as such (REV-5)", () => {
    const g = grandTotal({ kind: "none" }, others);
    expect(g).toMatchObject({ state: "no_location", total: 100n, withExtras: 140n });
    expect(plain(grandTotalText(g)!)).toBe("Altri costi € 1 (senza la location)");
    expect(plain(grandTotalText(grandTotal(chosen(est(1000)), others))!)).toBe(
      "Totale stimato € 101",
    );
    const pp = total([perPerson(1)], null);
    expect(grandTotal({ kind: "none" }, pp)).toMatchObject({ state: "no_number", total: null });
  });

  it("0 people with a location that has only per-person prices: no figure", () => {
    const g = grandTotal(chosen(est(1000, hc(NOBODY))), others);
    expect(g.state).toBe("incomplete");
    expect(g.total).toBeNull();
  });

  it("maximums together stay exact", () => {
    const max = 100_000_000_000;
    const bigEst = estimate({ ...NO_PRICES, adultCents: max }, NO_PRICES, [], hc(people(9999)));
    const costs = total([perUnit(9999, max)], hc(people(9999)));
    const g = grandTotal(chosen(bigEst), costs);
    expect(g.total).toBe(9999n * 100_000_000_000n * 2n);
  });
});

describe("perCandidate (AC8, BR6)", () => {
  const others = total([cost({ amountCents: 100 }), cost({ amountCents: 20, included: false })]);
  const cand = (id: string, e: Estimate, over: Partial<Candidate> = {}): Candidate => ({
    id,
    name: id,
    estimate: e,
    discarded: false,
    deleted: false,
    ...over,
  });
  const none = estimate(NO_PRICES, NO_PRICES, [], hc(people(10)));
  const incomplete = estimate({ ...NO_PRICES, childCents: 5 }, NO_PRICES, [], hc(people(10)));

  it("complete cheapest first, then incomplete, then costs only; ties keep order", () => {
    const rows = perCandidate(
      [
        cand("empty", none),
        cand("inc", incomplete),
        cand("dear", est(2000)),
        cand("cheap", est(1000)),
        cand("tie", est(1000)),
      ],
      others,
    );
    expect(rows.map((r) => r.id)).toEqual(["cheap", "tie", "dear", "inc", "empty"]);
    expect(rows.map((r) => r.group)).toEqual([
      "complete",
      "complete",
      "complete",
      "incomplete",
      "costs_only",
    ]);
    expect(rows[0]).toMatchObject({ total: 10_100n, locationCents: 10_000n, othersCents: 100n });
    expect(rows[0]!.withExtras).toBe(10_120n);
    expect(rows[3]).toMatchObject({ total: null });
    expect(rows[4]).toMatchObject({ total: 100n, locationCents: null, withExtras: 120n });
  });

  it("discarded and deleted candidates are left out; none at all gives an empty list", () => {
    const rows = perCandidate(
      [cand("a", est(1), { discarded: true }), cand("b", est(1), { deleted: true })],
      others,
    );
    expect(rows).toEqual([]);
    expect(perCandidate([], others)).toEqual([]);
  });

  it("no number: every candidate without a figure", () => {
    const pp = total([perPerson(1)], null);
    const rows = perCandidate([cand("a", est(1, null))], pp);
    expect(rows[0]).toMatchObject({ group: "no_number", total: null });
  });

  it("is exact with maximum values", () => {
    const max = 100_000_000_000;
    const costs = total([perUnit(9999, max)], hc(people(1)));
    const e = estimate({ ...NO_PRICES, adultCents: max }, NO_PRICES, [], hc(people(9999)));
    const [row] = perCandidate([cand("a", e)], costs);
    expect(row!.total).toBe(9999n * 100_000_000_000n * 2n);
  });
});

describe("budget link (AC11, AC12, BR2, BR4)", () => {
  const item = (plannedCents: number, status: "planned" | "agreed" | "cancelled" = "planned") => ({
    status,
    plannedCents,
  });
  const live = { included: true, deletedAt: null };
  const MAX = 100_000_000_000;
  const res = (c: OtherCost, head: Headcount | null = hc(people(10))) => costLine(c, head);

  it("costLinkState: none, linked, stale", () => {
    expect(costLinkState(null, live, 5n)).toBe("none");
    expect(costLinkState(item(1000), live, 1000n)).toBe("linked");
    expect(costLinkState(item(1000), live)).toBe("linked");
    expect(costLinkState(item(1000), live, null)).toBe("linked");
    expect(costLinkState(item(1000), live, 999n)).toBe("stale");
  });

  it("costLinkState: agreed and cancelled never warn", () => {
    expect(costLinkState(item(1000, "agreed"), live, 1n)).toBe("linked");
    expect(costLinkState(item(1000, "cancelled"), live, 1n)).toBe("linked");
  });

  it("costLinkState: deleted and not counted win over a changed amount", () => {
    expect(costLinkState(item(1), { included: true, deletedAt: "2026-12-10T10:00:00Z" }, 9n)).toBe(
      "deleted",
    );
    expect(costLinkState(item(1), { included: false, deletedAt: null }, 9n)).toBe("not_counted");
    expect(costLinkState(item(1), { included: false, deletedAt: "2026-12-10T10:00:00Z" })).toBe(
      "deleted",
    );
  });

  it("costLinkState: no warning above the cap", () => {
    expect(costLinkState(item(5), live, BigInt(MAX))).toBe("stale");
    expect(costLinkState(item(5), live, BigInt(MAX) + 1n)).toBe("linked");
  });

  it("canBringCost: counted, computable, within the cap", () => {
    expect(canBringCost(live, res(cost()), true)).toEqual({ ok: true });
    expect(canBringCost(live, res(perPerson(100)), true)).toEqual({ ok: true });
    expect(canBringCost(live, res(cost({ amountCents: 0 })), true)).toEqual({ ok: true });
    expect(canBringCost(live, res(perPerson(0)), true)).toEqual({ ok: true });
  });

  it("canBringCost: blocked with a reason", () => {
    const opt = cost({ included: false });
    expect(canBringCost(opt, res(opt), true)).toEqual({ ok: false, reason: "not_counted" });
    expect(canBringCost(live, res(perPerson(100), null), true)).toEqual({
      ok: false,
      reason: "unavailable",
    });
    const nobody = res(perPerson(100), hc(NOBODY));
    expect(canBringCost(live, nobody, true)).toEqual({ ok: false, reason: "no_people" });
    expect(
      canBringCost(opt, res(perPerson(100, null, { included: false }), hc(NOBODY)), true),
    ).toEqual({
      ok: false,
      reason: "not_counted",
    });
    expect(COST_BRING_BLOCK_TEXT.no_people).toBe("Persone da indicare");
    expect(costLinkState(item(1000), live, null)).toBe("linked");
    expect(canBringCost(live, res(cost()), false)).toEqual({ ok: false, reason: "no_schema" });
    expect(canBringCost(opt, res(opt), false)).toEqual({ ok: false, reason: "no_schema" });
  });

  it("canBringCost: 1e11 allowed, 1e11 + 1 blocked", () => {
    expect(canBringCost(live, res(cost({ amountCents: MAX })), true)).toEqual({ ok: true });
    const over = perPerson(MAX, null);
    expect(canBringCost(live, res(over, hc(people(2))), true)).toEqual({
      ok: false,
      reason: "too_large",
    });
    expect(canBringCost(live, res(perUnit(2, MAX)), true)).toEqual({
      ok: false,
      reason: "too_large",
    });
    expect(canBringCost(live, res(perUnit(1, MAX)), true)).toEqual({ ok: true });
  });

  it("texts: block reasons and the changed hint", () => {
    expect(COST_BRING_BLOCK_TEXT.no_schema).toBe("Per ora non si può portare nel Budget.");
    expect(COST_BRING_BLOCK_TEXT.not_counted).toBe("Prima contalo nel totale");
    expect(COST_BRING_BLOCK_TEXT.unavailable).toBe("Numero non disponibile");
    expect(COST_BRING_BLOCK_TEXT.too_large).toBe(
      "Il costo supera il limite del Budget (€ 1 miliardo).",
    );
    expect(plain(costChangedText(52_000n, 48_000))).toBe(
      "La stima è cambiata: € 520 (nel Budget € 480)",
    );
    expect(plain(costUpdatedText(52_050n))).toBe("Previsto aggiornato a € 520,50");
    expect(costLinkNote("deleted")).toBe("Il costo collegato è stato eliminato");
    expect(costLinkNote("not_counted")).toBe("Il costo collegato non è più contato");
    expect(costLinkNote("stale")).toBeNull();
    expect(costLinkNote("linked")).toBeNull();
  });
});

describe("operators (AC2-AC5, D7, D8, D11, D15)", () => {
  const sup = (id: string, included: boolean, deleted: boolean, name = id): OperatorSupplier => ({
    id,
    name,
    included,
    deleted,
  });
  const op = (id: string, otherCostId: string, deleted = false, role = id): OperatorRecord => ({
    id,
    otherCostId,
    role,
    deleted,
  });

  it("table: supplier alive/deleted x counted/optional x operator alive/deleted", () => {
    const cases: [boolean, boolean, boolean, string, number, number][] = [
      // included, supplierDeleted, operatorDeleted, status, counted, limit
      [true, false, false, "counted", 1, 1],
      [true, false, true, "counted", 0, 0],
      [false, false, false, "not_counted", 0, 1],
      [false, false, true, "not_counted", 0, 0],
      [true, true, false, "hidden", 0, 0],
      [true, true, true, "hidden", 0, 0],
      [false, true, false, "hidden", 0, 0],
      [false, true, true, "hidden", 0, 0],
    ];
    for (const [included, sDel, oDel, status, counted, limit] of cases) {
      const s = [sup("c", included, sDel)];
      const o = [op("o", "c", oDel)];
      expect(operatorStatus(sup("c", included, sDel))).toBe(status);
      expect(countedOperators(s, o)).toBe(counted);
      expect(limitCount(s, o)).toBe(limit);
    }
  });

  it("ignores operators of unknown suppliers and groups the live ones", () => {
    const s = [sup("a", true, false), sup("b", false, false)];
    const o = [op("1", "a"), op("2", "b"), op("3", "zzz"), op("4", "a", true), op("5", "a")];
    expect(countedOperators(s, o)).toBe(2);
    expect(limitCount(s, o)).toBe(3);
    const grouped = operatorsByCost(s, o);
    expect(grouped.get("a")?.map((x) => x.id)).toEqual(["1", "5"]);
    expect(grouped.get("b")?.map((x) => x.id)).toEqual(["2"]);
    expect(grouped.has("zzz")).toBe(false);
  });

  it("limit: 98 allows, 99 blocks, pending roles count, over 99 only blocks adding", () => {
    expect(canAddOperator(98)).toBe(true);
    expect(canAddOperator(99)).toBe(false);
    expect(canAddOperator(101)).toBe(false);
    expect(canAddOperator(95, 3)).toBe(true);
    expect(canAddOperator(96, 3)).toBe(false);
    // a restored supplier can lift live operators over 99: the count is just 101, nothing throws
    const s = [sup("a", true, false), sup("b", false, false)];
    const o = [
      ...Array.from({ length: 60 }, (_, i) => op(`a${i}`, "a")),
      ...Array.from({ length: 41 }, (_, i) => op(`b${i}`, "b")),
    ];
    expect(limitCount(s, o)).toBe(101);
    expect(countedOperators(s, o)).toBe(60);
    expect(canAddOperator(limitCount(s, o))).toBe(false);
    // deleted operators and deleted suppliers free places
    expect(limitCount([sup("a", true, true), sup("b", false, false)], o)).toBe(41);
  });

  it("validates the role: trimmed, 1-60", () => {
    expect(validateRole("  DJ  ")).toEqual({ ok: true, role: "DJ" });
    expect(validateRole("   ")).toEqual({ ok: false, reason: "empty" });
    expect(validateRole("a".repeat(60))).toEqual({ ok: true, role: "a".repeat(60) });
    expect(validateRole(` ${"a".repeat(61)} `)).toEqual({ ok: false, reason: "too_long" });
  });

  it("row text: singular, plural, first 3 roles, 'e altri N', not counted", () => {
    expect(operatorsRowText([], true)).toBeNull();
    expect(operatorsRowText(["DJ"], true)).toBe("Porta 1 operatore: DJ");
    expect(operatorsRowText(["Fotografo", "Aiuto fotografo"], true)).toBe(
      "Porta 2 operatori: Fotografo, Aiuto fotografo",
    );
    expect(operatorsRowText(["A", "B", "C"], true)).toBe("Porta 3 operatori: A, B, C");
    expect(operatorsRowText(["A", "B", "C", "D", "E", "F", "G"], true)).toBe(
      "Porta 7 operatori: A, B, C e altri 4",
    );
    expect(operatorsRowText(["DJ"], false)).toBe("Porta 1 operatore: DJ · non contati");
    expect(operatorsRowText(["A", "B"], false)).toBe("Porta 2 operatori: A, B · non contati");
  });

  it("texts: count, limit message", () => {
    expect(operatorsCountText(1)).toBe("1 operatore");
    expect(operatorsCountText(5)).toBe("5 operatori");
    expect(limitText(99)).toBe("Hai già 99 operatori: il massimo è 99.");
    expect(limitText(101)).toBe("Hai già 101 operatori: il massimo è 99.");
  });

  it("Scelte summary: counted only, grouped by supplier", () => {
    const s = [
      sup("a", true, false, "Fotografo"),
      sup("b", true, false, "DJ"),
      sup("c", false, false, "Video"),
      sup("d", true, true, "Fiori"),
      sup("e", true, false, "Vuoto"),
    ];
    const o = [
      op("1", "a", false, "Fotografo"),
      op("2", "a", false, "Aiuto fotografo"),
      op("3", "b", false, "DJ"),
      op("4", "c", false, "Videomaker"),
      op("5", "d", false, "Fioraio"),
      op("6", "e", true, "Gone"),
    ];
    const groups = countedBySupplier(s, o);
    expect(groups.map((g) => g.supplierId)).toEqual(["a", "b"]);
    expect(operatorsSummaryText(groups)).toBe("Fotografo: Fotografo, Aiuto fotografo · DJ: DJ");
    expect(operatorsSummaryText([])).toBeNull();
    expect(rolesShownText(["A", "B", "C"])).toBe("A, B, C");
    expect(rolesShownText(["A", "B", "C", "D"])).toBe("A, B, C e altri 1");
    expect(countedOperators(s, o)).toBe(3);
  });
});
