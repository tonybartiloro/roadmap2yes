import {
  costItemsFromJson,
  resolvePeople,
  type CostKind,
  type Headcount,
  type PartyPrices,
} from "@/domain/location-costs";
import {
  costLine,
  costLinkState,
  countedBySupplier,
  grandTotal,
  otherCostsTotal,
  type EstimateSource,
  type GrandTotal,
  type LocationInput,
  type SupplierOperators,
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
import type {
  CategoryItem,
  CostBudgetLink,
  CostRecord,
  CostsPage,
  CostsSnapshot,
  CostsSummary,
  OperatorItem,
} from "./types";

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

/** Column missing: the link migration (step B) is not applied. */
const COLUMN_MISSING = "42703";

/**
 * `costLinkReady`: does `budget_items` have `other_cost_id`? ONLY "column missing" means no; any other
 * error is a loading error, never a silent `false`.
 */
export async function probeCostLinkReady(db: Db): Promise<boolean> {
  const res = await db.from("budget_items").select("other_cost_id").limit(1);
  if (!res.error) return true;
  if (res.error.code === COLUMN_MISSING) return false;
  throw new OtherCostsLoadError("Costi: sonda collegamento", res.error);
}

/** Live Budget items that come from a cost; no column = `ready: false` and no links. */
export async function loadCostLinks(
  db: Db,
  weddingId: string,
): Promise<{ ready: boolean; links: CostBudgetLink[] }> {
  const res = await db
    .from("budget_items")
    .select(
      "id, version, status, description, planned_cents, agreed_cents, category_id, other_cost_id",
    )
    .eq("wedding_id", weddingId)
    .is("deleted_at", null)
    .not("other_cost_id", "is", null);
  if (res.error) {
    if (res.error.code === COLUMN_MISSING) return { ready: false, links: [] };
    throw new OtherCostsLoadError("Costi: collegamenti", res.error);
  }
  const links = res.data.flatMap((r) =>
    r.other_cost_id
      ? [
          {
            id: r.id,
            version: r.version,
            status: r.status === "agreed" || r.status === "cancelled" ? r.status : "planned",
            description: r.description,
            plannedCents: r.planned_cents,
            agreedCents: r.agreed_cents,
            categoryId: r.category_id,
            otherCostId: r.other_cost_id,
          } satisfies CostBudgetLink,
        ]
      : [],
  );
  return { ready: true, links };
}

/**
 * Live operators of the wedding (all costs: the limit counts them all) with the schema probe in the same
 * read: ONLY "table missing" gives `ready: false` (the feature is hidden); any other error is a loading
 * error, never a silent hide (D-probe, AC15).
 */
export async function loadOperators(
  db: Db,
  weddingId: string,
): Promise<{ ready: boolean; operators: OperatorItem[] }> {
  const res = await db
    .from("other_cost_operators")
    .select("id, version, other_cost_id, role")
    .eq("wedding_id", weddingId)
    .is("deleted_at", null)
    .order("seq");
  if (res.error) {
    if (res.error.code && TABLE_MISSING.has(res.error.code)) return { ready: false, operators: [] };
    throw new OtherCostsLoadError("Costi: operatori", res.error);
  }
  return {
    ready: true,
    operators: res.data.map((r) => ({
      id: r.id,
      version: r.version,
      otherCostId: r.other_cost_id,
      role: r.role,
      deleted: false,
    })),
  };
}

/**
 * The counted operators by supplier for the Scelte summary (AC5): only with `budget/read`, else `null`
 * (the number alone is shown, from the RPC). Old schema (operators or costs table missing) is `null` too;
 * any other error is a loading error. Same rules as the count: live suppliers that are included (D7, D8).
 */
export async function loadOperatorsBySupplier(
  db: Db,
  weddingId: string,
): Promise<readonly SupplierOperators[] | null> {
  const allowed = await db.rpc("has_permission", {
    p_wedding_id: weddingId,
    p_area: "budget",
    p_action: "read",
  });
  if (allowed.error) throw new OtherCostsLoadError("Costi: permesso", allowed.error);
  if (allowed.data !== true) return null;
  const [costs, operators] = await Promise.all([
    db
      .from("other_costs")
      .select("id, name, included")
      .eq("wedding_id", weddingId)
      .is("deleted_at", null),
    loadOperators(db, weddingId),
  ]);
  if (costs.error) {
    if (costs.error.code && TABLE_MISSING.has(costs.error.code)) return null;
    throw new OtherCostsLoadError("Costi: fornitori", costs.error);
  }
  if (!operators.ready) return null;
  return countedBySupplier(
    costs.data.map((c) => ({ id: c.id, name: c.name, included: c.included, deleted: false })),
    operators.operators,
  );
}

/** Live items already in a category, oldest first: the anti-duplicates list of the confirmation (PO-2). */
export async function loadCategoryItems(db: Db, categoryId: string): Promise<CategoryItem[]> {
  const res = await db
    .from("budget_items")
    .select("id, description, status, planned_cents, agreed_cents")
    .eq("category_id", categoryId)
    .is("deleted_at", null)
    .order("created_at")
    .order("id");
  if (res.error) throw new OtherCostsLoadError("Costi: voci della categoria", res.error);
  return res.data.map((r) => ({
    id: r.id,
    description: r.description,
    status: r.status === "agreed" || r.status === "cancelled" ? r.status : "planned",
    plannedCents: r.planned_cents,
    agreedCents: r.agreed_cents,
  }));
}

/** The amount a counted cost would put in the Budget; `null` for no people or no number (never 0, D8). */
export function costAmountCents(cost: CostRecord, headcount: Headcount | null): bigint | null {
  const result = costLine(cost, headcount);
  return result.state === "complete" && result.line ? result.line.cents : null;
}

/** Linked "Previsto" items of counted costs whose amount changed (PO-3); a deleted cost is not in the page. */
export function staleCountOf(page: CostsSnapshot): number {
  const byId = new Map(page.costs.map((c) => [c.id, c]));
  return (page.links ?? []).filter((item) => {
    const cost = byId.get(item.otherCostId);
    if (!cost) return false;
    const amount = costAmountCents(cost, page.headcount);
    return costLinkState(item, { included: cost.included, deletedAt: null }, amount) === "stale";
  }).length;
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
async function loadLocations(
  db: Db,
  partyReady: boolean,
  operatorsReady: boolean,
): Promise<LinkedLocation[]> {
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
  // The operator price in a read of its own, only with `operatorsReady` (the old schema has no column).
  const operatorPrices = new Map<string, number | null>();
  if (operatorsReady) {
    const prices = await db
      .from("decision_options")
      .select("id, operator_price_cents")
      .eq("decision_id", decision.data.id)
      .is("deleted_at", null);
    if (prices.error) throw new OtherCostsLoadError("Costi: prezzo operatori", prices.error);
    for (const p of prices.data) operatorPrices.set(p.id, p.operator_price_cents);
  }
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
      operatorPriceCents: operatorPrices.get(o.id) ?? null,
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
  const [costs, categories, canRead, link, operators] = await Promise.all([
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
    loadCostLinks(db, weddingId),
    loadOperators(db, weddingId),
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
    costLinkReady: link.ready,
    links: link.links,
    operatorsReady: operators.ready,
    operators: operators.operators,
  };
  if (!canRead) return { ready: true, ...snapshot };
  try {
    const context = await loadEstimateContext(db, weddingId);
    const locations = await loadLocations(
      db,
      context.partyReady === true,
      context.operatorsReady === true,
    );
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

/** The people the estimates use; `null` without `decisions/read` (never a fallback, D5). */
export async function loadHeadcount(db: Db, weddingId: string): Promise<Headcount | null> {
  if (!(await canReadDecisions(db, weddingId))) return null;
  const context = await loadEstimateContext(db, weddingId);
  return resolvePeople(context.setting, context.counts, context.band).people;
}

/** The chosen location as the total wants it: none, denied (no `decisions/read`) or chosen with its estimate. */
export function locationInput(page: CostsSnapshot): LocationInput {
  if (!page.canReadDecisions || !page.context) return { kind: "denied" };
  const chosen = page.locations.find((l) => l.status === "chosen" && l.deletedAt === null);
  if (!chosen) return { kind: "none" };
  return {
    kind: "chosen",
    name: chosen.title,
    estimate: computeEstimate(
      chosen.prices,
      chosen.costItems,
      page.context,
      chosen.partyPrices,
      chosen.operatorPriceCents ?? null,
    ),
  };
}

/** The total of the page for a snapshot (the Budget card and the page share it). */
export function totalOf(page: CostsSnapshot): GrandTotal {
  const live = page.categories.map((c) => c.id);
  return grandTotal(locationInput(page), otherCostsTotal(page.costs, live, page.headcount));
}

/** What the total is made of: the chosen location and each counted cost. Empty without a total. */
export function sourcesOf(
  page: CostsSnapshot,
  total: GrandTotal = totalOf(page),
): EstimateSource[] {
  if (total.total === null) return [];
  const chosen = page.locations.find((l) => l.status === "chosen" && l.deletedAt === null);
  return [
    ...(chosen && total.locationCents !== null
      ? [{ id: chosen.id, cents: Number(total.locationCents) }]
      : []),
    ...page.costs.flatMap((cost) => {
      const line = cost.included ? costLine(cost, page.headcount).line : null;
      return line ? [{ id: cost.id, cents: Number(line.cents) }] : [];
    }),
  ];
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
      sources: sourcesOf(page, gt),
      staleCount: staleCountOf(page),
    };
  } catch {
    return { status: "error" };
  }
}
