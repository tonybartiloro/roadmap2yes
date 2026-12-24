import { describe, expect, it } from "vitest";
import {
  NO_FILTERS,
  activeFilterCount,
  bandOf,
  canBePartyOnly,
  countBySide,
  countGuests,
  countPeople,
  isPartyOnly,
  partyCount,
  planPartyChange,
  seatable,
  filterGuests,
  findDuplicates,
  hasActiveFilters,
  normalizeText,
  peopleSummary,
  validateEmail,
  validateFirstName,
  validateGuest,
  validateLastName,
  validatePhone,
  type Guest,
  type GuestGroup,
  type GuestTable,
} from ".";

let n = 0;
const guest = (extra: Partial<Guest> = {}): Guest => ({
  id: `g${++n}`,
  firstName: "Mario",
  lastName: "Rossi",
  category: "adult",
  side: null,
  phone: null,
  email: null,
  notes: null,
  groupId: null,
  tableId: null,
  deletedAt: null,
  ...extra,
});
const group = (id: string, deletedAt: string | null = null): GuestGroup => ({
  id,
  name: id,
  deletedAt,
});
const table = (id: string, deletedAt: string | null = null): GuestTable => ({
  id,
  name: id,
  capacity: 8,
  deletedAt,
});

describe("counts", () => {
  const guests = [
    guest({ side: "A" }),
    guest({ side: "A", category: "child" }),
    guest({ side: "B", category: "infant" }),
    guest({ side: "both" }),
    guest({}),
    guest({ category: "infant", deletedAt: "2026-01-01" }),
  ];

  it("counts by category with infants in the total and skips deleted", () => {
    expect(countGuests(guests)).toEqual({ total: 5, adult: 3, child: 1, infant: 1 });
  });

  it("counts by side including Senza lato", () => {
    const by = countBySide(guests);
    expect(by.A).toEqual({ total: 2, adult: 1, child: 1, infant: 0 });
    expect(by.B).toEqual({ total: 1, adult: 0, child: 0, infant: 1 });
    expect(by.both.total).toBe(1);
    expect(by.none.total).toBe(1);
  });

  it("is all zeros for an empty list", () => {
    expect(countGuests([])).toEqual({ total: 0, adult: 0, child: 0, infant: 0 });
  });
});

describe("filters", () => {
  const groups = [group("rossi"), group("gone", "2026-01-01")];
  const tables = [table("t1"), table("t2", "2026-01-01")];
  const ctx = { groups, tables };
  const a = guest({
    firstName: "Niccolò",
    lastName: "Bianchi",
    side: "A",
    groupId: "rossi",
    tableId: "t1",
  });
  const b = guest({
    firstName: "Anna",
    category: "child",
    side: "B",
    groupId: "gone",
    tableId: "t2",
  });
  const c = guest({ firstName: "Zoe", category: "infant" });
  const dead = guest({ firstName: "Niccolò", deletedAt: "2026-01-01" });
  const all = [a, b, c, dead];

  it("returns every live guest without filters", () => {
    expect(filterGuests(all, NO_FILTERS, ctx)).toEqual([a, b, c]);
  });

  it("combines filters with AND", () => {
    expect(filterGuests(all, { ...NO_FILTERS, side: "A", category: "adult" }, ctx)).toEqual([a]);
    expect(filterGuests(all, { ...NO_FILTERS, side: "A", category: "child" }, ctx)).toEqual([]);
  });

  it("filters by Senza lato", () => {
    expect(filterGuests(all, { ...NO_FILTERS, side: "none" }, ctx)).toEqual([c]);
  });

  it("treats a deleted group or table as Senza gruppo / Senza tavolo", () => {
    expect(filterGuests(all, { ...NO_FILTERS, groupId: "none" }, ctx)).toEqual([b, c]);
    expect(filterGuests(all, { ...NO_FILTERS, tableId: "none" }, ctx)).toEqual([b, c]);
    expect(filterGuests(all, { ...NO_FILTERS, groupId: "rossi" }, ctx)).toEqual([a]);
    expect(filterGuests(all, { ...NO_FILTERS, tableId: "t1" }, ctx)).toEqual([a]);
  });

  it("searches by name ignoring accents, case and word order", () => {
    expect(filterGuests(all, { ...NO_FILTERS, query: "NICCOLO" }, ctx)).toEqual([a]);
    expect(filterGuests(all, { ...NO_FILTERS, query: "bianchi nic" }, ctx)).toEqual([a]);
    expect(filterGuests(all, { ...NO_FILTERS, query: "  " }, ctx)).toHaveLength(3);
  });

  it("counts active filters, not the search box", () => {
    expect(activeFilterCount({ ...NO_FILTERS, query: "x" })).toBe(0);
    expect(activeFilterCount({ ...NO_FILTERS, side: "A", tableId: "none" })).toBe(2);
  });

  it("counts the three RSVP filters among the active ones", () => {
    expect(activeFilterCount({ ...NO_FILTERS, presence: "no" }, true)).toBe(1);
    expect(activeFilterCount({ ...NO_FILTERS, withDiet: true }, true)).toBe(1);
    expect(activeFilterCount({ ...NO_FILTERS, link: "expired", side: "A" }, true)).toBe(2);
    expect(
      activeFilterCount({ ...NO_FILTERS, presence: "yes", withDiet: true, link: "none" }, true),
    ).toBe(3);
  });

  it("does not count the RSVP filters without RSVP data (no stuck filter)", () => {
    const f = { ...NO_FILTERS, presence: "yes" as const, withDiet: true, link: "none" as const };
    expect(activeFilterCount(f)).toBe(0);
    expect(activeFilterCount({ ...f, side: "A" })).toBe(1);
    expect(hasActiveFilters(f)).toBe(false);
    expect(hasActiveFilters(f, true)).toBe(true);
  });

  describe("RSVP filters", () => {
    const rsvp = {
      presence: (id: string) =>
        id === a.id ? ("yes" as const) : id === b.id ? ("no" as const) : ("pending" as const),
      hasDiet: (id: string) => id === a.id || id === b.id,
      link: (id: string) => (id === c.id ? ("none" as const) : ("shared" as const)),
    };
    const withRsvp = { ...ctx, rsvp };

    it("filters by presence, combined with the others", () => {
      expect(filterGuests(all, { ...NO_FILTERS, presence: "yes" }, withRsvp)).toEqual([a]);
      expect(filterGuests(all, { ...NO_FILTERS, presence: "pending" }, withRsvp)).toEqual([c]);
      expect(filterGuests(all, { ...NO_FILTERS, presence: "no", side: "A" }, withRsvp)).toEqual([]);
    });

    it("withDiet means Sì with preferences", () => {
      expect(filterGuests(all, { ...NO_FILTERS, withDiet: true }, withRsvp)).toEqual([a]);
    });

    it("filters by the link state", () => {
      expect(filterGuests(all, { ...NO_FILTERS, link: "none" }, withRsvp)).toEqual([c]);
      expect(filterGuests(all, { ...NO_FILTERS, link: "shared" }, withRsvp)).toEqual([a, b]);
      const sending = {
        ...withRsvp,
        rsvp: { ...withRsvp.rsvp, toSend: (id: string) => id === a.id },
      };
      expect(filterGuests(all, { ...NO_FILTERS, link: "to_send" }, sending)).toEqual([a]);
      expect(filterGuests(all, { ...NO_FILTERS, link: "to_send" }, withRsvp)).toEqual([]);
    });

    it("does nothing without rsvp data", () => {
      const f = {
        ...NO_FILTERS,
        presence: "yes" as const,
        withDiet: true,
        link: "expired" as const,
      };
      expect(filterGuests(all, f, ctx)).toEqual([a, b, c]);
    });
  });

  it("formats the filtered count", () => {
    expect(peopleSummary(12, 42)).toBe("12 di 42 persone");
    expect(peopleSummary(42, 42)).toBe("42 persone");
    expect(peopleSummary(1, 1)).toBe("1 persona");
    expect(peopleSummary(0, 42)).toBe("0 di 42 persone");
  });
});

describe("duplicates", () => {
  const existing = [
    guest({ firstName: "Niccolò", lastName: "Rossi" }),
    guest({ firstName: "Anna", lastName: null, deletedAt: "2026-01-01" }),
  ];

  it("matches ignoring accents, case and spaces", () => {
    expect(findDuplicates({ firstName: " NICCOLO ", lastName: "rossi" }, existing)).toHaveLength(1);
  });

  it("does not match different surnames, deleted guests or the guest itself", () => {
    expect(findDuplicates({ firstName: "Niccolò", lastName: "Verdi" }, existing)).toEqual([]);
    expect(findDuplicates({ firstName: "Anna", lastName: null }, existing)).toEqual([]);
    expect(
      findDuplicates({ firstName: "Niccolò", lastName: "Rossi" }, existing, existing[0]!.id),
    ).toEqual([]);
  });

  it("treats a null and an empty last name as the same", () => {
    const g = [guest({ firstName: "Anna", lastName: null })];
    expect(findDuplicates({ firstName: "Anna", lastName: "" }, g)).toHaveLength(1);
  });

  it("ignores an empty first name", () => {
    expect(findDuplicates({ firstName: "", lastName: "" }, existing)).toEqual([]);
  });
});

describe("validation", () => {
  it("requires a first name of at most 80 characters", () => {
    expect(validateFirstName("")).toMatch(/nome/);
    expect(validateFirstName("   ")).not.toBeNull();
    expect(validateFirstName("a".repeat(80))).toBeNull();
    expect(validateFirstName("a".repeat(81))).not.toBeNull();
  });

  it("limits the last name to 80 characters", () => {
    expect(validateLastName("")).toBeNull();
    expect(validateLastName("a".repeat(80))).toBeNull();
    expect(validateLastName("a".repeat(81))).not.toBeNull();
  });

  it("accepts phones of 6-20 allowed characters, empty included", () => {
    expect(validatePhone("")).toBeNull();
    expect(validatePhone("12345")).not.toBeNull();
    expect(validatePhone("123456")).toBeNull();
    expect(validatePhone("1".repeat(20))).toBeNull();
    expect(validatePhone("1".repeat(21))).not.toBeNull();
    expect(validatePhone("+39 (333) 123-45.6/7")).toBeNull();
    expect(validatePhone("333abc4567")).not.toBeNull();
  });

  it("validates emails loosely", () => {
    expect(validateEmail("")).toBeNull();
    expect(validateEmail("a@example.test")).toBeNull();
    expect(validateEmail("a@example")).not.toBeNull();
    expect(validateEmail("a b@example.test")).not.toBeNull();
    expect(validateEmail(`${"a".repeat(250)}@e.it`)).not.toBeNull();
  });

  it("validates notes, category and side together", () => {
    expect(validateGuest({ firstName: "Mario" })).toEqual({});
    expect(validateGuest({ firstName: "Mario", notes: "n".repeat(500) })).toEqual({});
    expect(Object.keys(validateGuest({ firstName: "", notes: "n".repeat(501) }))).toEqual([
      "firstName",
      "notes",
    ]);
    expect(validateGuest({ firstName: "M", category: "teen" }).category).toBeDefined();
    expect(validateGuest({ firstName: "M", side: "C" }).side).toBeDefined();
    expect(validateGuest({ firstName: "M", side: null, category: "infant" })).toEqual({});
  });
});

describe("bandOf", () => {
  it.each([
    [-1, "up_to_50"],
    [0, "up_to_50"],
    [50, "up_to_50"],
    [51, "50_80"],
    [80, "50_80"],
    [81, "80_120"],
    [120, "80_120"],
    [121, "over_120"],
    [1200, "over_120"],
  ])("%i people -> %s", (count, band) => {
    expect(bandOf(count)).toBe(band);
  });
});

describe("normalizeText", () => {
  it("strips accents, case and extra spaces", () => {
    expect(normalizeText("  Niccolò   DELLA  Rovère ")).toBe("niccolo della rovere");
    expect(normalizeText(null)).toBe("");
  });
});

describe("solo al party (FEAT-2026-012)", () => {
  const tables = [table("t1"), table("t2", "2026-01-01")];
  const p = (extra: Partial<Guest> = {}) => guest({ partyOnly: true, ...extra });

  it("seatable excludes party-only, spouses and deleted people; absent reads as Tutto", () => {
    expect(seatable(guest())).toBe(true);
    expect(seatable(p())).toBe(false);
    expect(seatable(guest({ spouse: "A" }))).toBe(false);
    expect(seatable(guest({ deletedAt: "2026-01-01" }))).toBe(false);
    expect(isPartyOnly(guest())).toBe(false);
    expect(canBePartyOnly(guest({ spouse: "B" }))).toBe(false);
  });

  it("counts party-only among live people; per-type and per-side counts stay on everyone", () => {
    const guests = [
      p({ side: "A" }),
      p({ category: "child", deletedAt: "2026-01-01" }),
      guest({ side: "A" }),
      p({ category: "infant" }),
    ];
    expect(partyCount(guests)).toBe(2);
    expect(countPeople(guests)).toEqual({ total: 3, partyOnly: 2 });
    expect(countPeople([])).toEqual({ total: 0, partyOnly: 0 });
    expect(countGuests(guests)).toEqual({ total: 3, adult: 2, child: 0, infant: 1 });
    expect(countBySide(guests).A.total).toBe(2);
  });

  describe("planPartyChange", () => {
    it("splits a mixed group into changing, already, spouses skipped", () => {
      const sel = [
        guest(),
        guest(),
        p(),
        guest({ spouse: "A" }),
        guest({ deletedAt: "2026-01-01" }),
      ];
      const plan = planPartyChange(sel, true, tables);
      expect(plan.changing).toHaveLength(2);
      expect(plan.already).toBe(1);
      expect(plan.spousesSkipped).toBe(1);
      expect(plan.leavingTable).toEqual([]);
    });

    it("lists only people seated at a live table as leaving it", () => {
      const seated = guest({ tableId: "t1", seat: 3 });
      const sel = [seated, guest({ tableId: "t2" }), guest()];
      expect(planPartyChange(sel, true, tables).leavingTable).toEqual([seated]);
      expect(planPartyChange(sel, true, tables).changing).toHaveLength(3);
    });

    it("unmarking changes only party-only people and leaves no table", () => {
      const plan = planPartyChange([p(), guest(), guest({ spouse: "B" })], false, tables);
      expect(plan.changing).toHaveLength(1);
      expect(plan.already).toBe(1);
      expect(plan.spousesSkipped).toBe(1);
      expect(plan.leavingTable).toEqual([]);
    });

    it("says nobody changes when everyone already has the value", () => {
      const plan = planPartyChange([p(), p()], true, tables);
      expect(plan).toEqual({ changing: [], already: 2, spousesSkipped: 0, leavingTable: [] });
    });
  });

  describe("filter Viene a", () => {
    const ctx = { groups: [], tables: [] };
    const all = guest({ firstName: "Ada" });
    const party = p({ firstName: "Bea", side: "A" });
    const partyB = p({ firstName: "Cleo", side: "B" });
    const dead = p({ firstName: "Dino", deletedAt: "2026-01-01" });
    const list = [all, party, partyB, dead];

    it("Tutti keeps everyone, Tutto and Solo al party split the list, never deleted", () => {
      expect(filterGuests(list, NO_FILTERS, ctx)).toEqual([all, party, partyB]);
      expect(filterGuests(list, { ...NO_FILTERS, party: "everything" }, ctx)).toEqual([all]);
      expect(filterGuests(list, { ...NO_FILTERS, party: "party" }, ctx)).toEqual([party, partyB]);
    });

    it("combines with side and counts as one active filter", () => {
      const f = { ...NO_FILTERS, party: "party" as const, side: "A" as const };
      expect(filterGuests(list, f, ctx)).toEqual([party]);
      expect(activeFilterCount(f)).toBe(2);
      expect(activeFilterCount({ ...NO_FILTERS, party: "everything" })).toBe(1);
      expect(hasActiveFilters({ ...NO_FILTERS, party: "party" })).toBe(true);
    });
  });

  describe("'Senza tavolo'", () => {
    it("never lists who is party-only, but a table filter on a table is unaffected", () => {
      const ctx = { groups: [], tables: [{ id: "t1", deletedAt: null }] } as never;
      const free = guest({ firstName: "Mario" });
      const party = guest({ firstName: "Gino", partyOnly: true });
      const none = filterGuests([free, party], { ...NO_FILTERS, tableId: "none" }, ctx);
      expect(none.map((g) => g.firstName)).toEqual(["Mario"]);
      const all = filterGuests([free, party], NO_FILTERS, ctx);
      expect(all).toHaveLength(2);
    });
  });
});
