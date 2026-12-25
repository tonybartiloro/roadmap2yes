import { plural } from "@/components/format";
import {
  normalizeText,
  type Guest,
  type GuestCategory,
  type GuestCounts,
  type GuestSide,
} from "@/domain/guests";
import type { BulkPrevious, GroupView, GuestView } from "./data";
import { formatSharedDay, type RsvpResponse } from "@/features/rsvp/view";

/**
 * The `party` entry the Annulla of the form's mark sends to `undoPartyAction` (INVOKER, under RLS):
 * built from the person as the screen loaded them, BEFORE the save: the value and the table (and
 * seat) to put back. Needs level `m3` (`party_only` is then always set on the view).
 */
export function partyUndoEntry(guest: GuestView): BulkPrevious {
  return {
    id: guest.id,
    op: "party",
    group_id: guest.groupId,
    table_id: guest.tableId,
    deleted: false,
    seat: guest.seat ?? null,
    party_only: guest.partyOnly === true,
  };
}

/** Rows shown at a time per list, and the size above which groups start closed (design §2.1). */
export const PAGE_SIZE = 100;
export const COLLAPSE_ABOVE = 100;

export interface PartnerNames {
  a: string;
  b: string;
}

export const fullName = (g: Pick<Guest, "firstName" | "lastName">): string =>
  [g.firstName, g.lastName].filter(Boolean).join(" ");

/** Alphabetical: last name, then first name (design 2.1). Used by the groups and the flat list. */
export function compareNames(a: Pick<Guest, "firstName" | "lastName">, b: typeof a): number {
  // Last name, then first name, Italian collation (accents and case do not reorder).
  const byLast = (a.lastName ?? "").localeCompare(b.lastName ?? "", "it", { sensitivity: "base" });
  return byLast !== 0
    ? byLast
    : a.firstName.localeCompare(b.firstName, "it", { sensitivity: "base" });
}

export function sideText(side: GuestSide | null, partners: PartnerNames): string {
  if (side === "A") return partners.a;
  if (side === "B") return partners.b;
  return side === "both" ? "Entrambi" : "Non indicato";
}

/** "Tavolo 3" for a row; a name that already starts with "Tavolo" is not repeated. */
export const tableLabel = (name: string): string =>
  /^tavolo\b/i.test(name.trim()) ? name.trim() : `Tavolo ${name.trim()}`;

/** Short type text for a row: nothing for an adult. */
export const typeText = (category: GuestCategory): string =>
  category === "child" ? "Bambino" : category === "infant" ? "Neonato" : "";

const typeWord = (category: GuestCategory): string =>
  category === "child" ? "bambino" : category === "infant" ? "neonato" : "adulto";

/** "2 adulti, 1 bambino" (zeros left out). */
export function categorySummary(counts: GuestCounts): string {
  const parts = [
    counts.adult > 0 ? plural(counts.adult, "adulto", "adulti") : "",
    counts.child > 0 ? plural(counts.child, "bambino", "bambini") : "",
    counts.infant > 0 ? plural(counts.infant, "neonato", "neonati") : "",
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "nessuno";
}

/** "42 persone · 30 adulti · 8 bambini · 4 neonati" (all four numbers, always). */
export function breakdown(counts: GuestCounts): string {
  return [
    plural(counts.adult, "adulto", "adulti"),
    plural(counts.child, "bambino", "bambini"),
    plural(counts.infant, "neonato", "neonati"),
  ].join(" · ");
}

/** Accessible name of a row: "Mario Rossi, adulto, Famiglia Rossi". */
export function rowLabel(guest: Guest, groupName: string | null): string {
  return [fullName(guest), typeWord(guest.category), groupName].filter(Boolean).join(", ");
}

export interface Section {
  /** `null` = "Senza gruppo". */
  id: string | null;
  name: string;
  group: GroupView | null;
  members: GuestView[];
}

/** Live group id of a guest; a deleted group means "Senza gruppo" (P2). */
export function liveGroupId(guest: Guest, groups: readonly GroupView[]): string | null {
  const group = guest.groupId ? groups.find((g) => g.id === guest.groupId) : undefined;
  return group && !group.deletedAt ? group.id : null;
}

/**
 * Sections for the grouped list: live groups by name, then "Senza gruppo". `guests` are the live
 * guests to show; empty groups appear only when `keepEmpty` (no filters active).
 */
export function buildSections(
  guests: readonly GuestView[],
  groups: readonly GroupView[],
  keepEmpty: boolean,
): Section[] {
  const liveIds = new Set(groups.filter((g) => !g.deletedAt).map((g) => g.id));
  const members = new Map<string | null, GuestView[]>();
  for (const guest of guests) {
    const key = guest.groupId && liveIds.has(guest.groupId) ? guest.groupId : null;
    const bucket = members.get(key);
    if (bucket) bucket.push(guest);
    else members.set(key, [guest]);
  }
  const sections: Section[] = groups
    .filter((g) => !g.deletedAt)
    .toSorted((a, b) => (normalizeText(a.name) < normalizeText(b.name) ? -1 : 1))
    .map((group) => ({
      id: group.id,
      name: group.name,
      group,
      members: (members.get(group.id) ?? []).toSorted(compareNames),
    }))
    .filter((section) => keepEmpty || section.members.length > 0);
  const loose = members.get(null) ?? [];
  if (loose.length > 0) {
    sections.push({
      id: null,
      name: "Senza gruppo",
      group: null,
      members: loose.toSorted(compareNames),
    });
  }
  return sections;
}

/** "AV" of "Anna Verdi"; one letter without a last name. */
export const initials = (g: Pick<Guest, "firstName" | "lastName">): string =>
  [g.firstName, g.lastName].map((part) => part?.trim().charAt(0).toUpperCase() ?? "").join("");

/** Where a group sits: "Tavolo 2", "2 tavoli", "Tavolo 2, 1 senza", "Senza tavolo"; `null` without tables. */
export function groupTableText(
  members: readonly Pick<GuestView, "tableId" | "partyOnly">[],
  labels: ReadonlyMap<string, string> | null,
): string | null {
  // who comes only to the party has no table by rule
  const seated = members.filter((m) => m.partyOnly !== true);
  if (!labels || seated.length === 0) return null;
  const at = seated.flatMap((m) => (m.tableId && labels.has(m.tableId) ? [m.tableId] : []));
  const tables = new Set(at);
  const without = seated.length - at.length;
  if (tables.size === 0) return "Senza tavolo";
  const where = tables.size === 1 ? labels.get([...tables][0]!)! : `${tables.size} tavoli`;
  return without > 0 ? `${where}, ${without} senza` : where;
}

export interface GroupAnswer {
  /** "Vengono", "Non vengono", "In attesa", "4 sì, 2 no", "2 su 8". */
  text: string;
  tone: "yes" | "no" | "pending";
}

/** The one state of a group, in words. `null` for an empty one. */
export function groupAnswer(presences: readonly ("yes" | "no" | "pending")[]): GroupAnswer | null {
  const all = presences.length;
  if (all === 0) return null;
  const yes = presences.filter((p) => p === "yes").length;
  const no = presences.filter((p) => p === "no").length;
  if (yes === all) return { text: all === 1 ? "Viene" : "Vengono", tone: "yes" };
  if (no === all) return { text: all === 1 ? "Non viene" : "Non vengono", tone: "no" };
  if (yes + no === 0) return { text: "In attesa", tone: "pending" };
  if (yes + no === all) return { text: `${yes} sì, ${no} no`, tone: "yes" };
  return { text: `${yes + no} su ${all}`, tone: "pending" };
}

export const SPOUSE_PRESENCE = "La presenza degli sposi è sempre Sì.";

/** "Ultima risposta: 12 dic, da voi". */
export function lastAnswer(response: Pick<RsvpResponse, "source" | "answeredAt">): string {
  const who = response.source === "couple" ? "da voi" : "dall'invitato";
  return `Ultima risposta: ${formatSharedDay(response.answeredAt)}, ${who}`;
}
