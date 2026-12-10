import { partyCount } from "./party";
import type { Guest, GuestCounts, SideKey } from "./types";

// The package index (not part of this task) exports counts, so the party helpers travel with it.
export * from "./party";

export const SIDE_KEYS: readonly SideKey[] = ["A", "B", "both", "none"];

export const emptyCounts = (): GuestCounts => ({ total: 0, adult: 0, child: 0, infant: 0 });

export const sideKeyOf = (guest: Pick<Guest, "side">): SideKey => guest.side ?? "none";

function add(counts: GuestCounts, guest: Guest): void {
  counts[guest.category] += 1;
  counts.total += 1;
}

/** People per category. Deleted guests are never counted; infants count in the total. */
export function countGuests(guests: readonly Guest[]): GuestCounts {
  const counts = emptyCounts();
  for (const g of guests) if (!g.deletedAt) add(counts, g);
  return counts;
}

/**
 * Live people and, among them, those "Solo al party" (AC4: "42 persone, di cui 10 solo al party").
 * Category and side counts stay on all live people.
 */
export function countPeople(guests: readonly Guest[]): { total: number; partyOnly: number } {
  const live = guests.filter((g) => !g.deletedAt);
  return { total: live.length, partyOnly: partyCount(live) };
}

/** The same four numbers for A, B, both and "Senza lato". */
export function countBySide(guests: readonly Guest[]): Record<SideKey, GuestCounts> {
  const result: Record<SideKey, GuestCounts> = {
    A: emptyCounts(),
    B: emptyCounts(),
    both: emptyCounts(),
    none: emptyCounts(),
  };
  for (const g of guests) if (!g.deletedAt) add(result[sideKeyOf(g)], g);
  return result;
}
