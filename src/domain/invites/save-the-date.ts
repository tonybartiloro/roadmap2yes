import { guestsBesidesSpouses, type Guest, type GuestGroup } from "@/domain/guests";
import { todayInRome } from "@/lib/dates/plain-date";
import { buildInviteContent, type InviteContent } from "./content";
import { formatDateIt } from "./dates";
import { cleanName, joinNames } from "./names";
import { laterThan } from "./sent";
import type { InviteEvent, PaletteNumber, StyleId } from "./styles";
import {
  PLACEHOLDER_BUTTONS,
  cleanInviteText,
  renderTemplate,
  type Placeholder,
  type Rendered,
  type TextProblem,
  type TextValues,
} from "./texts";

/** Rules of the save the date (FEAT-2026-028), pure: one card for everybody, with no guest, hour or link. */

export type SaveTheDateChannel = "video" | "message";

/** What a card says. `phrase` and `message` are templates with their placeholders. */
export type SaveTheDateCard = Readonly<{
  channel: SaveTheDateChannel;
  event: InviteEvent;
  style: StyleId;
  palette: PaletteNumber;
  /** In the order chosen for the invitations. */
  couple: readonly string[];
  /** `YYYY-MM-DD`. */
  date: string;
  /** Cleaned by `cleanTown`; null = no line. */
  town: string | null;
  phrase: string;
  message: string;
}>;

/** One send: a row of `sent_save_the_dates`. */
export type SentSaveTheDate = SaveTheDateCard & Readonly<{ id: string; sentAt: string; sentBy: string }>;

/** What stands on the card where an invitation has the names. */
export const SAVE_THE_DATE_TITLE = "Save the date";

/** The town as it goes on a card and as it is compared. */
export const cleanTown = (town: string | null | undefined): string | null => cleanName(town ?? "") || null;

// ---------------------------------------------------------------- texts (BR1, AC4)

export type SaveTheDateField = "phrase" | "message";

const TEXTS: Readonly<Record<InviteEvent, Readonly<Record<SaveTheDateField, string>>>> = {
  wedding: {
    phrase: "Una data da segnare: ci sposiamo!",
    message: "Ci sposiamo! La data da segnare: {data}, {luogo}. L'invito con tutti i dettagli arriva più avanti. {sposi}",
  },
  party: {
    phrase: "Una sera da segnare: si festeggia insieme!",
    message:
      "Ci sposiamo, e la sera si festeggia! La data da segnare per il party: {data}, {luogo}. L'invito al party arriva più avanti. {sposi}",
  },
};

export const SAVE_THE_DATE_CHANGED_PREFIX = "Attenzione, è cambiato qualcosa: ";

/** The buttons of the placeholders a save the date knows. */
export const SAVE_THE_DATE_BUTTONS = PLACEHOLDER_BUTTONS.filter(({ token }) =>
  ["{data}", "{luogo}", "{sposi}"].includes(token),
);

const withoutTown = (message: string): string => message.replace(", {luogo}", "");

/** The text already written; without a town the message leaves the place out. */
export function defaultSaveTheDateText(event: InviteEvent, field: SaveTheDateField, town: string | null): string {
  const text = TEXTS[event][field];
  return field === "message" && cleanTown(town) === null ? withoutTown(text) : text;
}

const stripPrefix = (message: string): string =>
  message.startsWith(SAVE_THE_DATE_CHANGED_PREFIX) ? message.slice(SAVE_THE_DATE_CHANGED_PREFIX.length) : message;

/** A default message in any of its variants: with or without the town, with or without the warning. */
const isDefaultMessage = (event: InviteEvent, message: string): boolean => {
  const text = stripPrefix(message);
  return text === TEXTS[event].message || text === withoutTown(TEXTS[event].message);
};

/** The texts of a card that somebody wrote: what would be lost with it. A default one is not kept (BR1, AC10). */
export function handWrittenSaveTheDateTexts(
  event: InviteEvent,
  card: Pick<SaveTheDateCard, "phrase" | "message">,
): Partial<Record<SaveTheDateField, string>> {
  return {
    ...(card.phrase === TEXTS[event].phrase ? {} : { phrase: card.phrase }),
    ...(isDefaultMessage(event, card.message) ? {} : { message: card.message }),
  };
}

/**
 * What the sheet opens with. `last` = the last card sent of this version. A default text, in any of its variants,
 * starts again from the default of today; a text by hand stays. `changed` = the warning of AC10 is on: the prefix
 * goes in front, if it fits.
 */
export function startingSaveTheDateTexts(
  event: InviteEvent,
  last: Pick<SaveTheDateCard, "phrase" | "message"> | null,
  now: Readonly<{ town: string | null; changed: boolean }>,
): { phrase: string; message: string } {
  const today = defaultSaveTheDateText(event, "message", now.town);
  const before = last ? stripPrefix(last.message) : null;
  const message = before === null || isDefaultMessage(event, before) ? today : before;
  const prefixed = SAVE_THE_DATE_CHANGED_PREFIX + message;
  return {
    phrase: last?.phrase ?? TEXTS[event].phrase,
    message: now.changed && cleanInviteText("chat", prefixed).ok ? prefixed : message,
  };
}

export type SaveTheDateTextProblem = TextProblem | Readonly<{ reason: "guest_link"; token?: undefined }>;
export type SaveTheDateTextResult = { ok: true; value: string | null } | ({ ok: false } & SaveTheDateTextProblem);

const NOT_HERE: readonly Placeholder[] = ["{nomi}", "{vi}", "{ora}"];
/** A personal address: the same rule as `guestLinkText` and the database. */
const GUEST_LINK_IN_TEXT = /(\/|%2f)rsvp(\/|%2f)[a-z0-9_-]{8,}/i;

/** A raw field: the checks of an invitation text, no names, hour or personal link. `value: null` = the default. */
export function checkSaveTheDateText(field: SaveTheDateField, raw: string): SaveTheDateTextResult {
  const result = cleanInviteText(field === "phrase" ? "phrase" : "chat", raw);
  if (!result.ok || result.value === null) return result;
  const token = NOT_HERE.find((other) => result.value!.includes(other));
  if (token) return { ok: false, reason: "unknown_placeholder", token };
  return GUEST_LINK_IN_TEXT.test(result.value) ? { ok: false, reason: "guest_link" } : result;
}

function valuesOf(card: Pick<SaveTheDateCard, "couple" | "town"> & { date: string | null }): TextValues {
  return {
    nomi: "",
    vi: "vi",
    sposi: card.couple.length > 0 ? joinNames(card.couple) : null,
    data: formatDateIt(card.date),
    ora: null,
    luogo: cleanTown(card.town),
  };
}

/** A template of this card filled in; `missing` blocks the send and says which (AC4). */
export function renderSaveTheDateText(
  template: string,
  card: Pick<SaveTheDateCard, "couple" | "town"> & { date: string | null },
): Rendered {
  return renderTemplate(template, valuesOf(card));
}

// ---------------------------------------------------------------- the card

/**
 * The card for the scenes, the preview and the video: an invitation with one name, "Save the date". Null without a
 * couple. A phrase that needs a missing value is shown as the default one.
 */
export function saveTheDateContent(
  card: Pick<SaveTheDateCard, "event" | "style" | "palette" | "couple" | "town" | "phrase"> & {
    date: string | null;
    /** Of the opening: not part of the card, so it is not in the archive. */
    music?: string | null;
  },
): InviteContent | null {
  const town = cleanTown(card.town);
  const content = buildInviteContent({
    event: card.event,
    people: [],
    partner1: card.couple[0] ?? null,
    partner2: card.couple[1] ?? null,
    date: card.date,
    time: null,
    place: town,
    style: card.style,
    palette: card.palette,
    music: card.music,
  });
  if (!content) return null;
  const phrase = renderSaveTheDateText(card.phrase, card);
  return {
    ...content,
    names: [SAVE_THE_DATE_TITLE],
    namesText: SAVE_THE_DATE_TITLE,
    phrase: phrase.missing.length === 0 ? phrase.text : TEXTS[card.event].phrase,
    timeText: null,
    placeText: town ?? "",
  };
}

// ---------------------------------------------------------------- who it is for (AC1, AC7)

export type SaveTheDatePerson = Readonly<{ id: string; name: string; group: string | null }>;

const byName = new Intl.Collator("it", { sensitivity: "base" }).compare;

/** Each person in one version only; no spouses and nobody deleted. Group by group, then by name; no group comes last. */
export function saveTheDatePeople(
  guests: readonly Guest[],
  groups: readonly GuestGroup[],
): Readonly<Record<InviteEvent, readonly SaveTheDatePerson[]>> {
  const groupNames = new Map(groups.filter((g) => !g.deletedAt).map((g) => [g.id, g.name]));
  const people: Record<InviteEvent, SaveTheDatePerson[]> = { wedding: [], party: [] };
  const groupOf = (guest: Guest) => (guest.groupId && groupNames.get(guest.groupId)) || null;
  const sorted = guestsBesidesSpouses(guests).toSorted((a, b) => {
    const [x, y] = [groupOf(a), groupOf(b)];
    if (x !== y) return x === null ? 1 : y === null ? -1 : byName(x, y);
    return byName(a.lastName ?? "", b.lastName ?? "") || byName(a.firstName, b.firstName);
  });
  for (const guest of sorted) {
    people[guest.partyOnly === true ? "party" : "wedding"].push({
      id: guest.id,
      name: cleanName(`${guest.firstName} ${guest.lastName ?? ""}`),
      group: groupOf(guest),
    });
  }
  return people;
}

/** The versions on offer: a version needs somebody; with no guests there is the wedding's. */
export function saveTheDateVersions(people: Readonly<Record<InviteEvent, readonly unknown[]>>): InviteEvent[] {
  const found = (["wedding", "party"] as const).filter((event) => people[event].length > 0);
  return found.length > 0 ? found : ["wedding"];
}

// ---------------------------------------------------------------- "Save the date mandati" (AC9)

export type SaveTheDateGroup = Readonly<{
  /** The last send of the group: what is shown, and what "Annulla" removes. */
  card: SentSaveTheDate;
  firstAt: string;
  lastAt: string;
  count: number;
}>;

const newestFirst = (a: SentSaveTheDate, b: SentSaveTheDate): number =>
  a.sentAt === b.sentAt ? 0 : laterThan(a.sentAt, b.sentAt) ? -1 : 1;

/** Equal for sends of an identical card, whenever and by whoever. */
export const sameCardKey = (card: SentSaveTheDate): string =>
  JSON.stringify([
    card.channel,
    card.event,
    card.style,
    card.palette,
    card.couple,
    card.date,
    card.town,
    card.phrase,
    card.message,
  ]);

/** One entry for every identical card, however many times it left; the last sent first. */
export function groupSentSaveTheDates(cards: readonly SentSaveTheDate[]): SaveTheDateGroup[] {
  const groups = new Map<string, SaveTheDateGroup>();
  for (const card of cards.toSorted(newestFirst)) {
    const key = sameCardKey(card);
    const found = groups.get(key);
    groups.set(
      key,
      found
        ? { ...found, firstAt: card.sentAt, count: found.count + 1 }
        : { card, firstAt: card.sentAt, lastAt: card.sentAt, count: 1 },
    );
  }
  return [...groups.values()];
}

/** "3 marzo", "dal 3 al 5 marzo", "dal 30 marzo al 2 aprile": the days in Italy of a group. */
export function sentPeriodText({ firstAt, lastAt }: Pick<SaveTheDateGroup, "firstAt" | "lastAt">): string {
  const day = (at: string) => todayInRome(new Date(at));
  const [from, to] = [day(firstAt), day(lastAt)];
  const words = (date: string) => (formatDateIt(date) ?? "").split(" ");
  const [d1, m1, y1] = words(from);
  const [d2, m2, y2] = words(to);
  if (from === to) return `${d1} ${m1}`;
  const vowel = (d: string | undefined) => d === "1" || d === "8" || d === "11";
  const start = y1 === y2 && m1 === m2 ? d1 : y1 === y2 ? `${d1} ${m1}` : `${d1} ${m1} ${y1}`;
  return `${vowel(d1) ? "dall'" : "dal "}${start} ${vowel(d2) ? "all'" : "al "}${d2} ${m2}`;
}

// ---------------------------------------------------------------- what is not true any more (AC10)

/** What the last card said and is no longer so. */
export type SaveTheDateChange = Readonly<{ kind: "date" | "town"; had: string }>;

/**
 * The last send of the version, of any channel, against the data of now. `date` null = not fixed any more. A card
 * without a town says nothing about it: choosing one later is not a change.
 */
export function saveTheDateChanges(
  cards: readonly SentSaveTheDate[],
  event: InviteEvent,
  now: Readonly<{ date: string | null; town: string | null }>,
): SaveTheDateChange[] {
  const last = cards.filter((card) => card.event === event).toSorted(newestFirst)[0];
  if (!last) return [];
  const changes: SaveTheDateChange[] = [];
  if (last.date !== now.date) changes.push({ kind: "date", had: last.date });
  const had = cleanTown(last.town);
  if (had !== null && had !== cleanTown(now.town)) changes.push({ kind: "town", had });
  return changes;
}

/** "Il save the date che avete mandato diceva 12 giugno 2027"; null = nothing changed. */
export function saveTheDateChangeText(changes: readonly SaveTheDateChange[]): string | null {
  if (changes.length === 0) return null;
  const said = changes.map(({ kind, had }) => (kind === "date" ? (formatDateIt(had) ?? had) : had));
  return `Il save the date che avete mandato diceva ${joinNames(said)}`;
}
