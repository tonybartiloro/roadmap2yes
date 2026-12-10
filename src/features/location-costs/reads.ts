import type { SupabaseClient } from "@supabase/supabase-js";
import {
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
import type { Database } from "@/lib/supabase/database.types";
import { classifyDbError } from "@/lib/supabase/errors";
import type { BudgetLink, EstimateContext, LinkedLocation, LiveCategory } from "./types";

/**
 * The reads of the location costs (FEAT-2026-006). They import nothing from the Budget, so the
 * Budget can use them without a circular import: `budget/data` -> `reads` <- `location-costs/data`.
 * Everything runs with the USER'S client (RLS is the only authorization).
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

/** "Table missing" (PGRST205/42P01) and "function missing" (PGRST202/42883): schema not migrated yet. */
const TABLE_MISSING: ReadonlySet<string> = new Set(["PGRST205", "42P01"]);
const FUNCTION_MISSING: ReadonlySet<string> = new Set(["PGRST202", "42883"]);
export const COLUMN_MISSING = "42703";

const BANDS: ReadonlySet<string> = new Set(["up_to_50", "50_80", "80_120", "over_120", "unknown"]);
const SOURCES: ReadonlySet<string> = new Set(["guest_list", "rsvp_yes", "manual"]);

function counter(raw: unknown): CountTriple | null {
  if (!raw || typeof raw !== "object") return null;
  const { adult, child, infant } = raw as Record<string, unknown>;
  return typeof adult === "number" && typeof child === "number" && typeof infant === "number"
    ? { adult, child, infant }
    : null;
}

/** `spouses` is there from M2 on; a missing or unreadable one is 0 (old schema, QA-3). */
function parseCounts(raw: unknown): (EstimateCounts & { spouses: number }) | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const guestList = counter(r["guestList"]);
  const yes = counter(r["yes"]);
  const spouses = r["spouses"];
  return guestList && yes
    ? { guestList, yes, spouses: typeof spouses === "number" ? spouses : 0 }
    : null;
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
  // No party prices read yet (T12 adds them): the estimate stays as it was.
  const noParty: PerPersonPrices = { adultCents: null, childCents: null, infantCents: null };
  return estimate(prices, noParty, items, people);
}

/** Live Budget items that come from a location (AC10-AC12). Old schema (no column) = no links. */
export async function loadBudgetLinks(db: Db, weddingId: string): Promise<BudgetLink[]> {
  const res = await db
    .from("budget_items")
    .select(
      "id, version, status, description, planned_cents, agreed_cents, category_id, location_option_id",
    )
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
            description: r.description,
            plannedCents: r.planned_cents,
            agreedCents: r.agreed_cents,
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
