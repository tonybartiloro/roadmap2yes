"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import * as data from "./data";
import type { Db } from "./data";
import { schemas } from "./schemas";
import type { ActionResult, VersionedResult } from "./types";

/**
 * Server actions of the location costs. Each one: session from the cookies (never a token argument),
 * shape check, then the data function with the USER'S client (RLS decides).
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

/** Only on success: the numbers and the linked item show in Scelte, Budget and Home. */
function refreshed<T extends { ok: boolean }>(result: T): T {
  if (result.ok) {
    revalidatePath("/scelte/[key]", "page");
    revalidatePath("/budget");
    revalidatePath("/budget/[id]", "page");
    revalidatePath("/");
  }
  return result;
}

export async function setEstimateAction(
  input: unknown,
): Promise<ActionResult<{ updatedBy: string | null }>> {
  const parsed = schemas.setEstimate.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  const weddingId = await data.weddingIdOf(ctx.db).catch(() => null);
  if (!weddingId) return { ok: false, code: "forbidden", message: "Non puoi cambiare il numero." };
  return refreshed(await data.setEstimate(ctx.db, { weddingId, ...parsed.data }));
}

export async function bringToBudgetAction(
  input: unknown,
): Promise<ActionResult<{ itemId: string; categoryId: string; version: number }>> {
  const parsed = schemas.bring.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.bringToBudget(ctx.db, parsed.data));
}

export async function updatePlannedFromEstimateAction(input: unknown): Promise<VersionedResult> {
  const parsed = schemas.updatePlanned.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.updatePlannedFromEstimate(ctx.db, ctx.userId, parsed.data));
}
