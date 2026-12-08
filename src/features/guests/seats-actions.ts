"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/features/decisions/types";
import { createClient } from "@/lib/supabase/server";
import { GENERIC_ERROR, type Db } from "./data";
import {
  restoreSeats,
  seatSchemas,
  setSeat,
  setSeatWitnesses,
  undoSeatWitnesses,
  type SeatPrevious,
  type WitnessesChange,
} from "./seats-data";

/**
 * Server actions of the seats and of the witnesses switch. Session from the cookies, shape check,
 * then the data function with the user's client; results carry fixed texts only (ADR-0002).
 */

const expired = {
  ok: false,
  code: "session",
  message: "La sessione è scaduta. Entra di nuovo: non hai perso nulla.",
} as const;
const invalid = { ok: false, code: "invalid", message: GENERIC_ERROR } as const;

async function session(): Promise<Db | null> {
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  return data?.claims?.sub ? db : null;
}

function refreshed<T extends { ok: boolean }>(result: T): T {
  if (result.ok) revalidatePath("/invitati");
  return result;
}

/** "Cambia posto" and the drag in the panel: a free seat, or a swap when `expected` sits there. */
export async function setSeatAction(
  input: unknown,
): Promise<ActionResult<{ previous: SeatPrevious[]; swapped: boolean }>> {
  const parsed = seatSchemas.set.safeParse(input);
  if (!parsed.success) return invalid;
  const db = await session();
  if (!db) return expired;
  return refreshed(await setSeat(db, parsed.data));
}

/** Annulla of a seat change: both people back, a seat taken meanwhile becomes the first free one. */
export async function restoreSeatsAction(
  input: unknown,
): Promise<ActionResult<{ restored: number }>> {
  const parsed = seatSchemas.restore.safeParse(input);
  if (!parsed.success) return invalid;
  const db = await session();
  if (!db) return expired;
  return refreshed(await restoreSeats(db, parsed.data));
}

/** "Fai sedere i testimoni qui", on or off. */
export async function setSeatWitnessesAction(
  input: unknown,
): Promise<ActionResult<WitnessesChange>> {
  const parsed = seatSchemas.witnesses.safeParse(input);
  if (!parsed.success) return invalid;
  const db = await session();
  if (!db) return expired;
  return refreshed(await setSeatWitnesses(db, parsed.data));
}

/** Annulla of the switch: the flag as it was and the witnesses back at their tables and seats. */
export async function undoSeatWitnessesAction(
  input: unknown,
): Promise<ActionResult<{ restored: number }>> {
  const parsed = seatSchemas.undoWitnesses.safeParse(input);
  if (!parsed.success) return invalid;
  const db = await session();
  if (!db) return expired;
  return refreshed(await undoSeatWitnesses(db, parsed.data));
}
