import type { GiftItem, GiftReceived, ItemState } from "./types";

/** Received (a live linked entry) > promised > to give. The promise is kept, only hidden (AC4). */
export function itemState(item: GiftItem, received: readonly GiftReceived[]): ItemState {
  if (received.some((r) => r.itemId === item.id && r.deletedAt === null)) return "received";
  return item.promised ? "promised" : "to_give";
}

/** The live received entry linked to an item (first one; a Regalo has at most one, BR3). */
export function receivedFor(
  item: GiftItem,
  received: readonly GiftReceived[],
): GiftReceived | undefined {
  return received.find((r) => r.itemId === item.id && r.deletedAt === null);
}
