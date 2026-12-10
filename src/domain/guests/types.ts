import type { TableShape } from "./room";
import type { SpouseSlot } from "./seats";

/** Stored values; they match the `guests` table check constraints. */
export const GUEST_CATEGORIES = ["adult", "child", "infant"] as const;
export type GuestCategory = (typeof GUEST_CATEGORIES)[number];

/** Stored side; `null` on a guest means "Non indicato". */
export const GUEST_SIDES = ["A", "B", "both"] as const;
export type GuestSide = (typeof GUEST_SIDES)[number];

export const CATEGORY_LABELS: Record<GuestCategory, string> = {
  adult: "Adulto",
  child: "Bambino",
  infant: "Neonato (0-2 anni)",
};

/**
 * The fields added by R-06 (`seat`, `witness`, `spouse`; the table's `shape`, `posX`, `posY`,
 * `spouses`, `seatWitnesses`) are optional on purpose: fixtures written before R-06 keep compiling,
 * and `loadGuests` always sets them when the database has them. Absent reads as `null` / `false`
 * (`shape`: `round`). On a database older than M1/M2 they stay absent (`schemaLevel`, FEAT-2026-010).
 */
export type Guest = {
  id: string;
  firstName: string;
  lastName: string | null;
  category: GuestCategory;
  side: GuestSide | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  groupId: string | null;
  tableId: string | null;
  /** Soft delete: a deleted guest is never counted, listed or exported. */
  deletedAt: string | null;
  /** Seat number 1..999 at the table, `null` = "Senza posto" or no table (M1). */
  seat?: number | null;
  /** "Testimone" (M2). Never true for a spouse. */
  witness?: boolean;
  /** The partner this person stands for: `A`/`B`, `null` for everyone else (M2). */
  spouse?: SpouseSlot | null;
  /**
   * "Viene a": `true` = only the party, never a table or a seat (FEAT-2026-012, database rule).
   * Optional like the R-06 fields: absent reads as `false` ("Tutto"), and a spouse is never true.
   */
  partyOnly?: boolean;
};

export type GuestGroup = { id: string; name: string; deletedAt: string | null };

export type GuestTable = {
  id: string;
  name: string;
  capacity: number | null;
  deletedAt: string | null;
  /** Shape on the map (M1); absent = `round`. */
  shape?: TableShape;
  /** Top-left cell in the room, both `null` = "Da posizionare" (M1). */
  posX?: number | null;
  posY?: number | null;
  /** The wedding-party table, one per wedding, never deleted (M2). */
  spouses?: boolean;
  /** "Fai sedere i testimoni qui", only on the wedding-party table (M2). */
  seatWitnesses?: boolean;
};

export type GuestCounts = { total: number; adult: number; child: number; infant: number };

/** Side bucket for counts and filters: `none` = "Senza lato" / "Non indicato". */
export type SideKey = GuestSide | "none";
