import { describe, expect, it, vi } from "vitest";
import { NO_FILTERS, filterGuests } from "@/domain/guests";
import type { GroupView, GuestView } from "@/features/guests/data";
import { buildRsvpIndex, dietSummary, presenceCounts, rsvpLookup, type RsvpIndex } from "./summary";
import {
  presenceOf,
  recipientsOf,
  linkState,
  type RsvpLink,
  type RsvpResponse,
  type RsvpSnapshot,
} from "./view";

const NOW = new Date("2027-06-01T10:00:00Z");
const guest = (id: string, extra: Partial<GuestView> = {}): GuestView => ({
  id,
  firstName: id.toUpperCase(),
  lastName: "Rossi",
  category: "adult",
  side: null,
  phone: null,
  email: null,
  notes: null,
  groupId: null,
  tableId: null,
  deletedAt: null,
  version: 1,
  ...extra,
});
const response = (guestId: string, extra: Partial<RsvpResponse> = {}): RsvpResponse => ({
  guestId,
  status: "yes",
  diet: [],
  dietNote: null,
  answeredAt: "2027-05-01T10:00:00Z",
  ...extra,
});
const snap = (extra: Partial<RsvpSnapshot> = {}): RsvpSnapshot => ({
  expiresOn: null,
  links: [],
  resendGuestIds: [],
  responses: [],
  ...extra,
});
const indexOf = (
  guests: GuestView[],
  snapshot: RsvpSnapshot,
  groups: GroupView[] = [],
): RsvpIndex => buildRsvpIndex(snapshot, { recipients: recipientsOf(guests, groups) }, NOW, guests);

describe("presenceCounts", () => {
  const guests = [
    guest("a"),
    guest("b", { category: "child" }),
    guest("c", { category: "infant" }),
    guest("d"),
    guest("e"),
    guest("gone", { deletedAt: "2027-01-01T00:00:00Z" }),
  ];
  const responses = [
    response("a"),
    response("b"),
    response("c"),
    response("d", { status: "no" }),
    response("gone"),
  ];

  it("counts Sì/No/In attesa over live people, infants in Sì and in seats (BR10, AC24)", () => {
    const counts = presenceCounts(guests, indexOf(guests, snap({ responses })));
    expect(counts).toEqual({
      yes: 3,
      no: 1,
      pending: 1,
      yesAdults: 1,
      yesChildren: 1,
      yesInfants: 1,
      yesParty: 0,
      seats: 3, // the infant takes a seat
    });
    // unchanged: the per-category counts and the totals of Sì
    expect(counts.yesAdults + counts.yesChildren + counts.yesInfants).toBe(counts.yes);
    expect(counts.seats).toBe(counts.yes);
    const live = guests.filter((g) => !g.deletedAt).length;
    expect(counts.yes + counts.no + counts.pending).toBe(live);
  });

  it("party-only Sì are counted apart and take no seat; detail stays on all Sì (AC5, BR4)", () => {
    const list = [
      guest("a"),
      guest("p1", { partyOnly: true }),
      guest("p2", { partyOnly: true, category: "infant" }),
      guest("p3", { partyOnly: true }), // answered No
      guest("p4", { partyOnly: true }), // not answered
      guest("pgone", { partyOnly: true, deletedAt: "2027-01-01T00:00:00Z" }),
    ];
    const responses = [
      response("a"),
      response("p1"),
      response("p2"),
      response("p3", { status: "no" }),
      response("pgone"),
    ];
    const counts = presenceCounts(list, indexOf(list, snap({ responses })));
    expect(counts).toEqual({
      yes: 3,
      no: 1,
      pending: 1,
      yesAdults: 2,
      yesChildren: 0,
      yesInfants: 1,
      yesParty: 2,
      seats: 1,
    });
  });

  it("the spouses are always Sì (AC17), with or without them in the index", () => {
    const spouses = [
      { ...guest("s1"), spouse: "A" },
      { ...guest("s2"), spouse: "B" },
    ] as GuestView[];
    const all = [...guests, ...spouses];
    const withSpouses = buildRsvpIndex(
      snap({ responses: [...responses, response("s1"), response("s2")] }),
      { recipients: recipientsOf(all, []) },
      NOW,
      all,
    );
    const counts = presenceCounts(all, withSpouses);
    expect(counts).toMatchObject({ yes: 5, no: 1, pending: 1, yesAdults: 3, seats: 5 });
    // an index built without them still counts them as Sì
    const bare = buildRsvpIndex(
      snap({ responses }),
      { recipients: recipientsOf(all, []) },
      NOW,
      [],
    );
    expect(presenceCounts(all, bare)).toMatchObject({ yes: 5, pending: 1 });
  });

  it("the spouses' preferences are in the dietary summary and they have no link", () => {
    const spouse = { ...guest("s1"), spouse: "A" } as GuestView;
    const index = buildRsvpIndex(
      snap({ responses: [response("s1", { diet: ["vegetarian"], dietNote: " noci " })] }),
      { recipients: recipientsOf([spouse], []) },
      NOW,
      [spouse],
    );
    expect(index.get("s1")).toMatchObject({ presence: "yes", link: "none", dietNote: "noci" });
    const diet = dietSummary([spouse], index);
    expect(diet).toMatchObject({ yesCount: 1, withPrefs: 1, notes: [{ text: "noci" }] });
    expect(diet.byDiet.find((row) => row.value === "vegetarian")?.names).toHaveLength(1);
    expect(recipientsOf([spouse], [])).toEqual([]); // no link, not in the queue
  });

  it("is all zeros / all pending for the empty cases", () => {
    expect(presenceCounts([], new Map()).yes).toBe(0);
    const only = [guest("a")];
    expect(presenceCounts(only, indexOf(only, snap()))).toMatchObject({ yes: 0, pending: 1 });
  });

  it("counts the whole list, whatever the filters (D3)", () => {
    const index = indexOf(guests, snap({ responses }));
    const filtered = filterGuests(
      guests,
      { ...NO_FILTERS, presence: "no" },
      { groups: [], tables: [], rsvp: rsvpLookup(index) },
    );
    expect(filtered.map((g) => g.id)).toEqual(["d"]);
    expect(presenceCounts(guests, index).yes).toBe(3);
  });
});

describe("dietSummary", () => {
  const guests = [
    guest("a"),
    guest("b"),
    guest("c", { category: "infant" }),
    guest("d"),
    guest("e", { notes: "vegetariana, dice lei" }),
    guest("gone", { deletedAt: "2027-01-01T00:00:00Z" }),
  ];
  const responses = [
    response("a", { diet: ["vegetarian", "gluten_free"] }),
    response("b", { diet: ["vegetarian"], dietNote: "  noci  " }),
    response("c", { diet: ["lactose_free"] }),
    response("d", { status: "no" }),
    response("e"),
    response("gone", { diet: ["vegan"] }),
  ];

  it("counts only live Sì, a person in every one of their voices, with names", () => {
    const s = dietSummary(guests, indexOf(guests, snap({ responses })));
    expect(s.yesCount).toBe(4);
    expect(s.withPrefs).toBe(3);
    expect(s.byDiet.map((r) => [r.value, r.names])).toEqual([
      ["vegetarian", ["A Rossi", "B Rossi"]],
      ["vegan", []],
      ["gluten_free", ["A Rossi"]],
      ["lactose_free", ["C Rossi"]],
    ]);
    expect(s.notes).toEqual([{ name: "B Rossi", text: "noci", party: false }]);
  });

  it("ignores preferences of a No and the R-03 notes of the guest", () => {
    const list = [guest("n", { notes: "celiaco" })];
    const s = dietSummary(
      list,
      indexOf(list, snap({ responses: [response("n", { status: "no", diet: ["vegan"] })] })),
    );
    expect(s).toMatchObject({ yesCount: 0, withPrefs: 0, notes: [] });
    expect(s.byDiet.every((r) => r.names.length === 0)).toBe(true);
  });

  it("counts the party-only people per diet, skipping No and deleted ones", () => {
    const list = [
      guest("a"),
      guest("p1", { partyOnly: true }),
      guest("p2", { partyOnly: true, category: "infant" }),
      guest("p3", { partyOnly: true }),
      guest("pgone", { partyOnly: true, deletedAt: "2027-01-01T00:00:00Z" }),
    ];
    const s = dietSummary(
      list,
      indexOf(
        list,
        snap({
          responses: [
            response("a", { diet: ["vegetarian"] }),
            response("p1", { diet: ["vegetarian", "vegan"] }),
            response("p2", { diet: ["vegetarian"] }),
            response("p3", { status: "no", diet: ["vegetarian"] }),
            response("pgone", { diet: ["vegetarian"] }),
          ],
        }),
      ),
    );
    const veg = s.byDiet.find((r) => r.value === "vegetarian")!;
    expect(veg.names).toEqual(["A Rossi", "P1 Rossi", "P2 Rossi"]);
    expect(veg.party).toEqual([false, true, true]);
    expect(veg.partyCount).toBe(2);
    const noted = [guest("n1", { partyOnly: true }), guest("n2")];
    const withNotes = dietSummary(
      noted,
      indexOf(
        noted,
        snap({
          responses: [response("n1", { dietNote: "noci" }), response("n2", { dietNote: "kiwi" })],
        }),
      ),
    );
    expect(withNotes.notes.map((n) => [n.name, n.party])).toEqual([
      ["N1 Rossi", true],
      ["N2 Rossi", false],
    ]);
    expect(s.byDiet.find((r) => r.value === "vegan")!.partyCount).toBe(1);
    expect(s.byDiet.find((r) => r.value === "gluten_free")!.partyCount).toBe(0);
  });

  it("handles a Sì without preferences", () => {
    const list = [guest("a")];
    expect(dietSummary(list, indexOf(list, snap({ responses: [response("a")] })))).toMatchObject({
      yesCount: 1,
      withPrefs: 0,
    });
  });
});

describe("buildRsvpIndex and lookups", () => {
  const g1: GroupView = {
    id: "g1",
    name: "G",
    deletedAt: null,
    version: 1,
    rsvpMode: "together",
  } as GroupView;
  const guests = [guest("a", { groupId: "g1" }), guest("b", { groupId: "g1" }), guest("c")];
  const link: RsvpLink = {
    id: "l",
    groupId: "g1",
    guestId: null,
    working: true,
    revokedAt: null,
    sharedAt: "2027-05-02T10:00:00Z",
    createdAt: "2027-05-01T10:00:00Z",
  };

  it("gives a person the link state of their recipient", () => {
    const index = indexOf(guests, snap({ links: [link] }), [g1]);
    const lookup = rsvpLookup(index);
    expect(lookup.link("a")).toBe("shared");
    expect(lookup.link("b")).toBe("shared");
    expect(lookup.link("c")).toBe("none");
    expect(lookup.link("unknown")).toBe("none");
    expect(lookup.presence("unknown")).toBe("pending");
    expect(lookup.hasDiet("unknown")).toBe(false);
  });

  it("filters by link state and by preferences only among Sì", () => {
    const responses = [response("a", { diet: ["vegan"] }), response("c", { status: "no" })];
    const index = indexOf(guests, snap({ links: [link], responses }), [g1]);
    const ctx = { groups: [g1], tables: [], rsvp: rsvpLookup(index) };
    const ids = (f: Partial<typeof NO_FILTERS>) =>
      filterGuests(guests, { ...NO_FILTERS, ...f }, ctx).map((g) => g.id);
    expect(ids({ link: "shared" })).toEqual(["a", "b"]);
    expect(ids({ withDiet: true })).toEqual(["a"]);
    expect(ids({ withDiet: true, presence: "no" })).toEqual([]);
  });
});

describe("expired link state", () => {
  it("gives every person 'expired' once expiresOn is past, link or not", () => {
    const guests = [guest("a"), guest("b")];
    const link: RsvpLink = {
      id: "l",
      groupId: null,
      guestId: "a",
      working: true,
      revokedAt: null,
      sharedAt: null,
      createdAt: "2027-01-01T00:00:00Z",
    };
    const expired = indexOf(guests, snap({ links: [link], expiresOn: "2027-05-31" }));
    expect(rsvpLookup(expired).link("a")).toBe("expired");
    expect(rsvpLookup(expired).link("b")).toBe("expired");
    const open = indexOf(guests, snap({ links: [link], expiresOn: "2027-06-01" }));
    expect(rsvpLookup(open).link("a")).toBe("to_share");
    expect(rsvpLookup(open).link("b")).toBe("none");
  });
});

describe("5000 people", () => {
  const N = 5000;
  const guests = Array.from({ length: N }, (_, i) =>
    guest(`g${i}`, { category: i % 10 === 0 ? "infant" : "adult" }),
  );
  const responses = guests.map((g, i) =>
    response(g.id, { status: i % 5 === 4 ? "no" : "yes", diet: i % 3 === 0 ? ["vegan"] : [] }),
  );
  const links: RsvpLink[] = guests.map((g, i) => ({
    id: `l${i}`,
    groupId: null,
    guestId: g.id,
    working: true,
    revokedAt: null,
    sharedAt: null,
    createdAt: "2027-05-01T10:00:00Z",
  }));

  it("does not scan the responses, the links or the resend list per person (QA-29)", () => {
    const resendGuestIds = guests.slice(0, 100).map((g) => g.id);
    const snapshot = snap({ responses, links, resendGuestIds });
    const spies = [responses, links, resendGuestIds].flatMap((arr) =>
      (["find", "filter", "includes", "some", "indexOf"] as const).map((m) =>
        vi.spyOn(arr as unknown[], m as "find"),
      ),
    );
    const t0 = Date.now();
    const recipients = recipientsOf(guests, []);
    const index = buildRsvpIndex(snapshot, { recipients }, NOW, guests);
    for (const g of guests) {
      presenceOf(g.id, responses);
      linkState(recipients[0]!, snapshot, NOW);
    }
    const counts = presenceCounts(guests, index);
    const diet = dietSummary(guests, index);
    const ctx = { groups: [], tables: [], rsvp: rsvpLookup(index) };
    const yes = filterGuests(guests, { ...NO_FILTERS, presence: "yes" }, ctx);
    const yesDiet = filterGuests(guests, { ...NO_FILTERS, withDiet: true, link: "to_share" }, ctx);
    const elapsed = Date.now() - t0;
    expect(yes).toHaveLength(4000);
    expect(yesDiet).toHaveLength(diet.withPrefs);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect(elapsed).toBeLessThan(2000); // generous guard, not a benchmark
    expect(counts.yes + counts.no + counts.pending).toBe(N);
    expect(counts).toMatchObject({ yes: 4000, no: 1000 });
    expect(diet.yesCount).toBe(4000);
    expect(diet.withPrefs).toBeGreaterThan(0);
    vi.restoreAllMocks();
  });
});
