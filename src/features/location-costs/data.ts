import {
  BRING_BLOCK_TEXT,
  canBring,
  costItemsFromJson,
  type PartyPrices,
} from "@/domain/location-costs";
import { seedDefaultCategories, updateItemPlanned } from "@/features/budget/data";
import { mapDbError as mapBudgetError } from "@/features/budget/model";
import { classifyDbError } from "@/lib/supabase/errors";
import {
  COLUMN_MISSING,
  computeEstimate,
  defaultCategoryId,
  loadEstimateContext,
  loadLiveCategories,
  LocationCostsLoadError,
  probePartyReady,
  type Db,
} from "./reads";
import type { ActionResult, BringInput, SetEstimateInput, VersionedResult } from "./types";

/**
 * Writes of the location costs (FEAT-2026-006). Everything runs with the USER'S client (RLS is the
 * only authorization); nothing here imports Next.js, so the integration tests drive it directly.
 * The reads live in `./reads` (the Budget imports those, never this file: one import direction) and
 * are re-exported here for the callers and tests that already use this path.
 */
export {
  computeEstimate,
  defaultCategoryId,
  loadBudgetLinks,
  loadEstimateContext,
  loadLinkedLocations,
  loadLiveCategories,
  LocationCostsLoadError,
  probeOperatorsReady,
  probePartyReady,
  type Db,
} from "./reads";

type DbError = { message: string; code?: string };

const GENERIC_SAVE = "Non sono riuscito a salvare. Riprova tra un attimo.";
const GENERIC_BRING = "Non è stato possibile portarla nel Budget. Riprova.";
const BUDGET_DENIED = "Non puoi modificare il Budget.";

function fail(code: string, message: string): ActionResult<never> {
  return { ok: false, code, message };
}

function infra(error: unknown): ActionResult<never> | null {
  const kind = classifyDbError(error);
  if (kind === "paused") return fail("unreachable", "L'app è in pausa: riprova più tardi.");
  if (kind === "unreachable") {
    return fail(
      "unreachable",
      "Non riesco a raggiungere il servizio. Controlla la connessione e riprova.",
    );
  }
  return null;
}

/** A thrown load error carries the database error as `cause`. */
const causeOf = (e: unknown): DbError => (e instanceof Error && e.cause ? e.cause : e) as DbError;

/** The wedding the caller sees (RLS shows only theirs); `null` when none is visible. */
export async function weddingIdOf(db: Db): Promise<string | null> {
  const row = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (row.error) throw new LocationCostsLoadError("Costi: nozze", row.error);
  return row.data?.id ?? null;
}

/** For the actions: an outage says so (`unreachable`); `forbidden` only when no wedding is visible. */
export async function resolveWedding(db: Db): Promise<ActionResult<string>> {
  try {
    const id = await weddingIdOf(db);
    return id ? { ok: true, data: id } : fail("forbidden", "Non puoi cambiare il numero.");
  } catch (e) {
    return infra(causeOf(e)) ?? fail("unknown", GENERIC_SAVE);
  }
}

function estimateFailure(error: DbError): ActionResult<never> {
  const net = infra(error);
  if (net) return net;
  if (error.code === "42501") return fail("forbidden", "Non puoi cambiare il numero.");
  if (error.code === "23514") return fail("invalid_number", "Scrivi un numero da 0 a 9999");
  return fail("unknown", GENERIC_SAVE);
}

/**
 * The number of people for the estimates: last write wins (D3), no version check. Only the columns
 * that change are sent, so "Scrivo io i numeri" keep their numbers while another source is chosen
 * (BR5). Update first, insert when the wedding has no row yet (a PostgREST upsert also sets the key
 * column, which has no UPDATE grant); a concurrent first insert (23505) retries the update.
 */
export async function setEstimate(
  db: Db,
  input: SetEstimateInput,
): Promise<ActionResult<{ updatedBy: string | null }>> {
  try {
    // The party numbers go out only when the party columns exist: below that nothing new is sent (BR8).
    const probe = input.manualParty ? await probePartyReady(db) : null;
    if (probe?.error) return estimateFailure(probe.error);
    const patch = {
      source: input.source,
      ...(input.manual
        ? {
            manual_adults: input.manual.adults,
            manual_children: input.manual.children,
            manual_infants: input.manual.infants,
          }
        : {}),
      ...(input.manualParty && probe?.ready
        ? {
            manual_party_adults: input.manualParty.adults,
            manual_party_children: input.manualParty.children,
            manual_party_infants: input.manualParty.infants,
          }
        : {}),
    };
    const update = () =>
      db
        .from("location_estimates")
        .update(patch)
        .eq("wedding_id", input.weddingId)
        .select("updated_by")
        .maybeSingle();
    let res = await update();
    if (!res.error && !res.data) {
      const ins = await db
        .from("location_estimates")
        .insert({ wedding_id: input.weddingId, ...patch })
        .select("updated_by")
        .maybeSingle();
      res = ins.error?.code === "23505" ? await update() : ins;
    }
    if (res.error) return estimateFailure(res.error);
    return { ok: true, data: { updatedBy: res.data?.updated_by ?? null } };
  } catch (e) {
    return infra(e) ?? fail("unknown", GENERIC_SAVE);
  }
}

function bringFailure(error: DbError): ActionResult<never> {
  const net = infra(error);
  if (net) return net;
  if (error.code === "23505") return fail("already_linked", "È già nel Budget.");
  if (error.code === "42501") return fail("forbidden", BUDGET_DENIED);
  if ((error.message ?? "").trim() === "location_not_chosen") {
    return fail("location_not_chosen", "Solo la location scelta si porta nel Budget.");
  }
  const mapped = mapBudgetError(error);
  return mapped.code === "unknown" || mapped.code === "invalid_amount"
    ? fail(mapped.code, GENERIC_BRING)
    : fail(mapped.code, mapped.message);
}

/** The category for the new item: as confirmed, else BR8 (seed only when NO category exists). */
async function categoryFor(db: Db, weddingId: string, categoryId?: string | null) {
  if (categoryId) return categoryId;
  const any = await db.from("budget_categories").select("id").eq("wedding_id", weddingId).limit(1);
  if (any.error) throw new LocationCostsLoadError("Costi: categorie", any.error);
  // First opening of the Budget only: never to bring back a predefined category that was deleted (PO-2).
  if (any.data.length === 0) await seedDefaultCategories(db, weddingId);
  return defaultCategoryId(await loadLiveCategories(db, weddingId));
}

/**
 * "Porta nel Budget": one new "Previsto" item with the amount the user confirmed (BR6). The server
 * refuses what `canBring` refuses, computed from its own reads (never from the client's word). The
 * database has the last word: one live item per location (23505 = already linked) and only a
 * chosen location (`location_not_chosen`).
 */
export async function bringToBudget(
  db: Db,
  input: BringInput,
): Promise<ActionResult<{ itemId: string; categoryId: string; version: number }>> {
  try {
    const option = await db
      .from("decision_options")
      .select("wedding_id, price_adult_cents, price_child_cents, price_infant_cents, cost_items")
      .eq("id", input.optionId)
      .maybeSingle();
    if (option.error?.code === COLUMN_MISSING) {
      return fail("no_schema", BRING_BLOCK_TEXT.no_schema);
    }
    if (option.error) return bringFailure(option.error);
    if (!option.data) return bringFailure({ message: "location_not_chosen" });
    const weddingId = option.data.wedding_id;
    const context = await loadEstimateContext(db, weddingId);
    // The party prices in a read of their own, only with `partyReady` (the old schema has no column).
    let partyPrices: PartyPrices | undefined;
    if (context.partyReady) {
      const party = await db
        .from("decision_options")
        .select("party_price_adult_cents, party_price_child_cents, party_price_infant_cents")
        .eq("id", input.optionId)
        .maybeSingle();
      if (party.error) return bringFailure(party.error);
      if (party.data) {
        partyPrices = {
          adultCents: party.data.party_price_adult_cents,
          childCents: party.data.party_price_child_cents,
          infantCents: party.data.party_price_infant_cents,
        };
      }
    }
    // Same for the operator price: its own read, only with `operatorsReady`.
    let operatorPriceCents: number | null = null;
    if (context.operatorsReady) {
      const op = await db
        .from("decision_options")
        .select("operator_price_cents")
        .eq("id", input.optionId)
        .maybeSingle();
      if (op.error) return bringFailure(op.error);
      operatorPriceCents = op.data?.operator_price_cents ?? null;
    }
    const est = computeEstimate(
      {
        adultCents: option.data.price_adult_cents,
        childCents: option.data.price_child_cents,
        infantCents: option.data.price_infant_cents,
      },
      costItemsFromJson(option.data.cost_items),
      context,
      partyPrices,
      operatorPriceCents,
    );
    const allowed = canBring(est, context.writesReady);
    if (!allowed.ok) return fail(allowed.reason, BRING_BLOCK_TEXT[allowed.reason]);

    const categoryId = await categoryFor(db, weddingId, input.categoryId);
    if (!categoryId) {
      // No design text for "every category deleted": the design's own error copy (REV-15).
      return fail("no_category", GENERIC_BRING);
    }
    const inserted = await db
      .from("budget_items")
      .insert({
        wedding_id: weddingId,
        category_id: categoryId,
        description: input.description,
        status: "planned",
        planned_cents: input.plannedCents,
        location_option_id: input.optionId,
      })
      .select("id, version")
      .single();
    if (inserted.error) return bringFailure(inserted.error);
    return {
      ok: true,
      data: { itemId: inserted.data.id, categoryId, version: inserted.data.version },
    };
  } catch (e) {
    return bringFailure(causeOf(e));
  }
}

/**
 * "Aggiorna il previsto" (AC11): writes only `planned_cents` of the linked item through the Budget's
 * own `updateItemPlanned` (one contract: errors and the conflict shape its dialog reads, DES-19).
 */
export async function updatePlannedFromEstimate(
  db: Db,
  userId: string,
  input: { itemId: string; version: number; plannedCents: number },
): Promise<VersionedResult> {
  try {
    // Only a live, linked item still "Previsto" follows the estimate (AC11, AC12): enforced here, not in the UI.
    // A status change bumps the version, so a change between this read and the write still conflicts.
    const current = await db
      .from("budget_items")
      .select("status, location_option_id, deleted_at")
      .eq("id", input.itemId)
      .maybeSingle();
    if (current.error) {
      if (current.error.code === "42501") return fail("forbidden", BUDGET_DENIED);
      return infra(current.error) ?? fail("unknown", GENERIC_SAVE);
    }
    if (!current.data || current.data.deleted_at) {
      return fail("not_found", "Questo elemento non c'è più. Ho ricaricato la pagina.");
    }
    if (!current.data.location_option_id || current.data.status !== "planned") {
      return fail(
        "not_planned",
        "Questa voce non è più «Previsto»: il previsto non si aggiorna dalla stima.",
      );
    }
    return await updateItemPlanned(db, userId, input);
  } catch {
    return fail("unknown", GENERIC_SAVE);
  }
}
