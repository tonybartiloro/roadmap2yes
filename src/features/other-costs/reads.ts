import {
  costItemsFromJson,
  resolvePeople,
  type CostKind,
  type PartyPrices,
} from "@/domain/location-costs";
import {
  grandTotal,
  otherCostsTotal,
  type GrandTotal,
  type LocationInput,
} from "@/domain/other-costs";
import {
  computeEstimate,
  loadEstimateContext,
  loadLiveCategories,
  type Db,
} from "@/features/location-costs/reads";
import type { LinkedLocation } from "@/features/location-costs/types";
import type { Tables } from "@/lib/supabase/database.types";
import { classifyDbError } from "@/lib/supabase/errors";
import type { CostRecord, CostsPage, CostsSnapshot, CostsSummary } from "./types";

/**
 * Reads of the estimated costs (FEAT-2026-013). They import nothing from the Budget (the Budget
 * imports these) and run with the USER'S client: RLS is the only authorization.
 */
export type { Db } from "@/features/location-costs/reads";

/** A failed read: rendered by the segment `error.tsx` ("Riprova"), never swallowed. */
export class OtherCostsLoadError extends Error {
  readonly infra: "paused" | "unreachable" | null;
  constructor(message: string, cause: unknown) {
    super(message, { cause });
    this.name = "OtherCostsLoadError";
    this.infra = classifyDbError(cause);
  }
}

/** "Table missing" only: the migration is not applied. Any other error is a loading error. */
const TABLE_MISSING: ReadonlySet<string> = new Set(["PGRST205", "42P01"]);

const COST_COLUMNS =
  "id, version, name, category_id, kind, amount_cents, child_amount_cents, quantity, included";

type CostRow = Pick<
  Tables<"other_costs">,
  | "id"
  | "version"
  | "name"
  | "category_id"
  | "kind"
  | "amount_cents"
  | "child_amount_cents"
  | "quantity"
  | "included"
>;

export function costFromRow(r: CostRow): CostRecord {
  return {
    id: r.id,
    version: r.version,
    name: r.name,
    categoryId: r.category_id,
    kind: r.kind as CostKind,
    amountCents: Number(r.amount_cents),
    childAmountCents: r.child_amount_cents === null ? null : Number(r.child_amount_cents),
    quantity: r.quantity,
    included: r.included,
  };
}

async function weddingIdOf(db: Db): Promise<string> {
  const row = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (row.error) throw new OtherCostsLoadError("Costi: nozze", row.error);
  if (!row.data) throw new OtherCostsLoadError("Costi: nozze", { message: "wedding not visible" });
  return row.data.id;
}

/** `decisions/read`: without it there is no headcount and no location, never a fallback (D5, P4). */
export async function canReadDecisions(db: Db, weddingId: string): Promise<boolean> {
  const res = await db.rpc("has_permission", {
    p_wedding_id: weddingId,
    p_area: "decisions",
    p_action: "read",
  });
  if (res.error) throw new OtherCostsLoadError("Costi: permesso", res.error);
  return res.data === true;
}

/** Live options of the `location` decision (candidates, chosen, discarded) with the prices the estimate needs. */
async function loadLocations(db: Db, partyReady: boolean): Promise<LinkedLocation[]> {
  const decision = await db.from("decisions").select("id").eq("key", "location").maybeSingle();
  if (decision.error) throw new OtherCostsLoadError("Costi: scelta location", decision.error);
  if (!decision.data) return [];
  const columns =
    "id, title, status, deleted_at, price_adult_cents, price_child_cents, price_infant_cents, cost_items";
  const rows = partyReady
    ? await db
        .from("decision_options")
        .select(
          `${columns}, party_price_adult_cents, party_price_child_cents, party_price_infant_cents`,
        )
        .eq("decision_id", decision.data.id)
        .is("deleted_at", null)
        .order("created_at")
        .order("id")
    : await db
        .from("decision_options")
        .select(columns)
        .eq("decision_id", decision.data.id)
        .is("deleted_at", null)
        .order("created_at")
        .order("id");
  if (rows.error) throw new OtherCostsLoadError("Costi: location", rows.error);
  return rows.data.map((o) => {
    const party = o as Partial<
      Record<
        "party_price_adult_cents" | "party_price_child_cents" | "party_price_infant_cents",
        number | null
      >
    >;
    const partyPrices: PartyPrices = {
      adultCents: party.party_price_adult_cents ?? null,
      childCents: party.party_price_child_cents ?? null,
      infantCents: party.party_price_infant_cents ?? null,
    };
    return {
      id: o.id,
      title: o.title,
      status: o.status === "chosen" || o.status === "discarded" ? o.status : "candidate",
      deletedAt: o.deleted_at,
      prices: {
        adultCents: o.price_adult_cents,
        childCents: o.price_child_cents,
        infantCents: o.price_infant_cents,
      },
      partyPrices,
      costItems: costItemsFromJson(o.cost_items),
    } satisfies LinkedLocation;
  });
}

/**
 * The page: `ready = false` ONLY when the table is missing (old schema, `costsReady`); every other
 * error is a loading error. Costs and categories are read for `budget/read`; the people and the
 * locations only with `decisions/read` (`canReadDecisions`).
 */
export async function loadCostsPage(db: Db): Promise<CostsPage> {
  const weddingId = await weddingIdOf(db);
  const [costs, categories, canRead] = await Promise.all([
    db
      .from("other_costs")
      .select(COST_COLUMNS)
      .eq("wedding_id", weddingId)
      .is("deleted_at", null)
      .order("created_at")
      .order("id"),
    loadLiveCategories(db, weddingId).catch((e: unknown) => {
      throw new OtherCostsLoadError("Costi: categorie", e instanceof Error ? (e.cause ?? e) : e);
    }),
    canReadDecisions(db, weddingId),
  ]);
  if (costs.error) {
    if (costs.error.code && TABLE_MISSING.has(costs.error.code)) return { ready: false };
    throw new OtherCostsLoadError("Costi: elenco", costs.error);
  }
  const snapshot: CostsSnapshot = {
    costs: costs.data.map(costFromRow),
    categories,
    canReadDecisions: canRead,
    context: null,
    headcount: null,
    locations: [],
  };
  if (!canRead) return { ready: true, ...snapshot };
  try {
    const context = await loadEstimateContext(db, weddingId);
    const locations = await loadLocations(db, context.partyReady === true);
    const { people } = resolvePeople(context.setting, context.counts, context.band);
    return { ready: true, ...snapshot, context, headcount: people, locations };
  } catch (e) {
    if (e instanceof OtherCostsLoadError) throw e;
    throw new OtherCostsLoadError(
      "Costi: persone e location",
      e instanceof Error ? (e.cause ?? e) : e,
    );
  }
}

/** The chosen location as the total wants it: none, denied (no `decisions/read`) or chosen with its estimate. */
export function locationInput(page: CostsSnapshot): LocationInput {
  if (!page.canReadDecisions || !page.context) return { kind: "denied" };
  const chosen = page.locations.find((l) => l.status === "chosen" && l.deletedAt === null);
  if (!chosen) return { kind: "none" };
  return {
    kind: "chosen",
    name: chosen.title,
    estimate: computeEstimate(chosen.prices, chosen.costItems, page.context, chosen.partyPrices),
  };
}

/** The total of the page for a snapshot (the Budget card and the page share it). */
export function totalOf(page: CostsSnapshot): GrandTotal {
  const live = page.categories.map((c) => c.id);
  return grandTotal(locationInput(page), otherCostsTotal(page.costs, live, page.headcount));
}

/**
 * `costsReady` alone (one small GET select):only "table missing" means the old schema; any other error
 * is a loading error, never a silent `false`.
 */
export async function probeCostsReady(db: Db): Promise<boolean> {
  // A GET, not a HEAD: postgrest-js turns the empty-body 404 of a missing table into success.
  const res = await db.from("other_costs").select("id").limit(1);
  if (!res.error) return true;
  if (res.error.code && TABLE_MISSING.has(res.error.code)) return false;
  throw new OtherCostsLoadError("Costi: sonda", res.error);
}

/**
 * The Budget card, isolated (AC1): a failed read gives `error` (card without a figure), never an
 * exception, so the Budget opens anyway; the old schema gives `off` (no card).
 */
export async function loadCostsSummary(db: Db): Promise<CostsSummary> {
  try {
    const page = await loadCostsPage(db);
    if (!page.ready) return { status: "off" };
    // `total` is null for to_enter, incomplete, no_people, no_number and denied: never "0" at first use (D8).
    const gt = totalOf(page);
    return {
      status: "ready",
      count: page.costs.length,
      state: gt.state,
      totalCents: gt.total === null ? null : gt.total.toString(),
      staleCount: 0,
    };
  } catch {
    return { status: "error" };
  }
}
