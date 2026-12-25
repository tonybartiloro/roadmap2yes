import { describe, expect, it } from "vitest";
import { EXPECTED, WRITTEN } from "./cases";
import { isAfterMidnight, momentsFor, orderMoments } from "./index";

const titles = (list: { title: string }[]) => list.map((m) => m.title);

describe("programme rules", () => {
  it("orders by time, small hours last, equal times as written (AC2, BR7)", () => {
    expect(titles(orderMoments(WRITTEN))).toEqual(EXPECTED.ordered);
  });

  it("does not change the list it is given", () => {
    const before = titles(WRITTEN);
    orderMoments(WRITTEN);
    expect(titles(WRITTEN)).toEqual(before);
  });

  it("after midnight is from 00:00 to 05:59", () => {
    expect(["00:00", "05:59"].map(isAfterMidnight)).toEqual([true, true]);
    expect(["06:00", "23:59"].map(isAfterMidnight)).toEqual([false, false]);
  });

  it.each(["everything", "party"] as const)("what %s guests read (AC3, AC7)", (view) => {
    expect(titles(momentsFor(orderMoments(WRITTEN), view))).toEqual(EXPECTED[view]);
  });
});
