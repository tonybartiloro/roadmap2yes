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
  NO_OPERATORS,
  type OperatorsInput,
  type PartyPrices,
  type PerPersonPrices,
} from "@/domain/location-costs";
import type { Database } from "@/lib/supabase/database.types";
import { classifyDbError } from "@/lib/supabase/errors";
import {
  NO_PARTY_PRICES,
  type BudgetLink,
  type EstimateContext,
  type LinkedLocation,
  type LiveCategory,
} from "./types";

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

/**
 * `spouses` is there from M2 on; a missing or unreadable one is 0 (old schema, QA-3). The party
 * counts (`guestListParty`, `yesParty`) are kept only with `withParty` (`partyReady`) and when both
 * are readable; otherwise nobody is at the party.
 */
function parseCounts(
  raw: unknown,
  withParty: boolean,
): (EstimateCounts & { spouses: number }) | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const guestList = counter(r["guestList"]);
  const yes = counter(r["yes"]);
  const spouses = r["spouses"];
  if (!guestList || !yes) return null;
  const guestListParty = counter(r["guestListParty"]);
  const yesParty = counter(r["yesParty"]);
  const no = counter(r["no"]);
  const noParty = counter(r["noParty"]);
  return {
    guestList,
    yes,
    spouses: typeof spouses === "number" ? spouses : 0,
    ...(no ? { no } : {}),
    ...(withParty && guestListParty && yesParty ? { guestListParty, yesParty } : {}),
    ...(withParty && noParty ? { noParty } : {}),
  };
}

const isFunctionMissing = (error: { code?: string }): boolean =>
  error.code !== undefined && FUNCTION_MISSING.has(error.code);

/** The RPC returns one integer, `null` without `decisions/read` (counted as 0). */
function operatorCountOf(raw: unknown): number {
  return typeof raw === "number" && Number.isInteger(raw) && raw > 0 ? raw : 0;
}

/**
 * The operators probe (FEAT-2026-015): is the migration there? ONLY "function missing" means no; any
 * other error is returned for the caller. The same migration adds `operator_price_cents`.
 */
export async function probeOperatorsReady(
  db: Db,
): Promise<{ ready: boolean; error: { code?: string; message: string } | null }> {
  const res = await db.rpc("location_operator_count");
  if (!res.error) return { ready: true, error: null };
  if (isFunctionMissing(res.error)) return { ready: false, error: null };
  return { ready: false, error: res.error };
}

/**
 * The party-costs probe (FEAT-2026-017): does the schema know `alsoParty`? ONLY "function missing"
 * means no (old schema: the switch stays hidden); any other error is a loading error, never a
 * silent "no" (QA-3).
 */
async function probePartyCostsReady(db: Db): Promise<boolean> {
  const res = await db.rpc("location_cost_items_level");
  if (!res.error) return true;
  if (isFunctionMissing(res.error)) return false;
  throw new LocationCostsLoadError("Costi: costi party", res.error);
}

/** A column or table the old schema lacks: the party columns are not there (second migration). */
const PARTY_MISSING: ReadonlySet<string> = new Set([COLUMN_MISSING, "PGRST204", ...TABLE_MISSING]);

const PARTY_COLUMNS = "manual_party_adults, manual_party_children, manual_party_infants";

/**
 * The party probe (FEAT-2026-012), independent of the guests schema level (`m3`): are the party
 * columns there? ONLY "column or table missing" means no; any other error is returned for the caller.
 * The same migration adds the prices of `decision_options`, so one probe covers both.
 */
export async function probePartyReady(
  db: Db,
): Promise<{ ready: boolean; error: { code?: string; message: string } | null }> {
  const res = await db.from("location_estimates").select(PARTY_COLUMNS).limit(1);
  if (!res.error) return { ready: true, error: null };
  if (res.error.code && PARTY_MISSING.has(res.error.code)) return { ready: false, error: null };
  return { ready: false, error: res.error };
}

type ManualParty = Pick<
  EstimateSetting,
  "manualPartyAdults" | "manualPartyChildren" | "manualPartyInfants"
>;

/** The manual party numbers of the wedding with the probe: `ready = false` below the migration. */
async function loadManualParty(
  db: Db,
  weddingId: string,
): Promise<{ ready: boolean; manual: ManualParty | null }> {
  const res = await db
    .from("location_estimates")
    .select(PARTY_COLUMNS)
    .eq("wedding_id", weddingId)
    .maybeSingle();
  if (res.error) {
    if (res.error.code && PARTY_MISSING.has(res.error.code)) return { ready: false, manual: null };
    throw new LocationCostsLoadError("Costi: numeri party", res.error);
  }
  return {
    ready: true,
    manual: res.data
      ? {
          manualPartyAdults: res.data.manual_party_adults,
          manualPartyChildren: res.data.manual_party_children,
          manualPartyInfants: res.data.manual_party_infants,
        }
      : null,
  };
}

/**
 * The number of people for the estimates. The read of `location_estimates` is the probe: ONLY "table
 * missing" means the old schema (`writesReady = false`); any other error is a loading error (QA-1).
 * A missing or `null` RPC gives `counts = null` ("Numero non disponibile"). The party numbers have a
 * probe of their own (`partyReady`): below it they are 0 and the party fields stay hidden.
 */
export async function loadEstimateContext(db: Db, weddingId: string): Promise<EstimateContext> {
  const [setting, counts, wedding, party, operatorCount, partyCostsReady] = await Promise.all([
    db
      .from("location_estimates")
      .select("source, manual_adults, manual_children, manual_infants, updated_by")
      .eq("wedding_id", weddingId)
      .maybeSingle(),
    db.rpc("location_estimate_counts"),
    db.from("weddings").select("guest_band").eq("id", weddingId).maybeSingle(),
    loadManualParty(db, weddingId),
    db.rpc("location_operator_count"),
    probePartyCostsReady(db),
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
      ...(party.ready && party.manual ? party.manual : {}),
      updatedBy: d.updated_by,
    };
  }
  if (counts.error && !(counts.error.code && FUNCTION_MISSING.has(counts.error.code))) {
    throw new LocationCostsLoadError("Costi: conteggi", counts.error);
  }
  if (wedding.error) throw new LocationCostsLoadError("Costi: fascia", wedding.error);
  // Only "function missing" hides the operators (schema not migrated); any other error is a loading error.
  const operatorsReady = !operatorCount.error;
  if (operatorCount.error && !isFunctionMissing(operatorCount.error)) {
    throw new LocationCostsLoadError("Costi: operatori", operatorCount.error);
  }
  const band = wedding.data?.guest_band ?? null;
  return {
    operatorsReady,
    operators: operatorsReady ? operatorCountOf(operatorCount.data) : 0,
    setting: row,
    counts: counts.error ? null : parseCounts(counts.data, party.ready),
    band: band !== null && BANDS.has(band) ? (band as GuestBandValue) : null,
    writesReady,
    partyReady: party.ready,
    partyCostsReady,
  };
}

/**
 * The estimate of one location with the current context (render time and the server check). The
 * party prices and the operator price come last and are optional: a caller that has none gets the
 * estimate as it was. Below `operatorsReady` the operators are left out altogether.
 */
export function computeEstimate(
  prices: PerPersonPrices,
  items: readonly CostItem[],
  context: EstimateContext,
  partyPrices: PartyPrices = NO_PARTY_PRICES,
  operatorPriceCents: number | null = null,
): Estimate {
  const { people } = resolvePeople(context.setting, context.counts, context.band);
  const operators: OperatorsInput = context.operatorsReady
    ? { count: context.operators ?? 0, priceCents: operatorPriceCents }
    : NO_OPERATORS;
  return estimate(prices, partyPrices, items, people, operators);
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

/** The party prices of a row read with or without the party columns (missing = not filled in). */
function partyPricesOf(row: object): PartyPrices {
  const r = row as Partial<
    Record<
      "party_price_adult_cents" | "party_price_child_cents" | "party_price_infant_cents",
      number | null
    >
  >;
  return {
    adultCents: r.party_price_adult_cents ?? null,
    childCents: r.party_price_child_cents ?? null,
    infantCents: r.party_price_infant_cents ?? null,
  };
}

/** Locations linked from the Budget, with what the notice needs, plus the estimate context. */
export async function loadLinkedLocations(
  db: Db,
  weddingId: string,
  optionIds: readonly string[],
): Promise<{ options: LinkedLocation[]; context: EstimateContext | null }> {
  if (optionIds.length === 0) return { options: [], context: null };
  const context = await loadEstimateContext(db, weddingId);
  // The party prices are read only when the probe says they are there: one `select` per schema level.
  const ids = [...optionIds];
  const rows = context.partyReady
    ? await db
        .from("decision_options")
        .select(
          "id, title, status, deleted_at, price_adult_cents, price_child_cents, price_infant_cents, party_price_adult_cents, party_price_child_cents, party_price_infant_cents, cost_items",
        )
        .in("id", ids)
    : await db
        .from("decision_options")
        .select(
          "id, title, status, deleted_at, price_adult_cents, price_child_cents, price_infant_cents, cost_items",
        )
        .in("id", ids);
  if (rows.error) {
    if (rows.error.code === COLUMN_MISSING) return { options: [], context };
    throw new LocationCostsLoadError("Costi: location collegate", rows.error);
  }
  // The operator price in a read of its own, only with `operatorsReady` (the old schema has no column).
  const operatorPrices = new Map<string, number | null>();
  if (context.operatorsReady) {
    const prices = await db
      .from("decision_options")
      .select("id, operator_price_cents")
      .in("id", ids);
    if (prices.error) throw new LocationCostsLoadError("Costi: prezzo operatori", prices.error);
    for (const p of prices.data) operatorPrices.set(p.id, p.operator_price_cents);
  }
  const options: LinkedLocation[] = rows.data.map((o) => ({
    operatorPriceCents: operatorPrices.get(o.id) ?? null,
    id: o.id,
    title: o.title,
    status: o.status === "chosen" || o.status === "discarded" ? o.status : "candidate",
    deletedAt: o.deleted_at,
    prices: {
      adultCents: o.price_adult_cents,
      childCents: o.price_child_cents,
      infantCents: o.price_infant_cents,
    },
    partyPrices: partyPricesOf(o),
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
