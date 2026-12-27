import { MONTHS_LONG, formatLongDate } from "@/components/format";
import { guestsBesidesSpouses, type SpouseAware } from "@/domain/guests";
import { addDays, todayInRome, type PlainDate } from "@/lib/dates/plain-date";
import type { GroupView, GuestView } from "@/features/guests/data";
import { withArticle } from "./public/format";

/**
 * Pure rules of the couple side of RSVP (plan "Regole in SQL"): who a link is FOR (recipients), the
 * state shown for it, the summary of a group and the WhatsApp text. SQL stays the single source of
 * "does the link work" (`rsvp_status`); this file only reads what it says. No I/O, no clock: `now`
 * is a parameter.
 */

export type PresenceStatus = "yes" | "no";
export type Presence = PresenceStatus | "pending";

export interface RsvpLink {
  id: string;
  groupId: string | null;
  guestId: string | null;
  /** The invitation of a divided group the link is for (`custom`); absent before M1. */
  splitId?: string | null;
  working: boolean;
  revokedAt: string | null;
  sharedAt: string | null;
  /**
   * When the couple sent the invitation on this link (`rsvp_links.invite_at`): from then on the link opens the
   * animated invitation (BR16). `null` = never; `undefined` = a database before M2, which says nothing about it.
   */
  inviteAt?: string | null;
  createdAt: string;
}

/** Who wrote an answer: the guest (public page) or the couple (R-07). */
export type ResponseSource = "guest" | "couple";

export interface RsvpResponse {
  guestId: string;
  status: PresenceStatus;
  diet: string[];
  dietNote: string | null;
  answeredAt: string;
  /** Always set by `loadRsvp`; optional only so older fixtures keep compiling. */
  source?: ResponseSource;
  /**
   * Concurrency token of the answer: the database `updated_at` as an OPAQUE string (microseconds).
   * Never parse it into a `Date` (it would lose them and every write would conflict, QA-30).
   */
  updatedAt?: string;
}

/**
 * An answer as the RPCs return it (snake_case, handed back to them unchanged: `updated_at` is the
 * token of `setResponse`, the rest is what `restoreResponses` needs).
 */
export interface ResponseRow {
  status: PresenceStatus;
  diet: string[];
  diet_note: string | null;
  source: ResponseSource;
  answered_at: string;
  updated_at: string;
}

/**
 * One invitation of a group divided in "Scegli tu" (`rsvp_status.splits`): live people only, in the
 * invitation order. `originGuestId` set = it uses the link (and gifts) of that person.
 */
export interface RsvpSplit {
  id: string;
  groupId: string;
  originGuestId: string | null;
  guestIds: string[];
}

/** What `loadRsvp` hands to the screens. */
export interface RsvpSnapshot {
  /** Last day the links work (chosen date + 1 year), `null` while the date is not chosen. */
  expiresOn: PlainDate | null;
  links: RsvpLink[];
  /** People of a shared link that no working link covers now ("Il link non funziona più"). */
  resendGuestIds: string[];
  responses: RsvpResponse[];
  /** Invitations of the divided groups, any mode (the division is remembered). Absent before M1. */
  splits?: RsvpSplit[];
  /** Live people of the wedding in the order of the names (BR1), `rsvp_status.people_order`. */
  peopleOrder?: string[];
  /**
   * The database has the couple-side RPCs and the deadline (key `responses_until` of `rsvp_status`).
   * Absent or false = old schema: every write is hidden and the fields below are empty (P6, P12).
   */
  writesReady?: boolean;
  /** "Scadenza delle risposte": last day guests can answer, `null` = none. */
  responsesUntil?: PlainDate | null;
  /** Decided by the database with the `p_now` of the request: the one source of "closed". */
  deadlineClosed?: boolean;
  /** Concurrency token of the deadline, bumped only by `setDeadline` (0 = never set). */
  deadlineVersion?: number;
  /** Date of the taken "date" decision (first day), `null` while not chosen. */
  weddingDate?: PlainDate | null;
  /** `chosen_at` of the taken "date" decision, opaque string. */
  dateChosenAt?: string | null;
  /** The `chosen_at` for which "Ho capito" was pressed (BR9), opaque string. */
  dateNoticeDismissedFor?: string | null;
}

// ---------------------------------------------------------------- recipients

/**
 * Someone a link is made FOR: a "together" group, a person alone (no group / "separate" / not placed
 * in an invitation) or one invitation of a "custom" group (`split`, ADR-0011).
 */
export interface Recipient {
  kind: "group" | "guest" | "split";
  /** Group id, guest id or split id. */
  id: string;
  /** Group name; of a person or an invitation, the names (never the group's, BR1). */
  name: string;
  /** Live people the link covers (BR1-BR4), in the invitation order when the snapshot has it. */
  memberIds: string[];
  /** `split` only: the group it belongs to. */
  groupId?: string;
  /** `split` only: when set, its link is the personal link of that person (`links.guest_id`). */
  linkGuestId?: string | null;
}

/** The target a link is created for (`rsvp_create_links` item): exactly one of the three. */
export type LinkTarget = { groupId: string } | { guestId: string } | { splitId: string };

export const linkTargetOf = (r: Recipient): LinkTarget =>
  r.kind === "group"
    ? { groupId: r.id }
    : r.kind === "split"
      ? { splitId: r.id }
      : { guestId: r.id };

export const fullName = (g: Pick<GuestView, "firstName" | "lastName">): string =>
  [g.firstName, g.lastName].filter(Boolean).join(" ");

/**
 * The recipients of the wedding. Same rule as "Senza gruppo" in R-03 (a deleted group counts as no
 * group). A group of a "together" mode with no live member is not a recipient (its link would
 * never work); a person in a "separate" group, or without a live group, is one on their own.
 */
export function recipientsOf(
  guests: readonly GuestView[],
  groups: readonly GroupView[],
  division: Pick<RsvpSnapshot, "splits" | "peopleOrder"> = {},
): Recipient[] {
  // The spouses have no link and are not in the queue (AC17): they are nobody's recipient.
  const live = guestsBesidesSpouses(guests);
  const groupById = new Map(groups.filter((g) => g.deletedAt === null).map((g) => [g.id, g]));
  const liveById = new Map(live.map((g) => [g.id, g]));
  const rank = new Map((division.peopleOrder ?? []).map((id, i) => [id, i]));
  // ONE order of names (REV2-4): the server's `people_order` is the truth. Without it (old database)
  // the same default the server would give: adults, children, infants, each band as listed.
  const band = (id: string) =>
    ({ adult: 0, child: 1, infant: 2 })[liveById.get(id)?.category ?? "adult"];
  const inOrder = (ids: string[]): string[] =>
    rank.size === 0
      ? [...ids].sort((a, b) => band(a) - band(b))
      : [...ids].sort((a, b) => (rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity));
  // The invitations of the groups that are "custom" now, with the people that are really live there.
  const splitOf = new Map<string, RsvpSplit>();
  const splitMembers = new Map<string, string[]>();
  const originOf = new Set<string>();
  for (const split of division.splits ?? []) {
    const group = groupById.get(split.groupId);
    if (!group || group.rsvpMode !== "custom") continue;
    const ids = split.guestIds.filter((id) => liveById.get(id)?.groupId === split.groupId);
    if (ids.length === 0) continue;
    splitMembers.set(split.id, inOrder(ids));
    splitOf.set(split.id, split);
    if (split.originGuestId) originOf.add(split.originGuestId);
    for (const id of ids) splitOf.set(id, split);
  }
  const together = new Map<string, string[]>();
  const alone: Recipient[] = [];
  for (const guest of live) {
    const group = guest.groupId ? groupById.get(guest.groupId) : undefined;
    if (group && (group.rsvpMode ?? "together") === "together") {
      const list = together.get(group.id);
      if (list) list.push(guest.id);
      else together.set(group.id, [guest.id]);
    } else if (group?.rsvpMode === "custom" && splitOf.has(guest.id)) {
      continue; // in an invitation: counted with it below
    } else if (group?.rsvpMode === "custom" && originOf.has(guest.id)) {
      continue; // her link serves an invitation she is not in: nobody's link covers her (rsvp_targets)
    } else {
      alone.push({ kind: "guest", id: guest.id, name: fullName(guest), memberIds: [guest.id] });
    }
  }
  const groupRecipients: Recipient[] = [...together].map(([id, memberIds]) => ({
    kind: "group",
    id,
    name: groupById.get(id)?.name ?? "",
    memberIds: inOrder(memberIds),
  }));
  const invitations: Recipient[] = [...splitMembers].map(([id, memberIds]) => {
    const split = splitOf.get(id)!;
    return {
      kind: "split",
      id,
      name: namesOf(memberIds.map((m) => liveById.get(m)!)),
      memberIds,
      groupId: split.groupId,
      linkGuestId: split.originGuestId,
    };
  });
  return [...groupRecipients, ...invitations, ...alone];
}

/** "Marta, Luca e Leo"; one person alone: first and last name (as `rsvp_names`). */
function namesOf(people: readonly Pick<GuestView, "firstName" | "lastName">[]): string {
  if (people.length === 1) return fullName(people[0]!);
  const first = people.map((p) => p.firstName);
  return first.length < 2 ? "" : `${first.slice(0, -1).join(", ")} e ${first[first.length - 1]}`;
}

/** The link of a recipient that is not revoked (at most one: AC7), working or not. */
export function linkOf(recipient: Recipient, links: readonly RsvpLink[]): RsvpLink | null {
  const index = linkIndexOf(links);
  if (recipient.kind === "group") return index.byGroup.get(recipient.id) ?? null;
  if (recipient.kind === "guest") return index.byGuest.get(recipient.id) ?? null;
  // An invitation born around a person on their own goes on using that person's link.
  return recipient.linkGuestId
    ? (index.byGuest.get(recipient.linkGuestId) ?? null)
    : (index.bySplit.get(recipient.id) ?? null);
}

interface LinkIndex {
  byGroup: Map<string, RsvpLink>;
  byGuest: Map<string, RsvpLink>;
  bySplit: Map<string, RsvpLink>;
}
const linkIndexes = new WeakMap<readonly RsvpLink[], LinkIndex>();

/** Non-revoked links by group and by guest, first one wins (as `find` did); built once per array. Arrays are treated as immutable: a changed list is a new array. */
function linkIndexOf(links: readonly RsvpLink[]): LinkIndex {
  let index = linkIndexes.get(links);
  if (!index) {
    index = { byGroup: new Map(), byGuest: new Map(), bySplit: new Map() };
    for (const l of links) {
      if (l.revokedAt !== null) continue;
      if (l.splitId && !index.bySplit.has(l.splitId)) index.bySplit.set(l.splitId, l);
      if (l.groupId !== null && !index.byGroup.has(l.groupId)) index.byGroup.set(l.groupId, l);
      if (l.guestId !== null && !index.byGuest.has(l.guestId)) index.byGuest.set(l.guestId, l);
    }
    linkIndexes.set(links, index);
  }
  return index;
}

/** Resend ids as a Set, cached per array (arrays are treated as immutable: a changed list is a new one). */
const resendSets = new WeakMap<readonly string[], ReadonlySet<string>>();
function resendSetOf(ids: readonly string[]): ReadonlySet<string> {
  let set = resendSets.get(ids);
  if (!set) {
    set = new Set(ids);
    resendSets.set(ids, set);
  }
  return set;
}

// ---------------------------------------------------------------- link state

export type LinkState =
  | { kind: "expired"; on: PlainDate }
  /** `withoutInvite`: shared before the invitation existed, or without a partner's name: the page of today (AC19). */
  | { kind: "shared"; sharedAt: string; withoutInvite?: true }
  | { kind: "to_share" }
  | { kind: "resend"; guestIds: string[] }
  | { kind: "none" };

/** True when the Europe/Rome day of `now` is after `expiresOn` (same rule as the SQL). */
export function isExpired(expiresOn: PlainDate | null, now: Date): boolean {
  return expiresOn !== null && todayInRome(now) > expiresOn;
}

/**
 * State of a recipient. Precedence: 1 Scaduto, 2 Condiviso / Da condividere (a WORKING link),
 * 3 Il link non funziona più (`resend`), 4 Nessun link.
 */
export function linkState(recipient: Recipient, snapshot: RsvpSnapshot, now: Date): LinkState {
  if (snapshot.expiresOn !== null && isExpired(snapshot.expiresOn, now)) {
    return { kind: "expired", on: snapshot.expiresOn }; // the date is the last working day
  }
  const link = linkOf(recipient, snapshot.links);
  if (link?.working) {
    if (!link.sharedAt) return { kind: "to_share" };
    // `invite_at` empty on a shared link: sent before this feature (AC19). Unknown (old schema) says nothing.
    return link.inviteAt === null
      ? { kind: "shared", sharedAt: link.sharedAt, withoutInvite: true }
      : { kind: "shared", sharedAt: link.sharedAt };
  }
  const resendSet = resendSetOf(snapshot.resendGuestIds);
  const resend = recipient.memberIds.filter((id) => resendSet.has(id));
  if (resend.length > 0) return { kind: "resend", guestIds: resend };
  return { kind: "none" };
}

/** "12 marzo" of an instant, as the Europe/Rome day. */
export function formatSharedDay(sharedAt: string): string {
  const [, month, day] = todayInRome(new Date(sharedAt)).split("-");
  return `${Number(day)} ${MONTHS_LONG[Number(month) - 1]}`;
}

/** The words of a state (text, never colour alone). */
export function linkStateText(state: LinkState): string {
  switch (state.kind) {
    case "expired":
      return `Scaduto il ${formatLongDate(state.on)}`;
    case "shared":
      return `Condiviso il ${formatSharedDay(state.sharedAt)}${state.withoutInvite ? ", senza invito" : ""}`;
    case "to_share":
      return "Da condividere";
    case "resend":
      // "Da rimandare" is an invitation whose data changed: its link is good (AC12)
      return "Il link non funziona più";
    case "none":
      return "Nessun link";
  }
}

// ---------------------------------------------------------------- presence

const responseMaps = new WeakMap<readonly RsvpResponse[], Map<string, RsvpResponse>>();

/** Responses by person, built once per array (the first of a person wins, as `find` did).
 * Arrays are treated as immutable: a changed list is a new array. */
export function responsesById(
  responses: readonly RsvpResponse[],
): ReadonlyMap<string, RsvpResponse> {
  let map = responseMaps.get(responses);
  if (!map) {
    map = new Map();
    for (const r of responses) if (!map.has(r.guestId)) map.set(r.guestId, r);
    responseMaps.set(responses, map);
  }
  return map;
}

/** O(1) after the first call on an array: no scan of the responses. */
export function presenceOf(guestId: string, responses: readonly RsvpResponse[]): Presence {
  return responsesById(responses).get(guestId)?.status ?? "pending";
}

/** "2 sì · 1 in attesa" (zeros left out; "" for nobody). */
export function presenceSummary(
  memberIds: readonly string[],
  responses: readonly RsvpResponse[],
): string {
  const counts = { yes: 0, no: 0, pending: 0 };
  for (const id of memberIds) counts[presenceOf(id, responses)] += 1;
  return [
    counts.yes > 0 ? `${counts.yes} sì` : "",
    counts.no > 0 ? `${counts.no} no` : "",
    counts.pending > 0 ? `${counts.pending} in attesa` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "Famiglia Rossi, 2 sì, 1 in attesa, link condiviso il 12 marzo" (design §5). */
export function groupAccessibleName(
  name: string,
  summary: string,
  state: LinkState | null,
  partyOnly = 0,
): string {
  // "Nessun link" is not repeated as "link nessun link": a group without a link says nothing more.
  const text = state && state.kind !== "none" ? linkStateText(state) : "";
  return [
    name,
    summary.replaceAll(" · ", ", "),
    partyOnly > 0 ? `${partyOnly} solo al party` : "",
    state?.kind === "resend" ? text.toLowerCase() : text ? `link ${text.toLowerCase()}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

// ---------------------------------------------------------------- "Crea link per tutti"

export interface CreateAll {
  /** Recipients with no link yet (a "Da rimandare" one included): what the button counts. */
  recipients: Recipient[];
  /** After the expiry nothing can be created (AC12). */
  disabled: boolean;
}

/** `N` of "Crea link per tutti (N)": the recipients with no non-revoked link. */
export function createAllTargets(
  recipients: readonly Recipient[],
  snapshot: RsvpSnapshot,
  now: Date,
): CreateAll {
  return {
    recipients: recipients.filter((r) => linkOf(r, snapshot.links) === null),
    disabled: isExpired(snapshot.expiresOn, now),
  };
}

// ---------------------------------------------------------------- WhatsApp

/** "Anna", "Anna e Luca", "Anna, Luca e Sara"; more than 3 (or none) is "a tutti". */
export function greetingNames(firstNames: readonly string[]): string | null {
  const names = firstNames.map((n) => n.trim()).filter(Boolean);
  if (names.length === 0 || names.length > 3) return null;
  return names.length === 1
    ? names[0]!
    : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

/**
 * The message of the sheet (design §1.2): first names, at most 3, otherwise "Ciao a tutti!".
 * `couple` = the partners' first names (those that exist). `url` is the full link.
 */
export function whatsappText(input: {
  firstNames: readonly string[];
  couple: readonly string[];
  url: string;
  /** Day after which answers are closed (`effectiveDeadline(...)?.on`); needs `now`. */
  deadline?: PlainDate | null;
  now?: Date;
}): string {
  const names = greetingNames(input.firstNames);
  const hello = names ? `Ciao ${names}!` : "Ciao a tutti!";
  const couple = input.couple.map((n) => n.trim()).filter(Boolean);
  const who =
    couple.length >= 2
      ? `${couple[0]} e ${couple[1]} si sposano e vorrebbero`
      : couple.length === 1
        ? `${couple[0]} si sposa e vorrebbe`
        : "Ci sposiamo e vorremmo";
  // "entro il 12 giugno" only while the deadline is not past (ARC-15): after it the sentence would
  // promise something the page no longer allows. One "Rispondi" sentence, with or without it.
  const by =
    input.deadline && input.now && !isExpired(input.deadline, input.now)
      ? ` entro ${withArticle(formatDayMonth(input.deadline))}`
      : "";
  return `${hello} ${who} sapere se ci sarete. Rispondi da qui${by}, ci vuole un minuto: ${input.url}`;
}

/** "12 giugno" of a plain date: the one wording of a deadline day (banner, row, WhatsApp). */
export function formatDayMonth(date: PlainDate): string {
  const [, month, day] = date.split("-");
  return `${Number(day)} ${MONTHS_LONG[Number(month) - 1]}`;
}

/** `<a href>` of the WhatsApp button: no JavaScript needed, one tap on iOS too. */
export function whatsappHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** `<a href>` of the Telegram button: Telegram takes the link apart from the words. */
export function telegramHref(url: string, words: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(words)}`;
}

/** "Hai N link da rimandare" helper: the first names of the people to resend to. */
export function resendNames(guestIds: readonly string[], guests: readonly GuestView[]): string[] {
  const byId = new Map(guests.map((g) => [g.id, g]));
  return guestIds.flatMap((id) => {
    const g = byId.get(id);
    return g ? [fullName(g)] : [];
  });
}

// ---------------------------------------------------------------- deadline (AC9, AC10)

export interface EffectiveDeadline {
  on: PlainDate;
  /** What closes first: the couple's deadline or the 30 days after the wedding. */
  by: "deadline" | "wedding";
}

/** Answers, gifts and uploads stop this many days after the wedding; the link itself lives a year. */
const ANSWER_DAYS = 30;

export const answersEnd = (weddingDate: string | null | undefined): PlainDate | null =>
  weddingDate ? addDays(weddingDate as PlainDate, ANSWER_DAYS) : null;

/**
 * The day a message or an email may name: the couple's deadline, never later than date + 30
 * (the database closes then). `null` = no deadline, nothing to name.
 */
export function quotedDeadline(
  responsesUntil: string | null | undefined,
  weddingDate: string | null | undefined,
): PlainDate | null {
  if (!responsesUntil) return null;
  const end = answersEnd(weddingDate);
  return end !== null && end < responsesUntil ? end : (responsesUntil as PlainDate);
}

/**
 * The day after which a guest can no longer answer: the deadline, or date + 30 when that comes
 * first. `null` while no deadline is set (the 30 days alone are not announced).
 */
export function effectiveDeadline(
  snapshot: Pick<RsvpSnapshot, "responsesUntil" | "weddingDate">,
): EffectiveDeadline | null {
  const until = snapshot.responsesUntil ?? null;
  const on = quotedDeadline(until, snapshot.weddingDate);
  return on === null ? null : { on, by: on === until ? "deadline" : "wedding" };
}

/** D9, shown at the top of the queue once answers are closed. */
export const ANSWERS_CLOSED = "Le risposte sono chiuse: chi apre il link vede solo le risposte.";

/** The same, naming the 30 days when it is not the couple's deadline that closed them. */
export function answersClosedText(
  snapshot: Pick<RsvpSnapshot, "responsesUntil" | "weddingDate">,
): string {
  return effectiveDeadline(snapshot)?.by === "deadline"
    ? ANSWERS_CLOSED
    : "Le risposte si sono chiuse 30 giorni dopo il matrimonio: chi apre il link vede solo le risposte.";
}

export type DeadlineWarning =
  { kind: "after_wedding"; on: PlainDate } | { kind: "after_answers"; on: PlainDate };

/**
 * Non blocking warnings of a deadline being chosen. At most ONE: past date + 30 (that day wins),
 * else after the wedding date. Empty without a deadline.
 */
export function deadlineWarnings(
  until: PlainDate | null,
  snapshot: Pick<RsvpSnapshot, "weddingDate">,
): DeadlineWarning[] {
  const wedding = snapshot.weddingDate ?? null;
  if (until === null || wedding === null) return [];
  const end = addDays(wedding, ANSWER_DAYS);
  if (until > end) return [{ kind: "after_answers", on: end }];
  return until > wedding ? [{ kind: "after_wedding", on: wedding }] : [];
}

export function deadlineWarningText(warning: DeadlineWarning): string {
  return warning.kind === "after_wedding"
    ? `È dopo la data del matrimonio (${formatDayMonth(warning.on)}).`
    : `Le risposte si chiudono comunque ${withArticle(formatDayMonth(warning.on))}, 30 giorni dopo il matrimonio: vale quella data.`;
}

// ---------------------------------------------------------------- date notice (AC14, BR9)

const INSTANT_RE = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Orders two database instants (ISO strings) to the MICROSECOND: `Date` keeps milliseconds only, and
 * the notice counts "answered strictly before the date was chosen". `null` = not an instant.
 */
export function compareInstants(a: string, b: string): number | null {
  const key = (value: string): [number, number] | null => {
    const m = INSTANT_RE.exec(value);
    if (!m) return null;
    const seconds = Date.parse(`${m[1]}${m[3]}`);
    return Number.isNaN(seconds)
      ? null
      : [seconds, Number((m[2] ?? "").padEnd(6, "0").slice(0, 6))];
  };
  const [ka, kb] = [key(a), key(b)];
  if (!ka || !kb) return null;
  return ka[0] !== kb[0] ? Math.sign(ka[0] - kb[0]) : Math.sign(ka[1] - kb[1]);
}

/**
 * "{N} persone hanno risposto prima che la data fosse scelta": live people whose answer is older than
 * the `chosen_at` of the date decision. 0 when there is no taken date, when "Ho capito" was pressed
 * for THIS `chosen_at`, or on an old schema. An answer at exactly `chosen_at` is not counted.
 */
export function dateNoticeCount(
  snapshot: Pick<RsvpSnapshot, "responses" | "dateChosenAt" | "dateNoticeDismissedFor">,
  guests: readonly (Pick<GuestView, "id" | "deletedAt"> & SpouseAware)[],
): number {
  const chosen = snapshot.dateChosenAt ?? null;
  if (chosen === null) return 0;
  const dismissed = snapshot.dateNoticeDismissedFor ?? null;
  if (dismissed !== null && compareInstants(dismissed, chosen) === 0) return 0;
  // The spouses answer "yes" at creation, always before the date, and have no link to resend.
  const alive = new Set(guestsBesidesSpouses(guests).map((g) => g.id));
  let count = 0;
  for (const r of responsesById(snapshot.responses).values()) {
    if (alive.has(r.guestId) && compareInstants(r.answeredAt, chosen) === -1) count += 1;
  }
  return count;
}

// ---------------------------------------------------------------- "Segna presenza" (AC7, D10)

/** What marking `ids` as `status` will do, from the snapshot the person sees ("in base a quello che vedi"). */
export interface MarkPresencePreview {
  /** People of the selection (without repeats). */
  total: number;
  /** Will change: they get the value (or lose the answer for `null`). */
  toChange: number;
  /** Of those, who had already answered... */
  alreadyAnswered: number;
  /** ...and how many of those answered themselves ("dall'invitato"). */
  answeredByGuest: number;
  /** Diet preferences that will be cleared (No and "In attesa" clear them). */
  preferencesCleared: number;
  /** Already have the value: stay as they are, origin and date included (BR8). */
  unchanged: number;
}

export function markPresencePreview(
  ids: readonly string[],
  status: PresenceStatus | null,
  responses: readonly RsvpResponse[],
): MarkPresencePreview {
  const byId = responsesById(responses);
  const out: MarkPresencePreview = {
    total: 0,
    toChange: 0,
    alreadyAnswered: 0,
    answeredByGuest: 0,
    preferencesCleared: 0,
    unchanged: 0,
  };
  for (const id of new Set(ids)) {
    out.total += 1;
    const current = byId.get(id);
    if ((current?.status ?? null) === status) {
      out.unchanged += 1;
      continue;
    }
    out.toChange += 1;
    if (!current) continue;
    out.alreadyAnswered += 1;
    if (current.source === "guest") out.answeredByGuest += 1;
    // `yes` keeps the preferences of who is already yes (they are `unchanged`); the others have none.
    if (status !== "yes" && (current.diet.length > 0 || current.dietNote !== null)) {
      out.preferencesCleared += 1;
    }
  }
  return out;
}

// ---------------------------------------------------------------- Annulla in chunks (P7, QA-29)

/** One person of `rsvp_mark_presence`'s `changed`: what the answer was and the token it left. */
export interface MarkChanged {
  id: string;
  previous: ResponseRow | null;
  /** `updated_at` the write left (opaque), `null` after a delete. */
  token: string | null;
}

/** One item of `rsvp_restore_responses`. `previous` is the answer without its token. */
export interface RestoreItem {
  id: string;
  token: string | null;
  previous: Omit<ResponseRow, "updated_at"> | null;
}

export const RESTORE_CHUNK = 1000;
export const RESTORE_CHUNK_SMALL = 500;
/** A server action body above 1 MB is refused: stay under 800 KB measured (QA-29). */
export const RESTORE_BODY_LIMIT = 800 * 1024;

export function restoreItemsOf(changed: readonly MarkChanged[]): RestoreItem[] {
  return changed.map(({ id, previous, token }) => ({
    id,
    token,
    previous: previous
      ? {
          status: previous.status,
          diet: previous.diet,
          diet_note: previous.diet_note,
          source: previous.source,
          answered_at: previous.answered_at,
        }
      : null,
  }));
}

/**
 * The calls of an Annulla: chunks of 1000; a chunk whose serialized body is over 800 KB (notes full
 * of emoji) is halved (1000 -> 500 -> 250 ...), measuring each half too, until it fits or is a
 * single item. Measured, not guessed.
 */
export function restoreChunks(items: readonly RestoreItem[]): RestoreItem[][] {
  const encoder = new TextEncoder();
  const fits = (part: readonly RestoreItem[]) =>
    part.length <= 1 ||
    encoder.encode(JSON.stringify({ items: part })).length <= RESTORE_BODY_LIMIT;
  const split = (part: readonly RestoreItem[]): RestoreItem[][] => {
    if (fits(part)) return [[...part]];
    const half = Math.ceil(part.length / 2);
    return [...split(part.slice(0, half)), ...split(part.slice(half))];
  };
  const chunks: RestoreItem[][] = [];
  for (let i = 0; i < items.length; i += RESTORE_CHUNK) {
    chunks.push(...split(items.slice(i, i + RESTORE_CHUNK)));
  }
  return chunks;
}
