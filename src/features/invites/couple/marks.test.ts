import { describe, expect, it } from "vitest";
import type { LatestSent, SentCopy } from "@/domain/invites/sent";
import type { GuestView } from "@/features/guests/data";
import type { Recipient, RsvpLink, RsvpSnapshot } from "@/features/rsvp/view";
import { DEFAULT_SETTINGS, NO_TEXTS, type InvitesData } from "../data";
import { inviteRows, markReason, markText } from "./marks";

const NOW = new Date("2026-12-23T10:00:00Z");
const person = (id: string, firstName: string): GuestView =>
  ({ id, firstName, lastName: "Prova", category: "adult", deletedAt: null, version: 1 }) as GuestView;
const guests = [person("a", "Anna"), person("l", "Luca")];
const family: Recipient = { kind: "group", id: "g", name: "Famiglia Prova", memberIds: ["a", "l"] };
const link: RsvpLink = {
  id: "link-1",
  groupId: "g",
  guestId: null,
  working: true,
  revokedAt: null,
  sharedAt: "2026-12-20T10:00:00Z",
  inviteAt: "2026-12-20T10:00:00Z",
  createdAt: "2026-12-01T10:00:00Z",
};
const copy: SentCopy = {
  id: "copy-1",
  linkId: "link-1",
  channel: "video",
  event: "wedding",
  sentAt: "2026-12-20T10:00:00Z",
  sentBy: "u1",
  style: "ceralacca",
  palette: 1,
  couple: ["Jolanda", "Tito"],
  date: "2027-06-12",
  time: null,
  place: "Villa Aurora, Siena",
  people: [
    { part: "wedding", guestId: "a", firstName: "Anna", address: null },
    { part: "wedding", guestId: "l", firstName: "Luca", address: null },
  ],
};
const latest: LatestSent = { copies: [copy], byGuest: { a: "copy-1", l: "copy-1" } };
const data: InvitesData = {
  settings: DEFAULT_SETTINGS,
  texts: NO_TEXTS,
  date: "2027-06-12",
  datePeriod: false,
  place: "Villa Aurora, Siena",
  openLinkIds: ["link-1"],
};
const row = (
  over: {
    data?: Partial<InvitesData>;
    links?: RsvpLink[];
    snapshot?: Partial<RsvpSnapshot>;
    latest?: LatestSent;
    guests?: GuestView[];
  } = {},
) =>
  inviteRows({
    recipients: [family],
    snapshot: { expiresOn: null, links: over.links ?? [link], resendGuestIds: [], responses: [], ...over.snapshot },
    now: NOW,
    guests: over.guests ?? guests,
    data: { ...data, ...over.data },
    latest: over.latest ?? latest,
  }).get("group:g")!;
const words = (r: ReturnType<typeof row>) => [markText(r.mark), markReason(r.mark)];

describe("inviteRows", () => {
  it("sent and nothing changed: only Condiviso", () => {
    expect(words(row())).toEqual(["Condiviso il 20 dicembre", null]);
    expect(row()).toMatchObject({ sendable: true, archived: true });
  });

  it("the date and a name changed: Da rimandare with every reason; the link stays good (AC12)", () => {
    const changed = row({ data: { date: "2027-06-19" }, guests: [person("a", "Anna"), person("l", "Leo")] });
    expect(words(changed)).toEqual(["Da rimandare", "Aveva la data 12 giugno 2027 · I nomi sono cambiati"]);
    expect(changed.sendable).toBe(true);
  });

  it("the hour of the choices counts too", () => {
    const later = row({ data: { settings: { ...DEFAULT_SETTINGS, ceremonyTime: "16:30" } } });
    expect(words(later)).toEqual(["Da rimandare", "Non aveva l'ora"]);
  });

  it("after a message alone there is nothing to send again", () => {
    const message = { ...latest, copies: [{ ...copy, channel: "message" as const }] };
    expect(row({ data: { date: null }, latest: message }).mark.kind).toBe("shared");
  });

  describe("emails (AC16)", () => {
    const mailTo = (id: string, status: "sent" | "failed" | "uncertain"): SentCopy => ({
      ...copy,
      id: `mail-${id}`,
      channel: "email",
      email: { service: "smtp", status, reason: status === "sent" ? null : "later", subject: "Oggetto" },
      sentAt: "2026-12-21T10:00:00Z",
      people: copy.people.map((p) => ({ ...p, address: p.guestId === id ? `${id}@example.test` : null })),
    });
    /** Anna and Luca, each with their own email; `before` = the video of the family, if there was one. */
    const mails = (a: "sent" | "failed" | "uncertain", l: "sent" | "failed" | "uncertain", before = true): LatestSent => {
      const both = [mailTo("a", a), mailTo("l", l)];
      const left = both.filter((m) => m.email!.status !== "failed");
      return {
        copies: [...left, ...(before ? [copy] : [])],
        byGuest: {
          ...(before ? latest.byGuest : {}),
          ...Object.fromEntries(left.map((m) => [m.id.slice(5), m.id])),
        },
        emails: { copies: both, byGuest: { a: "mail-a", l: "mail-l" } },
      };
    };

    it("one mark, in the order: Da rimandare, Non partita, Non sappiamo se è partita, Condiviso", () => {
      const worst = mails("failed", "uncertain");
      expect(words(row({ latest: worst, data: { date: "2027-06-19" } }))[0]).toBe("Da rimandare");
      expect(words(row({ latest: worst }))).toEqual(["Non partita", "Il servizio di posta era occupato"]);
      expect(words(row({ latest: mails("sent", "uncertain") }))).toEqual(["Non sappiamo se è partita", null]);
      expect(words(row({ latest: mails("sent", "sent") }))).toEqual(["Condiviso il 20 dicembre", null]);
    });

    it("never sent, and the only email failed: the archive has it, the link is still to be sent", () => {
      const one = row({
        latest: mails("failed", "failed", false),
        data: { openLinkIds: [] },
        links: [{ ...link, sharedAt: null, inviteAt: null }],
      });
      expect(one).toMatchObject({ archived: true, sent: false, mark: { kind: "email_failed" } });
    });

    it("emailable: an address, and a link or the first one to create; never after a revoked one", () => {
      const withMail = [{ ...person("a", "Anna"), email: "a@example.test" }, person("l", "Luca")];
      expect(row().emailable).toBe(false);
      expect(row({ guests: withMail }).emailable).toBe(true);
      expect(row({ guests: withMail, links: [] }).emailable).toBe(true);
      expect(row({ guests: withMail, links: [{ ...link, revokedAt: "2026-12-21T10:00:00Z", working: false }] }).emailable).toBe(false);
    });
  });

  it("a link that stopped working is another mark, whatever changed; its archive is still there", () => {
    const dead = row({ links: [], snapshot: { resendGuestIds: ["a", "l"] }, data: { date: null } });
    expect(words(dead)).toEqual(["Il link non funziona più", null]);
    expect(dead).toMatchObject({ sendable: false, archived: true });
  });

  it("only opened by a download: not sent, also when the link was shared before the invitations (REV3-7)", () => {
    const none: LatestSent = { copies: [], byGuest: {} };
    const opened = { latest: none, data: { openLinkIds: [] } };
    const fresh = row({ ...opened, links: [{ ...link, sharedAt: null }] });
    expect(words(fresh)).toEqual(["Da condividere", null]);
    expect(fresh).toMatchObject({ sent: false, archived: false, sendable: true });
    const old = row(opened);
    expect(words(old)).toEqual(["Condiviso il 20 dicembre, senza invito", null]);
    expect(old).toMatchObject({ sent: false, archived: false, state: { withoutInvite: true } });
  });

  it("never sent: nothing in the archive; sent before the copies (invite_at only): there is something to say", () => {
    const none: LatestSent = { copies: [], byGuest: {} };
    expect(row({ latest: none, data: { openLinkIds: [] }, links: [{ ...link, sharedAt: null, inviteAt: null }] })).toMatchObject({
      sendable: true,
      archived: false,
      mark: { kind: "to_share" },
    });
    expect(row({ latest: none }).archived).toBe(true);
  });
});
