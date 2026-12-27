import { describe, expect, it } from "vitest";
import { weddingPassed } from "./after";

describe("weddingPassed", () => {
  it("is false until the last minute of the day in Rome, true from the next one", () => {
    expect(weddingPassed("2027-06-12", new Date("2027-06-12T21:59:00Z"))).toBe(false);
    expect(weddingPassed("2027-06-12", new Date("2027-06-12T22:00:00Z"))).toBe(true);
    // winter time: one hour of difference
    expect(weddingPassed("2027-12-12", new Date("2027-12-12T22:59:00Z"))).toBe(false);
    expect(weddingPassed("2027-12-12", new Date("2027-12-12T23:00:00Z"))).toBe(true);
  });

  it("never passes without a date", () => {
    expect(weddingPassed(null, new Date("2030-01-01T00:00:00Z"))).toBe(false);
  });
});
