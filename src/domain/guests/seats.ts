/**
 * Seats at a table (FEAT-2026-010, R-06). Pure functions; the database trigger `guests_a_seat`
 * applies the same rules, so `autoSeat` mirrors it for the client (previews, tests).
 */

/** The wedding-party table always has at least 2 seats, 1 and 2 kept for the spouses (BR16). */
export const SPOUSES_MIN_SEATS = 2;
/** Highest seat number: the `guests.seat` check and the database trigger stop here (999). */
export const SEAT_MAX = 999;
/** Seat a spouse takes if free: partner A the 1, partner B the 2. */
export const SPOUSE_SEAT = { A: 1, B: 2 } as const;
export type SpouseSlot = keyof typeof SPOUSE_SEAT;

/** A live person at a table, as the seat rules see them. */
export type SeatedPerson = { id: string; seat: number | null };

/**
 * Seats drawn for a table (AC20). With a capacity: the capacity. Without one: the highest of the
 * seat in use and the people seated. The wedding-party table never has fewer than 2.
 */
export function seatCount(
  table: { capacity: number | null; spouses?: boolean },
  people: readonly SeatedPerson[],
): number {
  const floor = table.spouses ? SPOUSES_MIN_SEATS : 0;
  if (table.capacity !== null) return Math.max(table.capacity, floor);
  const highest = people.reduce((max, p) => Math.max(max, p.seat ?? 0), 0);
  return Math.max(highest, people.length, floor);
}

export type SeatSlot<P extends SeatedPerson = SeatedPerson> = { seat: number; person: P | null };

/** People at the table with no seat in 1..count: seated, but over the seats ("Senza posto", AC20). */
export function withoutSeat<P extends SeatedPerson>(people: readonly P[], count: number): P[] {
  return people.filter((p) => p.seat === null || p.seat < 1 || p.seat > count);
}

/** One slot per seat 1..count, "libero" being `person: null`; holes stay free. */
export function seatList<P extends SeatedPerson>(
  people: readonly P[],
  count: number,
): SeatSlot<P>[] {
  const bySeat = new Map<number, P>();
  for (const p of people)
    if (p.seat !== null && p.seat >= 1 && p.seat <= count) bySeat.set(p.seat, p);
  return Array.from({ length: count }, (_, i) => ({
    seat: i + 1,
    person: bySeat.get(i + 1) ?? null,
  }));
}

/**
 * Who loses the seat if the capacity drops to `newCapacity` (AC25): people seated above it, in
 * seat order. People already without a seat are not listed.
 */
export function capacityLoss<P extends SeatedPerson>(
  people: readonly P[],
  newCapacity: number,
): P[] {
  return people
    .filter((p) => p.seat !== null && p.seat > newCapacity)
    .sort((a, b) => a.seat! - b.seat!);
}

export type SeatChoice = {
  seat: number;
  /** Who sits there now (`null` = libero); the person moving is `own`, never an occupant. */
  occupantId: string | null;
  own: boolean;
};

/** "Cambia posto": for each seat 1..count, free, taken (swap) or the person's own. */
export function seatChoices(
  people: readonly SeatedPerson[],
  count: number,
  moverId: string,
): SeatChoice[] {
  return seatList(people, count).map(({ seat, person }) => ({
    seat,
    occupantId: person && person.id !== moverId ? person.id : null,
    own: person?.id === moverId,
  }));
}

/**
 * Seat given automatically (AC21, BR16): the lowest free one. With a capacity, only within it
 * (`null` = "Senza posto"); without one there is always a seat. At the wedding-party table anyone
 * who is not a spouse starts from 3; a spouse takes its own seat (A 1, B 2) if free, else the
 * first free one from 1. `taken` are the seats of the other live people at the table.
 */
export function autoSeat(
  taken: Iterable<number>,
  table: { capacity: number | null; spouses?: boolean },
  spouse: SpouseSlot | null = null,
): number | null {
  const used = new Set(taken);
  const limit = Math.min(table.capacity ?? SEAT_MAX, SEAT_MAX);
  const own = spouse ? SPOUSE_SEAT[spouse] : null;
  if (table.spouses && own !== null && !used.has(own) && own <= limit) return own;
  const start = table.spouses && !spouse ? SPOUSES_MIN_SEATS + 1 : 1;
  for (let seat = start; seat <= limit; seat += 1) if (!used.has(seat)) return seat;
  return null;
}
