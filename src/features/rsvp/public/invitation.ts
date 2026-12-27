import {
  buildInviteContent,
  deadlineLine,
  formatTimeIt,
  placeLabel,
  type InviteContent,
  type InviteEvent,
} from "@/domain/invites";
import { weddingPassed } from "@/domain/page/after";
import { todayInRome } from "@/lib/dates/plain-date";
import type { RsvpInvitationPart, RsvpPageData, RsvpPerson } from "../public-rpc";
import { locationText } from "./format";
import type { Esito } from "./gifts";

/**
 * What the guest page needs to show the invitation (FEAT-2026-026). Pure: the page asks, and gets either
 * this or `null` (= the page of today, unchanged). Every failure while building is `null` too: the
 * invitation is an extra and must never take the answers away.
 */
export type PageInvitation = Readonly<{
  /** The one to open first at index 0; two = a mixed group. */
  invitations: readonly [InviteContent] | readonly [InviteContent, InviteContent];
  /** `invite` = shown on arrival, `page` = the answers first, "Rivedi l'invito" at the top. */
  arrival: "invite" | "page";
  deadlineLine: string | null;
  /** Somebody answered or answers are closed: the layer's last button says "Torna alla pagina". */
  answered: boolean;
  /** The couple in the order the couple chose, for the whole page. */
  couple: [string | null, string | null];
  /** BR7: "Dalle 21.30, Villa Aurora, Fiesole." for the people invited to the party only; null = keep today's text. */
  partyLine: string | null;
}>;

/** `?invito=` : only these two, only when the link really has that invitation. */
const WANTED: Readonly<Record<string, InviteEvent>> = { matrimonio: "wedding", party: "party" };

/** Somebody has answered, also if the couple wrote it for them. */
const hasAnswer = (people: readonly RsvpPerson[]) =>
  people.some((p) => p.status !== null || p.answered_at !== null);

/** Which partner is first: the page applies it everywhere (the DB keeps [A, B]). */
export function orderedCouple(
  couple: RsvpPageData["couple"],
  first: 1 | 2,
): [string | null, string | null] {
  return first === 2 ? [couple[1], couple[0]] : [couple[0], couple[1]];
}

function content(
  page: RsvpPageData,
  event: InviteEvent,
  part: RsvpInvitationPart,
  first: 1 | 2,
  ids: readonly string[],
): InviteContent | null {
  const byId = new Map(page.people.map((p) => [p.id, p]));
  // `ids` is already in the one order of the names (REV2-4): the index is the position, whatever the age.
  const people = ids
    .map((id, position) => ({ person: byId.get(id), position }))
    .filter(
      (m): m is { person: RsvpPerson; position: number } =>
        m.person !== undefined && (m.person.party_only === true) === (event === "party"),
    )
    .map(({ person, position }) => ({ firstName: person.first_name, category: person.category, position }));
  if (people.length === 0) return null;
  return buildInviteContent({
    event,
    people,
    partner1: page.couple[0],
    partner2: page.couple[1],
    first,
    date: page.date ? page.date.slice(0, 10) : null,
    time: part.time,
    place: placeLabel(page.location?.name, page.location?.comune),
    style: part.style,
    palette: part.palette,
    music: part.music,
    texts: { phrase: part.phrase },
  });
}

export function buildPageInvitation(
  page: RsvpPageData,
  options: { invito: unknown; esito: Esito | null; now: Date },
): PageInvitation | null {
  try {
    const inv = page.invitation;
    if (!inv) return null;
    const wedding = inv.wedding ? content(page, "wedding", inv.wedding, inv.first, inv.people) : null;
    const party = inv.party ? content(page, "party", inv.party, inv.first, inv.people) : null;
    const present = [wedding, party].filter((c): c is InviteContent => c !== null);
    if (present.length === 0) return null;
    const asked = typeof options.invito === "string" ? WANTED[options.invito] : undefined;
    const sorted =
      present.length === 2 && asked === "party" ? [present[1]!, present[0]!] : present;
    const invitations = sorted.length === 2 ? ([sorted[0]!, sorted[1]!] as const) : ([sorted[0]!] as const);

    const closed = page.deadline?.closed === true;
    const answered = closed || hasAnswer(page.people);
    // after the day the link opens the page: the invitation only from "Rivedi l'invito"
    const past = weddingPassed(page.date, options.now);
    const arrival = answered || past || options.esito !== null ? "page" : "invite";
    const line =
      page.deadline && !closed ? deadlineLine(page.deadline.on, todayInRome(options.now)) : null;
    const partyTime = party && inv.party ? formatTimeIt("party", inv.party.time) : null;
    const partyLine = partyTime
      ? `${partyTime[0]!.toUpperCase()}${partyTime.slice(1)}, ${
          page.location ? locationText(page.location) : "luogo da confermare"
        }.`
      : null;
    return {
      invitations,
      arrival,
      answered,
      deadlineLine: line,
      couple: orderedCouple(page.couple, inv.first),
      partyLine,
    };
  } catch {
    return null;
  }
}
