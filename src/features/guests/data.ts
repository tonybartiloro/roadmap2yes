import type { SupabaseClient } from "@supabase/supabase-js";
import {
  GUEST_CATEGORIES,
  GUEST_SIDES,
  TABLE_SHAPES,
  type Guest,
  type GuestCategory,
  type GuestGroup,
  type GuestSide,
  type GuestTable,
  type SpouseSlot,
  type TableShape,
} from "@/domain/guests";
import { nameBook, type PartnerRow } from "@/features/budget/model";
import type { ActionResult, VersionedResult } from "@/features/decisions/types";
import { allPages, chunk, PageReadError, type PageResult } from "@/lib/supabase/all-pages";
import type { Database, Tables } from "@/lib/supabase/database.types";
import { classifyDbError } from "@/lib/supabase/errors";
import {
  versionedUpdate,
  VersionedUpdateError,
  type VersionedPatch,
  type VersionedTable,
} from "@/lib/supabase/versioned-update";

/**
 * Reads and writes of the guests module (ADR-0002). Everything runs with the USER'S client (RLS is
 * the only authorization layer); nothing here imports Next.js, so the integration tests drive it
 * directly.
 *
 * PERSONAL DATA RULE: nothing in this file logs, and no error result or thrown message ever carries
 * a database message or a field value. Failures map to FIXED Italian texts by code only.
 */
export type Db = SupabaseClient<Database>;

export type GuestView = Guest & { version: number };
/**
 * How a group answers (FEAT-2026-004 BR1): one link for the group, or one per person; `custom` =
 * "Scegli tu", the couple divides the group into invitations (FEAT-2026-026, ADR-0011).
 */
export type RsvpMode = "together" | "separate" | "custom";
/**
 * `rsvpMode` is always set by `loadGuests`; it is optional only so the fixtures written before
 * R-04 keep compiling (read it with `?? "together"`, the column default).
 */
export type GroupView = GuestGroup & { version: number; rsvpMode?: RsvpMode };
export type TableView = GuestTable & { version: number };

/**
 * What the database has (FEAT-2026-010, P7): `r03` = guests and tables as of R-03; `m1` = seats,
 * shapes and positions; `m2` = spouses, witnesses and the wedding-party table's switch; `m3` = m2
 * + `party_only` (FEAT-2026-012). The code ships before the migrations run, so it reads at the
 * highest level it finds and sends a new column only when the level has it. `m3` is independent of
 * the location columns of the same feature (their own probe).
 */
export type SchemaLevel = "r03" | "m1" | "m2" | "m3";

/** Spouses, witnesses and the table switch exist (m2 and above). */
export const hasSpouseColumns = (level: SchemaLevel | null | undefined): boolean =>
  level === "m2" || level === "m3";
/** `party_only` exists. Below it the field, the filter and the action are hidden (AC10). */
export const hasPartyColumn = (level: SchemaLevel | null | undefined): boolean => level === "m3";

/** Everything the module shows, deleted rows included ("Eliminati di recente"). */
export interface GuestsSnapshot {
  guests: GuestView[];
  groups: GroupView[];
  tables: TableView[];
  /** Always set by `loadGuests`; optional only so older fixtures compile (absent reads as `m2`). */
  schemaLevel?: SchemaLevel;
}

/** What a form sends for a person, already validated and normalized (empty text = null). */
export interface GuestValues {
  firstName: string;
  lastName: string | null;
  category: GuestCategory;
  side: GuestSide | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  /**
   * "Viene a: Solo al party" of a NEW person (add, family row). Needs level `m3`; only `true` is
   * ever sent. An edit uses the `partyOnly` of `updateGuest` instead.
   */
  partyOnly?: boolean;
}

export type EntityKind = "guest" | "group" | "table";
/** What a caller asks `guests_bulk` for; `party_on` / `party_off` need level `m3`. */
export type BulkOp =
  | "assign_group"
  | "assign_table"
  | "delete"
  | "restore"
  | "party_on"
  | "party_off";
/** What an entry of `previous` says (`guests_bulk` answers `party` for both party ops). */
export type PreviousOp = "assign_group" | "assign_table" | "delete" | "restore" | "party";

/** One entry of `previous`, exactly as `guests_bulk` returns it and `guests_bulk_undo` takes it. */
export interface BulkPrevious {
  id: string;
  op: PreviousOp;
  group_id: string | null;
  table_id: string | null;
  deleted: boolean;
  /** Seat held before (M1); absent on a database without seats. Handed back unchanged. */
  seat?: number | null;
  /** The value before (`party` entries need it; the database also returns it for the others). */
  party_only?: boolean;
}

// ---------------------------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------------------------

/**
 * A failed read, rendered by `ErrorState` ("Riprova"). `not_migrated` = the tables are not there
 * yet (the code is deployed before the migration runs): a state, not a crash.
 */
export class GuestsLoadError extends Error {
  readonly code: "not_migrated" | "unknown";
  readonly infra: "paused" | "unreachable" | null;
  constructor(code: "not_migrated" | "unknown", cause: unknown) {
    super(code === "not_migrated" ? "Guests: schema not migrated" : "Guests: read failed");
    this.name = "GuestsLoadError";
    this.code = code;
    this.infra = classifyDbError(cause);
  }
}

const NOT_MIGRATED_CODES: ReadonlySet<string> = new Set(["42P01", "PGRST205", "PGRST202"]);

export const GENERIC_ERROR = "Non sono riuscito a salvare. Riprova tra un attimo.";
export const BULK_ERROR = "Non sono riuscito a cambiarli tutti. Riprova.";

const MESSAGES: Readonly<Record<string, string>> = {
  forbidden: "Non hai il permesso di farlo.",
  invalid: "Qualche dato non è valido: controlla e riprova.",
  invalid_row: "Una delle persone ha dati non validi: controlla nome, telefono ed email.",
  group_deleted: "Questo gruppo è stato eliminato: scegline un altro.",
  table_deleted: "Questo tavolo è stato eliminato: scegline un altro.",
  invalid_target: "Questo gruppo o tavolo non c'è più: scegline un altro.",
  not_found: "Questo elemento non c'è più. Ho ricaricato la pagina.",
  too_many_rows: "Un gruppo può avere al massimo 100 persone.",
  invalid_previous: "Non posso annullare questa azione: ricarica la pagina.",
  not_deleted: "Puoi eliminare per sempre solo ciò che è già tra gli eliminati.",
  not_migrated: "Gli invitati non sono ancora pronti: riprova tra un minuto.",
  // Seats, spouses, witnesses (FEAT-2026-010); the texts come from design.md
  seat_taken: "Questo posto è appena stato occupato.",
  seat_out_of_range: "Quel posto non c'è più: la capienza è cambiata.",
  seat_spouse: "Gli sposi siedono sempre al loro tavolo.",
  spouse_locked: "Gli sposi non si possono eliminare, spostare o cambiare di tavolo.",
  spouses_table_locked: "Il tavolo degli sposi non si può eliminare.",
  spouse_presence_locked: "La presenza degli sposi è sempre Sì.",
  not_spouses_table: "I testimoni si fanno sedere solo al tavolo degli sposi.",
  spot_taken: "Qui c'è già un altro tavolo.",
  table_gone: "Questo tavolo non c'è più.",
  not_ready: "Questa funzione non è ancora pronta. Riprova tra qualche minuto.",
  // "Proponi i posti" (FEAT-2026-038): the sheet makes a new proposal and shows its own notice
  seats_changed: "Nel frattempo qualcosa è cambiato: non ho salvato niente.",
  invalid_items: "Qualche dato non è valido: controlla e riprova.",
  busy: "Il servizio è occupato: riprova tra un attimo.",
  // Solo al party (FEAT-2026-012); the texts come from design.md
  party_only_table: "Chi viene solo al party non ha posto a tavola.",
  party_only_spouse: "Gli sposi vengono sempre a tutto.",
};

/** Annulla of "Cambia posto" on someone marked "solo al party" in the meantime (PO-1). */
export const RESTORE_PARTY_ONLY = "Ora viene solo al party: non torna a tavola.";

/** "Il posto 3 è appena stato occupato." (AC26); the generic line when the number is unknown. */
export const seatTakenMessage = (seat?: number): string =>
  seat ? `Il posto ${seat} è appena stato occupato.` : MESSAGES["seat_taken"]!;
/** Undo of a table move onto a spot that is taken now (P10). */
export const UNDO_SPOT_TAKEN = "Non posso rimetterlo lì: c'è già un altro tavolo.";
export const SPOT_TAKEN = MESSAGES["spot_taken"]!;
export const TABLE_GONE = MESSAGES["table_gone"]!;
export const RESTORED_UNPLACED = "Il tavolo è tornato in Da posizionare: il suo posto è occupato.";

/** Codes after which the screen is stale and must reload. */
export const STALE_CODES: ReadonlySet<string> = new Set([
  "not_found",
  "invalid_target",
  "partial",
  // the board was drawn from older data (AC26): the answer says so and the view reloads
  "seat_taken",
  "seat_out_of_range",
  "spot_taken",
  "table_deleted",
  // someone was marked "solo al party" after the screen was drawn
  "party_only_table",
]);

const INVALID_SQLSTATES: ReadonlySet<string> = new Set(["23514", "22P02", "23502", "22001"]);

function infraMessage(error: unknown): string | null {
  const kind = classifyDbError(error);
  if (kind === "paused") return "L'app è in pausa: riprova più tardi.";
  if (kind === "unreachable") {
    return "Non riesco a raggiungere il servizio. Controlla la connessione e riprova.";
  }
  return null;
}

/**
 * `{ code, message }` of a Supabase error. Only the SQLSTATE and an EXACT business code (the RPCs
 * raise their code as the message) are read; any other message text is dropped, never returned.
 */
export function mapDbError(
  error: { code?: string; message?: string } | null | undefined,
  generic: string = GENERIC_ERROR,
): { code: string; message: string } {
  const infra = infraMessage(error);
  if (infra) return { code: "unreachable", message: infra };
  if (!error) return { code: "unknown", message: generic };
  const sqlstate = error.code ?? "";
  if (sqlstate === "42501") return { code: "forbidden", message: MESSAGES["forbidden"]! };
  if (NOT_MIGRATED_CODES.has(sqlstate)) {
    return { code: "not_migrated", message: MESSAGES["not_migrated"]! };
  }
  if (INVALID_SQLSTATES.has(sqlstate)) return { code: "invalid", message: MESSAGES["invalid"]! };
  if (sqlstate === "23503") {
    return { code: "invalid_target", message: MESSAGES["invalid_target"]! };
  }
  // A plain UPDATE onto a taken seat trips the unique index (M1, P3): same as the RPC's `seat_taken`.
  // Only the seat index (REV-24): any other unique violation keeps the generic text. The database
  // message is read to find the index name and never returned.
  if (sqlstate === "23505" && (error.message ?? "").includes("guests_table_seat_key")) {
    return { code: "seat_taken", message: MESSAGES["seat_taken"]! };
  }
  if (sqlstate === "40P01") return { code: "busy", message: MESSAGES["busy"]! };
  // The column or the function is not there yet: the code is ahead of the migration (P7).
  if (sqlstate === "PGRST204") return { code: "not_ready", message: MESSAGES["not_ready"]! };
  const code = (error.message ?? "").trim();
  const text = Object.hasOwn(MESSAGES, code) ? MESSAGES[code] : undefined;
  if (text) return { code, message: text };
  return { code: "unknown", message: generic };
}

export function failure(
  error: { code?: string; message?: string } | null,
  generic?: string,
): ActionResult<never> {
  return { ok: false, ...mapDbError(error, generic) };
}

/**
 * The function or column of a new feature is not there (the code is ahead of the migration):
 * one stable code and the design's text, instead of "not migrated" or a generic line.
 */
export function notReady(result: ActionResult<never>): ActionResult<never> {
  return !result.ok && result.code === "not_migrated"
    ? { ok: false, code: "not_ready", message: MESSAGES["not_ready"]! }
    : result;
}

/**
 * A write that touched 0 rows (REV-21): if the row is still visible and live the database refused
 * the write (a read-only member): `forbidden`; if it is not visible or deleted it is gone.
 */
export async function zeroRows(
  db: Db,
  table: "guest_tables" | "guests",
  id: string,
): Promise<ActionResult<never>> {
  const row = await db.from(table).select("id, deleted_at").eq("id", id).maybeSingle();
  if (row.error) return failure(row.error);
  return row.data && row.data.deleted_at === null
    ? failure({ code: "42501" })
    : { ok: false, code: "not_found", message: TABLE_GONE };
}

export const DEADLOCK = "40P01";

/**
 * Runs a write once more when the database picked it as a deadlock victim (`40P01`, P3: a few rare
 * cross-order cases between a person and a table lock). The statement was rolled back, so a second
 * run is safe; a second `40P01` is the caller's failure (code `busy`).
 */
export async function retryDeadlock<R extends { error?: { code?: string } | null }>(
  run: () => PromiseLike<R>,
): Promise<R> {
  const first = await run();
  return first.error?.code === DEADLOCK ? run() : first;
}

function versionedFailure(error: unknown): VersionedResult {
  if (error instanceof VersionedUpdateError) {
    return failure({ ...(error.code ? { code: error.code } : {}), message: error.message });
  }
  return { ok: false, code: "unknown", message: GENERIC_ERROR };
}

// ---------------------------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------------------------

const GUEST_COLUMNS_R03 =
  "id, first_name, last_name, category, side, phone, email, notes, group_id, table_id, deleted_at, version";
/** Columns read at each schema level; the highest level the database has is the one used. */
const GUEST_COLUMNS: Readonly<Record<SchemaLevel, string>> = {
  r03: GUEST_COLUMNS_R03,
  m1: `${GUEST_COLUMNS_R03}, seat`,
  m2: `${GUEST_COLUMNS_R03}, seat, witness, spouse`,
  m3: `${GUEST_COLUMNS_R03}, seat, witness, spouse, party_only`,
};
const GROUP_COLUMNS = "id, name, deleted_at, version, rsvp_mode";
const GROUP_COLUMNS_LEGACY = "id, name, deleted_at, version";
const TABLE_COLUMNS_R03 = "id, name, capacity, deleted_at, version";
const TABLE_COLUMNS: Readonly<Record<SchemaLevel, string>> = {
  r03: TABLE_COLUMNS_R03,
  m1: `${TABLE_COLUMNS_R03}, shape, pos_x, pos_y`,
  m2: `${TABLE_COLUMNS_R03}, shape, pos_x, pos_y, spouses, seat_witnesses`,
  m3: `${TABLE_COLUMNS_R03}, shape, pos_x, pos_y, spouses, seat_witnesses`,
};
const LEVELS: readonly SchemaLevel[] = ["m3", "m2", "m1", "r03"];

type GuestRow = Omit<Tables<"guests">, "seat" | "witness" | "spouse" | "party_only"> & {
  seat?: number | null;
  witness?: boolean;
  spouse?: string | null;
  party_only?: boolean;
};
type TableRow = Omit<
  Tables<"guest_tables">,
  "shape" | "pos_x" | "pos_y" | "spouses" | "seat_witnesses"
> & {
  shape?: string;
  pos_x?: number | null;
  pos_y?: number | null;
  spouses?: boolean;
  seat_witnesses?: boolean;
};
type GroupRow = Pick<Tables<"guest_groups">, "id" | "name" | "deleted_at" | "version"> & {
  rsvp_mode?: string;
};

type LooseDb = {
  from: (table: string) => {
    select: (columns: string) => {
      order: (column: string) => { range: (from: number, to: number) => unknown };
      limit: (n: number) => PromiseLike<{ error: { code?: string } | null }>;
    };
  };
};

/** One ordered, paged read of `columns`; the column list is data here, so the row type is declared. */
function pagedRead<T>(db: Db, table: string, columns: string): Promise<T[]> {
  const loose = db as unknown as LooseDb;
  return allPages<T>(
    (from, to) => loose.from(table).select(columns).order("id").range(from, to) as PageResult<T>,
  );
}

function oneOf<T extends string>(values: readonly T[], value: string | null, fallback: T): T {
  return (values as readonly string[]).includes(value ?? "") ? (value as T) : fallback;
}

/**
 * Every guest, group and table of the wedding, deleted ones included, read in pages of 500 ordered
 * by id (no cap, no silent truncation: AC12). A missing table throws `GuestsLoadError("not_migrated")`.
 */
export async function loadGuests(db: Db): Promise<GuestsSnapshot> {
  try {
    // The three schema levels, highest first (P7): a `42703` (unknown column) means the database
    // is behind this code, so the next level is tried. Any other error, a `probeError` included,
    // is a failed load, never a fallback.
    for (const level of LEVELS) {
      try {
        return await readLevel(db, level);
      } catch (error) {
        const behind = error instanceof PageReadError && error.code === "42703";
        if (!behind || level === "r03") throw error;
      }
    }
    throw new PageReadError(undefined);
  } catch (error) {
    const code = error instanceof PageReadError ? error.code : undefined;
    throw new GuestsLoadError(
      code && NOT_MIGRATED_CODES.has(code) ? "not_migrated" : "unknown",
      error,
    );
  }
}

async function readLevel(db: Db, level: SchemaLevel): Promise<GuestsSnapshot> {
  const [guests, groups, tables] = await Promise.all([
    pagedRead<GuestRow>(db, "guests", GUEST_COLUMNS[level]),
    // Code deployed before the R-04 migration: no `rsvp_mode` column yet (42703). Read the old
    // columns instead, so the list keeps opening (every group is then "together").
    pagedRead<GroupRow>(db, "guest_groups", GROUP_COLUMNS).catch((error: unknown) => {
      if (!(error instanceof PageReadError) || error.code !== "42703") throw error;
      return pagedRead<GroupRow>(db, "guest_groups", GROUP_COLUMNS_LEGACY);
    }),
    pagedRead<TableRow>(db, "guest_tables", TABLE_COLUMNS[level]),
  ]);
  // Pages are read at different instants: an insert or a hard delete between two pages can
  // repeat a row. Keep the first of each id (a skipped row heals on the next refresh) (REV-19).
  const unique = <T extends { id: string }>(rows: T[]): T[] => {
    const seen = new Set<string>();
    return rows.filter((row) => !seen.has(row.id) && !!seen.add(row.id));
  };
  const hasSeats = level !== "r03";
  const hasSpouses = hasSpouseColumns(level);
  const hasParty = hasPartyColumn(level);
  return {
    schemaLevel: level,
    guests: unique(guests).map((g) => ({
      id: g.id,
      firstName: g.first_name,
      lastName: g.last_name,
      category: oneOf(GUEST_CATEGORIES, g.category, "adult"),
      side: g.side === null ? null : oneOf(GUEST_SIDES, g.side, "A"),
      phone: g.phone,
      email: g.email,
      notes: g.notes,
      groupId: g.group_id,
      tableId: g.table_id,
      deletedAt: g.deleted_at,
      version: g.version,
      ...(hasSeats ? { seat: g.seat ?? null } : {}),
      ...(hasSpouses
        ? {
            witness: g.witness === true,
            spouse: g.spouse === "A" || g.spouse === "B" ? (g.spouse as SpouseSlot) : null,
          }
        : {}),
      // Below m3 the key is absent (reads as "a tutto"): the UI hides the field, filter and action
      ...(hasParty ? { partyOnly: g.party_only === true } : {}),
    })),
    groups: unique(groups).map((g) => ({
      id: g.id,
      name: g.name,
      deletedAt: g.deleted_at,
      version: g.version,
      rsvpMode:
        g.rsvp_mode === "separate" || g.rsvp_mode === "custom"
          ? (g.rsvp_mode as "separate" | "custom")
          : ("together" as const),
    })),
    tables: unique(tables).map((t) => ({
      id: t.id,
      name: t.name,
      capacity: t.capacity,
      deletedAt: t.deleted_at,
      version: t.version,
      ...(hasSeats
        ? {
            shape: oneOf<TableShape>(TABLE_SHAPES, t.shape ?? null, "round"),
            posX: t.pos_x ?? null,
            posY: t.pos_y ?? null,
          }
        : {}),
      ...(hasSpouses
        ? { spouses: t.spouses === true, seatWitnesses: t.seat_witnesses === true }
        : {}),
    })),
  };
}

/**
 * Which level a server action runs against, for the few writes that must not send a column the
 * database lacks. `null` = the probe itself failed (not a "behind" answer): the caller fails.
 */
export async function detectSchemaLevel(db: Db): Promise<SchemaLevel | null> {
  const loose = db as unknown as LooseDb;
  for (const [level, columns] of [
    ["m3", "seat, witness, spouse, party_only"],
    ["m2", "seat, witness, spouse"],
    ["m1", "seat"],
  ] as const) {
    const probe = await loose.from("guests").select(columns).limit(1);
    if (!probe.error) return level;
    if (probe.error.code !== "42703") return null;
  }
  return "r03";
}

/** The caller's `guests/read` permission (drives the "Questo spazio è su invito" panel). */
export async function canReadGuests(db: Db): Promise<boolean> {
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error || !wedding.data) return false;
  const allowed = await db.rpc("has_permission", {
    p_wedding_id: wedding.data.id,
    p_area: "guests",
    p_action: "read",
  });
  return allowed.data === true;
}

async function loadPartners(db: Db): Promise<PartnerRow[]> {
  const rows = await db.from("wedding_partners").select("user_id, first_name, last_name, label");
  return (rows.data ?? []) as PartnerRow[];
}

// ---------------------------------------------------------------------------------------------
// Writes: people and groups
// ---------------------------------------------------------------------------------------------

async function weddingIdOrFail(db: Db): Promise<string | ActionResult<never>> {
  const row = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (row.error) return failure(row.error);
  if (!row.data) return failure({ code: "42501" });
  return row.data.id;
}

function guestRow(values: GuestValues) {
  return {
    first_name: values.firstName,
    last_name: values.lastName,
    category: values.category,
    side: values.side,
    phone: values.phone,
    email: values.email,
    notes: values.notes,
  };
}

/**
 * A write that sends `party_only` needs level `m3` (P7). `null` = the probe itself failed (an
 * outage): the generic text, not "not ready" (REV-25).
 */
function partyGate(level: SchemaLevel | null | undefined): ActionResult<never> | null {
  if (level === null) return failure(null);
  return hasPartyColumn(level) ? null : failure({ code: "PGRST204" });
}

/**
 * A person, optionally already in a group and/or at a table. "Solo al party" (`guest.partyOnly`,
 * needs `schemaLevel` "m3") never has a table: the table asked for is dropped.
 */
export async function addGuest(
  db: Db,
  input: {
    guest: GuestValues;
    groupId?: string | null;
    tableId?: string | null;
    schemaLevel?: SchemaLevel | null;
  },
): Promise<ActionResult<{ guestId: string }>> {
  const party = input.guest.partyOnly === true;
  const refused = party ? partyGate(input.schemaLevel) : null;
  if (refused) return refused;
  const weddingId = await weddingIdOrFail(db);
  if (typeof weddingId !== "string") return weddingId;
  const inserted = await db
    .from("guests")
    .insert({
      wedding_id: weddingId,
      ...guestRow(input.guest),
      group_id: input.groupId ?? null,
      table_id: party ? null : (input.tableId ?? null),
      ...(party ? { party_only: true } : {}),
    })
    .select("id")
    .single();
  return inserted.error
    ? failure(inserted.error)
    : { ok: true, data: { guestId: inserted.data.id } };
}

export async function addGroup(
  db: Db,
  input: { name: string },
): Promise<ActionResult<{ groupId: string }>> {
  const weddingId = await weddingIdOrFail(db);
  if (typeof weddingId !== "string") return weddingId;
  const inserted = await db
    .from("guest_groups")
    .insert({ wedding_id: weddingId, name: input.name })
    .select("id")
    .single();
  return inserted.error
    ? failure(inserted.error)
    : { ok: true, data: { groupId: inserted.data.id } };
}

/** "Nuovo gruppo" (add menu) / "Aggiungi un gruppo intero": the group and its people in ONE transaction (AC5). */
export async function createFamily(
  db: Db,
  input: {
    name: string;
    side: GuestSide | null;
    guests: readonly GuestValues[];
    /** Needed (and checked) only when a row is "solo al party". */
    schemaLevel?: SchemaLevel | null;
  },
): Promise<ActionResult<{ groupId: string; guestIds: string[] }>> {
  // The key travels only for a party row: an old database would ignore it and store "a tutto"
  // silently, so on a level below m3 such a row is refused instead (AC10).
  const refused = input.guests.some((g) => g.partyOnly === true)
    ? partyGate(input.schemaLevel)
    : null;
  if (refused) return refused;
  const rows = input.guests.map((g) => ({
    first_name: g.firstName,
    last_name: g.lastName,
    category: g.category,
    phone: g.phone,
    email: g.email,
    notes: g.notes,
    ...(g.partyOnly === true ? { party_only: true } : {}),
  }));
  const result = await db.rpc("create_guest_family", {
    p_name: input.name,
    p_side: input.side as string,
    p_rows: rows,
  });
  if (result.error) return failure(result.error);
  const body = result.data as { group_id?: unknown; guest_ids?: unknown } | null;
  if (!body || typeof body.group_id !== "string" || !Array.isArray(body.guest_ids)) {
    return failure(null);
  }
  return { ok: true, data: { groupId: body.group_id, guestIds: body.guest_ids as string[] } };
}

function guestFields(row: Tables<"guests">): Record<string, unknown> {
  return {
    firstName: row.first_name,
    lastName: row.last_name,
    category: row.category,
    side: row.side,
    phone: row.phone,
    email: row.email,
    notes: row.notes,
    groupId: row.group_id,
    tableId: row.table_id,
    // Absent on a database before M2. The seat is NOT here: it never conflicts (BR9, AC26).
    ...(row.witness === undefined ? {} : { witness: row.witness }),
    // Absent before m3. Shown in the conflict dialog like the other fields.
    ...(row.party_only === undefined ? {} : { partyOnly: row.party_only }),
    version: row.version,
  };
}

function groupFields(row: Tables<"guest_groups">): Record<string, unknown> {
  return { name: row.name, rsvpMode: row.rsvp_mode, version: row.version };
}

/** Name, capacity and shape conflict; the position never does (BR9), nor the witnesses switch. */
export function tableFields(row: Tables<"guest_tables">): Record<string, unknown> {
  return {
    name: row.name,
    capacity: row.capacity,
    ...(row.shape === undefined ? {} : { shape: row.shape }),
    version: row.version,
  };
}

/** Builds the `conflict` result of a versioned write (who changed it, when, and the current row). */
export async function conflictResult(
  db: Db,
  userId: string,
  current: Record<string, unknown> | null,
  changedBy: string | null,
  changedAt: string | null,
): Promise<VersionedResult> {
  const names = nameBook(await loadPartners(db).catch(() => []), userId);
  return {
    ok: false,
    code: "conflict",
    message: "Qualcuno ha modificato questo elemento mentre lo guardavi.",
    conflict: {
      current,
      changedByName: changedBy ? names.nameOf(changedBy) : null,
      changedAt,
    },
  };
}

/**
 * One optimistic-concurrency write (AC6, BR9): a conflict never overwrites; zero rows at the same
 * version is `forbidden`. `fields` maps the current row to the keys of the conflict dialog.
 */
export async function versioned<T extends VersionedTable>(
  db: Db,
  userId: string,
  table: T,
  id: string,
  version: number,
  patch: VersionedPatch<T>,
  fields: (row: Tables<T>) => Record<string, unknown>,
): Promise<VersionedResult> {
  try {
    // One more try when the write was a deadlock victim (`40P01`); it was rolled back whole.
    const result = await versionedUpdate(db, table, id, version, patch).catch((error: unknown) => {
      if (error instanceof VersionedUpdateError && error.code === DEADLOCK) {
        return versionedUpdate(db, table, id, version, patch);
      }
      throw error;
    });
    if (!result.conflict) return { ok: true, data: { version: result.row.version } };
    // Zero rows but the row is visible and still at the expected version: not a conflict, the
    // UPDATE was denied by RLS (REV-20).
    if (result.current && result.current.version === version) {
      return failure({ code: "42501" });
    }
    return conflictResult(
      db,
      userId,
      result.current ? fields(result.current) : null,
      result.changedBy,
      result.changedAt,
    );
  } catch (error) {
    return versionedFailure(error);
  }
}

/** Edit from the form: versioned update plus the conflict dialog data. */
export async function updateGuest(
  db: Db,
  userId: string,
  input: {
    guestId: string;
    version: number;
    guest: GuestValues;
    groupId?: string | null;
    tableId?: string | null;
    /** Only when the user changed it. Needs `schemaLevel` "m2": on an older database it is refused. */
    witness?: boolean;
    /**
     * "Viene a", only when the user changed it. Needs `schemaLevel` "m3". `true` ALWAYS sends
     * `table_id: null` and `seat: null` (PO-1: also for a pointer to a deleted table, which the
     * database check would refuse), whatever `tableId` says.
     */
    partyOnly?: boolean;
    schemaLevel?: SchemaLevel | null;
  },
): Promise<VersionedResult> {
  const patch: VersionedPatch<"guests"> = {
    ...guestRow(input.guest),
    ...(input.groupId !== undefined ? { group_id: input.groupId } : {}),
    ...(input.tableId !== undefined ? { table_id: input.tableId } : {}),
  };
  if (input.partyOnly !== undefined) {
    const refused = partyGate(input.schemaLevel);
    if (refused) return refused as VersionedResult;
  }
  if (input.witness !== undefined) {
    // A new column goes out only when the database has it (P7).
    // `null` = the probe itself failed (outage): the generic text, not "not ready" (REV-25)
    if (input.schemaLevel === null) return failure(null);
    if (!hasSpouseColumns(input.schemaLevel)) return failure({ code: "PGRST204" });
    patch.witness = input.witness;
    // The switch "Fai sedere i testimoni qui" is read now, on the server: the table may have
    // changed since the screen was drawn (QA-13). A witness made now sits there, in this same
    // versioned write; someone no longer a witness stays where they are (AC19). Only a
    // false -> true change moves them: a plain edit of someone already a witness, left elsewhere
    // on purpose, never pulls them to the table (REV-20).
    if (input.witness && input.tableId === undefined && input.partyOnly !== true) {
      // A person who comes only to the party is never seated (BR4): at m3 the flag is read too.
      const current = await db
        .from("guests")
        .select(hasPartyColumn(input.schemaLevel) ? "witness, party_only" : "witness")
        .eq("id", input.guestId)
        .maybeSingle();
      if (current.error) return failure(current.error);
      const row = current.data as { witness?: boolean; party_only?: boolean } | null;
      // already a witness, or at the party only AFTER this save: not pulled to the table. The value
      // being saved wins over the stored one (a witness made with "Tutto" at the same time sits).
      const partyAfter = input.partyOnly ?? row?.party_only === true;
      if (row?.witness !== true && !partyAfter) {
        const party = await db
          .from("guest_tables")
          .select("id")
          .eq("spouses", true)
          .eq("seat_witnesses", true)
          .is("deleted_at", null)
          .limit(1)
          .maybeSingle();
        if (party.error) return failure(party.error);
        if (party.data) patch.table_id = party.data.id;
      }
    }
  }
  if (input.partyOnly !== undefined) {
    patch.party_only = input.partyOnly;
    if (input.partyOnly) {
      patch.table_id = null;
      patch.seat = null;
    }
  }
  return versioned(db, userId, "guests", input.guestId, input.version, patch, guestFields);
}

export async function updateGroup(
  db: Db,
  userId: string,
  input: { groupId: string; version: number; name: string },
): Promise<VersionedResult> {
  return versioned(
    db,
    userId,
    "guest_groups",
    input.groupId,
    input.version,
    { name: input.name },
    groupFields,
  );
}

/**
 * Quick assignment of ONE person (a direct update, no version: the last save wins). `undefined`
 * leaves that field alone; `null` = "Senza gruppo" / "Senza tavolo".
 */
export async function assignGuest(
  db: Db,
  input: { guestId: string; groupId?: string | null; tableId?: string | null },
): Promise<ActionResult> {
  const patch = {
    ...(input.groupId !== undefined ? { group_id: input.groupId } : {}),
    ...(input.tableId !== undefined ? { table_id: input.tableId } : {}),
  };
  const updated = await retryDeadlock(() =>
    db.from("guests").update(patch).eq("id", input.guestId).select("id"),
  );
  if (updated.error) return failure(updated.error);
  return (updated.data?.length ?? 0) === 1
    ? { ok: true, data: undefined }
    : failure({ message: "not_found" });
}

// ---------------------------------------------------------------------------------------------
// Delete, restore, delete for good, empty ("Svuota"): guests, groups and tables
// ---------------------------------------------------------------------------------------------

const KIND_TABLE = {
  guest: "guests",
  group: "guest_groups",
  table: "guest_tables",
} as const;

/** Soft delete (AC10): "Annulla" and "Eliminati di recente" restore it. The pointer is KEPT (P2). */
export async function removeEntity(
  db: Db,
  userId: string,
  input: { kind: EntityKind; id: string; version: number },
): Promise<VersionedResult> {
  const patch = { deleted_at: new Date().toISOString() };
  switch (input.kind) {
    case "guest":
      return versioned(db, userId, "guests", input.id, input.version, patch, guestFields);
    case "group":
      return versioned(db, userId, "guest_groups", input.id, input.version, patch, groupFields);
    case "table":
      return versioned(db, userId, "guest_tables", input.id, input.version, patch, tableFields);
  }
}

export async function restoreEntity(
  db: Db,
  userId: string,
  input: { kind: EntityKind; id: string; version: number },
): Promise<VersionedResult> {
  const patch = { deleted_at: null };
  switch (input.kind) {
    case "guest":
      return versioned(db, userId, "guests", input.id, input.version, patch, guestFields);
    case "group":
      return versioned(db, userId, "guest_groups", input.id, input.version, patch, groupFields);
    case "table":
      return versioned(db, userId, "guest_tables", input.id, input.version, patch, tableFields);
  }
}

/**
 * "Elimina definitivamente" (AC11): a physical DELETE. RLS lets it through only for rows already
 * soft deleted and with `guests/delete`; on anything else zero rows are removed, which is reported
 * as `not_deleted`. The members of a group/table are freed by the foreign keys.
 */
export async function purgeEntity(
  db: Db,
  input: { kind: EntityKind; id: string },
): Promise<ActionResult> {
  const removed = await db.from(KIND_TABLE[input.kind]).delete().eq("id", input.id).select("id");
  if (removed.error) return failure(removed.error);
  return (removed.data?.length ?? 0) === 1
    ? { ok: true, data: undefined }
    : failure({ message: "not_deleted" });
}

export type EmptyScope = "guests" | "groups" | "tables" | "all";
export interface EmptyCounts {
  guests: number;
  groups: number;
  tables: number;
}

/** "3 persone e 1 gruppo" for the sections already emptied; "" when nothing was removed. */
function removedSummary(counts: EmptyCounts): string {
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const parts = [
    counts.guests > 0 ? plural(counts.guests, "persona", "persone") : "",
    counts.groups > 0 ? plural(counts.groups, "gruppo", "gruppi") : "",
    counts.tables > 0 ? plural(counts.tables, "tavolo", "tavoli") : "",
  ].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} e ${parts.at(-1)}` : (parts[0] ?? "");
}

/**
 * "Svuota" (AC11), per section or all of it: physical DELETE of every soft-deleted row. People
 * first, so a group's members that were deleted go with it; live members are freed by the FKs.
 * Stops at the first failure and says so (earlier sections stay deleted: that is what was asked).
 */
export async function emptyDeleted(
  db: Db,
  input: { scope: EmptyScope },
): Promise<ActionResult<EmptyCounts>> {
  const counts: EmptyCounts = { guests: 0, groups: 0, tables: 0 };
  const sections: [keyof EmptyCounts, EmptyScope[]][] = [
    ["guests", ["guests", "all"]],
    ["groups", ["groups", "all"]],
    ["tables", ["tables", "all"]],
  ];
  const tableOf = { guests: "guests", groups: "guest_groups", tables: "guest_tables" } as const;
  for (const [section, scopes] of sections) {
    if (!scopes.includes(input.scope)) continue;
    const removed = await db
      .from(tableOf[section])
      .delete({ count: "exact" })
      .not("deleted_at", "is", null);
    if (removed.error) {
      const failed = failure(removed.error);
      const done = removedSummary(counts);
      // Earlier sections stay deleted: say what is gone and what is left, and to reload.
      return done && failed.ok === false
        ? {
            ok: false,
            code: "partial",
            message: `Ho eliminato per sempre ${done}, ma non sono riuscito a finire. Ricarica la pagina: quello che resta è ancora tra gli eliminati.`,
          }
        : failed;
    }
    counts[section] = removed.count ?? 0;
  }
  return { ok: true, data: counts };
}

// ---------------------------------------------------------------------------------------------
// Bulk actions and their Annulla (AC7, P6)
// ---------------------------------------------------------------------------------------------

/** The database refuses more than this many ids per call (REV-7); larger selections are batched. */
export const BULK_BATCH = 1000;

/** Spouses the database left out of a bulk call (`skipped_spouses`, else `skipped`; 0 before M2). */
function skippedOf(body: { skipped_spouses?: unknown; skipped?: unknown }): number {
  const value = body.skipped_spouses ?? body.skipped;
  return typeof value === "number" ? value : 0;
}

interface UndoTally {
  restored: number;
  skipped: number;
  /** People put back at a table whose seat was taken meanwhile (`seat_moved`; 0 before m3). */
  seatMoved: number;
}

async function undoBatch(
  db: Db,
  previous: readonly BulkPrevious[],
): Promise<ActionResult<UndoTally>> {
  const result = await retryDeadlock(() =>
    db.rpc("guests_bulk_undo", { p_previous: previous.map((entry) => ({ ...entry })) }),
  );
  if (result.error) return failure(result.error, BULK_ERROR);
  const body = result.data as {
    restored?: unknown;
    skipped?: unknown;
    seat_moved?: unknown;
  } | null;
  if (!body || typeof body.restored !== "number") return failure(null, BULK_ERROR);
  return {
    ok: true,
    data: {
      restored: body.restored,
      skipped: skippedOf(body),
      seatMoved: typeof body.seat_moved === "number" ? body.seat_moved : 0,
    },
  };
}

const PARTIAL_BULK: ActionResult<never> = {
  ok: false,
  code: "partial",
  message: "Ne ho cambiati solo alcuni. Ricarica la pagina e controlla.",
};
const PARTIAL_UNDO: ActionResult<never> = {
  ok: false,
  code: "partial",
  message: "Ne ho ripristinati solo alcuni. Ricarica la pagina e controlla.",
};

/**
 * `guests_bulk`: the ids travel in the request body, in batches of 1000 (the per-call cap is NOT a
 * cap on the selection: "Seleziona tutti i filtrati" may be 1200). `previous` is what the database
 * changed, concatenated and handed back UNCHANGED to `undoBulk`.
 *
 * BEST EFFORT across batches (each RPC is its own transaction): if a later batch fails, the earlier
 * ones are rolled back with their own `previous`. When that rollback fails or restores fewer rows
 * (the usual cause of the first failure, a dropped connection, also breaks it; a concurrent edit
 * of those rows is skipped), the result is `partial` with a message that tells the user to reload
 * and check, never a plain "Riprova".
 */
export async function bulkGuests(
  db: Db,
  input: { ids: readonly string[]; op: BulkOp; target?: string | null },
): Promise<ActionResult<BulkOutcome>> {
  const previous: BulkPrevious[] = [];
  let changed = 0;
  let skipped = 0;
  let skippedParty = 0;
  for (const ids of chunk([...new Set(input.ids)], BULK_BATCH)) {
    const result = await retryDeadlock(() =>
      db.rpc("guests_bulk", {
        p_ids: ids,
        p_op: input.op,
        ...(input.target ? { p_target: input.target } : {}),
      }),
    );
    const body = result.data as {
      previous?: unknown;
      changed?: unknown;
      skipped?: unknown;
      skipped_spouses?: unknown;
      skipped_party?: unknown;
    } | null;
    if (
      result.error ||
      !body ||
      !Array.isArray(body.previous) ||
      typeof body.changed !== "number"
    ) {
      if (previous.length > 0) {
        const rolledBack = await undo(db, previous);
        if (!rolledBack.ok || rolledBack.data.restored < previous.length) return PARTIAL_BULK;
      }
      return failure(result.error ?? null, BULK_ERROR);
    }
    previous.push(...(body.previous as BulkPrevious[]));
    changed += body.changed;
    skipped += skippedOf(body);
    // only `assign_table` reports it (people at the party only, left without a table)
    skippedParty += typeof body.skipped_party === "number" ? body.skipped_party : 0;
  }
  return { ok: true, data: { previous, changed, skipped, skippedParty } };
}

/** `skipped` = spouses left out; `skippedParty` = "solo al party" left out of "Assegna a tavolo". */
export interface BulkOutcome {
  previous: BulkPrevious[];
  changed: number;
  skipped: number;
  skippedParty: number;
}

/**
 * "Viene a" for many people (AC3): `party_on` / `party_off` of `guests_bulk`, needs level `m3`. Only
 * live people whose value differs change (the rest is `previous`-less, not counted); the spouses
 * are skipped as everywhere. `previous` goes back, unchanged, to `undoParty`. Marking takes the
 * people off their table (also one at a deleted table) in the same statement.
 */
export async function setPartyOnly(
  db: Db,
  input: { ids: readonly string[]; value: boolean; schemaLevel?: SchemaLevel | null },
): Promise<ActionResult<BulkOutcome>> {
  const refused = partyGate(input.schemaLevel);
  if (refused) return refused;
  return bulkGuests(db, { ids: input.ids, op: input.value ? "party_on" : "party_off" });
}

async function undo(db: Db, previous: readonly BulkPrevious[]): Promise<ActionResult<UndoTally>> {
  const tally: UndoTally = { restored: 0, skipped: 0, seatMoved: 0 };
  for (const batch of chunk([...previous], BULK_BATCH)) {
    const result = await undoBatch(db, batch);
    if (!result.ok) return tally.restored > 0 ? PARTIAL_UNDO : result;
    tally.restored += result.data.restored;
    tally.skipped += result.data.skipped;
    tally.seatMoved += result.data.seatMoved;
  }
  return { ok: true, data: tally };
}

/** "Annulla" of a bulk action: replays the batches with the `previous` received, unchanged. */
export async function undoBulk(
  db: Db,
  input: { previous: readonly BulkPrevious[] },
): Promise<ActionResult<{ restored: number; skipped: number }>> {
  const result = await undo(db, input.previous);
  // the old contract: `seatMoved` is only for `undoParty`
  return result.ok
    ? { ok: true, data: { restored: result.data.restored, skipped: result.data.skipped } }
    : result;
}

/** "Ho rimesso 3 persone; 1 posto era già occupato." (design, DES-5); else the plain line. */
export function partyUndoMessage(restored: number, seatMoved: number): string {
  if (restored <= 0) return "Non ho rimesso nessuno: nel frattempo è cambiato qualcosa.";
  if (seatMoved <= 0) return "Rimesse a posto.";
  const people = `${restored} ${restored === 1 ? "persona" : "persone"}`;
  const seats = seatMoved === 1 ? "1 posto era già occupato" : `${seatMoved} posti erano già occupati`;
  return `Ho rimesso ${people}; ${seats}.`;
}

/**
 * "Annulla" of `setPartyOnly` or of the form's mark (one `party` entry built from the loaded view):
 * `guests_bulk_undo` puts the sign back and, for a person who was seated at a table still live,
 * the table and the seat; a seat taken meanwhile goes to the first free one and is counted in
 * `seatMoved`, with a readable `message` (never a generic error). A person whose state changed
 * meanwhile is left alone and is simply not counted in `restored`; `skipped` counts only spouses.
 */
export async function undoParty(
  db: Db,
  input: { previous: readonly BulkPrevious[] },
): Promise<
  ActionResult<{ restored: number; skipped: number; seatMoved: number; message: string }>
> {
  const result = await undo(db, input.previous);
  if (!result.ok) return result;
  const { restored, skipped, seatMoved } = result.data;
  return {
    ok: true,
    data: { restored, skipped, seatMoved, message: partyUndoMessage(restored, seatMoved) },
  };
}
