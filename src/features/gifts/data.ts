import { MAX_ITEMS, MAX_RECEIVED, type GiftItem, type GiftReceived } from "@/domain/gifts";
import { canReadGuests, conflictResult, GENERIC_ERROR } from "@/features/guests/data";
import { allPages, PageReadError } from "@/lib/supabase/all-pages";
import type { Tables } from "@/lib/supabase/database.types";
import { classifyDbError } from "@/lib/supabase/errors";
import {
  versionedUpdate,
  VersionedUpdateError,
  type VersionedPatch,
} from "@/lib/supabase/versioned-update";
import { promiseValue, thankedBeforeMessage } from "./field-labels";
import type {
  Db,
  ErrorContext,
  GiftField,
  GiftsFailure,
  GiftsResult,
  GiftsSnapshot,
  GiftsVersionedResult,
  ItemValues,
  ReceivedValues,
} from "./types";

/**
 * Reads and writes of Lista nozze. Everything runs with the USER'S client (RLS is the only
 * authorization layer); nothing here imports Next.js, so the integration tests drive it directly.
 *
 * PERSONAL DATA RULE: nothing logs, and no result or thrown message carries a database message or a
 * field value. Failures map to FIXED Italian texts by code only (names and amounts are third-party data).
 */
export type { Db } from "./types";

// ---------------------------------------------------------------------------------------------
// Errors (design.md, "Errori del database")
// ---------------------------------------------------------------------------------------------

export class GiftsLoadError extends Error {
  readonly code: "not_migrated" | "unknown";
  readonly infra: "paused" | "unreachable" | null;
  constructor(code: "not_migrated" | "unknown", cause: unknown) {
    super(code === "not_migrated" ? "Gifts: schema not migrated" : "Gifts: read failed");
    this.name = "GiftsLoadError";
    this.code = code;
    this.infra = classifyDbError(cause);
  }
}

export const NOT_MIGRATED_CODES: ReadonlySet<string> = new Set([
  "42P01",
  "PGRST205",
  "PGRST202",
  "42883",
]);
const INVALID_SQLSTATES: ReadonlySet<string> = new Set(["23514", "22P02", "23502", "22001"]);

export const GIFTS_MESSAGES = {
  item_deleted: "Questa voce non c'è più. Scegline un'altra o «Fuori lista».",
  amount_required: "Per una quota serve l'importo.",
  item_already_received:
    "È già segnato come ricevuto. Per un secondo regalo uguale scegli «Fuori lista».",
  item_already_received_restore: "Non posso ripristinarlo: la voce ha già un regalo ricevuto.",
  kind_locked: "Non puoi cambiare il tipo: ci sono già regali ricevuti per questa voce.",
  kind_locked_choices:
    "Il tipo non si cambia: ci sono già delle scelte degli invitati. Toglile prima.",
  item_reserved: (recipient: string | null | undefined) =>
    `L'ha appena prenotato ${recipient?.trim() ? recipient.trim() : "un invitato"}.`,
  item_taken: "Non posso ripristinarla: l'ha già presa qualcun altro.",
  item_deleted_reservation: "Non posso ripristinarla: la voce non c'è più.",
  target_gone: "Non posso ripristinarla: l'invitato non c'è più.",
  forbidden: "Non hai il permesso di fare questa modifica.",
  not_found: "Questo elemento non c'è più. Ho ricaricato la pagina.",
  not_migrated: "La lista nozze non è ancora disponibile. Riprova tra qualche minuto.",
  invalid: "Qualche dato non è valido: controlla e riprova.",
  limit_items: `Hai raggiunto il massimo di ${MAX_ITEMS} voci.`,
  limit_received: "Hai raggiunto il massimo di 1.000 regali ricevuti.",
} as const;

function infraMessage(error: unknown): string | null {
  const kind = classifyDbError(error);
  if (kind === "paused") return "L'app è in pausa: riprova più tardi.";
  if (kind === "unreachable") {
    return "Non riesco a raggiungere il servizio. Controlla la connessione e riprova.";
  }
  return null;
}

/**
 * `{ code, message, field? }` of a database error. Only the SQLSTATE and an EXACT business code (the
 * guards raise their code as the message) are read; any other text is dropped, never returned.
 * A known code never becomes the generic error.
 */
export function mapGiftsError(
  error: { code?: string; message?: string } | null | undefined,
  context: ErrorContext = {},
): { code: string; message: string; field?: GiftField } {
  const infra = infraMessage(error);
  if (infra) return { code: "unreachable", message: infra };
  if (!error) return { code: "unknown", message: GENERIC_ERROR };
  const sqlstate = error.code ?? "";
  const M = GIFTS_MESSAGES;
  if (sqlstate === "42501") return { code: "forbidden", message: M.forbidden };
  if (NOT_MIGRATED_CODES.has(sqlstate)) return { code: "not_migrated", message: M.not_migrated };
  if (sqlstate === "23514" && context.receivedOn) {
    // thanked_on >= received_on is the only CHECK a form can hit with both dates set (AC8)
    return {
      code: "thanked_before",
      message: thankedBeforeMessage(context.receivedOn),
      field: "thankedOn",
    };
  }
  if (sqlstate === "23503")
    return { code: "item_deleted", message: M.item_deleted, field: "itemId" };
  if (INVALID_SQLSTATES.has(sqlstate)) return { code: "invalid", message: M.invalid };
  switch ((error.message ?? "").trim()) {
    case "item_deleted":
      return context.reservationRestore
        ? { code: "item_deleted", message: M.item_deleted_reservation }
        : { code: "item_deleted", message: M.item_deleted, field: "itemId" };
    case "item_reserved":
      return { code: "item_reserved", message: M.item_reserved(context.recipient) };
    case "item_taken":
      return { code: "item_taken", message: M.item_taken };
    case "target_gone":
      return { code: "target_gone", message: M.target_gone };
    case "invalid_target":
      return { code: "invalid", message: M.invalid };
    case "amount_required":
      return { code: "amount_required", message: M.amount_required, field: "amount" };
    case "item_already_received":
      return context.restore
        ? { code: "item_already_received", message: M.item_already_received_restore }
        : { code: "item_already_received", message: M.item_already_received, field: "itemId" };
    case "kind_locked":
      return {
        code: "kind_locked",
        message: context.choices ? M.kind_locked_choices : M.kind_locked,
        field: "kind",
      };
    case "not_found":
      return { code: "not_found", message: M.not_found };
    case "limit_reached":
      return {
        code: "limit_reached",
        message: context.table === "received" ? M.limit_received : M.limit_items,
      };
    default:
      return { code: "unknown", message: GENERIC_ERROR };
  }
}

export function failure(
  error: { code?: string; message?: string } | null,
  context?: ErrorContext,
): GiftsFailure {
  return { ok: false, ...mapGiftsError(error, context) };
}

// ---------------------------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------------------------

const ITEM_COLUMNS =
  "id, kind, name, url, amount_cents, notes, promised, promised_by, deleted_at, version, created_at";
const RECEIVED_COLUMNS =
  "id, item_id, giver, what, amount_cents, received_on, thanked_on, notes, deleted_at, version, created_at";

/** First of each id: a row inserted between two pages can repeat (the next refresh heals a skipped one). */
function unique<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => !seen.has(row.id) && !!seen.add(row.id));
}

const cents = (value: number | string | null): number | null =>
  value === null ? null : Number(value);

type ItemRow = Omit<
  Tables<"gift_items">,
  "wedding_id" | "created_by" | "deleted_by" | "updated_at" | "updated_by"
>;
type ReceivedRow = Omit<
  Tables<"gifts_received">,
  "wedding_id" | "created_by" | "deleted_by" | "updated_at" | "updated_by"
>;

export function itemFromRow(r: ItemRow): GiftItem {
  return {
    id: r.id,
    kind: r.kind === "fund" ? "fund" : "item",
    name: r.name,
    url: r.url,
    amountCents: cents(r.amount_cents),
    notes: r.notes,
    promised: r.promised,
    promisedBy: r.promised_by,
    deletedAt: r.deleted_at,
    version: r.version,
    createdAt: r.created_at,
  };
}

export function receivedFromRow(r: ReceivedRow): GiftReceived {
  return {
    id: r.id,
    itemId: r.item_id,
    giver: r.giver,
    what: r.what,
    amountCents: cents(r.amount_cents),
    receivedOn: r.received_on,
    thankedOn: r.thanked_on,
    notes: r.notes,
    deletedAt: r.deleted_at,
    version: r.version,
    createdAt: r.created_at,
  };
}

/**
 * Every item and received gift of the wedding, deleted ones included, in pages ordered by id (no cap
 * beyond PostgREST's 1000 rows: AC9). A missing table throws `GiftsLoadError("not_migrated")`.
 */
export async function loadGifts(db: Db): Promise<GiftsSnapshot> {
  try {
    const [items, received] = await Promise.all([
      allPages((from, to) =>
        db.from("gift_items").select(ITEM_COLUMNS).order("id").range(from, to),
      ),
      allPages((from, to) =>
        db.from("gifts_received").select(RECEIVED_COLUMNS).order("id").range(from, to),
      ),
    ]);
    return {
      items: unique(items).map(itemFromRow),
      received: unique(received).map(receivedFromRow),
    };
  } catch (error) {
    const code = error instanceof PageReadError ? error.code : undefined;
    throw new GiftsLoadError(
      code && NOT_MIGRATED_CODES.has(code) ? "not_migrated" : "unknown",
      error,
    );
  }
}

/** The caller's `gifts/write` permission (drives the read-only mode of the screen). */
export async function canWriteGifts(db: Db): Promise<boolean> {
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error || !wedding.data) return false;
  const allowed = await db.rpc("has_permission", {
    p_wedding_id: wedding.data.id,
    p_area: "gifts",
    p_action: "write",
  });
  return allowed.data === true;
}

/**
 * Names for the "Da chi" suggestions (D4): live guests and live groups, only for someone who can read
 * guests. Any failure, or no permission, is `[]`: suggestions never block the form.
 */
export async function loadGiverSuggestions(db: Db): Promise<string[]> {
  try {
    if (!(await canReadGuests(db))) return [];
    const [guests, groups] = await Promise.all([
      allPages((from, to) =>
        db
          .from("guests")
          .select("id, first_name, last_name")
          .is("deleted_at", null)
          .order("id")
          .range(from, to),
      ),
      allPages((from, to) =>
        db
          .from("guest_groups")
          .select("id, name")
          .is("deleted_at", null)
          .order("id")
          .range(from, to),
      ),
    ]);
    const names = [
      ...guests.map((g) => `${g.first_name} ${g.last_name ?? ""}`.trim()),
      ...groups.map((g) => g.name.trim()),
    ].filter((n) => n !== "");
    return [...new Set(names)].sort((a, b) => a.localeCompare(b, "it"));
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------------------------

async function weddingIdOrFail(db: Db): Promise<string | GiftsFailure> {
  const row = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (row.error) return failure(row.error);
  return row.data ? row.data.id : failure({ code: "42501" });
}

/** BR8: a `head` count of LIVE rows before an insert (a race can overshoot by one; documented). */
async function atLimit(
  db: Db,
  table: "gift_items" | "gifts_received",
): Promise<GiftsFailure | null> {
  const counted = await db
    .from(table)
    .select("id", { count: "exact", head: true })
    .is("deleted_at", null);
  if (counted.error) return failure(counted.error);
  const max = table === "gift_items" ? MAX_ITEMS : MAX_RECEIVED;
  if ((counted.count ?? 0) < max) return null;
  return failure(
    { message: "limit_reached" },
    { table: table === "gift_items" ? "items" : "received" },
  );
}

type VersionedTable = "gift_items" | "gifts_received";

/** One optimistic-concurrency write (AC11): a conflict never overwrites; `current: null` = gone. */
async function versioned<T extends VersionedTable>(
  db: Db,
  userId: string,
  table: T,
  id: string,
  version: number,
  patch: VersionedPatch<T>,
  fields: (row: Tables<T>) => Record<string, unknown>,
  context?: ErrorContext,
): Promise<GiftsVersionedResult> {
  try {
    const result = await versionedUpdate(db, table, id, version, patch);
    if (!result.conflict) return { ok: true, data: { version: result.row.version } };
    // Zero rows, row visible and still at the expected version: RLS denied the UPDATE, not a conflict.
    if (result.current && result.current.version === version) return failure({ code: "42501" });
    return conflictResult(
      db,
      userId,
      result.current ? fields(result.current) : null,
      result.changedBy,
      result.changedAt,
    ) as Promise<GiftsVersionedResult>;
  } catch (error) {
    if (error instanceof VersionedUpdateError) {
      return failure(
        { ...(error.code ? { code: error.code } : {}), message: error.message },
        context,
      );
    }
    return failure(null);
  }
}

/** Keys of the conflict dialog (`field-labels.ts`): readable values are built there. */
export function itemFields(row: Tables<"gift_items">): Record<string, unknown> {
  return {
    kind: row.kind,
    name: row.name,
    url: row.url,
    amountCents: cents(row.amount_cents),
    notes: row.notes,
    promise: promiseValue(row.promised, row.promised_by),
    version: row.version,
  };
}

export function receivedFields(row: Tables<"gifts_received">): Record<string, unknown> {
  return {
    itemId: row.item_id,
    giver: row.giver,
    what: row.what,
    amountCents: cents(row.amount_cents),
    receivedOn: row.received_on,
    thankedOn: row.thanked_on,
    notes: row.notes,
    version: row.version,
  };
}

export async function addItem(db: Db, input: ItemValues): Promise<GiftsResult<{ itemId: string }>> {
  const weddingId = await weddingIdOrFail(db);
  if (typeof weddingId !== "string") return weddingId;
  const limit = await atLimit(db, "gift_items");
  if (limit) return limit;
  const inserted = await db
    .from("gift_items")
    .insert({
      wedding_id: weddingId,
      kind: input.kind,
      name: input.name,
      url: input.url,
      amount_cents: input.amountCents,
      notes: input.notes,
    })
    .select("id")
    .single();
  return inserted.error
    ? failure(inserted.error)
    : { ok: true, data: { itemId: inserted.data.id } };
}

/**
 * Edit from the form. Switching to a Quota clears the promise in the SAME UPDATE (BR5: a fund cannot
 * be promised, the CHECK would refuse it); `kind_locked` comes from the guard when received gifts exist.
 */
export async function updateItem(
  db: Db,
  userId: string,
  input: { id: string; version: number } & ItemValues,
): Promise<GiftsVersionedResult> {
  const patch: VersionedPatch<"gift_items"> = {
    kind: input.kind,
    name: input.name,
    url: input.url,
    amount_cents: input.amountCents,
    notes: input.notes,
    ...(input.kind === "fund" ? { promised: false, promised_by: null } : {}),
  };
  return versioned(db, userId, "gift_items", input.id, input.version, patch, itemFields);
}

/** "Promesso" on/off. Turning it off also clears "promesso da" (the CHECK requires it). */
export async function setPromised(
  db: Db,
  userId: string,
  input: { id: string; version: number; promised: boolean; promisedBy: string | null },
): Promise<GiftsVersionedResult> {
  const patch = {
    promised: input.promised,
    promised_by: input.promised ? input.promisedBy : null,
  };
  return versioned(db, userId, "gift_items", input.id, input.version, patch, itemFields);
}

/** Soft delete (D11): the received gifts keep their link, they just become "off list" in the view. */
export function removeItem(db: Db, userId: string, input: { id: string; version: number }) {
  const patch = { deleted_at: new Date().toISOString() }; // value ignored: the soft-delete trigger stamps now()
  return versioned(db, userId, "gift_items", input.id, input.version, patch, itemFields);
}

export function restoreItem(db: Db, userId: string, input: { id: string; version: number }) {
  return versioned(
    db,
    userId,
    "gift_items",
    input.id,
    input.version,
    { deleted_at: null },
    itemFields,
  );
}

function receivedRow(v: ReceivedValues) {
  return {
    item_id: v.itemId,
    giver: v.giver,
    what: v.itemId === null ? v.what : null,
    amount_cents: v.amountCents,
    received_on: v.receivedOn,
    thanked_on: v.thankedOn,
    notes: v.notes,
  };
}

export async function addReceived(
  db: Db,
  input: ReceivedValues,
): Promise<GiftsResult<{ receivedId: string }>> {
  const weddingId = await weddingIdOrFail(db);
  if (typeof weddingId !== "string") return weddingId;
  const limit = await atLimit(db, "gifts_received");
  if (limit) return limit;
  const inserted = await db
    .from("gifts_received")
    .insert({ wedding_id: weddingId, ...receivedRow(input) })
    .select("id")
    .single();
  return inserted.error
    ? failure(inserted.error, { receivedOn: input.thankedOn ? input.receivedOn : null })
    : { ok: true, data: { receivedId: inserted.data.id } };
}

export async function updateReceived(
  db: Db,
  userId: string,
  input: { id: string; version: number } & ReceivedValues,
): Promise<GiftsVersionedResult> {
  return versioned(
    db,
    userId,
    "gifts_received",
    input.id,
    input.version,
    receivedRow(input),
    receivedFields,
    { receivedOn: input.thankedOn ? input.receivedOn : null },
  );
}

/** "Segna ringraziato" / "Cambia data" / "Togli ringraziato" (null). A date before the gift: field error (AC8). */
export async function setThanked(
  db: Db,
  userId: string,
  input: { id: string; version: number; thankedOn: string | null },
): Promise<GiftsVersionedResult> {
  const result = await versioned(
    db,
    userId,
    "gifts_received",
    input.id,
    input.version,
    { thanked_on: input.thankedOn },
    receivedFields,
  );
  if (result.ok || result.code !== "invalid" || input.thankedOn === null) return result;
  // The CHECK refused it: say which day the gift was received (the only CHECK this patch can hit).
  const row = await db
    .from("gifts_received")
    .select("received_on")
    .eq("id", input.id)
    .maybeSingle();
  if (row.error || !row.data) return result;
  return failure({ code: "23514" }, { receivedOn: row.data.received_on });
}

export function removeReceived(db: Db, userId: string, input: { id: string; version: number }) {
  const patch = { deleted_at: new Date().toISOString() }; // value ignored: the soft-delete trigger stamps now()
  return versioned(db, userId, "gifts_received", input.id, input.version, patch, receivedFields);
}

/** Annulla: goes through the same guards (a duplicate on a Regalo is `item_already_received`). */
export function restoreReceived(db: Db, userId: string, input: { id: string; version: number }) {
  return versioned(
    db,
    userId,
    "gifts_received",
    input.id,
    input.version,
    { deleted_at: null },
    receivedFields,
    { restore: true },
  );
}
