/**
 * The programme of the day (FEAT-2026-037), pure and client-safe. The guests are filtered by the DATABASE
 * (`private.rsvp_programme_json`); these are the same rules for the couple's page and its preview. `cases.ts`
 * is checked against both, so the two cannot drift apart.
 */

/** Who reads a moment: everybody, only who is invited to everything, only who is invited to the party only. */
export type Audience = "all" | "wedding" | "party";

/** The two kinds of guests the couple can look through. */
export type ProgrammeView = "everything" | "party";

export const MAX_MOMENTS = 40;

/** Times before this belong to the night after the wedding: they come last (AC2). */
export const AFTER_MIDNIGHT_UNTIL = "06:00";

/** `HH:MM`. */
export function isAfterMidnight(starts: string): boolean {
  return starts < AFTER_MIDNIGHT_UNTIL;
}

/**
 * By time, the small hours last. The sort is stable: two moments at the same time keep the order they came in,
 * which is the order they were written (BR7).
 */
export function orderMoments<T extends { starts: string }>(moments: readonly T[]): T[] {
  return [...moments].sort(
    (a, b) =>
      Number(isAfterMidnight(a.starts)) - Number(isAfterMidnight(b.starts)) ||
      a.starts.localeCompare(b.starts),
  );
}

/** The moments one kind of guest reads (AC3), in the order given. */
export function momentsFor<T extends { audience: Audience }>(
  moments: readonly T[],
  view: ProgrammeView,
): T[] {
  const own: Audience = view === "everything" ? "wedding" : "party";
  return moments.filter((m) => m.audience === "all" || m.audience === own);
}
