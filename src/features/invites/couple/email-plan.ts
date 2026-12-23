import { joinNames, resolveText, type InviteEvent } from "@/domain/invites";
import {
  emailFailedText,
  emailSeen,
  laterThan,
  resendReasons,
  resendReasonText,
  type LatestSent,
  type SentCopy,
} from "@/domain/invites/sent";
import type { GuestView } from "@/features/guests/data";
import {
  formatSharedDay,
  linkOf,
  linkState,
  presenceOf,
  type Recipient,
  type RsvpLink,
  type RsvpSnapshot,
} from "@/features/rsvp/view";
import type { InvitesData } from "../data";
import { textTrouble, type Trouble } from "./email-words";

/**
 * Who gets the invitation by email (FEAT-2026-026, T29, AC13), pure: one job = one address and one card, with what the
 * ledger says of it. The sheet of one person and "Manda a tutti" start from here, so they never disagree; the database
 * decides again at every send (`invite_email_claim`).
 */

export type EmailState =
  | "new"
  /** It did not leave: it can go again. */
  | "failed"
  /** It did not leave because this very address refuses emails: to be corrected first. */
  | "refused"
  /** One is leaving right now. */
  | "leaving"
  | "uncertain"
  | "sent"
  /** Got it, with data that changed since (AC12), or at another address (BR11). */
  | "outdated"
  /** Got it in chat, on this link. */
  | "chat"
  /** Written wrong: the database would refuse it. */
  | "invalid";

export type EmailJob = Readonly<{
  /** Same for the same address and card, before and after a send. */
  key: string;
  recipient: Recipient;
  /** Null = no link yet: to be created before (BR10). */
  linkId: string | null;
  event: InviteEvent;
  /** Who the request names; `ids` = everybody with this address on this card, who get ONE email. */
  guestId: string;
  ids: readonly string[];
  /** First names of `ids`. */
  names: string;
  to: string;
  state: EmailState;
  /** Why it is `outdated` or did not leave, in words. */
  why: string | null;
  /** When the last one left, for `sent`, `outdated`, `chat` and `uncertain`. */
  at: string | null;
  /** `after` of the request: the last email the partner sees for this address. */
  after: string | null;
  /** How many names are on this card: over 12 they get small. */
  onCard: number;
  /** With `failed` and `refused`: what she had before that one, which is still there. */
  kept?: Standing;
}>;
type Standing = Readonly<{ state: "new" | "sent" | "outdated" | "chat"; why: string | null; at: string | null }>;

/** What the ledger says of one address, in the words of AC16. */
export function emailStatusText(job: Pick<EmailJob, "state" | "why" | "at">): string {
  const day = job.at ? formatSharedDay(job.at) : "";
  switch (job.state) {
    case "sent":
      return `Inviata il ${day}`;
    case "chat":
      return `Ha già l'invito in chat, dal ${day}`;
    case "outdated":
      return `Da rimandare: ${job.why}`;
    case "failed":
    case "refused":
      return `Non partita: ${job.why}`;
    case "uncertain":
      return "Non sappiamo se è partita";
    case "leaving":
      return "Sta partendo adesso: aspetta che finisca";
    case "invalid":
      return "L'indirizzo non è scritto bene: correggilo nella scheda";
    case "new":
      return "Non ancora mandata";
  }
}

/** The people of one card of whom nobody has an address. */
export type WithoutAddress = Readonly<{ recipient: Recipient; event: InviteEvent; people: readonly GuestView[] }>;

export type EmailContext = Readonly<{
  snapshot: RsvpSnapshot;
  now: Date;
  guests: readonly GuestView[];
  data: Pick<InvitesData, "date" | "place" | "settings" | "texts">;
  latest: LatestSent;
}>;

/** The rule of `invite_email_claim`: stricter than the guest list, one address and nothing around it. */
const ADDRESS =
  /^[^@\s<>",;:()[\]\\\u0001-\u001F\u007F-\u009F]+@[^@\s<>",;:()[\]\\\u0001-\u001F\u007F-\u009F]+\.[^@\s<>",;:()[\]\\\u0001-\u001F\u007F-\u009F]+$/;

/** This recipient had a link that was revoked: a new one is the couple's choice ("Nuovo link"), never the app's. */
export const hadLink = (recipient: Recipient, links: readonly RsvpLink[]): boolean =>
  links.some(
    (l) =>
      l.revokedAt !== null &&
      (recipient.kind === "group"
        ? l.groupId === recipient.id
        : recipient.kind === "split"
          ? l.splitId === recipient.id || (recipient.linkGuestId != null && l.guestId === recipient.linkGuestId)
          : l.guestId === recipient.id),
  );

/** `missing`: never had one, the app can create it. `dead`: it stopped working or was revoked. */
export function linkFor(
  recipient: Recipient,
  snapshot: RsvpSnapshot,
  now: Date,
): Readonly<{ kind: "ready"; id: string } | { kind: "missing" | "dead" | "expired" }> {
  const state = linkState(recipient, snapshot, now);
  if (state.kind === "expired") return { kind: "expired" };
  const link = linkOf(recipient, snapshot.links);
  if (link?.working) return { kind: "ready", id: link.id };
  return link === null && state.kind === "none" && !hadLink(recipient, snapshot.links)
    ? { kind: "missing" }
    : { kind: "dead" };
}

const cleanAddress = (guest: GuestView): string => guest.email?.trim() ?? "";

const newest = (copies: readonly SentCopy[]): SentCopy | null =>
  copies.reduce<SentCopy | null>((best, copy) => (best && !laterThan(copy.sentAt, best.sentAt) ? best : copy), null);

/** The ledger of one address: the first that applies, in the order in which the database would refuse. */
function stateOf(
  input: { ids: readonly string[]; to: string; linkId: string | null; after: string | null; people: readonly GuestView[] },
  ctx: EmailContext,
): Pick<EmailJob, "state" | "why" | "at" | "kept"> {
  const { ids, to, linkId, after, people } = input;
  const { latest } = ctx;
  if (!ADDRESS.test(to)) return { state: "invalid", why: null, at: null };
  const byGuest = Object.fromEntries(ids.flatMap((id) => (latest.byGuest[id] ? [[id, latest.byGuest[id]!]] : [])));
  const got = newest(latest.copies.filter((copy) => Object.values(byGuest).includes(copy.id)));
  const last = latest.emails?.copies.find((copy) => copy.id === after) ?? null;
  if (last?.email?.status === "claimed") return { state: "leaving", why: null, at: last.sentAt };
  const uncertain = [last, got].find((copy) => copy?.email?.status === "uncertain");
  if (uncertain) return { state: "uncertain", why: null, at: uncertain.sentAt };
  const failed = last?.email?.status === "failed" ? last : null;
  const refused =
    failed?.email?.reason === "address" &&
    failed.people.some((p) => p.address?.trim().toLowerCase() === to.toLowerCase());
  const why = failed ? emailFailedText(failed.email!.reason) : null;
  const kept = standing(got, linkId, byGuest, people, ctx);
  if (failed && !(got && laterThan(got.sentAt, failed.sentAt))) {
    return { state: refused ? "refused" : "failed", why, at: null, kept };
  }
  return kept;
}

/** What the last invitation that did reach somebody (`got`) is worth now. */
function standing(
  got: SentCopy | null,
  linkId: string | null,
  byGuest: Record<string, string>,
  people: readonly GuestView[],
  { latest, data }: EmailContext,
): Standing {
  // a new link starts as not sent (BR16)
  if (!got || linkId === null || got.linkId !== linkId) return { state: "new", why: null, at: null };
  const reasons = resendReasons({
    people,
    facts: {
      date: data.date,
      place: data.place,
      ceremonyTime: data.settings.ceremonyTime,
      partyTime: data.settings.partyTime,
    },
    latest: { ...latest, byGuest },
    linkId,
  });
  if (reasons.length > 0) {
    return { state: "outdated", why: reasons.map(resendReasonText).join(" · "), at: got.sentAt };
  }
  return { state: got.channel === "email" ? "sent" : "chat", why: null, at: got.sentAt };
}

/** The addresses of one recipient, wedding first; an address twice on the same card is one email (AC14). */
export function recipientEmails(
  recipient: Recipient,
  ctx: EmailContext,
): { jobs: EmailJob[]; without: WithoutAddress[] } {
  const byId = new Map(ctx.guests.map((g) => [g.id, g]));
  const people = recipient.memberIds.flatMap((id) => byId.get(id) ?? []);
  const link = linkFor(recipient, ctx.snapshot, ctx.now);
  const linkId = link.kind === "ready" ? link.id : null;
  const jobs: EmailJob[] = [];
  const without: WithoutAddress[] = [];
  for (const event of ["wedding", "party"] as const) {
    const card = people.filter((g) => (g.partyOnly === true) === (event === "party"));
    if (card.length === 0) continue;
    const byAddress = new Map<string, GuestView[]>();
    for (const guest of card) {
      const key = cleanAddress(guest).toLowerCase();
      if (key) byAddress.set(key, [...(byAddress.get(key) ?? []), guest]);
    }
    if (byAddress.size === 0) without.push({ recipient, event, people: card });
    for (const [address, sharing] of byAddress) {
      const first = sharing[0]!;
      const ids = sharing.map((g) => g.id);
      const to = cleanAddress(first);
      const after = emailSeen(first, people, ctx.latest);
      jobs.push({
        key: `${recipient.kind}:${recipient.id}:${event}:${address}`,
        recipient,
        linkId,
        event,
        guestId: first.id,
        ids,
        names: joinNames(sharing.map((g) => g.firstName)),
        to,
        after,
        onCard: card.length,
        ...stateOf({ ids, to, linkId, after, people }, ctx),
      });
    }
  }
  return { jobs, without };
}

/** Why somebody is left out of "Manda a tutti", in the order they are shown. */
export const OUT_REASONS = [
  "no_address",
  "invalid",
  "text",
  "sent",
  "chat",
  "outdated",
  "leaving",
  "declined",
  "uncertain",
  "link",
] as const;
export type OutReason = (typeof OUT_REASONS)[number];
export const OUT_LABEL: Readonly<Record<OutReason, string>> = {
  no_address: "Senza indirizzo",
  invalid: "Indirizzo da correggere",
  text: "Testo da completare",
  sent: "Già inviata",
  chat: "Già mandato in chat",
  outdated: "Da rimandare",
  leaving: "Sta partendo adesso",
  declined: "Hanno detto No",
  uncertain: "Non sappiamo se è partita",
  link: "Il link non funziona più",
};

export type EmailPlan = Readonly<{
  /** Who gets it: never had it, or it did not leave. */
  jobs: readonly EmailJob[];
  /** Left out unless the couple asks: they have an invitation already. */
  outdated: readonly EmailJob[];
  chat: readonly EmailJob[];
  /** One entry per address, or per card or recipient when there is none. */
  out: readonly Readonly<{ reason: OutReason; key: string; names: string; to: string | null }>[];
  /** One per event whose words lack a datum, if somebody waits for it (BR5): what to fix, and where. */
  troubles: readonly Trouble[];
  /** The same by event, whoever waits: null = its words can be composed. */
  words: Readonly<Record<InviteEvent, Trouble | null>>;
  /** Nobody can be sent anything: the links are over (BR10). */
  expired: boolean;
}>;

/** A text of the event that cannot be composed now: the same check as the server, made before starting. */
function wordsTrouble(event: InviteEvent, { data }: EmailContext): Trouble | null {
  const wedding = event === "wedding";
  const there = (value: string | null) => (value ? "x" : null);
  const time = wedding ? data.settings.ceremonyTime : data.settings.partyTime;
  const values = { nomi: "x", vi: "vi", sposi: "x", data: there(data.date), ora: there(time), luogo: there(data.place) } as const;
  for (const field of ["phrase", "subject", "email"] as const) {
    const text = resolveText(event, field, data.texts[event][field].value, values);
    if (!text.ok) return textTrouble({ event, field, missing: text.missing, invalid: null });
  }
  return null;
}

/** Her place in "Manda a tutti": who had it already keeps it, whatever became of a second email (AC13). */
function placeOf(job: EmailJob): EmailJob {
  const { kept, state } = job;
  if (!kept || kept.state === "new") return job;
  if (state === "refused" && kept.state === "outdated") return job;
  return state === "failed" || state === "refused" ? { ...job, ...kept } : job;
}

export function emailPlan(recipients: readonly Recipient[], ctx: EmailContext): EmailPlan {
  const jobs: EmailJob[] = [];
  const outdated: EmailJob[] = [];
  const chat: EmailJob[] = [];
  const out: EmailPlan["out"][number][] = [];
  const names = new Map(ctx.guests.map((g) => [g.id, g.firstName]));
  const words = { wedding: wordsTrouble("wedding", ctx), party: wordsTrouble("party", ctx) };
  const troubles = new Set<Trouble>();
  let expired = false;
  for (const recipient of recipients) {
    const all = joinNames(recipient.memberIds.flatMap((id) => names.get(id) ?? []));
    const whole = (reason: OutReason) =>
      out.push({ reason, key: `${recipient.kind}:${recipient.id}`, names: all, to: null });
    const link = linkFor(recipient, ctx.snapshot, ctx.now);
    if (link.kind === "expired") {
      expired = true;
      continue;
    }
    if (link.kind === "dead") {
      whole("link");
      continue;
    }
    if (recipient.memberIds.every((id) => presenceOf(id, ctx.snapshot.responses) === "no")) {
      whole("declined");
      continue;
    }
    const mine = recipientEmails(recipient, ctx);
    for (const { event, people } of mine.without) {
      out.push({
        reason: "no_address",
        key: `${recipient.kind}:${recipient.id}:${event}`,
        names: joinNames(people.map((p) => p.firstName)),
        to: null,
      });
    }
    for (const job of mine.jobs.map(placeOf)) {
      const { key, state, names: who, to } = job;
      const list = state === "new" || state === "failed" ? jobs : state === "outdated" ? outdated : state === "chat" ? chat : null;
      const trouble = list ? words[job.event] : null;
      if (trouble && list !== null) {
        troubles.add(trouble);
        out.push({ reason: "text", key, names: who, to });
        continue;
      }
      list?.push(job);
      if (state !== "new" && state !== "failed") {
        out.push({ reason: state === "refused" ? "invalid" : state, key, names: who, to });
      }
    }
  }
  return { jobs, outdated, chat, out, troubles: [...troubles], words, expired };
}

const invitesEmailed = (latest: LatestSent): number =>
  new Set(latest.emails?.copies.flatMap((copy) => (copy.email?.status === "failed" ? [] : [copy.linkId ?? copy.id])))
    .size;
/** Nobody got it by email yet: the couple is told to try with somebody made up. */
export const neverEmailed = (latest: LatestSent): boolean => invitesEmailed(latest) === 0;
/**
 * What is left is a run to resume, whoever started it and on whatever phone. One invitation alone is the trial the app
 * itself suggests, not a run; the words change, what is sent does not.
 */
export const emailsStarted = (latest: LatestSent): boolean => invitesEmailed(latest) > 1;
