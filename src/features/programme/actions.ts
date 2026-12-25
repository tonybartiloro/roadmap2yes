"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import * as data from "./data";
import { schemas } from "./schemas";
import type { ActionResult, Db, VersionedResult } from "./types";

/**
 * Server actions of the programme of the day. Each one: shape check, session from the cookies (never a token
 * argument), then the data function with the USER'S client (RLS decides).
 */

const SESSION_EXPIRED = "La sessione è scaduta. Entra di nuovo: non hai perso nulla.";
const GENERIC = "Non sono riuscito a salvare. Riprova tra un attimo.";

async function session(): Promise<{ db: Db; userId: string } | null> {
  const db = (await createClient()) as unknown as Db;
  const { data: claims } = await db.auth.getClaims();
  const userId = claims?.claims?.sub;
  return userId ? { db, userId } : null;
}

const expired = { ok: false, code: "session", message: SESSION_EXPIRED } as const;
const invalid = { ok: false, code: "invalid", message: GENERIC } as const;

/** Only on success: the programme shows on its page and in the box of Inviti. */
function refreshed<T extends { ok: boolean }>(result: T): T {
  if (result.ok) {
    revalidatePath("/invitati");
    revalidatePath("/invitati/programma");
  }
  return result;
}

export async function addMomentAction(
  input: unknown,
): Promise<ActionResult<{ id: string; version: number }>> {
  const parsed = schemas.add.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.addMoment(ctx.db, parsed.data));
}

export async function updateMomentAction(input: unknown): Promise<VersionedResult> {
  const parsed = schemas.update.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.updateMoment(ctx.db, ctx.userId, parsed.data));
}

export async function deleteMomentAction(input: unknown): Promise<VersionedResult> {
  const parsed = schemas.version.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.deleteMoment(ctx.db, ctx.userId, parsed.data));
}

/** "Annulla" of a deleted moment. */
export async function restoreMomentAction(input: unknown): Promise<VersionedResult> {
  const parsed = schemas.version.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.restoreMoment(ctx.db, ctx.userId, parsed.data));
}

export async function setVisibleAction(
  input: unknown,
): Promise<ActionResult<{ visible: boolean }>> {
  const parsed = schemas.visible.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.setVisible(ctx.db, parsed.data.visible));
}
