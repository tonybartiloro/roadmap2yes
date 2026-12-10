import { conflictResult, GENERIC_ERROR } from "@/features/guests/data";
import type { Tables } from "@/lib/supabase/database.types";
import { classifyDbError } from "@/lib/supabase/errors";
import {
  versionedUpdate,
  VersionedUpdateError,
  type VersionedPatch,
} from "@/lib/supabase/versioned-update";
import type { ActionResult, CostInput, Db, VersionedResult } from "./types";

/**
 * Writes of the estimated costs (FEAT-2026-013). USER'S client only (RLS and the guard decide);
 * nothing here imports Next.js, so the integration tests drive it directly. Failures map to FIXED
 * Italian texts by SQLSTATE or by the exact business code the guard raises as the message; no
 * database text and no cost name is ever returned.
 */
export { loadCostsPage, loadCostsSummary, probeCostsReady } from "./reads";
export type { Db } from "./types";

export const COST_MESSAGES = {
  forbidden: "Non puoi modificare i costi.",
  too_many_costs: "Hai raggiunto i 100 costi.",
  category_deleted: "Scegli una nuova categoria",
  delete_failed: "Non è stato possibile eliminare. Riprova.",
} as const;

type DbError = { code?: string; message?: string } | null | undefined;

function fail(code: string, message: string): ActionResult<never> {
  return { ok: false, code, message };
}

/** `context.delete`: the generic text of an unknown error is the one of the delete. */
function mapCostError(error: DbError, context: { delete?: boolean } = {}): ActionResult<never> {
  const kind = classifyDbError(error);
  if (kind === "paused") return fail("unreachable", "L'app è in pausa: riprova più tardi.");
  if (kind === "unreachable") {
    return fail(
      "unreachable",
      "Non riesco a raggiungere il servizio. Controlla la connessione e riprova.",
    );
  }
  if (error?.code === "42501") return fail("forbidden", COST_MESSAGES.forbidden);
  switch ((error?.message ?? "").trim()) {
    case "too_many_costs":
      return fail("too_many_costs", COST_MESSAGES.too_many_costs);
    case "category_deleted":
      return fail("category_deleted", COST_MESSAGES.category_deleted);
    default:
      return fail("unknown", context.delete ? COST_MESSAGES.delete_failed : GENERIC_ERROR);
  }
}

/** Keys of the conflict dialog: the same names as `OtherCost`, so the text is built from one shape. */
export function costFields(row: Tables<"other_costs">): Record<string, unknown> {
  return {
    name: row.name,
    categoryId: row.category_id,
    kind: row.kind,
    amountCents: Number(row.amount_cents),
    childAmountCents: row.child_amount_cents === null ? null : Number(row.child_amount_cents),
    quantity: row.quantity,
    included: row.included,
    version: row.version,
  };
}

const fieldsOf = (input: CostInput) => ({
  name: input.name,
  category_id: input.categoryId,
  kind: input.kind,
  amount_cents: input.amountCents,
  child_amount_cents: input.kind === "per_person" ? input.childAmountCents : null,
  quantity: input.kind === "per_unit" ? input.quantity : null,
  included: input.included,
});

/** The wedding the caller sees (RLS shows only theirs). */
async function weddingIdOf(db: Db): Promise<string | ActionResult<never>> {
  const row = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (row.error) return mapCostError(row.error);
  return row.data ? row.data.id : mapCostError({ code: "42501" });
}

/** New cost. The 100-live limit and the deleted category are the database's call (`too_many_costs`, `category_deleted`). */
export async function createCost(
  db: Db,
  input: CostInput,
): Promise<ActionResult<{ id: string; version: number }>> {
  try {
    const weddingId = await weddingIdOf(db);
    if (typeof weddingId !== "string") return weddingId;
    const inserted = await db
      .from("other_costs")
      .insert({ wedding_id: weddingId, ...fieldsOf(input) })
      .select("id, version")
      .single();
    if (inserted.error) return mapCostError(inserted.error);
    return { ok: true, data: { id: inserted.data.id, version: inserted.data.version } };
  } catch (e) {
    return mapCostError(e as DbError);
  }
}

/** One versioned write: a conflict never overwrites; `current: null` = deleted/gone for good. */
async function versioned(
  db: Db,
  userId: string,
  id: string,
  version: number,
  patch: VersionedPatch<"other_costs">,
  context?: { delete?: boolean },
): Promise<VersionedResult> {
  try {
    const result = await versionedUpdate(db, "other_costs", id, version, patch);
    if (!result.conflict) return { ok: true, data: { version: result.row.version } };
    // Zero rows with the row visible at the SAME version: RLS refused the UPDATE, not a conflict.
    if (result.current && result.current.version === version) {
      return mapCostError({ code: "42501" }, context);
    }
    return await conflictResult(
      db,
      userId,
      result.current ? costFields(result.current) : null,
      result.changedBy,
      result.changedAt,
    );
  } catch (error) {
    if (error instanceof VersionedUpdateError) {
      return mapCostError(
        { message: error.message, ...(error.code ? { code: error.code } : {}) },
        context,
      );
    }
    return mapCostError(null, context);
  }
}

export function updateCost(
  db: Db,
  userId: string,
  input: CostInput & { id: string; version: number },
): Promise<VersionedResult> {
  return versioned(db, userId, input.id, input.version, fieldsOf(input));
}

/** Soft delete: the client timestamp is stored as is (no stamping trigger, like Budget items). Allowed in a deleted category (P8). */
export function deleteCost(db: Db, userId: string, input: { id: string; version: number }) {
  const patch = { deleted_at: new Date().toISOString() };
  return versioned(db, userId, input.id, input.version, patch, { delete: true });
}

/** "Annulla": at the 100th live cost the guard refuses it (`too_many_costs`). */
export function restoreCost(db: Db, userId: string, input: { id: string; version: number }) {
  return versioned(db, userId, input.id, input.version, { deleted_at: null });
}
