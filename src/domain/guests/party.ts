import { isSpouse } from "./spouses";
import type { Guest, GuestTable } from "./types";

type PartyAware = Pick<Guest, "partyOnly" | "spouse" | "deletedAt">;

/** "Solo al party". Absent reads as "Tutto". */
export const isPartyOnly = (g: Pick<Guest, "partyOnly">): boolean => g.partyOnly === true;

/** Who can sit at a table: alive, not a spouse (they have their own table), not party-only. */
export const seatable = (g: PartyAware): boolean =>
  !g.deletedAt && !isSpouse(g) && !isPartyOnly(g);

/** Live people marked "Solo al party". Deleted ones are never counted. */
export const partyCount = (guests: readonly PartyAware[]): number =>
  guests.reduce((n, g) => (!g.deletedAt && isPartyOnly(g) ? n + 1 : n), 0);

/** Who can be marked: alive and not a spouse (spouses are always "Tutto"). */
export const canBePartyOnly = (g: PartyAware): boolean => !g.deletedAt && !isSpouse(g);

export type PartyPlan = {
  /** People whose value would change. */
  changing: Guest[];
  /** People who already have the chosen value. */
  already: number;
  spousesSkipped: number;
  /** Among `changing`, those seated at a live table: they leave it (only when marking). */
  leavingTable: Guest[];
};

/**
 * Outcome of a bulk "Viene a" change before confirming. Deleted people are ignored; spouses are
 * skipped; `value` true = "Solo al party". Seated people are listed only when marking, and only
 * at a live table (a pointer to a deleted table is not a seat).
 */
export function planPartyChange(
  selection: readonly Guest[],
  value: boolean,
  tables: readonly Pick<GuestTable, "id" | "deletedAt">[] = [],
): PartyPlan {
  const liveTables = new Set(tables.filter((t) => !t.deletedAt).map((t) => t.id));
  const plan: PartyPlan = { changing: [], already: 0, spousesSkipped: 0, leavingTable: [] };
  for (const g of selection) {
    if (g.deletedAt) continue;
    if (isSpouse(g)) {
      plan.spousesSkipped += 1;
    } else if (isPartyOnly(g) === value) {
      plan.already += 1;
    } else {
      plan.changing.push(g);
      if (value && g.tableId && liveTables.has(g.tableId)) plan.leavingTable.push(g);
    }
  }
  return plan;
}
