"use server";

import { revalidatePath } from "next/cache";
import type { Position } from "@/domain/guests";
import type { ActionResult, VersionedResult } from "@/features/decisions/types";
import { createClient } from "@/lib/supabase/server";
import { GENERIC_ERROR, type Db } from "./data";
import {
  addTable,
  moveTable,
  placeTables,
  restoreTable,
  tableInvalidMessage,
  tableSchemas,
  updateTable,
  type TableRestoreResult,
} from "./tables-data";

/**
 * Server actions for creating, editing, moving, placing and restoring a table. Delete and delete
 * for good are the generic entity actions of `actions.ts` (kind "table"). Session from the cookies,
 * shape check, then the data function with the user's client; results carry fixed texts only
 * (ADR-0002).
 */

const expired = {
  ok: false,
  code: "session",
  message: "La sessione è scaduta. Entra di nuovo: non hai perso nulla.",
} as const;
/** "Non sono riuscito a spostare il tavolo." is design.md's text; the one for placing is T7's. */
const invalid = {
  ok: false,
  code: "invalid",
  message: "Non sono riuscito a spostare il tavolo.",
} as const;
const invalidPlace = {
  ok: false,
  code: "invalid",
  message: "Non sono riuscito a posizionare i tavoli.",
} as const;

async function session(): Promise<{ db: Db; userId: string } | null> {
  const db = (await createClient()) as unknown as Db;
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  return userId ? { db, userId } : null;
}

function refreshed<T extends { ok: boolean }>(result: T): T {
  if (result.ok) revalidatePath("/invitati");
  return result;
}

export async function addTableAction(
  input: unknown,
): Promise<ActionResult<{ tableId: string; placed: boolean }>> {
  const parsed = tableSchemas.add.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "invalid", message: tableInvalidMessage(parsed.error) };
  }
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await addTable(ctx.db, parsed.data));
}

export async function updateTableAction(input: unknown): Promise<VersionedResult> {
  const parsed = tableSchemas.update.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "invalid", message: tableInvalidMessage(parsed.error) };
  }
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await updateTable(ctx.db, ctx.userId, parsed.data));
}

type Moved = ActionResult<{ previous: Position | null; position: Position | null }>;

/** Drag, arrows or "Sposta" ended on `{x, y}`: refused when another table is drawn there. */
export async function moveTableAction(input: unknown): Promise<Moved> {
  const parsed = tableSchemas.move.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(
    await moveTable(ctx.db, {
      tableId: parsed.data.tableId,
      position: { x: parsed.data.x, y: parsed.data.y },
    }),
  );
}

/** Annulla of a move: back where it was, unless that spot is taken now (the table stays). */
export async function undoMoveTableAction(input: unknown): Promise<Moved> {
  const parsed = tableSchemas.undoMove.safeParse(input);
  if (!parsed.success) return invalid;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(
    await moveTable(ctx.db, {
      tableId: parsed.data.tableId,
      position: parsed.data.position,
      undo: true,
    }),
  );
}

/** "Posiziona" (a few ids) and "Posiziona tutti" (none): the first free spots, decided on the server. */
export async function placeTablesAction(
  input: unknown,
): Promise<ActionResult<{ placed: { id: string; position: Position }[]; unplaced: string[] }>> {
  const parsed = tableSchemas.place.safeParse(input);
  if (!parsed.success) return invalidPlace;
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await placeTables(ctx.db, parsed.data));
}

/** Restore of a deleted table; if its spot is taken it returns in "Da posizionare" (AC10). */
export async function restoreTableAction(input: unknown): Promise<TableRestoreResult> {
  const parsed = tableSchemas.restore.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid", message: GENERIC_ERROR };
  const ctx = await session();
  if (!ctx) return expired;
  return refreshed(await restoreTable(ctx.db, ctx.userId, parsed.data));
}
