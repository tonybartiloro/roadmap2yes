import { describe, expect, it } from "vitest";
import type { RsvpInvitation, RsvpPageData, RsvpPerson } from "../public-rpc";
import { buildPageInvitation } from "./invitation";

const NOW = new Date("2027-05-01T10:00:00.000Z");
const person = (id: string, first: string, over: Partial<RsvpPerson> = {}): RsvpPerson => ({
  id,
  first_name: first,
  last_name: null,
  category: "adult",
  status: null,
  diet: [],
  diet_note: null,
  answered_at: null,
  ...over,
});
const WEDDING = { style: "ceralacca", palette: 1, phrase: null, time: "16:30" } as const;
const PARTY = { style: "champagne", palette: 2, phrase: null, time: "21:30" } as const;

function page(over: Partial<RsvpPageData> = {}, inv: Partial<RsvpInvitation> | null = {}): RsvpPageData {
  const people = [person("a", "Anna"), person("l", "Luca", { party_only: true }), person("n", "Nina", { category: "child" })];
  return {
    couple: ["Jolanda", "Tito"],
    date: "2027-09-04",
    location: { name: "Villa Aurora", comune: "Fiesole" },
    deadline: { on: "2027-06-12", closed: false },
    people,
    gifts: null,
    invitation: inv === null ? null : { first: 1, people: ["a", "n", "l"], wedding: WEDDING, party: PARTY, ...inv },
    ...over,
  };
}
const build = (p: RsvpPageData, o: { invito?: unknown; esito?: null | "preso" } = {}) =>
  buildPageInvitation(p, { invito: o.invito, esito: o.esito ?? null, now: NOW });

describe("buildPageInvitation", () => {
  it("is null without an invitation", () => {
    expect(build(page({}, null))).toBeNull();
  });

  it("gives each event only the names of its people, adults first, and the party its real time and place", () => {
    const r = build(page())!;
    expect(r.invitations.map((c) => [c.event, c.names])).toEqual([
      ["wedding", ["Anna", "Nina"]],
      ["party", ["Luca"]],
    ]);
    expect(r.invitations[0].timeText).toBe("ore 16.30");
    expect(r.invitations[0].placeText).toBe("Villa Aurora, Fiesole");
    expect(r.partyLine).toBe("Dalle 21.30, Villa Aurora, Fiesole.");
    expect(r.deadlineLine).toBe("Risposte entro il 12 giugno.");
    expect(r.arrival).toBe("invite");
    expect(r.answered).toBe(false);
  });

  it("party-only link: one invitation; wedding-only link: one invitation", () => {
    const partyOnly = page({ people: [person("l", "Luca", { party_only: true })] }, { people: ["l"], wedding: null });
    expect(build(partyOnly)!.invitations.map((c) => c.event)).toEqual(["party"]);
    const wedding = page({ people: [person("a", "Anna")] }, { people: ["a"], party: null });
    const r = build(wedding)!;
    expect(r.invitations.map((c) => c.event)).toEqual(["wedding"]);
    expect(r.partyLine).toBeNull();
  });

  it("keeps today's party text when the party has no time or the invitation has no party", () => {
    expect(build(page({}, { party: { ...PARTY, time: null } }))!.partyLine).toBeNull();
  });

  it("?invito=party opens the party first; an invalid or unsuitable value is ignored", () => {
    const events = (invito: unknown) => build(page(), { invito })!.invitations.map((c) => c.event);
    expect(events("party")).toEqual(["party", "wedding"]);
    expect(events("matrimonio")).toEqual(["wedding", "party"]);
    for (const bad of ["x", "", ["party"], undefined, 3, "PARTY"]) expect(events(bad)).toEqual(["wedding", "party"]);
    const one = page({ people: [person("a", "Anna")] }, { people: ["a"], party: null });
    expect(build(one, { invito: "party" })!.invitations.map((c) => c.event)).toEqual(["wedding"]);
  });

  it("the page comes first when somebody answered, answers are closed or a gift outcome is there", () => {
    const answered = page({ people: [person("a", "Anna", { status: "yes" }), person("l", "Luca", { party_only: true })] });
    expect(build(answered)).toMatchObject({ arrival: "page", answered: true });
    const writtenByCouple = page({ people: [person("a", "Anna", { answered_at: "2027-04-01T10:00:00Z" })] }, { people: ["a"], party: null });
    expect(build(writtenByCouple)).toMatchObject({ arrival: "page", answered: true });
    const closed = page({ deadline: { on: "2027-04-30", closed: true } });
    expect(build(closed)).toMatchObject({ arrival: "page", answered: true, deadlineLine: null });
    expect(build(page(), { esito: "preso" })).toMatchObject({ arrival: "page", answered: false });
  });

  it("after the wedding day the page comes first; the invitation is still there to see again", () => {
    expect(build(page({ date: "2027-05-01" }))!.arrival).toBe("invite");
    const after = build(page({ date: "2027-04-30" }))!;
    expect(after.arrival).toBe("page");
    expect(after.invitations).toHaveLength(2);
  });

  it("applies the couple's order to the page and to the invitations, without touching the stored one", () => {
    const base = page({}, { first: 2 });
    const r = build(base)!;
    expect(r.couple).toEqual(["Tito", "Jolanda"]);
    expect(r.invitations[0].couple).toEqual(["Tito", "Jolanda"]);
    expect(base.couple).toEqual(["Jolanda", "Tito"]);
    expect(build(page())!.couple).toEqual(["Jolanda", "Tito"]);
  });

  it("is null (today's page) with no partner name, no people for any part, or a broken input", () => {
    expect(build(page({ couple: [null, " "] }))).toBeNull();
    expect(build(page({}, { people: ["zz"] }))).toBeNull();
    expect(build({ ...page(), people: null } as unknown as RsvpPageData)).toBeNull();
  });
});
