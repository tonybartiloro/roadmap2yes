import { normalizeText } from "./normalize";
import { sideKeyOf } from "./counts";
import type { Guest, GuestCategory, GuestGroup, GuestTable, SideKey } from "./types";

/** `null` = no filter on that field. `"none"` = "Senza gruppo" / "Senza tavolo". */
export type GuestFilters = {
  query: string;
  side: SideKey | null;
  category: GuestCategory | null;
  groupId: string | "none" | null;
  tableId: string | "none" | null;
  /** RSVP filters (R-07). They act only when the context carries `rsvp`. */
  presence: RsvpPresenceFilter | null;
  /** Only people who said Sì and have at least one preference. */
  withDiet: boolean;
  link: LinkFilter | null;
  /** Only people marked "Testimone" (AC18). Works on any guest carrying `witness`. */
  witnesses: boolean;
  /** "Viene a" (FEAT-2026-012): all, only "Tutto" or only "Solo al party". */
  party: PartyFilter;
};

export type PartyFilter = "all" | "everything" | "party";

export type RsvpPresenceFilter = "yes" | "no" | "pending";
export type RsvpLinkFilter = "none" | "to_share" | "shared" | "resend" | "expired";
/** `to_send`: has an invitation still to send, or to send again (not a state of the link). */
export type LinkFilter = RsvpLinkFilter | "to_send";

export const NO_FILTERS: GuestFilters = {
  query: "",
  side: null,
  category: null,
  groupId: null,
  tableId: null,
  presence: null,
  withDiet: false,
  link: null,
  witnesses: false,
  party: "all",
};

/**
 * RSVP of a person, as lookups by id (the domain does not import the features). Each one is O(1);
 * an unknown id is "pending", no preferences, "none".
 */
export type RsvpLookup = {
  presence: (id: string) => RsvpPresenceFilter;
  hasDiet: (id: string) => boolean;
  link: (id: string) => RsvpLinkFilter;
  /** Has an invitation to send or to send again; absent without the invitations. */
  toSend?: (id: string) => boolean;
};

type Context = {
  groups: readonly GuestGroup[];
  tables: readonly GuestTable[];
  rsvp?: RsvpLookup;
};

const liveIds = (items: readonly { id: string; deletedAt: string | null }[]) =>
  new Set(items.filter((i) => !i.deletedAt).map((i) => i.id));

/** Search by name: every word must appear in "first last" (accents and case ignored). */
export function matchesQuery(guest: Guest, query: string): boolean {
  const words = normalizeText(query).split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const name = normalizeText(`${guest.firstName} ${guest.lastName ?? ""}`);
  return words.every((w) => name.includes(w));
}

/**
 * Number of active filters (the search box does not count: it has no chip in the sheet). The three
 * RSVP filters count only with `hasRsvp` (RSVP data read): without it `filterGuests` ignores them,
 * so counting them would leave a stuck, invisible filter.
 */
export function activeFilterCount(f: GuestFilters, hasRsvp = false): number {
  const base =
    [f.side, f.category, f.groupId, f.tableId].filter((v) => v !== null).length +
    (f.witnesses ? 1 : 0) +
    (f.party !== "all" ? 1 : 0);
  const rsvp = [f.presence, f.link].filter((v) => v !== null).length + (f.withDiet ? 1 : 0);
  return base + (hasRsvp ? rsvp : 0);
}

export const hasActiveFilters = (f: GuestFilters, hasRsvp = false): boolean =>
  activeFilterCount(f, hasRsvp) > 0 || normalizeText(f.query) !== "";

/** Live guests matching all filters together. A deleted group/table counts as "none". */
export function filterGuests<G extends Guest & { witness?: boolean }>(
  guests: readonly G[],
  filters: GuestFilters,
  { groups, tables, rsvp }: Context,
): G[] {
  const liveGroups = liveIds(groups);
  const liveTables = liveIds(tables);
  return guests.filter((g) => {
    if (g.deletedAt) return false;
    if (filters.witnesses && !g.witness) return false;
    if (filters.party !== "all" && (g.partyOnly === true) !== (filters.party === "party")) {
      return false;
    }
    if (filters.side !== null && sideKeyOf(g) !== filters.side) return false;
    if (filters.category !== null && g.category !== filters.category) return false;
    if (filters.groupId !== null) {
      const effective = g.groupId && liveGroups.has(g.groupId) ? g.groupId : "none";
      if (effective !== filters.groupId) return false;
    }
    if (filters.tableId !== null) {
      // Who comes only to the party has no table by rule: "Senza tavolo" does not list them (AC6).
      if (filters.tableId === "none" && g.partyOnly === true) return false;
      const effective = g.tableId && liveTables.has(g.tableId) ? g.tableId : "none";
      if (effective !== filters.tableId) return false;
    }
    if (rsvp) {
      if (filters.presence !== null && rsvp.presence(g.id) !== filters.presence) return false;
      if (filters.withDiet && !(rsvp.presence(g.id) === "yes" && rsvp.hasDiet(g.id))) return false;
      if (filters.link === "to_send") {
        if (!rsvp.toSend?.(g.id)) return false;
      } else if (filters.link !== null && rsvp.link(g.id) !== filters.link) return false;
    }
    return matchesQuery(g, filters.query);
  });
}

/** "42 persone", or "12 di 42 persone" when filters narrow the list. */
export function peopleSummary(shown: number, total: number): string {
  const noun = total === 1 ? "persona" : "persone";
  return shown === total ? `${total} ${noun}` : `${shown} di ${total} ${noun}`;
}
