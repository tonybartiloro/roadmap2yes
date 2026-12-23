import type { LatestSent, SentCopy, SentEmail } from "@/domain/invites/sent";
import type { GuestView } from "@/features/guests/data";
import type { Recipient, RsvpLink, RsvpSnapshot } from "@/features/rsvp/view";
import { DEFAULT_SETTINGS, NO_TEXTS } from "../data";
import type { EmailContext } from "./email-plan";
import type { DrawnPart } from "./send-invite";

/** Invented people for the tests of the emails: Anna and Luca are a family, the others are on their own. */

export const DATE = "2027-06-12";
export const PLACE = "Villa Aurora, Siena";
export const SENT_AT = "2026-12-20T10:00:00.000001+00:00";

export const person = (id: string, firstName: string, email: string | null, more: Partial<GuestView> = {}): GuestView => ({
  id,
  firstName,
  lastName: "Prova",
  category: "adult",
  side: null,
  phone: null,
  email,
  notes: null,
  groupId: null,
  tableId: null,
  deletedAt: null,
  version: 1,
  ...more,
});
export const alone = (id: string, name: string): Recipient => ({ kind: "guest", id, name, memberIds: [id] });
export const linkTo = (guestId: string, more: Partial<RsvpLink> = {}): RsvpLink => ({
  id: `link-${guestId}`,
  groupId: null,
  guestId,
  working: true,
  revokedAt: null,
  sharedAt: null,
  inviteAt: null,
  createdAt: SENT_AT,
  ...more,
});

export const emailCopy = (
  guest: { id: string; firstName: string; address: string },
  email: Partial<SentEmail> = {},
  more: Partial<SentCopy> = {},
): SentCopy => ({
  id: `mail-${guest.id}`,
  linkId: `link-${guest.id}`,
  channel: "email",
  email: { service: "smtp", status: "sent", reason: null, subject: "Oggetto", ...email },
  event: "wedding",
  sentAt: SENT_AT,
  sentBy: "u1",
  style: "ceralacca",
  palette: 1,
  couple: ["Jolanda", "Tito"],
  date: DATE,
  time: null,
  place: PLACE,
  people: [{ part: "wedding", guestId: guest.id, firstName: guest.firstName, address: guest.address }],
  ...more,
});

/** The ledger as `loadLatestSent` makes it: an email that failed is only in `emails`. */
export function ledger(copies: readonly SentCopy[] = []): LatestSent {
  const mails = copies.filter((c) => c.channel === "email");
  const book = (list: readonly SentCopy[], of: (c: SentCopy) => string[]) =>
    Object.fromEntries(list.flatMap((c) => of(c).map((id) => [id, c.id])));
  const reached = (c: SentCopy) =>
    c.people.flatMap((p) => (p.guestId && (c.channel !== "email" || p.address) ? [p.guestId] : []));
  const left = copies.filter((c) => c.email?.status !== "failed");
  return {
    copies: left,
    byGuest: book(left, reached),
    ...(mails.length > 0 ? { emails: { copies: mails, byGuest: book(mails, reached) } } : {}),
  };
}

export const FACTS = { date: DATE, place: PLACE, settings: DEFAULT_SETTINGS, texts: NO_TEXTS, responsesUntil: null };
export const context = (
  guests: readonly GuestView[],
  more: { links?: RsvpLink[]; latest?: LatestSent; snapshot?: Partial<RsvpSnapshot>; data?: Partial<EmailContext["data"]> } = {},
): EmailContext => ({
  snapshot: {
    expiresOn: null,
    links: more.links ?? guests.map((g) => linkTo(g.id)),
    resendGuestIds: [],
    responses: [],
    ...more.snapshot,
  },
  now: new Date("2026-12-23T10:00:00Z"),
  guests,
  data: { ...FACTS, ...more.data },
  latest: more.latest ?? ledger(),
});

/** One card as `invite_prepare` gives it. */
export const drawnPart = (id: string, firstName: string, more: Partial<DrawnPart> = {}): DrawnPart => ({
  event: "wedding",
  style: "ceralacca",
  palette: 1,
  couple: ["Jolanda", "Tito"],
  date: DATE,
  time: null,
  place: PLACE,
  phrase: null,
  people: [{ id, first_name: firstName }],
  hash: `hash-${id}`,
  ...more,
});
