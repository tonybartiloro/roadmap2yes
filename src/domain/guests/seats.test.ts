import { describe, expect, it } from "vitest";
import {
  SPOUSES_MIN_SEATS,
  autoSeat,
  capacityLoss,
  seatChoices,
  seatCount,
  seatList,
  withoutSeat,
} from ".";

const p = (id: string, seat: number | null) => ({ id, seat });

describe("seatCount (AC20, BR16)", () => {
  it("uses the capacity when there is one, even with fewer or more people", () => {
    expect(seatCount({ capacity: 8 }, [])).toBe(8);
    expect(seatCount({ capacity: 2 }, [p("a", 1), p("b", 2), p("c", 3)])).toBe(2);
  });
  it("without capacity: the highest of the seat in use and the people seated", () => {
    expect(seatCount({ capacity: null }, [])).toBe(0);
    expect(seatCount({ capacity: null }, [p("a", 1), p("b", 5)])).toBe(5); // holes stay free
    expect(seatCount({ capacity: null }, [p("a", null), p("b", null), p("c", 1)])).toBe(3);
  });
  it("wedding-party table: at least 2, with no spouses seated (2 free seats)", () => {
    expect(SPOUSES_MIN_SEATS).toBe(2);
    expect(seatCount({ capacity: null, spouses: true }, [])).toBe(2);
    expect(seatCount({ capacity: null, spouses: true }, [p("a", 3)])).toBe(3);
    expect(seatCount({ capacity: null, spouses: true }, [p("a", 1), p("b", 2), p("c", 3)])).toBe(3);
  });
});

describe("seatList / withoutSeat (AC20)", () => {
  const people = [p("a", 1), p("b", 4), p("c", 9), p("d", null)];
  it("lists one slot per seat, holes free", () => {
    const list = seatList(people, 5);
    expect(list.map((s) => s.person?.id ?? null)).toEqual(["a", null, null, "b", null]);
    expect(list.map((s) => s.seat)).toEqual([1, 2, 3, 4, 5]);
  });
  it("those above the seats or with none are 'Senza posto'", () => {
    expect(withoutSeat(people, 5).map((x) => x.id)).toEqual(["c", "d"]);
    expect(withoutSeat(people, 9).map((x) => x.id)).toEqual(["d"]);
  });
  it("a table with 0 seats lists nothing", () => {
    expect(seatList([], 0)).toEqual([]);
  });
});

describe("capacityLoss (AC25)", () => {
  const people = [p("a", 1), p("b", 6), p("c", 4), p("d", 5), p("e", null)];
  it("names who is above the new capacity, in seat order; the boundary seat is kept", () => {
    expect(capacityLoss(people, 4).map((x) => x.id)).toEqual(["d", "b"]);
    expect(capacityLoss(people, 5).map((x) => x.id)).toEqual(["b"]);
    expect(capacityLoss(people, 6)).toEqual([]);
  });
  it("raising the capacity loses nobody; people already without a seat are not listed", () => {
    expect(capacityLoss(people, 50)).toEqual([]);
    expect(capacityLoss([p("x", null)], 1)).toEqual([]);
  });
});

describe("seatChoices (AC23)", () => {
  it("marks free seats, swaps and the person's own seat", () => {
    const people = [p("me", 2), p("anna", 3)];
    expect(seatChoices(people, 4, "me")).toEqual([
      { seat: 1, occupantId: null, own: false },
      { seat: 2, occupantId: null, own: true },
      { seat: 3, occupantId: "anna", own: false },
      { seat: 4, occupantId: null, own: false },
    ]);
  });
});

describe("autoSeat (AC21, BR16)", () => {
  it("takes the lowest free seat, filling holes first", () => {
    expect(autoSeat([], { capacity: 4 })).toBe(1);
    expect(autoSeat([1, 2, 4], { capacity: 4 })).toBe(3);
  });
  it("a full table gives no seat ('Senza posto'); without capacity there always is one", () => {
    expect(autoSeat([1, 2], { capacity: 2 })).toBeNull();
    expect(autoSeat([1, 2, 3], { capacity: null })).toBe(4);
  });
  it("stops at seat 999 like the database (no capacity: 'Senza posto' after it)", () => {
    const all = Array.from({ length: 999 }, (_, i) => i + 1);
    expect(autoSeat(all, { capacity: null })).toBeNull();
    expect(autoSeat(all.slice(0, 998), { capacity: null })).toBe(999);
  });
  it("wedding-party table: anyone but a spouse starts from 3", () => {
    const t = { capacity: null, spouses: true };
    expect(autoSeat([], t)).toBe(3);
    expect(autoSeat([3, 4], t)).toBe(5);
    expect(autoSeat([1], t)).toBe(3);
  });
  it("a spouse takes 1 (A) or 2 (B) if free, otherwise the first free", () => {
    const t = { capacity: null, spouses: true };
    expect(autoSeat([], t, "A")).toBe(1);
    expect(autoSeat([], t, "B")).toBe(2);
    expect(autoSeat([1], t, "A")).toBe(2);
    expect(autoSeat([2], t, "B")).toBe(1);
    expect(autoSeat([1, 2, 3], t, "B")).toBe(4);
  });
  it("manual choice is not limited by the reserve: seat choices list 1 and 2 for everyone", () => {
    const choices = seatChoices([p("x", 3)], 3, "x");
    expect(choices[0]).toEqual({ seat: 1, occupantId: null, own: false });
  });
});
