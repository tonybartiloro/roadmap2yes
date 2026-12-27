import { agreedChange, countsPeople, type AgreedChange } from "@/domain/location-costs";
import { computeFor } from "@/features/location-costs/EstimateSummary";
import type { BudgetSnapshot, ItemView } from "./types";

/** The agreed price of this item was left behind by the estimate it comes from; `null` = no. */
export function itemAgreedChange(
  snapshot: Pick<BudgetSnapshot, "linkedCosts" | "linkedLocations" | "estimateContext">,
  item: ItemView,
): AgreedChange | null {
  if (item.otherCostId) {
    const cost = snapshot.linkedCosts?.find((c) => c.id === item.otherCostId);
    if (!cost || !cost.perPerson || !cost.included || cost.deletedAt || cost.cents === null) {
      return null;
    }
    return agreedChange(item, BigInt(cost.cents));
  }
  const location = snapshot.linkedLocations?.find((l) => l.id === item.locationOptionId);
  if (!location || !snapshot.estimateContext) return null;
  if (location.status !== "chosen" || location.deletedAt) return null;
  const { estimate } = computeFor(
    location.prices,
    location.costItems,
    snapshot.estimateContext,
    location.partyPrices,
    location.operatorPriceCents ?? null,
  );
  return countsPeople(estimate) ? agreedChange(item, estimate.total) : null;
}
