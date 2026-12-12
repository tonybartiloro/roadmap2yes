"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import * as data from "./data";
import type { Db } from "./data";
import * as operators from "./operators-data";
import { schemas } from "./schemas";
import type { ActionResult, CategoryItem, VersionedResult } from "./types";

/**
 * Server actions of the estimated costs. Each one: shape check, session from the cookies (never a
 * token argument), then the data function with the USER'S client (RLS decides).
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

/** Only on success: the costs show in the Budget card, in their page and in the category detail (BR5 counts). */
function refreshed<T extends { ok: boolean }>(result: T): T {
  if (result.ok) {
    revalidatePath("/budget");
    revalidatePath("/budget/costi");
    revalidatePath("/budget/[id]", "page");
    // Costs and operators feed the location estimate: the Scelte count and totals must follow.
    revalidatePath("/scelte/[key]", "page");
  }
  return result;
}

export async function createCostAction(
  input: unknown,
): Promise<ActionResult<{ id: string; version: number }>> {
  const parsed = schemas.create.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  const { roles, ...cost } = parsed.data;
  // No roles: today's single insert. With roles: one atomic RPC (cost and operators, P5/D14).
  if (roles && roles.length > 0) {
    return refreshed(await operators.createCostWithOperators(ctx.db, { ...cost, roles }));
  }
  return refreshed(await data.createCost(ctx.db, cost));
}

export async function addOperatorAction(
  input: unknown,
): Promise<ActionResult<{ id: string; version: number }>> {
  const parsed = schemas.addOperator.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await operators.addOperator(ctx.db, parsed.data));
}

export async function updateOperatorAction(input: unknown): Promise<VersionedResult> {
  const parsed = schemas.updateOperator.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await operators.updateOperatorRole(ctx.db, ctx.userId, parsed.data));
}

export async function deleteOperatorAction(input: unknown): Promise<VersionedResult> {
  const parsed = schemas.removeOperator.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await operators.deleteOperator(ctx.db, ctx.userId, parsed.data));
}

/** "Annulla" of a deleted operator. */
export async function restoreOperatorAction(input: unknown): Promise<VersionedResult> {
  const parsed = schemas.restoreOperator.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await operators.restoreOperator(ctx.db, ctx.userId, parsed.data));
}

export async function updateCostAction(input: unknown): Promise<VersionedResult> {
  const parsed = schemas.update.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.updateCost(ctx.db, ctx.userId, parsed.data));
}

export async function deleteCostAction(input: unknown): Promise<VersionedResult> {
  const parsed = schemas.remove.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.deleteCost(ctx.db, ctx.userId, parsed.data));
}

export async function bringCostToBudgetAction(
  input: unknown,
): Promise<
  ActionResult<{ itemId: string; categoryId: string; version: number; plannedCents: number }>
> {
  const parsed = schemas.bring.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.bringCostToBudget(ctx.db, parsed.data));
}

export async function updatePlannedFromCostAction(input: unknown): Promise<VersionedResult> {
  const parsed = schemas.updatePlanned.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.updatePlannedFromCost(ctx.db, ctx.userId, parsed.data));
}

/** Read for the confirmation: the items already in the category chosen in the dialog (PO-2). Revalidates nothing. */
export async function categoryItemsAction(
  input: unknown,
): Promise<ActionResult<{ items: CategoryItem[] }>> {
  const parsed = schemas.categoryItems.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  try {
    return {
      ok: true,
      data: { items: await data.loadCategoryItems(ctx.db, parsed.data.categoryId) },
    };
  } catch {
    return { ok: false, code: "unknown", message: "Non riesco a leggere le voci. Riprova." };
  }
}

export async function restoreCostAction(input: unknown): Promise<VersionedResult> {
  const parsed = schemas.restore.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.restoreCost(ctx.db, ctx.userId, parsed.data));
}
