import { z } from "zod";
import { SEAT_MAX } from "@/domain/guests";
import type { ActionResult } from "@/features/decisions/types";
import {
  failure,
  notReady,
  retryDeadlock,
  seatTakenMessage,
  TABLE_GONE,
  undoBulk,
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
  if (result.error) return seatFailure(result.error);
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
 * Annulla of `setSeatWitnesses`: the switch goes back to what it was, then the people go back with
 * `guests_bulk_undo` (table and seat), exactly as returned. The flag first, so a witness put back
 * at the table is never refused for a switch that is off.
 */
export async function undoSeatWitnesses(
  db: Db,
  input: { tableId: string; previousOn: boolean; previous: readonly BulkPrevious[] },
): Promise<ActionResult<{ restored: number }>> {
  const flag = await retryDeadlock(() =>
    db
      .from("guest_tables")
      .update({ seat_witnesses: input.previousOn })
      .eq("id", input.tableId)
      .is("deleted_at", null)
      .select("id"),
  );
  if (flag.error) return seatFailure(flag.error);
  if ((flag.data?.length ?? 0) !== 1) return { ok: false, code: "not_found", message: TABLE_GONE };
  if (input.previous.length === 0) return { ok: true, data: { restored: 0 } };
  const undone = await undoBulk(db, { previous: input.previous });
  return undone.ok ? { ok: true, data: { restored: undone.data.restored } } : undone;
}
