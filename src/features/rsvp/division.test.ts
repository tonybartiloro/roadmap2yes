import { describe, expect, it } from "vitest";
import type { GroupView, GuestView } from "@/features/guests/data";
import {
  divisionOf,
  modeChangeDetail,
  modeChangeImpact,
  originFor,
  type SplitItem,
} from "./division";
import { queueInput } from "./queue";
import { buildRsvpIndex } from "./summary";
import {
  createAllTargets,
  linkOf,
  linkState,
  linkTargetOf,
  recipientsOf,
  type RsvpLink,
  type RsvpSnapshot,
  type RsvpSplit,
} from "./view";

// Fake family: Marta, Luca, Nina (infant), Sofia, Leo (children), Paolo.
const NAMES: Record<string, [string, GuestView["category"]]> = {
  marta: ["Marta", "adult"],
  luca: ["Luca", "adult"],
  nina: ["Nina", "infant"],
  sofia: ["Sofia", "child"],
  leo: ["Leo", "child"],
  paolo: ["Paolo", "adult"],
};
const guest = (id: string, groupId: string | null = "g1", extra: Partial<GuestView> = {}) =>
  ({
    id,
    firstName: NAMES[id]![0],
    lastName: "Esempio",
    category: NAMES[id]![1],
    side: null,
    phone: null,
    email: null,
    notes: null,
    groupId,
    tableId: null,
    deletedAt: null,
    version: 1,
    ...extra,
  }) as GuestView;
const group = (id: string, rsvpMode: GroupView["rsvpMode"], deleted = false) =>
  ({
    id,
    name: `Gruppo ${id}`,
    deletedAt: deleted ? "2027-01-01T00:00:00Z" : null,
    version: 1,
    rsvpMode,
  }) as GroupView;
const link = (id: string, extra: Partial<RsvpLink>): RsvpLink => ({
  id,
  groupId: null,
  guestId: null,
  splitId: null,
  working: true,
  revokedAt: null,
  sharedAt: null,
  createdAt: "2027-01-01T00:00:00Z",
  ...extra,
});
const split = (id: string, guestIds: string[], originGuestId: string | null = null): RsvpSplit => ({
  id,
  groupId: "g1",
  originGuestId,
  guestIds,
});
const snap = (extra: Partial<RsvpSnapshot> = {}): RsvpSnapshot => ({
  expiresOn: null,
  links: [],
  resendGuestIds: [],
  responses: [],
  ...extra,
});
const NOW = new Date("2027-06-01T10:00:00Z");
const SENT = "2027-05-20T10:00:00Z";
const ALL = ["marta", "luca", "nina", "sofia", "leo", "paolo"].map((id) => guest(id));

describe("recipientsOf with a divided group (AC17)", () => {
  const groups = [group("g1", "custom")];
  const division = {
    splits: [split("s1", ["marta", "luca", "nina"]), split("s2", ["sofia", "leo"], "sofia")],
    peopleOrder: ["marta", "luca", "sofia", "leo", "paolo", "nina"],
  };

  it("one recipient per invitation, then the people in none, named by their names", () => {
    const out = recipientsOf(ALL, groups, division);
    expect(out.map((r) => [r.kind, r.id, r.memberIds, r.name])).toEqual([
      ["split", "s1", ["marta", "luca", "nina"], "Marta, Luca e Nina"],
      ["split", "s2", ["sofia", "leo"], "Sofia e Leo"],
      ["guest", "paolo", ["paolo"], "Paolo Esempio"],
    ]);
    expect(out[0]).toMatchObject({ groupId: "g1", linkGuestId: null });
    expect(out[1]).toMatchObject({ linkGuestId: "sofia" });
  });

  it("the names follow the order of the snapshot, so a moved name moves in the title", () => {
    const moved = { ...division, peopleOrder: ["luca", "marta", "nina", "sofia", "leo", "paolo"] };
    expect(recipientsOf(ALL, groups, moved)[0]).toMatchObject({
      name: "Luca, Marta e Nina",
      memberIds: ["luca", "marta", "nina"],
    });
  });

  it("the division of a group that is not custom is ignored (each mode finds its own links)", () => {
    const together = recipientsOf(ALL, [group("g1", "together")], division);
    expect(together.map((r) => [r.kind, r.memberIds.length])).toEqual([["group", 6]]);
    const separate = recipientsOf(ALL, [group("g1", "separate")], division);
    expect(separate.every((r) => r.kind === "guest")).toBe(true);
  });

  it("people out of the invitation (trash, left the group) are left out; an empty invitation is no recipient", () => {
    const people = [
      guest("marta"),
      guest("luca", "g1", { deletedAt: "2027-01-01T00:00:00Z" }),
      guest("sofia", "g2"),
      guest("leo", "g2"),
    ];
    const out = recipientsOf(people, [group("g1", "custom"), group("g2", "together")], {
      splits: [split("s1", ["marta", "luca"]), split("s2", ["sofia", "leo"])],
    });
    expect(out.map((r) => [r.kind, r.id, r.memberIds])).toEqual([
      ["group", "g2", ["sofia", "leo"]],
      ["split", "s1", ["marta"]],
    ]);
  });

  it("the person an invitation was born around is nobody's recipient while not in it, and the spouses never are", () => {
    const spouse = { ...guest("paolo"), spouse: "A" } as GuestView;
    const out = recipientsOf([guest("marta"), guest("luca"), guest("sofia"), spouse], groups, {
      splits: [split("s1", ["marta", "luca"], "sofia")],
    });
    expect(out.map((r) => r.id)).toEqual(["s1"]);
  });

  it("without splits in the snapshot nothing changes: a custom group is people on their own", () => {
    const out = recipientsOf([guest("marta"), guest("luca")], groups);
    expect(out.map((r) => [r.kind, r.id])).toEqual([
      ["guest", "marta"],
      ["guest", "luca"],
    ]);
  });
});

describe("the link of an invitation", () => {
  const [s1, s2] = recipientsOf(ALL, [group("g1", "custom")], {
    splits: [split("s1", ["marta", "luca"]), split("s2", ["sofia", "leo"], "sofia")],
  });

  it("is the link with its split_id, or the personal link of its origin person", () => {
    const links = [
      link("l-s1", { splitId: "s1", sharedAt: SENT }),
      link("l-sofia", { guestId: "sofia" }),
      link("l-s2-old", { splitId: "s2" }),
    ];
    expect(linkOf(s1!, links)?.id).toBe("l-s1");
    expect(linkOf(s2!, links)?.id).toBe("l-sofia");
  });

  it("a revoked link is not the link; the state is the one of that link", () => {
    const links = [link("l-s1", { splitId: "s1", revokedAt: "2027-05-01T00:00:00Z" })];
    expect(linkOf(s1!, links)).toBeNull();
    expect(linkState(s1!, snap({ links }), NOW)).toEqual({ kind: "none" });
    const sent = snap({ links: [link("l-s1", { splitId: "s1", sharedAt: SENT })] });
    expect(linkState(s1!, sent, NOW)).toMatchObject({ kind: "shared" });
    const resend = snap({ resendGuestIds: ["luca"] });
    expect(linkState(s1!, resend, NOW)).toEqual({ kind: "resend", guestIds: ["luca"] });
  });

  it("the target to create it names the invitation, a person alone or the group", () => {
    expect(linkTargetOf(s1!)).toEqual({ splitId: "s1" });
    const [g] = recipientsOf([guest("marta")], [group("g1", "together")]);
    expect(linkTargetOf(g!)).toEqual({ groupId: "g1" });
    const [p] = recipientsOf([guest("marta")], [group("g1", "separate")]);
    expect(linkTargetOf(p!)).toEqual({ guestId: "marta" });
  });
});

describe("queue and summary read invitations like any recipient", () => {
  const recipients = recipientsOf(ALL, [group("g1", "custom")], {
    splits: [split("s1", ["marta", "luca"]), split("s2", ["sofia", "leo"])],
  });
  const snapshot = snap({
    links: [
      link("l-s1", { splitId: "s1", sharedAt: null }),
      link("l-s2", { splitId: "s2", working: false }),
    ],
  });

  it("the queue: an invitation with a working link is ready, one without is to create", () => {
    const input = queueInput(recipients, snapshot, NOW);
    expect(input.ready.map((r) => r.id)).toEqual(["s1"]);
    // s2 has a link that does not work (counted with the missing, as "Da rimandare" people are)
    expect(input.missing.map((r) => r.id)).toEqual(["s2", "nina", "paolo"]);
    expect(createAllTargets(recipients, snapshot, NOW).recipients.map((r) => r.id)).toEqual([
      "nina",
      "paolo",
    ]);
  });

  it("the summary gives every person of an invitation the state of its link", () => {
    const index = buildRsvpIndex(snapshot, { recipients }, NOW, ALL);
    expect(index.get("marta")?.link).toBe("to_share");
    expect(index.get("luca")?.link).toBe("to_share");
    expect(index.get("leo")?.link).toBe("none");
  });
});

describe("divisionOf and originFor", () => {
  const snapshot = snap({
    splits: [split("s1", ["marta", "luca", "gone"]), { ...split("x", ["paolo"]), groupId: "g2" }],
    peopleOrder: ["marta", "luca", "nina", "sofia"],
    links: [
      link("l-sofia", { guestId: "sofia" }),
      link("l-nina", { guestId: "nina", revokedAt: SENT }),
    ],
  });
  const members = ["marta", "luca", "nina", "sofia"];

  it("invitations of the group with live people only; the others are on their own, in order", () => {
    const d = divisionOf("g1", members, snapshot);
    expect(d.invitations).toEqual([split("s1", ["marta", "luca"])]);
    expect(d.alone).toEqual(["nina", "sofia"]);
  });

  it("a new invitation keeps the personal link of the first person alone who has one not revoked", () => {
    const d = divisionOf("g1", members, snapshot);
    expect(originFor(["nina", "sofia"], d, snapshot)).toBe("sofia");
    expect(originFor(["marta", "nina"], d, snapshot)).toBeNull(); // Marta is placed, Nina's link is revoked
  });
});

describe("modeChangeImpact: the two numbers of the confirmation", () => {
  const three = ["marta", "luca", "sofia"].map((id) => guest(id));
  const other = [guest("paolo", "g2")];
  const people = [...three, ...other];
  const both = (mode: GroupView["rsvpMode"]) => [group("g1", mode), group("g2", "together")];
  const paolo = link("l-paolo-group", { groupId: "g2", sharedAt: SENT });
  const stopNeeded = (
    mode: GroupView["rsvpMode"],
    to: "together" | "separate" | "custom",
    links: RsvpLink[],
    extra: Partial<RsvpSnapshot> = {},
    splits?: SplitItem[] | null,
  ) =>
    modeChangeImpact(
      { groupId: "g1", to, splits },
      people,
      both(mode),
      snap({ links: [...links, paolo], ...extra }),
    );

  it("together to separate: the group link stops, one link per person is needed", () => {
    const links = [link("l-g", { groupId: "g1", sharedAt: SENT })];
    expect(stopNeeded("together", "separate", links)).toEqual({ stop: 1, needed: 3 });
  });

  it("separate to together: the personal links stop; a group link still there is found again", () => {
    const personal = ["marta", "luca"].map((id) =>
      link(`l-${id}`, { guestId: id, sharedAt: SENT }),
    );
    const old = link("l-g", { groupId: "g1", working: false, sharedAt: SENT });
    expect(stopNeeded("separate", "together", personal)).toEqual({ stop: 2, needed: 1 });
    expect(stopNeeded("separate", "together", [...personal, old])).toEqual({ stop: 2, needed: 0 });
  });

  it("only links already sent count as stopping, and only the group's own", () => {
    const links = [link("l-g", { groupId: "g1", sharedAt: null })];
    expect(stopNeeded("together", "separate", links)).toEqual({ stop: 0, needed: 3 });
  });

  it("to custom with a new division: new invitations need a link, the others on their own keep theirs", () => {
    const links = [
      link("l-g", { groupId: "g1", sharedAt: SENT }),
      link("l-sofia", { guestId: "sofia", working: false }),
    ];
    const items: SplitItem[] = [{ id: null, originGuestId: null, guestIds: ["marta", "luca"] }];
    // the new invitation has no link yet; Sofia finds her old personal link again
    expect(stopNeeded("together", "custom", links, {}, items)).toEqual({ stop: 1, needed: 1 });
  });

  it("a new invitation that keeps the link of a person on their own does not switch it off (BR15)", () => {
    const links = ["sofia", "luca"].map((id) => link(`l-${id}`, { guestId: id, sharedAt: SENT }));
    const items: SplitItem[] = [{ id: null, originGuestId: "sofia", guestIds: ["sofia", "luca"] }];
    // Luca's own link no longer covers anybody; Sofia's goes on serving the invitation; Marta needs one.
    expect(stopNeeded("separate", "custom", links, {}, items)).toEqual({ stop: 1, needed: 1 });
  });

  it("a one-person new invitation is a person on their own; [] removes the division", () => {
    const links = [link("l-s1", { splitId: "s1", sharedAt: SENT })];
    const stored = { splits: [split("s1", ["marta", "luca"])] };
    const one: SplitItem[] = [{ id: null, originGuestId: null, guestIds: ["marta"] }];
    expect(stopNeeded("custom", "custom", links, stored, one)).toEqual({ stop: 1, needed: 3 });
    expect(stopNeeded("custom", "custom", links, stored, [])).toEqual({ stop: 1, needed: 3 });
  });

  it("the same division, or null (keep the saved one), changes nothing", () => {
    const links = [link("l-s1", { splitId: "s1", sharedAt: SENT })];
    const stored = { splits: [split("s1", ["marta", "luca"])] };
    expect(stopNeeded("custom", "custom", links, stored, null)).toEqual({ stop: 0, needed: 1 });
    const kept: SplitItem[] = [{ id: "s1", originGuestId: null, guestIds: ["marta", "luca"] }];
    expect(stopNeeded("custom", "custom", links, stored, kept)).toEqual({ stop: 0, needed: 1 });
  });

  it("custom to together goes back to the group link of before; a removed invitation stops", () => {
    const links = [
      link("l-s1", { splitId: "s1", sharedAt: SENT }),
      link("l-g", { groupId: "g1", working: false, sharedAt: SENT }),
    ];
    const stored = { splits: [split("s1", ["marta", "luca"])] };
    expect(stopNeeded("custom", "together", links, stored)).toEqual({ stop: 1, needed: 0 });
    const keepOne: SplitItem[] = [
      { id: "s1", originGuestId: null, guestIds: ["marta", "luca", "sofia"] },
    ];
    expect(stopNeeded("custom", "custom", links, stored, keepOne)).toEqual({ stop: 0, needed: 0 });
  });

  describe("a personal link follows its person (SEC2-2)", () => {
    // s1 = Luca and Sofia, on Sofia's own link, already sent; Marta is on her own, no link.
    const links = [link("l-sofia", { guestId: "sofia", sharedAt: SENT })];
    const stored = { splits: [split("s1", ["luca", "sofia"], "sofia")] };
    const detail = (items: SplitItem[]) =>
      modeChangeDetail(
        { groupId: "g1", to: "custom", splits: items },
        people,
        both("custom"),
        snap({ links: [...links, paolo], ...stored }),
      );
    const run = (items: SplitItem[], more: RsvpLink[] = []) =>
      modeChangeImpact(
        { groupId: "g1", to: "custom", splits: items },
        people,
        both("custom"),
        snap({ links: [...links, ...more, paolo], ...stored }),
      );

    it("Sofia leaves alone: her link opens her only; Luca's invitation needs a new link and asks", () => {
      const items: SplitItem[] = [
        { id: "s1", originGuestId: null, guestIds: ["luca"] },
        { id: null, originGuestId: null, guestIds: ["sofia"] },
      ];
      // Marta and the invitation left behind need one; the link already sent goes on, for Sofia only (SEC2-8)
      expect(run(items)).toEqual({ stop: 0, needed: 2 });
      expect(detail(items).changed).toBe(1);
    });

    it("Luca leaves, Sofia stays: her link goes on for her only, nothing stops (SEC2-8)", () => {
      const items: SplitItem[] = [
        { id: "s1", originGuestId: "sofia", guestIds: ["sofia"] },
        { id: null, originGuestId: null, guestIds: ["luca"] },
      ];
      expect(run(items).stop).toBe(0);
      expect(detail(items).changed).toBe(1);
    });

    it("Sofia goes into another invitation: her old link stops, nobody else's opens her", () => {
      const s2 = split("s2", ["marta"]);
      const items: SplitItem[] = [
        { id: "s1", originGuestId: null, guestIds: ["luca"] },
        { id: "s2", originGuestId: null, guestIds: ["marta", "sofia"] },
      ];
      const impact = modeChangeImpact(
        { groupId: "g1", to: "custom", splits: items },
        people,
        both("custom"),
        snap({ links: [...links, paolo], splits: [...stored.splits, s2] }),
      );
      expect(impact).toEqual({ stop: 1, needed: 2 });
    });

    it("somebody joins a person who was alone: the link goes on, nothing to confirm", () => {
      const own = [link("l-s", { guestId: "sofia", sharedAt: SENT })];
      const items: SplitItem[] = [
        { id: null, originGuestId: "sofia", guestIds: ["sofia", "luca"] },
      ];
      const impact = modeChangeImpact(
        { groupId: "g1", to: "custom", splits: items },
        people,
        both("custom"),
        snap({ links: [...own, paolo], splits: [] }),
      );
      expect(impact).toEqual({ stop: 0, needed: 1 });
    });

    it("a person moved out of an invitation already sent: its link goes on, it is `changed`, not stopped", () => {
      const s1 = split("s1", ["luca", "sofia"]);
      const items: SplitItem[] = [
        { id: "s1", originGuestId: null, guestIds: ["luca"] },
        { id: null, originGuestId: null, guestIds: ["sofia", "marta"] },
      ];
      const detail = modeChangeDetail(
        { groupId: "g1", to: "custom", splits: items },
        people,
        both("custom"),
        snap({ links: [link("l-s1", { splitId: "s1", sharedAt: SENT }), paolo], splits: [s1] }),
      );
      expect(detail.stop).toBe(0);
      expect(detail.changed).toBe(1);
    });

    it("Sofia stays: the same division changes nothing", () => {
      const items: SplitItem[] = [{ id: "s1", originGuestId: null, guestIds: ["luca", "sofia"] }];
      expect(run(items).stop).toBe(0);
    });
  });
});
