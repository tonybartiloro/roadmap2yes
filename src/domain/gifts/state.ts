import type { DisplayState, GiftItem, GiftReceived, GiftReservation, ItemState } from "./types";

/** Sort position of each state on the couple's list (AC8). */
export const DISPLAY_ORDER: Readonly<Record<DisplayState, number>> = {
  received: 0,
  reserved: 1,
  promised: 2,
  to_give: 3,
};

/**
 * The state the couple's row shows (AC8): Ricevuto, Prenotato, Promesso, Da regalare. Only a Regalo is
 * "reserved" (a Quota has participants, not a state). `itemState` stays as is: summary and CSV unchanged.
 */
export function displayState(
  item: GiftItem,
  received: readonly GiftReceived[],
  reservations: readonly GiftReservation[],
): DisplayState {
  const base = itemState(item, received);
  if (base === "received") return "received";
  if (item.kind === "item" && reservations.some((r) => r.itemId === item.id)) return "reserved";
  return base;
}

/** Stable sort by `DISPLAY_ORDER` (ties keep the incoming order); returns a new array. */
export function sortByDisplayState(
  items: readonly GiftItem[],
  received: readonly GiftReceived[],
  reservations: readonly GiftReservation[],
): GiftItem[] {
  return items
    .map((item, index) => ({
      item,
      index,
      rank: DISPLAY_ORDER[displayState(item, received, reservations)],
    }))
    .sort((x, y) => x.rank - y.rank || x.index - y.index)
    .map((x) => x.item);
}

/** Choices that belong to live items only: the numbers the UI shows never count deleted ones. */
export function liveReservations(
  items: readonly GiftItem[],
  reservations: readonly GiftReservation[],
): GiftReservation[] {
  const live = new Set(items.filter((i) => i.deletedAt === null).map((i) => i.id));
  return reservations.filter((r) => live.has(r.itemId));
}

/** The choices of one item, in the order they were made. */
export function reservationsFor(
  item: GiftItem,
  reservations: readonly GiftReservation[],
): GiftReservation[] {
  return reservations.filter((r) => r.itemId === item.id);
}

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
