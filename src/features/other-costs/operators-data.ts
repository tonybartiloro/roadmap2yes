import { limitCount, limitText, MAX_OPERATORS } from "@/domain/other-costs";
import { conflictResult, GENERIC_ERROR } from "@/features/guests/data";
import { classifyDbError } from "@/lib/supabase/errors";
import { versionedUpdate, VersionedUpdateError } from "@/lib/supabase/versioned-update";
import { COST_MESSAGES } from "./data";
import { loadOperators } from "./reads";
import type { ActionResult, CostWithRolesInput, Db, OperatorItem, VersionedResult } from "./types";

/**
 * Writes of the operators of a cost (FEAT-2026-015). USER'S client only (RLS and the guards decide);
 * nothing here imports Next.js. Errors map to FIXED Italian texts by SQLSTATE or by the exact code the
 * guard raises as the message; no database text and no role is ever returned. The limit (99 live
 * operators of live costs) is the database's call and only refuses an INSERT: edit, delete and restore
 * always pass.
 */
export { loadOperators } from "./reads";

export const OPERATOR_MESSAGES = {
  forbidden: "Non puoi modificare i costi.",
  supplier_deleted: "Questo costo è stato eliminato: gli operatori non si possono cambiare.",
  not_ready: "Questa funzione non è ancora pronta. Riprova tra qualche minuto.",
} as const;

type DbError = { code?: string; message?: string } | null | undefined;

const fail = (code: string, message: string): ActionResult<never> => ({ ok: false, code, message });

/** "Table or function missing": the migration is not applied yet. */
const NOT_READY = new Set(["PGRST205", "PGRST202", "42P01", "42883"]);

/** The n of "Hai già {n} operatori": the live operators of live costs now; 99 if it cannot be read. */
async function limitMessage(db: Db): Promise<string> {
  try {
    const weddingId = await db.from("weddings").select("id").limit(1).maybeSingle();
    if (weddingId.error || !weddingId.data) return limitText(MAX_OPERATORS);
    const [{ operators }, costs] = await Promise.all([
      loadOperators(db, weddingId.data.id),
      db
        .from("other_costs")
        .select("id, name, included")
        .eq("wedding_id", weddingId.data.id)
        .is("deleted_at", null),
    ]);
    if (costs.error) return limitText(MAX_OPERATORS);
    const suppliers = costs.data.map((c) => ({
      id: c.id,
      name: c.name,
      included: c.included,
      deleted: false,
    }));
    return limitText(Math.max(limitCount(suppliers, operators), MAX_OPERATORS));
  } catch {
    return limitText(MAX_OPERATORS);
  }
}

async function mapOperatorError(
  db: Db,
  error: DbError,
  context: { create?: boolean } = {},
): Promise<ActionResult<never>> {
  const kind = classifyDbError(error);
  if (kind === "paused") return fail("unreachable", "L'app è in pausa: riprova più tardi.");
  if (kind === "unreachable") {
    return fail(
      "unreachable",
      "Non riesco a raggiungere il servizio. Controlla la connessione e riprova.",
    );
  }
  const code = error?.code ?? "";
  if (NOT_READY.has(code)) return fail("not_ready", OPERATOR_MESSAGES.not_ready);
  if (code === "42501") return fail("forbidden", OPERATOR_MESSAGES.forbidden);
  switch ((error?.message ?? "").trim()) {
    case "too_many_operators":
      return fail("too_many_operators", await limitMessage(db));
    case "supplier_deleted":
      return fail("supplier_deleted", OPERATOR_MESSAGES.supplier_deleted);
    case "category_deleted":
      return fail("category_deleted", COST_MESSAGES.category_deleted);
    case "too_many_costs":
      return fail("too_many_costs", COST_MESSAGES.too_many_costs);
    default:
      // 23503: the cost is gone for good (or foreign): same advice as a deleted cost.
      // In the create path the same code is the category (the cost is being created): never the cost text.
      if (code === "23503") {
        return context.create
          ? fail("category_deleted", COST_MESSAGES.category_deleted)
          : fail("supplier_deleted", OPERATOR_MESSAGES.supplier_deleted);
      }
      return fail("unknown", GENERIC_ERROR);
  }
}

async function weddingIdOf(db: Db): Promise<string | ActionResult<never>> {
  const row = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (row.error) return mapOperatorError(db, row.error);
  return row.data ? row.data.id : mapOperatorError(db, { code: "42501" });
}

/** New operator (role only, D10) on a live cost. The limit and the deleted cost are the database's call. */
export async function addOperator(
  db: Db,
  input: { costId: string; role: string },
): Promise<ActionResult<{ id: string; version: number }>> {
  try {
    const weddingId = await weddingIdOf(db);
    if (typeof weddingId !== "string") return weddingId;
    const inserted = await db
      .from("other_cost_operators")
      .insert({ wedding_id: weddingId, other_cost_id: input.costId, role: input.role })
      .select("id, version")
      .single();
    if (inserted.error) return await mapOperatorError(db, inserted.error);
    return { ok: true, data: { id: inserted.data.id, version: inserted.data.version } };
  } catch (e) {
    return mapOperatorError(db, e as DbError);
  }
}

/** One versioned write: a conflict never overwrites; `current: null` = deleted/gone for good. */
async function versioned(
  db: Db,
  userId: string,
  id: string,
  version: number,
  patch: { role: string } | { deleted_at: string | null },
): Promise<VersionedResult> {
  try {
    const result = await versionedUpdate(db, "other_cost_operators", id, version, patch);
    if (!result.conflict) return { ok: true, data: { version: result.row.version } };
    // Zero rows with the row visible at the SAME version: RLS refused the UPDATE, not a conflict.
    if (result.current && result.current.version === version) {
      return await mapOperatorError(db, { code: "42501" });
    }
    const fields = result.current
      ? ({
          role: result.current.role,
          version: result.current.version,
        } satisfies Partial<OperatorItem>)
      : null;
    return await conflictResult(db, userId, fields, result.changedBy, result.changedAt);
  } catch (error) {
    if (error instanceof VersionedUpdateError) {
      return await mapOperatorError(db, {
        message: error.message,
        ...(error.code ? { code: error.code } : {}),
      });
    }
    return await mapOperatorError(db, null);
  }
}

/** Edit: the role only (D13). On a deleted cost the guard answers `supplier_deleted`. */
export const updateOperatorRole = (
  db: Db,
  userId: string,
  input: { id: string; version: number; role: string },
) => versioned(db, userId, input.id, input.version, { role: input.role });

/** Soft delete: always allowed, even on a deleted cost or beyond the limit. */
export const deleteOperator = (db: Db, userId: string, input: { id: string; version: number }) =>
  versioned(db, userId, input.id, input.version, { deleted_at: new Date().toISOString() });

/** "Annulla": the restore never meets the limit, only a deleted cost (`supplier_deleted`). */
export const restoreOperator = (db: Db, userId: string, input: { id: string; version: number }) =>
  versioned(db, userId, input.id, input.version, { deleted_at: null });

/**
 * A new cost with its operators in ONE transaction (P5, D14): the RPC is SECURITY INVOKER, so RLS, the
 * guards and the limit apply row by row, and any failure rolls everything back (no cost, no operator).
 */
export async function createCostWithOperators(
  db: Db,
  input: CostWithRolesInput & { roles: string[] },
): Promise<ActionResult<{ id: string; version: number }>> {
  try {
    const weddingId = await weddingIdOf(db);
    if (typeof weddingId !== "string") return weddingId;
    const created = await db.rpc("create_other_cost_with_operators", {
      p_cost: {
        wedding_id: weddingId,
        category_id: input.categoryId,
        name: input.name,
        kind: input.kind,
        amount_cents: input.amountCents,
        child_amount_cents: input.kind === "per_person" ? input.childAmountCents : null,
        quantity: input.kind === "per_unit" ? input.quantity : null,
        included: input.included,
      },
      p_roles: input.roles,
    });
    if (created.error) return await mapOperatorError(db, created.error, { create: true });
    // Committed: no follow-up read that could fail and invite a duplicate retry. A new cost is version 1.
    return { ok: true, data: { id: created.data, version: 1 } };
  } catch (e) {
    return mapOperatorError(db, e as DbError, { create: true });
  }
}
