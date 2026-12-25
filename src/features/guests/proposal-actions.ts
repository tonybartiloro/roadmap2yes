"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/features/decisions/types";
import { createClient } from "@/lib/supabase/server";
import { GENERIC_ERROR, type Db } from "./data";
import { acceptSeats, proposalSchema, undoAcceptSeats, type SeatedItem } from "./proposal-data";

/**
 * Server actions of "Proponi i posti": session from the cookies, shape check, then the data
 * function with the user's client; results carry fixed texts only (ADR-0002).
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

/** "Fai sedere N persone". */
export async function acceptSeatsAction(
  input: unknown,
): Promise<ActionResult<{ seated: SeatedItem[] }>> {
  const parsed = proposalSchema.safeParse(input);
  if (!parsed.success) return invalid;
  const db = await session();
  if (!db) return expired;
  return refreshed(await acceptSeats(db, parsed.data));
}

/** "Annulla" of an acceptance. */
export async function undoAcceptSeatsAction(
  input: unknown,
): Promise<ActionResult<{ removed: number; kept: number }>> {
  const parsed = proposalSchema.safeParse(input);
  if (!parsed.success) return invalid;
  const db = await session();
  if (!db) return expired;
  return refreshed(await undoAcceptSeats(db, parsed.data));
}
