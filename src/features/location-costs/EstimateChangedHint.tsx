"use client";

import {
  agreedChange,
  countsPeople,
  linkState,
  type CostItem,
  type PartyPrices,
  type PerPersonPrices,
} from "@/domain/location-costs";
import { AgreedChangedNotice } from "./AgreedChangedNotice";
import { computeFor } from "./EstimateSummary";
import type { EstimateContext } from "./types";

/** The Budget item as the notice needs it (plain JSON). */
export interface HintItem {
  id: string;
  version: number;
  status: "planned" | "agreed" | "cancelled";
  plannedCents: number;
  /** Both are the item's own values: the Budget's conflict dialog ("mine" side) must not invent a diff. */
  description: string;
  agreedCents: number | null;
}

export interface HintOption {
  status: "candidate" | "chosen" | "discarded";
  deletedAt: string | null;
  prices: PerPersonPrices;
  /** Absent = none (below `partyReady`). */
  partyPrices?: PartyPrices;
  /** Absent or `null` = not filled in (or below `operatorsReady`). */
  operatorPriceCents?: number | null;
  costItems: readonly CostItem[];
}

const STATE_TEXT = {
  not_chosen: "La location collegata non è più scelta",
  deleted: "La location collegata è stata eliminata",
} as const;

/**
 * One notice, two places (DES-20): the card of the chosen location (`card`: only the agreed price
 * left behind by the estimate) and the item in the Budget (`budget`: also "non più scelta" /
 * "eliminata"). A "Previsto" item needs none: it follows the estimate by itself.
 */
export function EstimateChangedHint({
  place,
  item,
  option,
  context,
  partnerName,
  readOnly = false,
}: {
  readOnly?: boolean;
  place: "card" | "budget";
  item: HintItem;
  option: HintOption | null;
  context: EstimateContext;
  partnerName: string;
}) {
  if (!option) return null;
  const state = linkState(item, option);
  if (state === "not_chosen" || state === "deleted") {
    return place === "budget" ? (
      <p role="status" className="text-muted-foreground text-sm">
        {STATE_TEXT[state]}
      </p>
    ) : null;
  }
  const { estimate } = computeFor(
    option.prices,
    option.costItems,
    context,
    option.partyPrices,
    option.operatorPriceCents ?? null,
  );
  const change = countsPeople(estimate) ? agreedChange(item, estimate.total) : null;
  return change ? (
    <AgreedChangedNotice
      item={item}
      change={change}
      partnerName={partnerName}
      readOnly={readOnly}
    />
  ) : null;
}
