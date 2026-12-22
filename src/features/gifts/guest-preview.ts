import type { GiftItem, GiftReceived, GiftReservation } from "@/domain/gifts";
import { pickGifts, type PublicGifts } from "@/features/rsvp/public/gifts";

/**
 * The list as a guest who has not chosen anything sees it: the same rules as `private.rsvp_gifts_json`
 * (live items by creation date; a Regalo is "taken" when promised, received or reserved by anybody; a
 * Quota is always open). Only the public keys go through `pickGifts`: no notes, names or amounts raised.
 */
export function guestView(
  items: readonly GiftItem[],
  received: readonly GiftReceived[],
  reservations: readonly GiftReservation[],
): PublicGifts | null {
  const taken = new Set([
    ...items.filter((i) => i.promised).map((i) => i.id),
    ...received.filter((r) => r.deletedAt === null && r.itemId !== null).map((r) => r.itemId!),
    ...reservations.map((r) => r.itemId),
  ]);
  // `Date` stops at milliseconds, the database orders by microseconds: compare the text too.
  const order = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1);
  const byAge = (a: GiftItem, b: GiftItem) =>
    Date.parse(a.createdAt) - Date.parse(b.createdAt) ||
    order(a.createdAt, b.createdAt) ||
    order(a.id, b.id);
  return (
    pickGifts({
      limit_reached: false,
      items: items
        .filter((i) => i.deletedAt === null)
        .sort(byAge)
        .map((i) => ({
          id: i.id,
          kind: i.kind,
          name: i.name,
          url: i.url,
          price_cents: i.kind === "item" ? i.amountCents : null,
          state: i.kind === "fund" ? "open" : taken.has(i.id) ? "taken" : "available",
        })),
    }) ?? null
  );
}
