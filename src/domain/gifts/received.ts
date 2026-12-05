import type { GiftItem, GiftReceived } from "./types";

export interface ReceivedView {
  readonly received: GiftReceived;
  /** No link, or the linked item is deleted/missing (BR4). */
  readonly offList: boolean;
  /** Item name (even when the item is deleted) or the free "Cosa". */
  readonly whatLabel: string;
}

/** Live received entries, newest first (`receivedOn`, then `createdAt`, then id for stability). */
export function receivedView(
  received: readonly GiftReceived[],
  items: readonly GiftItem[],
): ReceivedView[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return received
    .filter((r) => r.deletedAt === null)
    .map((r) => {
      const item = r.itemId === null ? undefined : byId.get(r.itemId);
      return {
        received: r,
        offList: item === undefined || item.deletedAt !== null,
        whatLabel: item?.name ?? r.what ?? "Fuori lista",
      };
    })
    .sort(
      (a, b) =>
        cmpDesc(a.received.receivedOn, b.received.receivedOn) ||
        cmpDesc(a.received.createdAt, b.received.createdAt) ||
        cmpDesc(a.received.id, b.received.id),
    );
}

/**
 * The item a received entry is linked to, even when it is deleted (BR4), for the edit form to
 * show as a read-only "Voce eliminata". Null = off list or the item is not in the list.
 * `eligibleItems` never includes it (a deleted item cannot be newly chosen).
 */
export function currentItemOf(
  received: GiftReceived,
  items: readonly GiftItem[],
): GiftItem | null {
  return received.itemId === null ? null : (items.find((i) => i.id === received.itemId) ?? null);
}

function cmpDesc(a: string, b: string): number {
  return a < b ? 1 : a > b ? -1 : 0;
}

export function toThankOnly(views: readonly ReceivedView[]): ReceivedView[] {
  return views.filter((v) => v.received.thankedOn === null);
}

/**
 * Items that can be chosen in the "Ricevuto" form: live, without a live received Regalo (BR3).
 * Funds are always eligible. The entry being edited does not exclude its own item.
 */
export function eligibleItems(
  items: readonly GiftItem[],
  received: readonly GiftReceived[],
  editingId?: string,
): GiftItem[] {
  const taken = new Set(
    received
      .filter((r) => r.deletedAt === null && r.itemId !== null && r.id !== editingId)
      .map((r) => r.itemId),
  );
  return items.filter((i) => i.deletedAt === null && (i.kind === "fund" || !taken.has(i.id)));
}
