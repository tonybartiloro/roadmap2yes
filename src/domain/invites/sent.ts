import { buildInviteContent, type InviteContent } from "./content";
import { todayInRome } from "@/lib/dates/plain-date";
import { clockIt, formatDateIt } from "./dates";
import { cleanName, joinNames, viWord } from "./names";
import type { InviteEvent, PaletteNumber, StyleId } from "./styles";
import { renderTemplate, resolveTextForPage } from "./texts";

/**
 * What was sent (FEAT-2026-026, T20), pure: a stored copy back to the card and the text that left (AC18, BR12), when
 * an invitation is "Da rimandare" and why (AC12), and the one mark of a recipient (AC16).
 */

export type SentPerson = Readonly<{
  part: InviteEvent;
  /** Null, with everything else, = "Elimina definitivamente" (BR12). */
  guestId: string | null;
  firstName: string | null;
  /** Address used by an email; always null in chat. */
  address: string | null;
}>;

/** What "Da rimandare" compares (`invite_sent_latest`). */
export type SentCopy = Readonly<{
  id: string;
  /** Null = the link is gone. */
  linkId: string | null;
  channel: "video" | "message";
  /** In a mixed invitation the wedding's. */
  event: InviteEvent;
  sentAt: string;
  sentBy: string;
  style: StyleId;
  palette: PaletteNumber;
  couple: readonly string[];
  date: string | null;
  /** `HH:MM`. */
  time: string | null;
  place: string | null;
  /** Everybody, in the order of the names: the wedding's people first, then the party's. */
  people: readonly SentPerson[];
}>;

/** A copy of the archive (`invite_sent_list`), with its texts. */
export type SentInvite = SentCopy &
  Readonly<{
    phrase: string;
    /** Template with its placeholders, or the text edited by hand. Both null = edited, then removed with a person. */
    message: string | null;
    messageText: string | null;
  }>;

// ---------------------------------------------------------------- the copy as it was

const deletedText = (n: number): string => (n === 1 ? "1 persona eliminata" : `${n} persone eliminate`);

/** Names as sent; the people deleted for good are counted once, where the first of them was. */
export function sentNames(people: readonly SentPerson[]): string[] {
  const deleted = people.filter((p) => p.firstName === null).length;
  const first = people.findIndex((p) => p.firstName === null);
  return people.flatMap((p, i) => {
    if (p.firstName !== null) return [cleanName(p.firstName)];
    return i === first ? [deletedText(deleted)] : [];
  });
}

const partOf = (copy: SentCopy, part: InviteEvent) => copy.people.filter((p) => p.part === part);

/** The card as it left, from the copy alone: what the scenes draw. Null only for a copy without a couple. */
export function sentContent(copy: SentInvite): InviteContent | null {
  const people = partOf(copy, copy.event);
  const content = buildInviteContent({
    event: copy.event,
    // already in order: the position keeps it, the category is not in the copy
    people: sentNames(people).map((firstName, position) => ({ firstName, category: "adult", position })),
    partner1: copy.couple[0] ?? null,
    partner2: copy.couple[1] ?? null,
    date: copy.date,
    time: copy.time,
    place: copy.place,
    style: copy.style,
    palette: copy.palette,
  });
  if (!content) return null;
  // two people deleted are one entry in the names but still two people
  const values = { ...content.values, vi: viWord(people.length) };
  return {
    ...content,
    values,
    phrase: resolveTextForPage(copy.event, "phrase", copy.phrase, values, content.couple.length),
  };
}

/** Stands where the private address was: a copy never has it. */
export const LINK_PLACE = "[link]";

/** In place of a text that `sentMessage` has no more. */
export const TEXT_REMOVED = "Il testo non c'è più: conteneva il nome di una persona eliminata.";

/** The message as it left, without the link. Null = removed with a person deleted for good: `TEXT_REMOVED`. */
export function sentMessage(copy: SentInvite): string | null {
  if (copy.messageText !== null) return copy.messageText.replaceAll("{link}", LINK_PLACE);
  const content = copy.message === null ? null : sentContent(copy);
  if (copy.message === null || content === null) return null;
  // `renderTemplate` knows only the couple's placeholders: these two wait as private-use characters
  const template = copy.message.replaceAll("{link}", "\uE000").replaceAll("{nomi_party}", "\uE001");
  return renderTemplate(template, content.values)
    .text.replaceAll("\uE000", () => LINK_PLACE)
    .replaceAll("\uE001", () => joinNames(sentNames(partOf(copy, "party"))));
}

// ---------------------------------------------------------------- "Da rimandare"

export type CurrentPerson = Readonly<{ id: string; firstName: string; partyOnly?: boolean }>;
export type CurrentFacts = Readonly<{
  date: string | null;
  place: string | null;
  ceremonyTime: string | null;
  partyTime: string | null;
}>;

/** The last send of every live person, of any channel: `byGuest` is guest id -> copy id; `copies` newest first. */
export type LatestSent = Readonly<{ copies: readonly SentCopy[]; byGuest: Readonly<Record<string, string>> }>;

/** What the guest received and is no longer so; null = it was "da confermare" or not there. */
export type ResendReason =
  | Readonly<{ kind: "event"; had: InviteEvent }>
  | Readonly<{ kind: "date"; had: string | null }>
  | Readonly<{ kind: "place"; had: string | null }>
  | Readonly<{ kind: "time"; had: string | null }>
  | Readonly<{ kind: "names" }>
  | Readonly<{ kind: "missing"; name: string }>;

export function resendReasonText(reason: ResendReason): string {
  switch (reason.kind) {
    case "event":
      return reason.had === "party" ? "Aveva l'invito al party" : "Aveva l'invito al matrimonio";
    case "date":
      return `Aveva la data ${formatDateIt(reason.had) ?? "da confermare"}`;
    case "place":
      return `Aveva il luogo ${reason.had ?? "da confermare"}`;
    case "time": {
      const clock = clockIt(reason.had);
      return clock === null ? "Non aveva l'ora" : `Aveva le ore ${clock}`;
    }
    case "names":
      return "I nomi sono cambiati";
    case "missing":
      return `Non c'era ${reason.name}`;
  }
}

const clean = (value: string | null): string | null => (value === null ? null : cleanName(value) || null);
const sameNames = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.toSorted().join("\n") === b.toSorted().join("\n");

function namesReason(copy: SentCopy, people: readonly CurrentPerson[], event: InviteEvent): ResendReason | null {
  const isDrawn = (p: CurrentPerson) => (p.partyOnly === true) === (event === "party");
  const now = people.filter(isDrawn);
  const then = partOf(copy, copy.event);
  const same = sameNames(
    now.map((p) => cleanName(p.firstName)),
    then.map((p) => cleanName(p.firstName ?? "")),
  );
  const known = new Set(copy.people.map((p) => p.guestId));
  const drawnThen = new Map(then.map((p) => [p.guestId, p.firstName]));
  // The party people of a mixed invitation are not on the card: only someone new behind the link counts (BR11).
  const added = [
    ...(same ? [] : now.filter((p) => !drawnThen.has(p.id))),
    ...people.filter((p) => !isDrawn(p) && !known.has(p.id)),
  ];
  if (same && added.length === 0) return null;
  const othersAsBefore =
    same ||
    sameNames(
      now.filter((p) => drawnThen.has(p.id)).map((p) => cleanName(p.firstName)),
      then.map((p) => cleanName(p.firstName ?? "")),
    );
  return added.length === 1 && othersAsBefore
    ? { kind: "missing", name: cleanName(added[0]!.firstName) }
    : { kind: "names" };
}

function compare(copy: SentCopy, people: readonly CurrentPerson[], facts: CurrentFacts): ResendReason[] {
  const event: InviteEvent = people.some((p) => p.partyOnly !== true) ? "wedding" : "party";
  const reasons: ResendReason[] = [];
  if (copy.event !== event) reasons.push({ kind: "event", had: copy.event });
  if (copy.date !== facts.date) reasons.push({ kind: "date", had: copy.date });
  if (clean(copy.place) !== clean(facts.place)) reasons.push({ kind: "place", had: clean(copy.place) });
  // the hours of two different events are not a change
  const time = event === "wedding" ? facts.ceremonyTime : facts.partyTime;
  if (copy.event === event && clockIt(copy.time) !== clockIt(time)) reasons.push({ kind: "time", had: copy.time });
  const names = namesReason(copy, people, event);
  if (names) reasons.push(names);
  return reasons;
}

/**
 * Why the invitation of these people (ONE recipient, live people only) is to be sent again: the last send of each,
 * when it is a video, against the data of now. Names count, not their order; style, colours and phrases never do
 * (AC12). Empty = nothing to send again, also after "Manda solo il messaggio" (the link shows the data of now) or a
 * send without a copy.
 * `linkId` = the link in use: what left with it explains better than an older video of one of them.
 */
export function resendReasons(input: {
  people: readonly CurrentPerson[];
  facts: CurrentFacts;
  latest: LatestSent;
  linkId?: string | null;
}): ResendReason[] {
  const { people, latest, linkId } = input;
  const ids = new Set(people.flatMap((p) => latest.byGuest[p.id] ?? []));
  const copies = latest.copies.filter((copy) => copy.channel === "video" && ids.has(copy.id));
  const own = (copy: SentCopy) => linkId != null && copy.linkId === linkId;
  const found = [...copies.filter(own), ...copies.filter((copy) => !own(copy))].flatMap((copy) =>
    compare(copy, people, input.facts),
  );
  // one reason per datum: the first copy speaks; "missing" is a way of saying "names"
  const topic = (r: ResendReason) => (r.kind === "missing" ? "names" : r.kind);
  return found.filter((reason, i) => found.findIndex((other) => topic(other) === topic(reason)) === i);
}

/**
 * BR11: the email went to an address that is not the person's any more. Release 4 uses it. No address now, or a send
 * in chat, is not a change: there is nowhere to send again.
 */
export function addressChanged(sentTo: string | null, current: string | null): boolean {
  const was = clean(sentTo)?.toLowerCase();
  const is = clean(current)?.toLowerCase();
  return was !== undefined && is !== undefined && was !== is;
}

// ---------------------------------------------------------------- one mark

/** State of the link of a recipient: the shape of `LinkState` in `features/rsvp/view`. */
export type LinkMark =
  | Readonly<{ kind: "expired"; on: string }>
  | Readonly<{ kind: "shared"; sharedAt: string; withoutInvite?: true }>
  | Readonly<{ kind: "to_share" }>
  | Readonly<{ kind: "resend" }>
  | Readonly<{ kind: "none" }>;

/** Release 4: what is left to say about the emails of the recipient. */
export type EmailMark = Readonly<{ kind: "email_failed"; reason: string }> | Readonly<{ kind: "email_uncertain" }>;

export type RecipientMark =
  | Readonly<{ kind: "expired"; on: string }>
  /** "Il link non funziona più": needs a new link, not a new send. */
  | Readonly<{ kind: "link_dead" }>
  /** "Da rimandare": the link is good. */
  | Readonly<{ kind: "resend"; reasons: readonly ResendReason[]; sharedAt: string }>
  | EmailMark
  | Readonly<{ kind: "shared"; sharedAt: string; withoutInvite?: true }>
  | Readonly<{ kind: "to_share" }>
  | Readonly<{ kind: "none" }>;

/**
 * The ONE mark of a recipient, so of each of its people (AC16): a link that cannot be used, Da rimandare, Non partita,
 * Non sappiamo se è partita, Condiviso. "Da rimandare" needs an invitation sent on the link in use: a new link, or one
 * shared without the invitation, starts as not sent (BR16).
 */
export function recipientMark(input: {
  link: LinkMark;
  reasons: readonly ResendReason[];
  email?: EmailMark | null;
}): RecipientMark {
  const { link, reasons, email } = input;
  if (link.kind === "expired") return { kind: "expired", on: link.on };
  if (link.kind === "resend") return { kind: "link_dead" };
  if (link.kind === "shared" && !link.withoutInvite && reasons.length > 0) {
    return { kind: "resend", reasons, sharedAt: link.sharedAt };
  }
  return email ?? link;
}

/**
 * What an empty archive means: `never` = nothing was sent; `no_copy` = the invitation was sent before copies existed
 * (release 2), so there is nothing to reopen. `inviteAt` = `rsvp_links.invite_at` of the link in use.
 */
export const emptyArchive = (inviteAt: string | null | undefined): "never" | "no_copy" =>
  inviteAt ? "no_copy" : "never";

/** The empty archive of `no_copy`, with the day of the send in Italy ("14 giugno"). */
export function noCopyText(inviteAt: string): string {
  const day = (formatDateIt(todayInRome(new Date(inviteAt))) ?? "").replace(/ \d{4}$/, "");
  return `Mandato il ${day}. Di questo invio non c'è una copia da rivedere.`;
}
