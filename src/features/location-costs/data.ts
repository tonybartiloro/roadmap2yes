import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BRING_BLOCK_TEXT,
  canBring,
  costItemsFromJson,
  estimate,
  resolvePeople,
  type CostItem,
  type CountTriple,
  type Estimate,
  type EstimateCounts,
  type EstimateSetting,
  type GuestBandValue,
  type PerPersonPrices,
} from "@/domain/location-costs";
import { seedDefaultCategories } from "@/features/budget/data";
import { mapDbError as mapBudgetError, nameBook, type PartnerRow } from "@/features/budget/model";
import type { Database, Tables } from "@/lib/supabase/database.types";
import { classifyDbError } from "@/lib/supabase/errors";
import {
  versionedUpdate,
  VersionedUpdateError,
  type VersionedPatch,
} from "@/lib/supabase/versioned-update";
import type {
  ActionResult,
  BringInput,
  BudgetLink,
  EstimateContext,
  LinkedLocation,
  LiveCategory,
  SetEstimateInput,
  VersionedResult,
} from "./types";

/**
 * Data and writes of the location costs (FEAT-2026-006). Everything runs with the USER'S client (RLS
 * is the only authorization); nothing here imports Next.js, so the integration tests drive it directly.
 */
export type Db = SupabaseClient<Database>;

/** A failed read: rendered by the segment `error.tsx` ("Riprova"), never swallowed. */
export class LocationCostsLoadError extends Error {
  readonly infra: "paused" | "unreachable" | null;
  constructor(message: string, cause: unknown) {
    super(message, { cause });
    this.name = "LocationCostsLoadError";
    this.infra = classifyDbError(cause);
  }
}

type DbError = { message: string; code?: string };

/** "Table missing" (PGRST205/42P01) and "function missing" (PGRST202/42883): schema not migrated yet. */
const TABLE_MISSING: ReadonlySet<string> = new Set(["PGRST205", "42P01"]);
const FUNCTION_MISSING: ReadonlySet<string> = new Set(["PGRST202", "42883"]);
const COLUMN_MISSING = "42703";

const BANDS: ReadonlySet<string> = new Set(["up_to_50", "50_80", "80_120", "over_120", "unknown"]);
const SOURCES: ReadonlySet<string> = new Set(["guest_list", "rsvp_yes", "manual"]);

function counter(raw: unknown): CountTriple | null {
  if (!raw || typeof raw !== "object") return null;
  const { adult, child, infant } = raw as Record<string, unknown>;
  return typeof adult === "number" && typeof child === "number" && typeof infant === "number"
    ? { adult, child, infant }
    : null;
}

function parseCounts(raw: unknown): EstimateCounts | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const guestList = counter(r["guestList"]);
  const yes = counter(r["yes"]);
  return guestList && yes ? { guestList, yes } : null;
}

/**
 * The number of people for the estimates. The read of `location_estimates` is the probe: ONLY "table
 * missing" means the old schema (`writesReady = false`); any other error is a loading error (QA-1).
 * A missing or `null` RPC gives `counts = null` ("Numero non disponibile").
 */
export async function loadEstimateContext(db: Db, weddingId: string): Promise<EstimateContext> {
  const [setting, counts, wedding] = await Promise.all([
    db
      .from("location_estimates")
      .select("source, manual_adults, manual_children, manual_infants, updated_by")
      .eq("wedding_id", weddingId)
      .maybeSingle(),
    db.rpc("location_estimate_counts"),
    db.from("weddings").select("guest_band").eq("id", weddingId).maybeSingle(),
  ]);
  let writesReady = true;
  let row: EstimateSetting | null = null;
  if (setting.error) {
    if (!setting.error.code || !TABLE_MISSING.has(setting.error.code)) {
      throw new LocationCostsLoadError("Costi: stima", setting.error);
    }
    writesReady = false;
  } else if (setting.data && SOURCES.has(setting.data.source)) {
    const d = setting.data;
    row = {
      source: d.source as EstimateSetting["source"],
      manualAdults: d.manual_adults,
      manualChildren: d.manual_children,
      manualInfants: d.manual_infants,
      updatedBy: d.updated_by,
    };
  }
  if (counts.error && !(counts.error.code && FUNCTION_MISSING.has(counts.error.code))) {
    throw new LocationCostsLoadError("Costi: conteggi", counts.error);
  }
  if (wedding.error) throw new LocationCostsLoadError("Costi: fascia", wedding.error);
  const band = wedding.data?.guest_band ?? null;
  return {
    setting: row,
    counts: counts.error ? null : parseCounts(counts.data),
    band: band !== null && BANDS.has(band) ? (band as GuestBandValue) : null,
    writesReady,
  };
}

/** The estimate of one location with the current context (render time and the server check). */
export function computeEstimate(
  prices: PerPersonPrices,
  items: readonly CostItem[],
  context: EstimateContext,
): Estimate {
  const { people } = resolvePeople(context.setting, context.counts, context.band);
  return estimate(prices, items, people);
}

/** Live Budget items that come from a location (AC10-AC12). Old schema (no column) = no links. */
export async function loadBudgetLinks(db: Db, weddingId: string): Promise<BudgetLink[]> {
  const res = await db
    .from("budget_items")
    .select("id, version, status, planned_cents, category_id, location_option_id")
    .eq("wedding_id", weddingId)
    .is("deleted_at", null)
    .not("location_option_id", "is", null);
  if (res.error) {
    if (res.error.code === COLUMN_MISSING) return [];
    throw new LocationCostsLoadError("Costi: collegamenti", res.error);
  }
  return res.data.flatMap((r) =>
    r.location_option_id
      ? [
          {
            id: r.id,
            version: r.version,
            status: r.status === "agreed" || r.status === "cancelled" ? r.status : "planned",
            plannedCents: r.planned_cents,
            categoryId: r.category_id,
            locationOptionId: r.location_option_id,
          } satisfies BudgetLink,
        ]
      : [],
  );
}

/** Locations linked from the Budget, with what the notice needs, plus the estimate context. */
export async function loadLinkedLocations(
  db: Db,
  weddingId: string,
  optionIds: readonly string[],
): Promise<{ options: LinkedLocation[]; context: EstimateContext | null }> {
  if (optionIds.length === 0) return { options: [], context: null };
  const [rows, context] = await Promise.all([
    db
      .from("decision_options")
      .select(
        "id, title, status, deleted_at, price_adult_cents, price_child_cents, price_infant_cents, cost_items",
      )
      .in("id", [...optionIds]),
    loadEstimateContext(db, weddingId),
  ]);
  if (rows.error) {
    if (rows.error.code === COLUMN_MISSING) return { options: [], context };
    throw new LocationCostsLoadError("Costi: location collegate", rows.error);
  }
  const options: LinkedLocation[] = rows.data.map((o) => ({
    id: o.id,
    title: o.title,
    status: o.status === "chosen" || o.status === "discarded" ? o.status : "candidate",
    deletedAt: o.deleted_at,
    prices: {
      adultCents: o.price_adult_cents,
      childCents: o.price_child_cents,
      infantCents: o.price_infant_cents,
    },
    costItems: costItemsFromJson(o.cost_items),
  }));
  return { options, context };
}

/** Live categories in display order, for the "Porta nel Budget" dialog (BR8). */
export async function loadLiveCategories(db: Db, weddingId: string): Promise<LiveCategory[]> {
  const res = await db
    .from("budget_categories")
    .select("id, name, default_key, sort_order")
    .eq("wedding_id", weddingId)
    .is("deleted_at", null)
    .order("sort_order");
  if (res.error) throw new LocationCostsLoadError("Costi: categorie", res.error);
  return res.data.map((c) => ({ id: c.id, name: c.name, defaultKey: c.default_key }));
}

/** BR8: the live "Location" category, else the first live one; `null` when none is live. */
export function defaultCategoryId(categories: readonly LiveCategory[]): string | null {
  return (categories.find((c) => c.defaultKey === "location") ?? categories[0])?.id ?? null;
}

// ---------------------------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------------------------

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
  const patch = {
    source: input.source,
    ...(input.manual
      ? {
          manual_adults: input.manual.adults,
          manual_children: input.manual.children,
          manual_infants: input.manual.infants,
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
  try {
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
    const est = computeEstimate(
      {
        adultCents: option.data.price_adult_cents,
        childCents: option.data.price_child_cents,
        infantCents: option.data.price_infant_cents,
      },
      costItemsFromJson(option.data.cost_items),
      context,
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

function itemFields(row: Tables<"budget_items">): Record<string, unknown> {
  return {
    description: row.description,
    status: row.status,
    plannedCents: row.planned_cents,
    agreedCents: row.agreed_cents,
    version: row.version,
  };
}

/**
 * "Aggiorna il previsto" (AC11): writes only `planned_cents` of the linked item with the optimistic
 * update; a conflict has the Budget's own shape (its dialog opens, DES-19).
 */
export async function updatePlannedFromEstimate(
  db: Db,
  userId: string,
  input: { itemId: string; version: number; plannedCents: number },
): Promise<VersionedResult> {
  const patch: VersionedPatch<"budget_items"> = { planned_cents: input.plannedCents };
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
    const result = await versionedUpdate(db, "budget_items", input.itemId, input.version, patch);
    if (!result.conflict) return { ok: true, data: { version: result.row.version } };
    const partners = await db
      .from("wedding_partners")
      .select("user_id, first_name, last_name, label");
    const names = nameBook((partners.data ?? []) as PartnerRow[], userId);
    return {
      ok: false,
      code: "conflict",
      message: "Qualcuno ha modificato questo elemento mentre lo guardavi.",
      conflict: {
        current: result.current ? itemFields(result.current) : null,
        changedByName: result.changedBy ? names.nameOf(result.changedBy) : null,
        changedAt: result.changedAt,
      },
    };
  } catch (e) {
    if (e instanceof VersionedUpdateError) {
      const net = infra(e);
      if (net) return net;
      if (e.code === "42501") return fail("forbidden", BUDGET_DENIED);
    }
    return fail("unknown", GENERIC_SAVE);
  }
}
