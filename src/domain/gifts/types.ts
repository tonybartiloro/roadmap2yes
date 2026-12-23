import type { Cents } from "@/lib/money";
import type { PlainDate } from "@/lib/dates/plain-date";

export type ItemKind = "item" | "fund";

/** Calculated, never stored (ARC-10): received > promised > to give. */
export type ItemState = "to_give" | "promised" | "received";

/** What the couple's row shows (AC8): received > reserved > promised > to give. Never stored. */
export type DisplayState = "received" | "reserved" | "promised" | "to_give";

/**
 * A guest's choice: a reservation (Regalo) or a participation (Quota). `label` (recipient name) and
 * `active` (a link covers the recipient today) are null without `guests/read` (P3).
 */
export interface GiftReservation {
  readonly id: string;
  readonly itemId: string;
  readonly kind: ItemKind;
  readonly groupId: string | null;
  readonly guestId: string | null;
  /** The invitation of a divided group the choice belongs to; then group and guest are null. */
  readonly splitId?: string | null;
  readonly createdAt: string;
  readonly label: string | null;
  readonly active: boolean | null;
}

/** A gift list entry (a "Regalo" or a "Quota"). Amounts are cents (<= 1e11, safe as `number`). */
export interface GiftItem {
  readonly id: string;
  readonly kind: ItemKind;
  readonly name: string;
  readonly url: string | null;
  /** Price for an `item`, goal for a `fund`; null = not set (0 is a value, BR1). */
  readonly amountCents: Cents | null;
  readonly notes: string | null;
  readonly promised: boolean;
  readonly promisedBy: string | null;
  readonly deletedAt: string | null;
  readonly version: number;
  readonly createdAt: string;
}

export interface GiftReceived {
  readonly id: string;
  /** Null = off the list ("Fuori lista"); then `what` is set. */
  readonly itemId: string | null;
  readonly giver: string;
  readonly what: string | null;
  readonly amountCents: Cents | null;
  readonly receivedOn: PlainDate;
  readonly thankedOn: PlainDate | null;
  readonly notes: string | null;
  readonly deletedAt: string | null;
  readonly version: number;
  readonly createdAt: string;
}
