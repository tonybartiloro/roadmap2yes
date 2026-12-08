import type { SpouseSlot } from "./seats";

/** What the spouse rules need of a guest (the full type grows with M2, not here). */
export type SpouseAware = { deletedAt: string | null; spouse?: SpouseSlot | null };

export const isSpouse = (g: Pick<SpouseAware, "spouse">): boolean => Boolean(g.spouse);

/** Live guests that are not spouses. */
export function guestsBesidesSpouses<G extends SpouseAware>(guests: readonly G[]): G[] {
  return guests.filter((g) => !g.deletedAt && !isSpouse(g));
}

/**
 * BR13: where "empty list" matters (Invitati empty state, guest-count band in Opzioni and in the
 * estimate), empty means nobody besides the spouses. Deleted people do not count; an infant does.
 */
export const isEmptyList = (guests: readonly SpouseAware[]): boolean =>
  guestsBesidesSpouses(guests).length === 0;
