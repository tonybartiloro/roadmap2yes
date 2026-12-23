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

/** What an email has more than a send in chat. */
export type SentEmail = Readonly<{
  service: "gmail" | "resend" | "smtp";
  /** `claimed` = it is leaving right now; after 2 minutes the database says `uncertain`. */
  status: "claimed" | "sent" | "failed" | "uncertain";
  /** A code, for `failed` and `uncertain` only: `emailFailedText` has the words. */
  reason: string | null;
  /** Template, with "Aggiornato: " in front when it left so. */
  subject: string;
}>;

/** What "Da rimandare" compares (`invite_sent_latest`). */
export type SentCopy = Readonly<{
  id: string;
  /** Null = the link is gone. */
  linkId: string | null;
  channel: "video" | "message" | "email";
  /** With the channel `email`, and only then. */
  email?: SentEmail;
  /** In a mixed invitation the wedding's; of an email, the card that person got. */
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

const UPDATED = "Aggiornato: ";

/** The subject of an email as it left; null in chat. */
export function sentSubject(copy: SentInvite): string | null {
  const content = copy.email ? sentContent(copy) : null;
  if (!copy.email || !content) return null;
  const { subject } = copy.email;
  // the prefix apart: a "{vi}" that opens the couple's own sentence keeps its capital
  return subject.startsWith(UPDATED)
    ? UPDATED + renderTemplate(subject.slice(UPDATED.length), content.values).text
    : renderTemplate(subject, content.values).text;
}

// ---------------------------------------------------------------- "Da rimandare"

export type CurrentPerson = Readonly<{
  id: string;
  firstName: string;
  partyOnly?: boolean;
  /** The address of now, to tell a changed one (BR11). */
  email?: string | null;
}>;
export type CurrentFacts = Readonly<{
  date: string | null;
  place: string | null;
  ceremonyTime: string | null;
  partyTime: string | null;
}>;

type SentBook = Readonly<{ copies: readonly SentCopy[]; byGuest: Readonly<Record<string, string>> }>;
/**
 * The last send of every live person, of any channel: `byGuest` is guest id -> copy id; `copies` newest first. An email
 * that did not leave is not a send: it is only in `emails` (there when there is one), the last email TO each person
 * whatever became of it.
 */
export type LatestSent = SentBook & Readonly<{ emails?: SentBook }>;

/** What the guest received and is no longer so; null = it was "da confermare" or not there. */
export type ResendReason =
  | Readonly<{ kind: "event"; had: InviteEvent }>
  | Readonly<{ kind: "date"; had: string | null }>
  | Readonly<{ kind: "place"; had: string | null }>
  | Readonly<{ kind: "time"; had: string | null }>
  | Readonly<{ kind: "names" }>
  | Readonly<{ kind: "missing"; name: string }>
  /** The email went to an address that is not the person's any more (BR11). */
  | Readonly<{ kind: "address" }>;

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
    case "address":
      return "L'indirizzo è cambiato";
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
    // An email is the card of one part alone: who is on the other one gets another email.
    ...(copy.channel === "email" ? [] : people.filter((p) => !isDrawn(p) && !known.has(p.id))),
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

/** `holders`: the people whose last send is this copy. In a mixed invitation an email is compared with THEIR card. */
function compare(
  copy: SentCopy,
  people: readonly CurrentPerson[],
  holders: readonly CurrentPerson[],
  facts: CurrentFacts,
): ResendReason[] {
  const invited = copy.channel === "email" ? holders : people;
  const event: InviteEvent = invited.some((p) => p.partyOnly !== true) ? "wedding" : "party";
  const reasons: ResendReason[] = [];
  if (copy.event !== event) reasons.push({ kind: "event", had: copy.event });
  if (copy.date !== facts.date) reasons.push({ kind: "date", had: copy.date });
  if (clean(copy.place) !== clean(facts.place)) reasons.push({ kind: "place", had: clean(copy.place) });
  // the hours of two different events are not a change
  const time = event === "wedding" ? facts.ceremonyTime : facts.partyTime;
  if (copy.event === event && clockIt(copy.time) !== clockIt(time)) reasons.push({ kind: "time", had: copy.time });
  const names = namesReason(copy, people, event);
  if (names) reasons.push(names);
  if (holders.some((p) => addressChanged(addressOf(copy, p.id), p.email ?? null))) reasons.push({ kind: "address" });
  return reasons;
}

/**
 * Why the invitation of these people (ONE recipient, live people only) is to be sent again: the last send of each,
 * when it is a video or an email, against the data of now. Names count, not their order; style, colours and phrases never do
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
  const copies = latest.copies.filter((copy) => copy.channel !== "message" && ids.has(copy.id));
  const holders = (copy: SentCopy) => people.filter((p) => latest.byGuest[p.id] === copy.id);
  const own = (copy: SentCopy) => linkId != null && copy.linkId === linkId;
  const found = [...copies.filter(own), ...copies.filter((copy) => !own(copy))].flatMap((copy) =>
    compare(copy, people, holders(copy), input.facts),
  );
  // one reason per datum: the first copy speaks; "missing" is a way of saying "names"
  const topic = (r: ResendReason) => (r.kind === "missing" ? "names" : r.kind);
  return found.filter((reason, i) => found.findIndex((other) => topic(other) === topic(reason)) === i);
}

/**
 * BR11: the email went to an address that is not the person's any more. No address now, or a send in chat, is not a
 * change: there is nowhere to send again.
 */
export function addressChanged(sentTo: string | null, current: string | null): boolean {
  const was = addressKey(sentTo);
  const is = addressKey(current);
  return was !== null && is !== null && was !== is;
}

const addressKey = (address: string | null | undefined): string | null => clean(address ?? null)?.toLowerCase() ?? null;
const addressOf = (copy: SentCopy, guestId: string): string | null =>
  copy.people.find((p) => p.guestId === guestId && p.address !== null)?.address ?? null;

/**
 * Is this card what the copy said? The rule of `private.invite_same_card`, which decides "Aggiornato: " when an email
 * is reserved: the preview needs the same answer without reserving.
 */
export function sameCard(
  copy: SentCopy,
  card: Readonly<{ event: InviteEvent; date: string | null; time: string | null; place: string | null; names: readonly string[] }>,
): boolean {
  return (
    copy.event === card.event &&
    copy.date === card.date &&
    copy.time === card.time &&
    copy.place === card.place &&
    sameNames(
      partOf(copy, copy.event).map((p) => p.firstName ?? ""),
      card.names.map((name) => name.trim()),
    )
  );
}

// ---------------------------------------------------------------- emails

/** Instants of the database, same zone: the text settles what the milliseconds cannot tell. */
export function laterThan(a: string, b: string): boolean {
  const gap = Date.parse(a) - Date.parse(b);
  return gap === 0 ? a > b : gap > 0;
}

/** Why an email did not leave, for "Non partita: {motivo}" (AC16). Never an address or the words of the service. */
export function emailFailedText(reason: string | null): string {
  switch (reason) {
    case "address":
      return "L'indirizzo non esiste o non riceve email";
    case "address_changed":
      return "Nel frattempo è cambiato l'indirizzo";
    case "refused":
      return "Il servizio di posta l'ha rifiutata";
    case "later":
      return "Il servizio di posta era occupato";
    case "connection":
      return "Non sono riuscito a collegarmi al servizio di posta";
    case "limit":
      return "Il servizio di posta ha raggiunto il suo limite";
    case "configuration":
      return "Il servizio email va controllato in Opzioni";
    default:
      return "Qualcosa non ha funzionato";
  }
}

const lastEmail = ({ emails }: LatestSent, personId: string): SentCopy | null => {
  const id = emails?.byGuest[personId];
  return (id !== undefined && emails?.copies.find((copy) => copy.id === id)) || null;
};

/** The last email to ONE person, whatever became of it (AC16). */
export type PersonEmail = Readonly<{
  sendId: string;
  status: SentEmail["status"];
  sentAt: string;
  /** Where it went. */
  address: string | null;
  /** BR11: not the address of now. */
  addressChanged: boolean;
  /** Words, with `failed` only. */
  failed: string | null;
}>;

export function personEmail(person: Pick<CurrentPerson, "id" | "email">, latest: LatestSent): PersonEmail | null {
  const copy = lastEmail(latest, person.id);
  if (!copy?.email) return null;
  const address = addressOf(copy, person.id);
  const { status, reason } = copy.email;
  return {
    sendId: copy.id,
    status,
    sentAt: copy.sentAt,
    address,
    addressChanged: addressChanged(address, person.email ?? null),
    failed: status === "failed" ? emailFailedText(reason) : null,
  };
}

/**
 * The last email the partner has SEEN for this address (`after` of a request): the newest among all the people of the
 * same card who share it, not only `person`. Someone added later to a shared address has none of their own, and with
 * null the database would answer `already` for ever.
 */
export function emailSeen(person: CurrentPerson, people: readonly CurrentPerson[], latest: LatestSent): string | null {
  const key = addressKey(person.email);
  const sharing = people.filter(
    (p) => (p.partyOnly === true) === (person.partyOnly === true) && key !== null && addressKey(p.email) === key,
  );
  const copies = [person, ...sharing].flatMap((p) => lastEmail(latest, p.id) ?? []);
  return copies.reduce<SentCopy | null>((best, copy) => (best && !laterThan(copy.sentAt, best.sentAt) ? best : copy), null)?.id ?? null;
}

/**
 * What the emails add to the mark of a recipient: one that did not leave first, then an uncertain one. Only those on
 * the link in use (BR16), and only if nothing went to that person in chat since: the last send decides.
 */
export function emailMark(input: {
  people: readonly CurrentPerson[];
  latest: LatestSent;
  linkId: string | null;
}): EmailMark | null {
  const { people, latest, linkId } = input;
  const open = people.flatMap((person) => {
    const copy = lastEmail(latest, person.id);
    if (!copy?.email || linkId === null || copy.linkId !== linkId) return [];
    const last = latest.copies.find((other) => other.id === latest.byGuest[person.id]);
    return last && last.channel !== "email" && laterThan(last.sentAt, copy.sentAt) ? [] : [copy.email];
  });
  const failed = open.find((email) => email.status === "failed");
  if (failed) return { kind: "email_failed", reason: emailFailedText(failed.reason) };
  return open.some((email) => email.status === "uncertain") ? { kind: "email_uncertain" } : null;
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
