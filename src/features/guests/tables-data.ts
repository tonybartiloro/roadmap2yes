import { z } from "zod";
import {
  canDrop,
  drawnPosition,
  drawnRect,
  firstFree,
  footprint,
  parseCapacity,
  placeAll,
  spreadAll,
  ROOM,
  seatCount,
  TABLE_SHAPES,
  validateTableName,
  type Footprint,
  type Position,
  type Rect,
  type TableShape,
} from "@/domain/guests";
import type { ActionResult, VersionedResult } from "@/features/decisions/types";
import { allPages, PageReadError } from "@/lib/supabase/all-pages";
import type { Tables } from "@/lib/supabase/database.types";
import {
  failure,
  GENERIC_ERROR,
  mapDbError,
  notReady,
  RESTORED_UNPLACED,
  retryDeadlock,
  SPOT_TAKEN,
  tableFields,
  TABLE_GONE,
  zeroRows,
  UNDO_SPOT_TAKEN,
  versioned,
  type Db,
  type SchemaLevel,
} from "./data";

/**
 * Create, edit, move and place a TABLE (name 1-60, capacity 1-50 or none, shape, position in the
 * room). Deleting, restoring and deleting for good go through the generic entity functions of
 * `data.ts` (kind "table"), except the restore, which is `restoreTable` here. Same rules as the rest
 * of the module: the user's client (RLS decides), fixed texts only, never a DB message.
 *
 * OVERLAPS (BR4, P10): the database does not check them. Every position action re-reads the live
 * tables here, on the server, and refuses a spot taken by another drawn table (`spot_taken`) with
 * the same `drawnPosition` / `canDrop` as the map. Two partners at the same moment can still touch
 * (the warning of AC11 shows it). A position never raises `version` (BR9): no conflict dialog.
 */

export interface TableValues {
  name: string;
  capacity: number | null;
  /** Absent = leave as is (edit) or `round` (create). `rect_v` needs the M1 schema. */
  shape?: TableShape;
  /** Create only: put it in the first free spot (from the Sala). A full room leaves it unplaced. */
  place?: boolean;
}

const uuid = z.string().uuid();
const coord = (max: number) => z.number().int().min(0).max(max);
const position = z.object({ x: coord(ROOM.cols - 1), y: coord(ROOM.rows - 1) });

/** What the forms send: the capacity as typed or a number; the transform returns the stored values. */
const tableInput = z
  .object({
    name: z.string(),
    capacity: z.union([z.string(), z.number(), z.null()]).optional(),
    shape: z.enum(TABLE_SHAPES).optional(),
    place: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    const name = validateTableName(value.name);
    if (name) ctx.addIssue({ code: "custom", path: ["name"], message: name });
    const capacity = parseCapacity(value.capacity ?? null);
    if (!capacity.ok)
      ctx.addIssue({ code: "custom", path: ["capacity"], message: capacity.message });
  })
  .transform((value): TableValues => {
    const parsed = parseCapacity(value.capacity ?? null);
    return {
      name: value.name.trim(),
      capacity: parsed.ok ? parsed.capacity : null,
      ...(value.shape ? { shape: value.shape } : {}),
      ...(value.place ? { place: true } : {}),
    };
  });

export const tableSchemas = {
  add: tableInput,
  update: z.object({
    tableId: uuid,
    version: z.number().int().min(1),
    table: tableInput,
  }),
  move: z.object({ tableId: uuid }).and(position),
  /** `position: null` = back to "Da posizionare" (Annulla of a table that had none). */
  undoMove: z.object({ tableId: uuid, position: position.nullable() }),
  /** No ids = every table that has no position ("Posiziona tutti"). */
  place: z.object({ ids: z.array(uuid).max(500).optional() }),
  restore: z.object({ id: uuid, version: z.number().int().min(1) }),
};

/** Our own Italian message of a failed parse, else a generic line (never Zod's English text). */
export function tableInvalidMessage(error: z.ZodError): string {
  return error.issues.find((i) => i.code === "custom")?.message ?? GENERIC_ERROR;
}

// ---------------------------------------------------------------------------------------------
// The room as the server sees it now
// ---------------------------------------------------------------------------------------------

interface RoomTable {
  id: string;
  name: string;
  shape: TableShape;
  spouses: boolean;
  deleted: boolean;
  fp: Footprint;
  /** The drawn box, `null` = "Da posizionare". */
  rect: Rect | null;
}

type RoomRead = { level: Exclude<SchemaLevel, "r03">; tables: RoomTable[] };

const asShape = (value: string): TableShape =>
  (TABLE_SHAPES as readonly string[]).includes(value) ? (value as TableShape) : "round";

/**
 * Every table with the box it is drawn in, from a fresh read: the shape and position of the table,
 * and the people seated (a table without capacity grows with them). `not_ready` on a database
 * before M1: there is no room there yet.
 */
async function readRoom(db: Db): Promise<ActionResult<RoomRead>> {
  try {
    const people = await allPages((from, to) =>
      db
        .from("guests")
        .select("id, table_id, seat")
        .is("deleted_at", null)
        .not("table_id", "is", null)
        .order("id")
        .range(from, to),
    );
    type Row = Pick<
      Tables<"guest_tables">,
      "id" | "name" | "capacity" | "shape" | "pos_x" | "pos_y" | "deleted_at"
    > & {
      spouses?: boolean;
    };
    let level: RoomRead["level"] = "m2";
    let rows: Row[];
    try {
      rows = await allPages((from, to) =>
        db
          .from("guest_tables")
          .select("id, name, capacity, shape, pos_x, pos_y, deleted_at, spouses")
          .order("id")
          .range(from, to),
      );
    } catch (error) {
      if (!(error instanceof PageReadError) || error.code !== "42703") throw error;
      level = "m1";
      rows = await allPages((from, to) =>
        db
          .from("guest_tables")
          .select("id, name, capacity, shape, pos_x, pos_y, deleted_at")
          .order("id")
          .range(from, to),
      );
    }
    const byTable = new Map<string, { id: string; seat: number | null }[]>();
    for (const p of people) {
      if (!p.table_id) continue;
      byTable.set(p.table_id, [...(byTable.get(p.table_id) ?? []), { id: p.id, seat: p.seat }]);
    }
    const tables = rows.map((t): RoomTable => {
      const shape = asShape(t.shape);
      const spouses = t.spouses === true;
      const fp = footprint(
        shape,
        seatCount({ capacity: t.capacity, spouses }, byTable.get(t.id) ?? []),
      );
      const at = t.pos_x !== null && t.pos_y !== null ? { x: t.pos_x, y: t.pos_y } : null;
      return {
        id: t.id,
        name: t.name,
        shape,
        spouses,
        deleted: t.deleted_at !== null,
        fp,
        rect: drawnRect(at, fp),
      };
    });
    return { ok: true, data: { level, tables } };
  } catch (error) {
    // `seat` is missing: the database is before M1, there is no room yet (P7).
    const code = error instanceof PageReadError ? error.code : undefined;
    return code === "42703"
      ? notReady(failure({ code: "PGRST204" }))
      : failure(code ? { code } : null);
  }
}

/** The boxes of the other live tables that have a position. */
const othersOf = (tables: readonly RoomTable[], id: string | null): Rect[] =>
  tables.flatMap((t) => (!t.deleted && t.id !== id && t.rect ? [t.rect] : []));

const gone = (): ActionResult<never> => ({ ok: false, code: "not_found", message: TABLE_GONE });
const spotTaken = (undo: boolean): ActionResult<never> => ({
  ok: false,
  code: "spot_taken",
  message: undo ? UNDO_SPOT_TAKEN : SPOT_TAKEN,
});

// ---------------------------------------------------------------------------------------------
// Create and edit
// ---------------------------------------------------------------------------------------------

export async function addTable(
  db: Db,
  input: TableValues,
): Promise<ActionResult<{ tableId: string; placed: boolean }>> {
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error || !wedding.data) {
    return { ok: false, ...mapDbError(wedding.error ?? { code: "42501" }) };
  }
  let spot: Position | null = null;
  // The room is read only when the new table needs the M1 schema: a spot, or the vertical shape.
  if (input.place || input.shape === "rect_v") {
    const room = await readRoom(db);
    if (!room.ok) return room;
    if (input.place) {
      const fp = footprint(input.shape ?? "round", seatCount({ capacity: input.capacity }, []));
      spot = firstFree(fp, othersOf(room.data.tables, null));
    }
  }
  const inserted = await db
    .from("guest_tables")
    .insert({
      wedding_id: wedding.data.id,
      name: input.name,
      capacity: input.capacity,
      ...(input.shape ? { shape: input.shape } : {}),
      ...(spot ? { pos_x: spot.x, pos_y: spot.y } : {}),
    })
    .select("id")
    .single();
  return inserted.error
    ? { ok: false, ...mapDbError(inserted.error) }
    : { ok: true, data: { tableId: inserted.data.id, placed: spot !== null } };
}

/** Edit from the form: versioned update, conflict data for the dialog (AC6, BR9). */
export async function updateTable(
  db: Db,
  userId: string,
  input: { tableId: string; version: number; table: TableValues },
): Promise<VersionedResult> {
  // `rect_v` needs M1: on r03 it is refused here, not by a check violation (REV-25)
  if (input.table.shape === "rect_v") {
    const room = await readRoom(db);
    if (!room.ok) return room;
  }
  // The conflict / forbidden / error mapping is the module's single `versioned` (data.ts).
  return versioned(
    db,
    userId,
    "guest_tables",
    input.tableId,
    input.version,
    {
      name: input.table.name,
      capacity: input.table.capacity,
      ...(input.table.shape ? { shape: input.table.shape } : {}),
    },
    tableFields,
  );
}

// ---------------------------------------------------------------------------------------------
// Position
// ---------------------------------------------------------------------------------------------

/**
 * Moves one table to `position` (the one drawn: it is stopped at the room edge here as on the
 * map). A spot on another table is `spot_taken`. `undo` is the Annulla of an earlier move: same
 * check, other text (P10), and `position: null` puts the table back in "Da posizionare". Returns
 * where the table was drawn before, for the next Annulla.
 */
export async function moveTable(
  db: Db,
  input: { tableId: string; position: Position | null; undo?: boolean },
): Promise<ActionResult<{ previous: Position | null; position: Position | null }>> {
  const room = await readRoom(db);
  if (!room.ok) return room;
  const table = room.data.tables.find((t) => t.id === input.tableId);
  if (!table || table.deleted) return gone();
  let target: Position | null = null;
  if (input.position) {
    target = drawnPosition(input.position, table.fp);
    if (!canDrop(table.fp, target, othersOf(room.data.tables, table.id))) {
      return spotTaken(input.undo === true);
    }
  }
  const written = await retryDeadlock(() =>
    db
      .from("guest_tables")
      .update({ pos_x: target?.x ?? null, pos_y: target?.y ?? null })
      .eq("id", table.id)
      .is("deleted_at", null)
      .select("id"),
  );
  if (written.error) return failure(written.error);
  if ((written.data?.length ?? 0) !== 1) return zeroRows(db, "guest_tables", table.id);
  return {
    ok: true,
    data: {
      previous: table.rect ? { x: table.rect.x, y: table.rect.y } : null,
      position: target,
    },
  };
}

/**
 * "Posiziona" (`ids`) and "Posiziona tutti" (spread over the room): the tables with no position take a free spot,
 * the wedding-party table first, then by name. Each is written only while it still has no position
 * (another partner may have placed it meanwhile). Tables that do not fit stay in "Da posizionare".
 */
export async function placeTables(
  db: Db,
  input: { ids?: readonly string[] },
): Promise<ActionResult<{ placed: { id: string; position: Position }[]; unplaced: string[] }>> {
  const room = await readRoom(db);
  if (!room.ok) return room;
  const wanted = input.ids ? new Set(input.ids) : null;
  const live = room.data.tables
    .filter((t) => !t.deleted)
    .sort(
      (a, b) =>
        Number(b.spouses) - Number(a.spouses) ||
        a.name.localeCompare(b.name, "it", { sensitivity: "base" }) ||
        a.id.localeCompare(b.id),
    );
  // one table asked for by name keeps the first free spot; all of them together are spread
  const plan = wanted
    ? placeAll(
        live.filter((t) => t.rect === null && wanted.has(t.id)),
        othersOf(room.data.tables, null),
      )
    : spreadAll(live);
  const placed: { id: string; position: Position }[] = [];
  for (const item of plan.placed) {
    const written = await retryDeadlock(() =>
      db
        .from("guest_tables")
        .update({ pos_x: item.position.x, pos_y: item.position.y })
        .eq("id", item.id)
        .is("deleted_at", null)
        .is("pos_x", null)
        .select("id"),
    );
    if (written.error) {
      // One statement per table (PostgREST has no multi-row update with different values), so a
      // failure half way is reported as it is, not hidden (REV-26): those placed stay placed.
      const failed = failure(written.error);
      if (placed.length === 0 || failed.ok) return failed;
      const n = placed.length;
      return {
        ok: false,
        code: "partial",
        message: `${n} ${n === 1 ? "tavolo posizionato" : "tavoli posizionati"}, gli altri no. Ricarica la pagina e riprova.`,
      };
    }
    if ((written.data?.length ?? 0) === 1) placed.push(item);
  }
  return { ok: true, data: { placed, unplaced: plan.unplaced } };
}

export type TableRestoreResult =
  | { ok: true; data: { version: number; unplaced: boolean; notice: string | null } }
  | Exclude<VersionedResult, { ok: true }>;

/**
 * Restore of a deleted table (AC10, BR11): it comes back where it was if that spot is free now;
 * otherwise its position is cleared in the same write and it lands in "Da posizionare" with a
 * notice. The people keep their seats (the rows were never touched).
 */
export async function restoreTable(
  db: Db,
  userId: string,
  input: { id: string; version: number },
): Promise<TableRestoreResult> {
  const room = await readRoom(db);
  // Before M1 there is no position to check; any other failed read is the failure of the restore.
  if (!room.ok && room.code !== "not_ready") return room;
  const tables = room.ok ? room.data.tables : [];
  const table = tables.find((t) => t.id === input.id);
  const taken =
    !!table?.rect &&
    !canDrop(table.fp, { x: table.rect.x, y: table.rect.y }, othersOf(tables, table.id));
  const result = await versioned(
    db,
    userId,
    "guest_tables",
    input.id,
    input.version,
    taken ? { deleted_at: null, pos_x: null, pos_y: null } : { deleted_at: null },
    tableFields,
  );
  if (!result.ok) return result;
  return {
    ok: true,
    data: {
      version: result.data.version,
      unplaced: taken,
      notice: taken ? RESTORED_UNPLACED : null,
    },
  };
}
