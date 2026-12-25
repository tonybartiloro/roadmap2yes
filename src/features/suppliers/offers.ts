import type { SupabaseClient } from "@supabase/supabase-js";
import { costItemsFromJson } from "@/domain/location-costs/items";
import { canBring } from "@/domain/location-costs/budget-link";
import { canBringCost } from "@/domain/other-costs/budget-link";
import { costLine } from "@/domain/other-costs/total";
import { DESCRIPTION_MAX } from "@/features/budget/model";
import { computeEstimate, loadEstimateContext } from "@/features/location-costs/reads";
import { costFromRow, loadHeadcount } from "@/features/other-costs/reads";
import type { Database, Tables } from "@/lib/supabase/database.types";
import type { Cents } from "@/lib/money";
import type { SupplierSource } from "./types";

/**
 * What the chosen location and a counted cost offer to "Aggiungi come fornitore", computed by the SERVER from its
 * own reads: the save uses it again, so no description or previsto ever comes from the page. Read errors are thrown.
 */
type Db = SupabaseClient<Database>;

export interface SupplierOffer {
  readonly source: SupplierSource;
  /** The location's title or the cost's name. */
  readonly title: string;
  /** Description of the Soldi item, the same as "Porta in Soldi" writes (AC3: never the supplier's name). */
  readonly description: string;
  /** Preselected category; `null` when there is none to propose. */
  readonly categoryId: string | null;
  /** The estimate only when complete, else `null` (AC5). */
  readonly estimateCents: Cents | null;
}

export type OfferResult =
  | { readonly ok: true; readonly offer: SupplierOffer }
  | { readonly ok: false; readonly code: "location_not_chosen" | "cost_not_countable" };

function check<D>(result: { data: D; error: { message: string; code?: string } | null }): D {
  if (result.error) throw result.error;
  return result.data;
}

async function locationOffer(db: Db, optionId: string): Promise<OfferResult> {
  const option = check(
    await db.from("decision_options").select("*").eq("id", optionId).maybeSingle(),
  ) as Tables<"decision_options"> | null;
  if (!option || option.deleted_at || option.status !== "chosen") {
    return { ok: false, code: "location_not_chosen" };
  }
  const category = check(
    await db
      .from("budget_categories")
      .select("id")
      .eq("wedding_id", option.wedding_id)
      .eq("default_key", "location")
      .is("deleted_at", null)
      .maybeSingle(),
  );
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
  const usable = estimate.state === "complete" && canBring(estimate, true).ok;
  return {
    ok: true,
    offer: {
      source: { kind: "location", locationOptionId: option.id },
      title: option.title,
      description: `Location: ${option.title}`.slice(0, DESCRIPTION_MAX),
      categoryId: category?.id ?? null,
      estimateCents: usable ? Number(estimate.total) : null,
    },
  };
}

async function costOffer(db: Db, costId: string): Promise<OfferResult> {
  const row = check(
    await db.from("other_costs").select("*").eq("id", costId).maybeSingle(),
  ) as Tables<"other_costs"> | null;
  if (!row || row.deleted_at || !row.included) return { ok: false, code: "cost_not_countable" };
  const cost = costFromRow(row);
  const result = costLine(cost, await loadHeadcount(db, row.wedding_id));
  const usable = canBringCost(cost, result, true).ok && result.line;
  // A cost may live in a deleted category: then there is nothing to preselect.
  const category = row.category_id
    ? check(
        await db
          .from("budget_categories")
          .select("id")
          .eq("id", row.category_id)
          .is("deleted_at", null)
          .maybeSingle(),
      )
    : null;
  return {
    ok: true,
    offer: {
      source: { kind: "cost", otherCostId: row.id },
      title: row.name,
      description: row.name.slice(0, DESCRIPTION_MAX),
      categoryId: category?.id ?? null,
      estimateCents: usable ? Number(usable.cents) : null,
    },
  };
}

export function loadOffer(db: Db, source: SupplierSource): Promise<OfferResult> {
  return source.kind === "location"
    ? locationOffer(db, source.locationOptionId)
    : costOffer(db, source.otherCostId);
}

/** Every source there is now: the chosen location first, then the counted costs, oldest first. */
export async function loadSupplierOffers(db: Db): Promise<SupplierOffer[]> {
  const [location, costs] = await Promise.all([
    db
      .from("decisions")
      .select("chosen_option_id")
      .eq("key", "location")
      .eq("status", "taken")
      .maybeSingle(),
    db
      .from("other_costs")
      .select("id")
      .is("deleted_at", null)
      .eq("included", true)
      .order("created_at")
      .order("id"),
  ]);
  const chosen = check(location)?.chosen_option_id;
  const sources: SupplierSource[] = [
    ...(chosen ? [{ kind: "location" as const, locationOptionId: chosen }] : []),
    ...check(costs)!.map((c) => ({ kind: "cost" as const, otherCostId: c.id })),
  ];
  const offers = await Promise.all(sources.map((source) => loadOffer(db, source)));
  return offers.flatMap((o) => (o.ok ? [o.offer] : []));
}
