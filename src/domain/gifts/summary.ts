import type { GiftItem, GiftReceived } from "./types";

export interface GiftsSummary {
  readonly itemCount: number;
  /** Prices of items + goals of funds, 0 included. Max 200 * 1e11 = 2e13 < 2^53. */
  readonly listTotalCents: number;
  /** Live items with no price/goal (null; 0 is a value, P8/BR1). */
  readonly withoutPrice: number;
  readonly receivedCount: number;
  /** Live received with no live item (no link, or the item is deleted, BR4). */
  readonly offListCount: number;
  /** Sum of live received amounts. Max 1.000 * 1e11 = 1e14 < 2^53. */
  readonly moneyCents: number;
  readonly toThank: number;
}

/** Deleted rows are never counted (AC9). */
export function giftsSummary(
  items: readonly GiftItem[],
  received: readonly GiftReceived[],
): GiftsSummary {
  const live = items.filter((i) => i.deletedAt === null);
  const liveIds = new Set(live.map((i) => i.id));
  let listTotalCents = 0;
  let withoutPrice = 0;
  for (const i of live) {
    if (i.amountCents === null) withoutPrice += 1;
    else listTotalCents += i.amountCents;
  }
  let receivedCount = 0;
  let offListCount = 0;
  let moneyCents = 0;
  let toThank = 0;
  for (const r of received) {
    if (r.deletedAt !== null) continue;
    receivedCount += 1;
    if (r.itemId === null || !liveIds.has(r.itemId)) offListCount += 1;
    moneyCents += r.amountCents ?? 0;
    if (r.thankedOn === null) toThank += 1;
  }
  return {
    itemCount: live.length,
    listTotalCents,
    withoutPrice,
    receivedCount,
    offListCount,
    moneyCents,
    toThank,
  };
}
