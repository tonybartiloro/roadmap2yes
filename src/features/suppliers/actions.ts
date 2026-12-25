"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import * as data from "./data";
import type { Db } from "./data";
import { DEPOSIT_OVER_PRICE, PAYMENTS_OVER_PRICE, SUPPLIER_MESSAGES } from "./model";
import { schemas } from "./schemas";
import type {
  DeleteSupplierAction,
  RestoreSupplierAction,
  SaveSupplierAction,
  UpdateSupplierAction,
} from "./types";

/**
 * Server actions of Fornitori. Each one: session from the cookies (never a token argument), shape check, then the
 * data function with the USER'S client (RLS decides).
 */

async function session(): Promise<{ db: Db; userId: string } | null> {
  const db = (await createClient()) as unknown as Db;
  const { data: claims } = await db.auth.getClaims();
  const userId = claims?.claims?.sub;
  return userId ? { db, userId } : null;
}

const expired = { ok: false, code: "session", message: SUPPLIER_MESSAGES.session } as const;
const invalid = { ok: false, code: "invalid", message: SUPPLIER_MESSAGES.invalid } as const;

/** Only on success: names, items and payments show in Soldi, its new pages, Home, Scelte and the costs. */
function refreshed<T extends { ok: boolean }>(result: T): T {
  if (result.ok) {
    revalidatePath("/budget");
    revalidatePath("/budget/[id]", "page");
    revalidatePath("/budget/fornitori", "layout");
    revalidatePath("/budget/pagamenti");
    revalidatePath("/budget/costi");
    revalidatePath("/scelte/[key]", "page");
    revalidatePath("/");
  }
  return result;
}

export async function saveSupplierAction(
  input: Parameters<SaveSupplierAction>[0],
): ReturnType<SaveSupplierAction> {
  const parsed = schemas.saveSupplier.safeParse(input);
  if (!parsed.success) {
    // The two money rules have their own words; anything else is not something the sheet can send.
    const known = parsed.error.issues.find((i) =>
      [DEPOSIT_OVER_PRICE, PAYMENTS_OVER_PRICE].includes(i.message),
    );
    return known ? { ...invalid, message: known.message } : invalid;
  }
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.saveSupplier(ctx.db, parsed.data));
}

export async function updateSupplierAction(
  input: Parameters<UpdateSupplierAction>[0],
): ReturnType<UpdateSupplierAction> {
  const parsed = schemas.updateSupplier.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.updateSupplier(ctx.db, ctx.userId, parsed.data));
}

export async function deleteSupplierAction(
  input: Parameters<DeleteSupplierAction>[0],
): ReturnType<DeleteSupplierAction> {
  const parsed = schemas.deleteSupplier.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.deleteSupplier(ctx.db, parsed.data));
}

export async function restoreSupplierAction(
  input: Parameters<RestoreSupplierAction>[0],
): ReturnType<RestoreSupplierAction> {
  const parsed = schemas.restoreSupplier.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await data.restoreSupplier(ctx.db, parsed.data));
}
