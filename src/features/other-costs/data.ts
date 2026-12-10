import { formatEuroBig } from "@/lib/money";
import { canBringCost, COST_BRING_BLOCK_TEXT, costLine } from "@/domain/other-costs";
import { updateItemPlanned } from "@/features/budget/data";
import { mapDbError as mapBudgetError } from "@/features/budget/model";
import { conflictResult, GENERIC_ERROR } from "@/features/guests/data";
import type { Tables } from "@/lib/supabase/database.types";
import { classifyDbError } from "@/lib/supabase/errors";
import {
  versionedUpdate,
  VersionedUpdateError,
  type VersionedPatch,
} from "@/lib/supabase/versioned-update";
import { costFromRow, loadHeadcount, probeCostLinkReady } from "./reads";
import type { ActionResult, BringCostInput, CostInput, Db, VersionedResult } from "./types";

/**
 * Writes of the estimated costs (FEAT-2026-013). USER'S client only (RLS and the guard decide);
 * nothing here imports Next.js, so the integration tests drive it directly. Failures map to FIXED
 * Italian texts by SQLSTATE or by the exact business code the guard raises as the message; no
 * database text and no cost name is ever returned.
 */
export {
  loadCategoryItems,
  loadCostLinks,
  loadCostsPage,
  loadCostsSummary,
  probeCostLinkReady,
  probeCostsReady,
} from "./reads";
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

const BUDGET_DENIED = "Non puoi modificare il Budget.";
const GENERIC_BRING = "Non è stato possibile portarlo nel Budget. Riprova.";

/** Errors of the Budget side of the link: its own codes first, then the Budget's mapping. */
function bringFailure(error: DbError, generic = GENERIC_BRING): ActionResult<never> {
  const kind = classifyDbError(error);
  if (kind) return mapCostError(error);
  if (error?.code === "23505") return fail("already_linked", "È già nel Budget.");
  if (error?.code === "42501") return fail("forbidden", BUDGET_DENIED);
  const message = (error?.message ?? "").trim();
  if (message === "cost_not_countable") {
    return fail("cost_not_countable", COST_BRING_BLOCK_TEXT.not_counted);
  }
  if (message === "category_deleted") {
    return fail("category_deleted", COST_MESSAGES.category_deleted);
  }
  const mapped = mapBudgetError(error);
  return mapped.code === "unknown" || mapped.code === "invalid_amount"
    ? fail(mapped.code, generic)
    : fail(mapped.code, mapped.message);
}

/** BR4: the Budget never gets an amount the user did not see. */
function amountChanged(cents: bigint): ActionResult<never> {
  return fail(
    "amount_changed",
    `L'importo è cambiato: ora è ${formatEuroBig(cents)}. Ricontrolla e conferma.`,
  );
}

/** The cost as the server sees it now, with the amount it would put in the Budget (never a fallback 0). */
async function currentAmount(
  db: Db,
  costId: string,
  writesReady: boolean,
): Promise<
  ActionResult<never> | { ok: true; name: string; id: string; weddingId: string; cents: bigint }
> {
  const found = await db
    .from("other_costs")
    .select(
      "id, version, name, category_id, kind, amount_cents, child_amount_cents, quantity, included, wedding_id, deleted_at",
    )
    .eq("id", costId)
    .maybeSingle();
  if (found.error) return bringFailure(found.error);
  if (!found.data || found.data.deleted_at) return bringFailure({ message: "cost_not_countable" });
  const cost = costFromRow(found.data);
  const weddingId = found.data.wedding_id;
  const result = costLine(cost, await loadHeadcount(db, weddingId));
  const allowed = canBringCost(cost, result, writesReady);
  if (!allowed.ok) return fail(allowed.reason, COST_BRING_BLOCK_TEXT[allowed.reason]);
  if (!result.line) return fail("unavailable", COST_BRING_BLOCK_TEXT.unavailable);
  return { ok: true, name: cost.name, id: cost.id, weddingId, cents: result.line.cents };
}

/**
 * "Porta nel Budget": one new "Previsto" item described "{nome}" for the CHOSEN live category. The
 * server recomputes the amount from its own reads (cost, people) and refuses (`amount_changed`)
 * when it differs from `expectedCents`, the amount the user saw (BR4); what `canBringCost` refuses
 * is refused (never brought as 0). The database has the last word: one live item per cost (23505 =
 * already linked) and only a counted, live cost (`cost_not_countable`).
 */
export async function bringCostToBudget(
  db: Db,
  input: BringCostInput,
): Promise<
  ActionResult<{ itemId: string; categoryId: string; version: number; plannedCents: number }>
> {
  try {
    const writesReady = await probeCostLinkReady(db);
    const now = await currentAmount(db, input.costId, writesReady);
    if (!("cents" in now)) return now;
    const cost = now;
    const weddingId = now.weddingId;
    if (now.cents !== BigInt(input.expectedCents)) return amountChanged(now.cents);

    const category = await db
      .from("budget_categories")
      .select("id")
      .eq("id", input.categoryId)
      .eq("wedding_id", weddingId)
      .is("deleted_at", null)
      .maybeSingle();
    if (category.error) return bringFailure(category.error);
    if (!category.data) return fail("category_deleted", COST_MESSAGES.category_deleted);

    const inserted = await db
      .from("budget_items")
      .insert({
        wedding_id: weddingId,
        category_id: category.data.id,
        description: cost.name,
        status: "planned",
        planned_cents: Number(now.cents),
        other_cost_id: cost.id,
      })
      .select("id, version, planned_cents")
      .single();
    if (inserted.error) return bringFailure(inserted.error);
    return {
      ok: true,
      data: {
        itemId: inserted.data.id,
        categoryId: category.data.id,
        version: inserted.data.version,
        plannedCents: inserted.data.planned_cents,
      },
    };
  } catch (e) {
    return bringFailure((e instanceof Error && e.cause ? e.cause : e) as DbError);
  }
}

/**
 * "Aggiorna il previsto": only a live, linked item still "Previsto" follows the cost, through the
 * Budget's own `updateItemPlanned` (one contract: a stale version is the Budget's conflict, DES-19).
 */
export async function updatePlannedFromCost(
  db: Db,
  userId: string,
  input: { itemId: string; version: number; plannedCents: number },
): Promise<VersionedResult> {
  try {
    const current = await db
      .from("budget_items")
      .select("status, other_cost_id, deleted_at, wedding_id")
      .eq("id", input.itemId)
      .maybeSingle();
    if (current.error) return bringFailure(current.error, GENERIC_ERROR);
    if (!current.data || current.data.deleted_at) {
      return fail("not_found", "Questo elemento non c'è più. Ho ricaricato la pagina.");
    }
    if (!current.data.other_cost_id || current.data.status !== "planned") {
      return fail(
        "not_planned",
        "Questa voce non è più «Previsto»: il previsto non si aggiorna dalla stima.",
      );
    }
    // BR4: the confirmed amount is written only if the server computes the same one now.
    const now = await currentAmount(db, current.data.other_cost_id, true);
    if (!("cents" in now)) return now;
    if (now.cents !== BigInt(input.plannedCents)) return amountChanged(now.cents);
    return await updateItemPlanned(db, userId, input);
  } catch (e) {
    return bringFailure((e instanceof Error && e.cause ? e.cause : e) as DbError, GENERIC_ERROR);
  }
}

/** "Annulla": at the 100th live cost the guard refuses it (`too_many_costs`). */
export function restoreCost(db: Db, userId: string, input: { id: string; version: number }) {
  return versioned(db, userId, input.id, input.version, { deleted_at: null });
}
