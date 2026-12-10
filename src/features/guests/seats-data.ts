import { z } from "zod";
import { SEAT_MAX } from "@/domain/guests";
import type { ActionResult } from "@/features/decisions/types";
import {
  failure,
  notReady,
  RESTORE_PARTY_ONLY,
  retryDeadlock,
  seatTakenMessage,
  undoBulk,
  zeroRows,
  type BulkPrevious,
  type Db,
} from "./data";
import { MAX_SELECTION, previousEntry, SELECTION_TOO_LARGE } from "./schemas";

/**
 * Seats and witnesses (FEAT-2026-010): `guests_set_seat` (a free seat, or a swap with the person
 * who sits there), `guests_restore_seats` (its Annulla) and `set_seat_witnesses` (the wedding-party
 * table's switch, with its Annulla). The seat is NOT part of the versioned write of a person (BR9):
 * it never raises `version` and never opens the conflict dialog. Same rules as the rest of the
 * module: the user's client, fixed texts by code, never a database message.
 */

const uuid = z.string().uuid();
const seatNumber = z.number().int().min(1).max(SEAT_MAX);

/** One entry of `previous` of `guests_set_seat`, as `guests_restore_seats` takes it back. */
export interface SeatPrevious {
  id: string;
  table_id: string | null;
  seat: number | null;
}

const seatPrevious = z.object({ id: uuid, table_id: uuid.nullable(), seat: seatNumber.nullable() });

export const seatSchemas = {
  set: z.object({
    guestId: uuid,
    tableId: uuid,
    seat: seatNumber,
    /** Who sits there as seen by the screen: the swap partner, or `null` for a seat seen free. */
    expected: uuid.nullable().optional(),
  }),
  restore: z.object({ previous: z.array(seatPrevious).min(1).max(1000) }),
  witnesses: z.object({
    tableId: uuid,
    on: z.boolean(),
    /** Witnesses seated elsewhere that the user chose to move ("Sposta"); empty = "Lascia". */
    move: z.array(uuid).max(1000).optional(),
  }),
  undoWitnesses: z.object({
    tableId: uuid,
    previousOn: z.boolean(),
    previous: z.array(previousEntry).max(MAX_SELECTION, SELECTION_TOO_LARGE),
  }),
};

/** The seat texts carry the number the user chose ("Il posto 3 è appena stato occupato."). */
function seatFailure(
  error: { code?: string; message?: string },
  seat?: number,
): ActionResult<never> {
  const result = notReady(failure(error));
  return !result.ok && result.code === "seat_taken"
    ? { ...result, message: seatTakenMessage(seat) }
    : result;
}

/**
 * Seats `guestId` at `seat` of `tableId`. When someone sits there the caller must pass them as
 * `expected` (a swap: they take the seat the person leaves); otherwise it is `seat_taken`, also
 * when the seat changed since the screen was drawn (AC26: the first one wins). `previous` is what
 * `restoreSeats` needs, one entry for a move, two for a swap.
 */
export async function setSeat(
  db: Db,
  input: { guestId: string; tableId: string; seat: number; expected?: string | null },
): Promise<ActionResult<{ previous: SeatPrevious[]; swapped: boolean }>> {
  const result = await retryDeadlock(() =>
    db.rpc("guests_set_seat", {
      p_guest: input.guestId,
      p_table: input.tableId,
      p_seat: input.seat,
      ...(input.expected ? { p_expected: input.expected } : {}),
    }),
  );
  if (result.error) return seatFailure(result.error, input.seat);
  const body = result.data as { previous?: unknown } | null;
  if (!body || !Array.isArray(body.previous)) return failure(null);
  const previous = body.previous as SeatPrevious[];
  return { ok: true, data: { previous, swapped: previous.length > 1 } };
}

/** Annulla of `setSeat`: everyone back to table and seat; a seat taken meanwhile is the first free. */
export async function restoreSeats(
  db: Db,
  input: { previous: readonly SeatPrevious[] },
): Promise<ActionResult<{ restored: number }>> {
  const result = await retryDeadlock(() =>
    db.rpc("guests_restore_seats", { p_previous: input.previous.map((entry) => ({ ...entry })) }),
  );
  if (result.error) {
    const failed = seatFailure(result.error);
    // Someone was marked "solo al party" after the move: say so, never a generic error (PO-1)
    return !failed.ok && failed.code === "party_only_table"
      ? { ...failed, message: RESTORE_PARTY_ONLY }
      : failed;
  }
  const body = result.data as { restored?: unknown } | null;
  if (!body || typeof body.restored !== "number") return failure(null);
  return { ok: true, data: { restored: body.restored } };
}

export interface WitnessesChange {
  /** What `undoSeatWitnesses` needs: where the moved witnesses were, in `guests_bulk_undo` form. */
  previous: BulkPrevious[];
  previousOn: boolean;
  changed: number;
}

/**
 * The switch "Fai sedere i testimoni qui" (AC19). On: the witnesses in `move` sit at the table (the
 * others stay where they are); off: the witnesses seated there are left without a table.
 */
export async function setSeatWitnesses(
  db: Db,
  input: { tableId: string; on: boolean; move?: readonly string[] },
): Promise<ActionResult<WitnessesChange>> {
  const result = await retryDeadlock(() =>
    db.rpc("set_seat_witnesses", {
      p_table: input.tableId,
      p_on: input.on,
      p_move: [...(input.move ?? [])],
    }),
  );
  if (result.error) return seatFailure(result.error);
  const body = result.data as {
    previous?: unknown;
    previousOn?: unknown;
    changed?: unknown;
  } | null;
  if (
    !body ||
    !Array.isArray(body.previous) ||
    typeof body.previousOn !== "boolean" ||
    typeof body.changed !== "number"
  ) {
    return failure(null);
  }
  return {
    ok: true,
    data: {
      previous: body.previous as BulkPrevious[],
      previousOn: body.previousOn,
      changed: body.changed,
    },
  };
}

/**
 * Annulla of `setSeatWitnesses`: the people go back with `guests_bulk_undo` (table and seat),
 * exactly as returned, then the switch goes back to what it was.
 */
export async function undoSeatWitnesses(
  db: Db,
  input: { tableId: string; previousOn: boolean; previous: readonly BulkPrevious[] },
): Promise<ActionResult<{ restored: number }>> {
  // The people first (an undo that fails leaves the switch untouched, so nothing is half done);
  // the switch last. `guests_bulk_undo` does not look at the switch.
  let restored = 0;
  if (input.previous.length > 0) {
    const undone = await undoBulk(db, { previous: input.previous });
    if (!undone.ok) return undone;
    restored = undone.data.restored;
  }
  const flag = await retryDeadlock(() =>
    db
      .from("guest_tables")
      .update({ seat_witnesses: input.previousOn })
      .eq("id", input.tableId)
      .is("deleted_at", null)
      .select("id"),
  );
  const half: ActionResult<never> = {
    ok: false,
    code: "partial",
    message: "Ho rimesso i testimoni ma non l'interruttore. Ricarica la pagina e controlla.",
  };
  if (flag.error) return restored > 0 ? half : seatFailure(flag.error);
  if ((flag.data?.length ?? 0) !== 1) {
    return restored > 0 ? half : zeroRows(db, "guest_tables", input.tableId);
  }
  return { ok: true, data: { restored } };
}
