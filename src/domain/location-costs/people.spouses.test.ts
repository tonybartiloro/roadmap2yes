import { describe, expect, it } from "vitest";
import { resolvePeople } from "./people";
import type { EstimateCounts as CountsWithSpouses } from "./types";

const NOBODY = { adults: 0, children: 0, infants: 0 };

/** QA-11, BR13: the spouses count in the estimate but do not make the list "not empty". */
const counts = (
  adult: number,
  child: number,
  infant: number,
  spouses?: number,
): CountsWithSpouses => ({
  guestList: { adult, child, infant },
  yes: { adult, child, infant },
  ...(spouses === undefined ? {} : { spouses }),
});

describe("resolvePeople with the spouses (BR13, AC17, AC28)", () => {
  it("a wedding without spouses is the same with the key absent, 0 or missing (AC28)", () => {
    const a = resolvePeople(null, counts(40, 5, 1), "50_80");
    expect(resolvePeople(null, counts(40, 5, 1, 0), "50_80")).toEqual(a);
    expect(a.people).toEqual({ main: { adults: 40, children: 5, infants: 1 }, party: NOBODY });
    const empty = resolvePeople(null, counts(0, 0, 0), "50_80");
    expect(resolvePeople(null, counts(0, 0, 0, 0), "50_80")).toEqual(empty);
    expect(empty).toMatchObject({
      source: "manual",
      people: { main: { adults: 80, children: 0, infants: 0 }, party: NOBODY },
    });
  });

  it("the spouses are in the numbers: one adult more each", () => {
    expect(resolvePeople(null, counts(42, 5, 1, 2), null).people).toEqual({
      main: { adults: 42, children: 5, infants: 1 },
      party: NOBODY,
    });
    // an explicit "guest list" or "yes" source counts them too
    const setting = { source: "guest_list", manualAdults: null, manualChildren: null } as never;
    expect(resolvePeople(setting, counts(2, 0, 0, 2), null).people).toEqual({
      main: { adults: 2, children: 0, infants: 0 },
      party: NOBODY,
    });
  });

  it("only spouses (0, 1, 2) is still an empty list: the band applies as today", () => {
    for (const spouses of [0, 1, 2]) {
      expect(resolvePeople(null, counts(spouses, 0, 0, spouses), "80_120")).toMatchObject({
        isDefault: true,
        source: "manual",
        people: { main: { adults: 120, children: 0, infants: 0 }, party: NOBODY },
      });
    }
  });

  it("any other person, an infant included, makes the list not empty", () => {
    expect(resolvePeople(null, counts(2, 0, 1, 2), "80_120")).toMatchObject({
      source: "guest_list",
      people: { main: { adults: 2, children: 0, infants: 1 }, party: NOBODY },
    });
    expect(resolvePeople(null, counts(3, 0, 0, 2), "80_120").source).toBe("guest_list");
  });
});
