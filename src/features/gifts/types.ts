import type { SupabaseClient } from "@supabase/supabase-js";
import type { GiftItem, GiftReceived, GiftReservation, ItemKind } from "@/domain/gifts";
import type { ConflictInfo } from "@/features/decisions/types";
import type { PlainDate } from "@/lib/dates/plain-date";
import type { Cents } from "@/lib/money";
import type { Database } from "@/lib/supabase/database.types";

export type Db = SupabaseClient<Database>;

/** Everything the page shows: all rows, deleted ones included (Annulla, "fuori lista", export). */
export interface GiftsSnapshot {
  items: GiftItem[];
  received: GiftReceived[];
}

/** Form field a failure belongs to (the UI puts the message under it); absent = toast. */
export type GiftField =
  | "kind"
  | "name"
  | "url"
  | "amount"
  | "notes"
  | "promisedBy"
  | "itemId"
  | "giver"
  | "what"
  | "receivedOn"
  | "thankedOn";

export type GiftsFailure = { ok: false; code: string; message: string; field?: GiftField };
export type GiftsResult<T = undefined> = { ok: true; data: T } | GiftsFailure;
/** A versioned write: ok with the new version, a failure, or a conflict (AC11; `current: null` = gone). */
export type GiftsVersionedResult =
  | { ok: true; data: { version: number } }
  | GiftsFailure
  | { ok: false; code: "conflict"; message: string; conflict: ConflictInfo };

/** What the item form sends, already validated (empty text = null). */
export interface ItemValues {
  kind: ItemKind;
  name: string;
  url: string | null;
  /** Price (item) or goal (fund); null = not set, 0 is a value. */
  amountCents: Cents | null;
  notes: string | null;
}

/** What the received form sends, already validated. `what` is set only when `itemId` is null. */
export interface ReceivedValues {
  itemId: string | null;
  giver: string;
  what: string | null;
  amountCents: Cents | null;
  receivedOn: PlainDate;
  thankedOn: PlainDate | null;
  notes: string | null;
}

/**
 * The guests' choices as the couple's page reads them. `ready: false` = the schema has no
 * reservations yet (old schema): no choices and no visibility switch (the page works as before).
 * Rows include choices of soft-deleted items: use `liveReservations` for the numbers.
 */
export interface ReservationsSnapshot {
  ready: boolean;
  /** The "Mostra la lista agli invitati" switch; false when not ready, true when never set. */
  visible: boolean;
  rows: GiftChoice[];
}

/** What a removal returns: the target, for the "Annulla" that restores it (null = already removed). */
export interface RemovedReservation {
  itemId: string;
  kind: ItemKind;
  groupId: string | null;
  guestId: string | null;
  /** The invitation of a divided group the choice belongs to (then group and guest are null). */
  splitId?: string | null;
}

/**
 * A choice as the couple's page reads it: `splitId` set = it belongs to one invitation of a divided
 * group and `label` is the names of that invitation (BR15). A plain `GiftReservation` still fits.
 */
export type GiftChoice = GiftReservation;

/** Context that changes a message: a restore (toast text) or the gift date (thanked check). */
export interface ErrorContext {
  /** "Annulla" of a removed choice: `item_deleted` says the choice cannot come back. */
  reservationRestore?: boolean;
  /** Name of who reserved the item, for `item_reserved` (null/absent: "un invitato"). */
  recipient?: string | null;
  /** `kind_locked` because of guests' choices (not received gifts). */
  choices?: boolean;
  restore?: boolean;
  receivedOn?: PlainDate | null;
  table?: "items" | "received";
}
