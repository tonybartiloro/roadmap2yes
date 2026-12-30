import type { SupabaseClient } from "@supabase/supabase-js";
import { costItemsFromJson } from "@/domain/location-costs/items";
import { followedTotal, plannedFor } from "@/domain/location-costs/budget-link";
import { canBringCost } from "@/domain/other-costs/budget-link";
import { costLine } from "@/domain/other-costs/total";
import { normaliseSite } from "@/domain/suppliers";
import { DESCRIPTION_MAX } from "@/features/budget/model";
import { computeEstimate, loadEstimateContext } from "@/features/location-costs/reads";
import { costFromRow, loadHeadcount } from "@/features/other-costs/reads";
import type { Headcount } from "@/domain/location-costs/types";
import type { Database, Tables } from "@/lib/supabase/database.types";
import type { Cents } from "@/lib/money";
import type { SupplierSource } from "./types";

/**
 * What the chosen location and a counted cost offer to "Aggiungi come fornitore", computed by the SERVER from its
 * own reads: the save uses it again, so no description or previsto ever comes from the page.
 */
type Db = SupabaseClient<Database>;

export interface SupplierOffer {
  readonly source: SupplierSource;
  /** The location's title or the cost's name. */
  readonly title: string;
  /** Description of the Soldi item: what it is for, never the supplier's name (AC3). */
  readonly description: string;
  /** The link of the location, when it can be the site of a supplier. */
  readonly site: string | null;
  /** Preselected category; `null` when there is none to propose. */
  readonly categoryId: string | null;
  /** The estimate only when complete, else `null` (AC5). */
  readonly estimateCents: Cents | null;
  /** What the item is saved with when there is no price yet; a location's total may be partial. */
  readonly plannedCents: Cents | null;
  /** The figure a "Previsto" item shows now, partial included; `null` = it keeps its own. */
  readonly followedCents: Cents | null;
}

export type OfferResult =
  | { readonly ok: true; readonly offer: SupplierOffer }
  | { readonly ok: false; readonly code: "location_not_chosen" | "cost_not_countable" };

function check<D>(result: { data: D; error: { message: string; code?: string } | null }): D {
  if (result.error) throw result.error;
  return result.data;
}

async function locationOffer(
  db: Db,
  option: Tables<"decision_options">,
  categoryId: string | null,
) {
  const estimate = computeEstimate(
    {
      adultCents: option.price_adult_cents,
      childCents: option.price_child_cents,
      infantCents: option.price_infant_cents,
    },
    costItemsFromJson(option.cost_items),
    await loadEstimateContext(db, option.wedding_id),
    {
      adultCents: option.party_price_adult_cents,
      childCents: option.party_price_child_cents,
      infantCents: option.party_price_infant_cents,
    },
    option.operator_price_cents,
  );
  const planned = plannedFor(estimate);
  const follows = planned !== null && followedTotal(estimate) !== null;
  return {
    source: { kind: "location", locationOptionId: option.id },
    title: option.title,
    description: `Location: ${option.title}`.slice(0, DESCRIPTION_MAX),
    site: option.link === null ? null : normaliseSite(option.link),
    categoryId,
    estimateCents: planned === null || estimate.state !== "complete" ? null : Number(planned),
    plannedCents: planned === null ? null : Number(planned),
    followedCents: follows ? Number(planned) : null,
  } satisfies SupplierOffer;
}

function costOffer(
  row: Tables<"other_costs">,
  headcount: Headcount | null,
  categoryId: string | null,
) {
  const cost = costFromRow(row);
  const result = costLine(cost, headcount);
  const usable = canBringCost(cost, result, true).ok && result.line;
  const cents = usable ? Number(usable.cents) : null;
  return {
    source: { kind: "cost", otherCostId: row.id },
    title: row.name,
    description: row.name.slice(0, DESCRIPTION_MAX),
    site: null,
    categoryId,
    estimateCents: cents,
    plannedCents: cents,
    followedCents: cents,
  } satisfies SupplierOffer;
}

/** The live categories: a cost may live in a deleted one, then there is nothing to preselect. */
async function liveCategories(db: Db) {
  return check(
    await db.from("budget_categories").select("id, default_key").is("deleted_at", null),
  )!;
}

type Categories = Awaited<ReturnType<typeof liveCategories>>;

const locationCategory = (all: Categories) =>
  all.find((c) => c.default_key === "location")?.id ?? null;
const ownCategory = (all: Categories, id: string | null) =>
  all.find((c) => c.id === id)?.id ?? null;

async function chosenOption(db: Db, optionId: string) {
  const option = check(
    await db.from("decision_options").select("*").eq("id", optionId).maybeSingle(),
  ) as Tables<"decision_options"> | null;
  return option && !option.deleted_at && option.status === "chosen" ? option : null;
}

/** One source, for the save. Read errors are thrown. */
export async function loadOffer(db: Db, source: SupplierSource): Promise<OfferResult> {
  if (source.kind === "location") {
    const option = await chosenOption(db, source.locationOptionId);
    if (!option) return { ok: false, code: "location_not_chosen" };
    const offer = await locationOffer(db, option, locationCategory(await liveCategories(db)));
    return { ok: true, offer };
  }
  const row = check(
    await db.from("other_costs").select("*").eq("id", source.otherCostId).maybeSingle(),
  ) as Tables<"other_costs"> | null;
  if (!row || row.deleted_at || !row.included) return { ok: false, code: "cost_not_countable" };
  const headcount = await loadHeadcount(db, row.wedding_id);
  return {
    ok: true,
    offer: costOffer(row, headcount, ownCategory(await liveCategories(db), row.category_id)),
  };
}

async function readOffers(db: Db): Promise<SupplierOffer[]> {
  const [decision, costs, categories] = await Promise.all([
    db
      .from("decisions")
      .select("chosen_option_id")
      .eq("key", "location")
      .eq("status", "taken")
      .maybeSingle(),
    db
      .from("other_costs")
      .select("*")
      .is("deleted_at", null)
      .eq("included", true)
      .order("created_at")
      .order("id"),
    liveCategories(db),
  ]);
  const chosen = check(decision)?.chosen_option_id;
  const option = chosen ? await chosenOption(db, chosen) : null;
  const rows = check(costs) as Tables<"other_costs">[];
  const headcount = rows[0] ? await loadHeadcount(db, rows[0].wedding_id) : null;
  return [
    ...(option ? [await locationOffer(db, option, locationCategory(categories))] : []),
    ...rows.map((row) => costOffer(row, headcount, ownCategory(categories, row.category_id))),
  ];
}

/**
 * Every source there is now: the chosen location first, then the counted costs, oldest first. Offers only feed the
 * first visit and the sheet: a failed read gives none, never the error page. Only the code is logged.
 */
export async function loadSupplierOffers(db: Db): Promise<SupplierOffer[]> {
  try {
    return await readOffers(db);
  } catch (error) {
    const cause = (error instanceof Error && error.cause ? error.cause : error) as {
      code?: string;
    };
    console.error(`suppliers: offers failed: ${cause?.code ?? "unknown"}`);
    return [];
  }
}
