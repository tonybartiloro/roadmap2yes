import { describe, expect, it } from "vitest";
import type { GuestView } from "@/features/guests/data";
import type { Recipient, RsvpLink, RsvpSnapshot } from "@/features/rsvp/view";
import { inviteCounts, missingItems, previewOptions } from "./summary";

const guest = (id: string, firstName: string, extra: Partial<GuestView> = {}): GuestView =>
  ({ id, firstName, lastName: "Prova", category: "adult", deletedAt: null, version: 1, ...extra }) as GuestView;
const person = (id: string): Recipient => ({ kind: "guest", id, name: id, memberIds: [id] });
const link = (id: string, guestId: string, extra: Partial<RsvpLink> = {}): RsvpLink => ({
  id,
  groupId: null,
  guestId,
  working: true,
  revokedAt: null,
  sharedAt: null,
  createdAt: "2026-12-01T10:00:00Z",
  ...extra,
});
const snapshot = (links: RsvpLink[], resendGuestIds: string[] = []): RsvpSnapshot => ({
  expiresOn: null,
  links,
  resendGuestIds,
  responses: [],
});

describe("inviteCounts", () => {
  it("counts sent (a working link that opened the invitation), to send and to send again, each once", () => {
    const counts = inviteCounts(
      [person("a"), person("b"), person("c"), person("d"), person("e")],
      snapshot([link("l1", "a"), link("l2", "b", { sharedAt: "2026-12-10T10:00:00Z" }), link("l5", "e")], ["d"]),
      new Set(["l1", "l5"]),
      (r) => r.id === "e",
    );
    // a: open link; b: link of before (no invitation); c: no link; d: its link stopped working, so it is to send with
    // a new one and not "Da rimandare"; e: sent, its data changed
    expect(counts).toEqual({ sent: 1, toSend: 3, resend: 1 });
  });

  it("a link that opened the invitation but does not work now is not sent", () => {
    const counts = inviteCounts([person("a")], snapshot([link("l1", "a", { working: false })]), new Set(["l1"]));
    expect(counts).toEqual({ sent: 0, toSend: 1, resend: 0 });
  });
});

describe("missingItems", () => {
  it("lists what is missing, with the link to fix it", () => {
    expect(missingItems({ couple: [], date: null, place: null }).map((m) => [m.key, m.link])).toEqual([
      ["couple", "Vai a Opzioni"],
      ["date", "Vai a Data e location"],
      ["place", "Vai a Data e location"],
    ]);
    expect(missingItems({ couple: ["Jolanda"], date: "2027-09-03", place: "Villa dei Cipressi, Fiesole" })).toEqual([]);
  });
});

describe("previewOptions", () => {
  const people = [
    guest("1", "Luca"),
    guest("2", "Nina", { category: "infant" }),
    guest("3", "Marta"),
    guest("4", "Paolo", { partyOnly: true }),
  ];
  const recipients: Recipient[] = [
    { kind: "group", id: "g", name: "Famiglia Prova", memberIds: ["1", "3", "2"] },
    person("4"),
  ];

  it("names the people of the invitation, adults first, never the group", () => {
    expect(previewOptions(recipients, people, "wedding").map((o) => o.label)).toEqual(["Luca, Marta e Nina"]);
  });

  it("carries the guests behind the names, one for one", () => {
    const [option] = previewOptions(recipients, people, "wedding");
    expect(option!.guestIds.map((id) => people.find((g) => g.id === id)!.firstName)).toEqual(
      option!.people.map((p) => p.firstName),
    );
  });

  it("the party is for those invited to the party alone", () => {
    expect(previewOptions(recipients, people, "party").map((o) => o.label)).toEqual(["Paolo"]);
  });
});
