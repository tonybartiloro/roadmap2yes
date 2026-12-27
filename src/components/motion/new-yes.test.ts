// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { claimNewYes, forgetLastLook, guestYesIds, SEEN_KEY } from "./new-yes";

const later = (() => {
  let now = 0;
  return () => (now += 10_000);
})();

beforeEach(() => {
  localStorage.clear();
  forgetLastLook();
});

describe("claimNewYes", () => {
  it("does not celebrate what was there at the first look", () => {
    expect(claimNewYes("w", ["a"], later())).toBe(false);
    expect(localStorage.getItem(`${SEEN_KEY}:w`)).toBe('["a"]');
  });

  it("celebrates a new yes once", () => {
    claimNewYes("w", [], later());
    expect(claimNewYes("w", ["a"], later())).toBe(true);
    expect(claimNewYes("w", ["a"], later())).toBe(false);
  });

  it("does not celebrate again a yes taken back and given again", () => {
    claimNewYes("w", [], later());
    claimNewYes("w", ["a"], later());
    claimNewYes("w", [], later());
    expect(claimNewYes("w", ["a"], later())).toBe(false);
  });

  it("answers the same to the ring and the box of the same page", () => {
    claimNewYes("w", [], later());
    const now = later();
    expect(claimNewYes("w", ["a", "b"], now)).toBe(true);
    expect(claimNewYes("w", ["b", "a"], now + 100)).toBe(true);
  });

  it("keeps each wedding of this device apart", () => {
    claimNewYes("w", [], later());
    expect(claimNewYes("other", ["z"], later())).toBe(false);
    expect(claimNewYes("w", ["a"], later())).toBe(true);
  });

  it("does not celebrate on Invitati what the Home has just celebrated", () => {
    claimNewYes("w", [], later(), "/");
    const now = later();
    expect(claimNewYes("w", ["a"], now, "/")).toBe(true);
    expect(claimNewYes("w", ["a"], now + 500, "/invitati")).toBe(false);
  });

  it("stays quiet when what was stored cannot be read", () => {
    localStorage.setItem(`${SEEN_KEY}:w`, "not json");
    expect(claimNewYes("w", ["a"], later())).toBe(false);
  });
});

describe("guestYesIds", () => {
  it("keeps the yes the listed guests wrote themselves", () => {
    const responses = [
      { guestId: "a", status: "yes", source: "guest" },
      { guestId: "b", status: "no", source: "guest" },
      { guestId: "c", status: "yes", source: "couple" },
      { guestId: "gone", status: "yes", source: "guest" },
    ];
    expect(guestYesIds(responses, [{ id: "a" }, { id: "b" }, { id: "c" }])).toEqual(["a"]);
  });
});
