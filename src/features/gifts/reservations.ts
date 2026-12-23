import { failure, GiftsLoadError, NOT_MIGRATED_CODES } from "./data";
import type {
  Db,
  GiftChoice,
  GiftsResult,
  GiftsVersionedResult,
  RemovedReservation,
  ReservationsSnapshot,
} from "./types";

/**
 * Guests' choices on the couple's side (R-15). Same rules as `data.ts`: the USER'S client, RLS and the
 * RPC permissions decide, and no result or thrown message carries a database text. Names come from the
 * RPC (only with `guests/read`: otherwise `label` is null, P3) and only reach the couple's own screen.
 */
/** Table or RPC absent (old schema); `42883` (undefined function) counts only for this probe. */
const isMissing = (code: string): boolean => NOT_MIGRATED_CODES.has(code) || code === "42883";

const NOT_READY: ReservationsSnapshot = { ready: false, visible: false, rows: [] };

type ListRow = {
  id: string;
  item_id: string;
  kind: string;
  group_id: string | null;
  guest_id: string | null;
  created_at: string;
  label: string | null;
  active: boolean | null;
  /** Absent before the divisions of a group (M1). */
  split_id?: string | null;
};

function reservationFromRow(r: ListRow): GiftChoice {
  return {
    id: r.id,
    itemId: r.item_id,
    kind: r.kind === "fund" ? "fund" : "item",
    groupId: r.group_id,
    guestId: r.guest_id,
    splitId: r.split_id ?? null,
    createdAt: r.created_at,
    label: r.label,
    active: r.active,
  };
}

/**
 * Probe and read (AC1, AC8): a missing table or RPC (old schema) is `{ ready: false }` and `/regali`
 * works as before, with the switch hidden; any other error throws `GiftsLoadError("unknown")`.
 * Rows also hold choices of soft-deleted items (they come back with the item): the UI numbers must go
 * through `liveReservations`.
 */
export async function loadReservations(db: Db): Promise<ReservationsSnapshot> {
  const list = await db.rpc("gift_reservations_list");
  if (list.error) {
    if (isMissing(list.error.code)) return NOT_READY;
    throw new GiftsLoadError("unknown", list.error);
  }
  const settings = await db.from("gift_settings").select("visible").maybeSingle();
  if (settings.error) {
    if (isMissing(settings.error.code)) return NOT_READY;
    throw new GiftsLoadError("unknown", settings.error);
  }
  return {
    ready: true,
    visible: settings.data?.visible !== false,
    rows: (list.data as unknown as ListRow[]).map(reservationFromRow),
  };
}

/** The switch "Mostra la lista agli invitati". An explicit value: idempotent, Annulla = the opposite. */
export async function setVisible(
  db: Db,
  visible: boolean,
): Promise<GiftsResult<{ visible: boolean }>> {
  const done = await db.rpc("gifts_set_visible", { p_visible: visible });
  if (done.error) return failure(done.error);
  return { ok: true, data: { visible } };
}

/**
 * Takes a choice away. `already_removed` (another tab got there first) is a fact, not an error: ok with
 * `data: null` (nothing to restore). The rest of the target is for "Annulla" (`restoreReservation`).
 */
export async function removeReservation(
  db: Db,
  id: string,
): Promise<GiftsResult<RemovedReservation | null>> {
  const done = await db.rpc("gift_reservation_remove", { p_id: id });
  if (done.error) {
    if ((done.error.message ?? "").trim() === "already_removed") return { ok: true, data: null };
    return failure(done.error);
  }
  const v = done.data as {
    item_id: string;
    kind: string;
    group_id: string | null;
    guest_id: string | null;
    split_id?: string | null;
  };
  return {
    ok: true,
    data: {
      itemId: v.item_id,
      kind: v.kind === "fund" ? "fund" : "item",
      groupId: v.group_id,
      guestId: v.guest_id,
      splitId: v.split_id ?? null,
    },
  };
}

/** "Annulla" of a removal. Never overwrites: `item_taken`, `item_deleted`, `target_gone` say why not. */
export async function restoreReservation(
  db: Db,
  target: {
    itemId: string;
    groupId: string | null;
    guestId: string | null;
    splitId?: string | null;
  },
): Promise<GiftsResult<{ reservationId: string }>> {
  const done = await db.rpc("gift_reservation_restore", {
    p_item_id: target.itemId,
    p_group_id: target.groupId as string,
    p_guest_id: target.guestId as string,
    // omitted (not null) when absent: an older database has no such argument
    ...(target.splitId ? { p_split_id: target.splitId } : {}),
  });
  if (done.error) return failure(done.error, { reservationRestore: true });
  return { ok: true, data: { reservationId: (done.data as { id: string }).id } };
}

/**
 * Re-words the two failures that depend on the guests' choices: `item_reserved` (a "Segna promesso"
 * that lost the race: names who reserved it, read again after the error) and `kind_locked` (the
 * choices, not received gifts, are what blocks the type). Anything else passes through untouched.
 */
export async function explainFailure(
  db: Db,
  itemId: string,
  result: GiftsVersionedResult,
): Promise<GiftsVersionedResult> {
  if (result.ok) return result;
  if (result.code === "item_reserved") {
    const list = await db.rpc("gift_reservations_list");
    const row = list.error
      ? undefined
      : (list.data as unknown as ListRow[]).find((r) => r.item_id === itemId);
    return failure({ message: "item_reserved" }, { recipient: row?.label ?? null });
  }
  if (result.code === "kind_locked") {
    const [choices, received] = await Promise.all([
      db
        .from("gift_reservations")
        .select("id", { count: "exact", head: true })
        .eq("item_id", itemId),
      db
        .from("gifts_received")
        .select("id", { count: "exact", head: true })
        .eq("item_id", itemId)
        .is("deleted_at", null),
    ]);
    const byChoices =
      !choices.error && (choices.count ?? 0) > 0 && !received.error && (received.count ?? 0) === 0;
    return byChoices ? failure({ message: "kind_locked" }, { choices: true }) : result;
  }
  return result;
}
