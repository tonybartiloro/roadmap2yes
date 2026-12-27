import { beforeEach, describe, expect, it, vi } from "vitest";
import type { InvitesData } from "@/features/invites/data";
import { DEFAULT_SETTINGS, NO_TEXTS } from "@/features/invites/data";

const db = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/clock", () => ({ getNow: async () => new Date("2027-01-10T10:00:00Z") }));
vi.mock("@/lib/app-config", () => ({
  readRsvpLinkSecret: () => "x",
  readSiteUrl: () => "https://example.test",
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    ...db,
    auth: { getClaims: async () => ({ data: { claims: { sub: "u1" } } }) },
  }),
}));

import { markSharedAction, unmarkSharedAction } from "./actions";
import { markShared, unmarkShared } from "./data";
import { inviteMessage, planSend, type InviteSendSource, type SendGuest } from "./invite-send";
import { linkState, linkStateText, type Recipient, type RsvpLink, type RsvpSnapshot } from "./view";

const LINK = "00000000-0000-4000-8000-0000000000a1";
const NOW = new Date("2027-06-01T10:00:00Z");

const data = (extra: Partial<InvitesData> = {}): InvitesData => ({
  settings: DEFAULT_SETTINGS,
  texts: NO_TEXTS,
  date: "2027-06-12",
  datePeriod: false,
  place: "Villa dei Cipressi, Fiesole",
  openLinkIds: [],
  ...extra,
});
const guests: SendGuest[] = [
  { id: "g-nina", firstName: "Nina", category: "infant" },
  { id: "g-sofia", firstName: "Sofia", category: "child" },
  { id: "g-marta", firstName: "Marta", category: "adult" },
  { id: "g-luca", firstName: "Luca", category: "adult", partyOnly: true },
];
const source = (extra: Partial<InviteSendSource> = {}): InviteSendSource => ({
  data: data(),
  partnerA: "Jolanda",
  partnerB: "Tito",
  guests,
  ...extra,
});

describe("planSend (AC19, BR1, BR4, BR5)", () => {
  it("names the people of the invitation, adults then children then infants, never the group", () => {
    // `memberIds` come from `recipientsOf`, already in the one order of the names (REV2-4).
    const plan = planSend(source(), ["g-marta", "g-sofia", "g-nina"]);
    expect(plan.kind).toBe("invite");
    if (plan.kind !== "invite") return;
    expect(plan.content.namesText).toBe("Marta, Sofia e Nina");
    expect(plan.content.coupleText).toBe("Jolanda e Tito");
    expect(plan.event).toBe("wedding");
    expect(plan.chat).toBe(
      "Ciao Marta, Sofia e Nina, questo è il nostro invito! Per aprirlo e rispondere:",
    );
  });

  it("a mixed invitation is the wedding's, without the party-only person; only party people: the party's", () => {
    const mixed = planSend(source(), ["g-marta", "g-luca"]);
    expect(mixed.kind === "invite" && mixed.content.namesText).toBe("Marta");
    const party = planSend(source(), ["g-luca"]);
    expect(party.kind === "invite" && party.event).toBe("party");
    expect(party.kind === "invite" && party.chat).toContain("si festeggia");
  });

  it("the music of the event goes with it, and none when the couple chose none", () => {
    const settings = { ...DEFAULT_SETTINGS, weddingMusic: "canone" as const, partyMusic: "promessa" as const };
    const music = (extra: Partial<InvitesData>, who: string) => {
      const plan = planSend(source({ data: data(extra) }), [who]);
      return plan.kind === "invite" ? plan.content.music : plan.kind;
    };
    expect([music({ settings }, "g-marta"), music({ settings }, "g-luca"), music({}, "g-marta")]).toEqual([
      "canone",
      "promessa",
      undefined,
    ]);
  });

  it("uses the couple's order, time, place and chat text of the event", () => {
    const settings = { ...DEFAULT_SETTINGS, firstPartner: 2 as const, ceremonyTime: "16:30" };
    const texts = {
      ...NO_TEXTS,
      wedding: {
        ...NO_TEXTS.wedding,
        chat: { value: "Ciao {nomi}, vi aspettiamo il {data}:", version: 1 },
      },
    };
    const plan = planSend(source({ data: data({ settings, texts }) }), ["g-marta"]);
    expect(plan.kind).toBe("invite");
    if (plan.kind !== "invite") return;
    expect(plan.content.coupleText).toBe("Tito e Jolanda");
    expect(plan.content.timeText).toBe("ore 16.30");
    expect(plan.chat).toBe("Ciao Marta, vi aspettiamo il 12 giugno 2027:");
  });

  it("no name of a partner: today's send, nothing to mark (BR4)", () => {
    expect(planSend(source({ partnerA: null, partnerB: " " }), ["g-marta"])).toEqual({
      kind: "plain",
      why: "no_couple",
    });
    const one = planSend(source({ partnerB: null }), ["g-marta"]);
    expect(one.kind === "invite" && one.content.coupleText).toBe("Jolanda");
  });

  it("missing date or place: the invitation says so and can still go (BR4)", () => {
    const plan = planSend(source({ data: data({ date: null, place: null }) }), ["g-marta"]);
    expect(plan.kind).toBe("invite");
    if (plan.kind !== "invite") return;
    expect(plan.content.dateText).toBe("Data da confermare");
    expect(plan.content.placeKnown).toBe(false);
  });

  it("a text that needs a missing value blocks the send and says which (BR5)", () => {
    const texts = {
      ...NO_TEXTS,
      wedding: { ...NO_TEXTS.wedding, chat: { value: "Il {data} a {luogo}: {nomi}", version: 1 } },
    };
    const plan = planSend(source({ data: data({ texts, date: null, place: null }) }), ["g-marta"]);
    expect(plan).toMatchObject({ kind: "blocked", missing: ["{data}", "{luogo}"] });
  });

  it("nobody among the live people: nothing to name, today's send", () => {
    expect(planSend(source(), ["gone"])).toEqual({ kind: "plain", why: "no_people" });
  });
});

describe("inviteMessage (BR6)", () => {
  const url = "https://example.test/rsvp/abc";
  it("the link comes from the app after the text; the deadline line only while it holds", () => {
    expect(inviteMessage("Ciao Anna:", url, "2027-06-12", NOW)).toBe(
      `Ciao Anna:\n${url}\nRisposte entro il 12 giugno.`,
    );
    expect(inviteMessage("Ciao Anna:", url, "2027-05-30", NOW)).toBe(`Ciao Anna:\n${url}`);
    expect(inviteMessage("Ciao Anna:", url, null, NOW)).toBe(`Ciao Anna:\n${url}`);
  });
});

describe("the sign of a row (AC19)", () => {
  const recipient: Recipient = {
    kind: "guest",
    id: "g-anna",
    name: "Anna Rossi",
    memberIds: ["g-anna"],
  };
  const link = (extra: Partial<RsvpLink>): RsvpLink => ({
    id: LINK,
    groupId: null,
    guestId: "g-anna",
    working: true,
    revokedAt: null,
    sharedAt: "2027-03-12T10:00:00Z",
    createdAt: "2027-01-01T00:00:00Z",
    ...extra,
  });
  const snapshot = (l: RsvpLink): RsvpSnapshot => ({
    expiresOn: null,
    links: [l],
    resendGuestIds: [],
    responses: [],
  });
  const text = (l: RsvpLink) => linkStateText(linkState(recipient, snapshot(l), NOW));

  it("shared before the invitation: 'Condiviso il …, senza invito'; one sign, never two", () => {
    expect(text(link({ inviteAt: null }))).toBe("Condiviso il 12 marzo, senza invito");
  });
  it("shared and sent as an invitation: just 'Condiviso il …'", () => {
    expect(text(link({ inviteAt: "2027-03-12T10:00:01Z" }))).toBe("Condiviso il 12 marzo");
  });
  it("a database without invitations says nothing about it", () => {
    expect(text(link({}))).toBe("Condiviso il 12 marzo");
  });
  it("never shared stays 'Da condividere'", () => {
    expect(text(link({ sharedAt: null, inviteAt: null }))).toBe("Da condividere");
  });
});

describe("the mark through the data layer (BR16)", () => {
  beforeEach(() => db.rpc.mockReset());
  const previous = {
    shared_at: null,
    shared_by: null,
    people: ["00000000-0000-4000-8000-0000000000b1"],
    invite_at: null,
    invite_mark: "2027-01-10T10:00:00.123456+00:00",
  };

  it("an invitation asks for the mark; today's send does not", async () => {
    db.rpc.mockResolvedValue({ data: { previous, invited: true }, error: null });
    await markSharedAction({ linkId: LINK, invite: true });
    await markSharedAction({ linkId: LINK });
    expect(db.rpc.mock.calls[0]![1]).toMatchObject({ p_link_id: LINK, p_invite: true });
    expect(db.rpc.mock.calls[1]![1]).not.toHaveProperty("p_invite");
  });

  it("keeps `previous` whole, with invite_at (even null) and invite_mark", async () => {
    db.rpc.mockResolvedValue({ data: { previous, invited: true }, error: null });
    const result = await markShared(db as never, { linkId: LINK, now: NOW, invite: true });
    expect(result).toEqual({ ok: true, data: { previous, invited: true } });
  });

  it("without the mark (no partner name, or the old code) previous has no invite keys", async () => {
    const bare = { shared_at: null, shared_by: null, people: [] };
    db.rpc.mockResolvedValue({ data: { previous: bare, invited: false }, error: null });
    const result = await markShared(db as never, { linkId: LINK, now: NOW, invite: true });
    expect(result).toEqual({ ok: true, data: { previous: bare, invited: false } });
  });

  it("Annulla hands the whole previous back to the database", async () => {
    db.rpc.mockResolvedValue({
      data: { link_id: LINK, restored: true, invite_at: null },
      error: null,
    });
    expect(await unmarkSharedAction({ linkId: LINK, previous })).toEqual({
      ok: true,
      data: { linkId: LINK },
    });
    expect(db.rpc).toHaveBeenCalledWith("rsvp_unmark_shared", {
      p_link_id: LINK,
      p_previous: previous,
    });
    expect(await unmarkShared(db as never, { linkId: LINK, previous })).toMatchObject({ ok: true });
  });

  it("refuses a previous that is not what the database gave", async () => {
    const result = await unmarkSharedAction({ linkId: LINK, previous: { ...previous, extra: 1 } });
    expect(result).toMatchObject({ ok: false, code: "invalid" });
  });
});
