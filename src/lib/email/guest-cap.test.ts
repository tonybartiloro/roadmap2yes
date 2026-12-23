import { describe, expect, it } from "vitest";
import { parseGuestCap } from "./guest-cap";

describe("parseGuestCap (BR8)", () => {
  it.each([
    ["gmail", "400", 400],
    ["gmail", " 1 ", 1],
    ["gmail", "080", 80],
    ["resend", "1000", 1000],
    ["resend", "300", 300],
  ] as const)("%s %j -> %s", (service, typed, value) => {
    expect(parseGuestCap(service, typed)).toBe(value);
  });

  it("empty or the usual number is saved as 'the usual one'", () => {
    expect(parseGuestCap("gmail", "")).toBeNull();
    expect(parseGuestCap("gmail", "300")).toBeNull();
    expect(parseGuestCap("resend", "80")).toBeNull();
  });

  it.each([
    ["gmail", "401"],
    ["resend", "1001"],
    ["gmail", "0"],
    ["gmail", "-5"],
    ["gmail", "12.5"],
    ["gmail", "1e2"],
    ["gmail", "tante"],
  ] as const)("%s %j is refused", (service, typed) => {
    expect(parseGuestCap(service, typed)).toBeUndefined();
  });
});
