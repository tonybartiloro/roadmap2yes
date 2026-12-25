import { z } from "zod";
import type { ActionResult } from "@/features/decisions/types";
import { failure, notReady, retryDeadlock, type Db } from "./data";

/**
 * "Proponi i posti" (FEAT-2026-038): writing what the couple accepted (`guests_accept_seats`, all
 * or nothing) and its "Annulla" (`guests_undo_accept_seats`). Same rules as the rest of the module:
 * the user's client, fixed texts by code, only opaque ids travel.
 */

/** One person at one table, in seating order (`proposalItems`). */
export interface SeatItem {
  id: string;
  table_id: string;
}

export interface SeatedItem extends SeatItem {
  seat: number | null;
}

const uuid = z.string().uuid();
export const proposalSchema = z.object({
  items: z
    .array(z.object({ id: uuid, table_id: uuid }))
    .min(1)
    .max(1000),
});

const plain = (items: readonly SeatItem[]) => items.map(({ id, table_id }) => ({ id, table_id }));

/** `seats_changed`: something no longer holds, nothing was written. */
export async function acceptSeats(
  db: Db,
  input: { items: readonly SeatItem[] },
): Promise<ActionResult<{ seated: SeatedItem[] }>> {
  const result = await retryDeadlock(() =>
    db.rpc("guests_accept_seats", { p_items: plain(input.items) }),
  );
  if (result.error) return notReady(failure(result.error));
  const body = result.data as { seated?: unknown } | null;
  if (!body || !Array.isArray(body.seated)) return failure(null);
  return { ok: true, data: { seated: body.seated as SeatedItem[] } };
}

/** `kept`: who was moved or deleted meanwhile and stays as they are. */
export async function undoAcceptSeats(
  db: Db,
  input: { items: readonly SeatItem[] },
): Promise<ActionResult<{ removed: number; kept: number }>> {
  const result = await retryDeadlock(() =>
    db.rpc("guests_undo_accept_seats", { p_items: plain(input.items) }),
  );
  if (result.error) return notReady(failure(result.error));
  const body = result.data as { removed?: unknown; kept?: unknown } | null;
  if (!body || typeof body.removed !== "number" || typeof body.kept !== "number") {
    return failure(null);
  }
  return { ok: true, data: { removed: body.removed, kept: body.kept } };
}
