import { MAX_MOMENTS, orderMoments } from "@/domain/programme";
import { conflictResult, GENERIC_ERROR } from "@/features/guests/data";
import { chosenDateAndPlace, readDateAndPlace } from "@/features/invites/data";
import type { Tables } from "@/lib/supabase/database.types";
import { classifyDbError } from "@/lib/supabase/errors";
import {
  versionedUpdate,
  VersionedUpdateError,
  type VersionedPatch,
} from "@/lib/supabase/versioned-update";
import type {
  ActionResult,
  Audience,
  Db,
  Moment,
  MomentInput,
  ProgrammeLoad,
  ProgrammeSummary,
  VersionedResult,
} from "./types";

/**
 * Reads and writes of the programme of the day (FEAT-2026-037). USER'S client only (RLS and the guard decide);
 * nothing here imports Next.js, so the integration tests drive it directly. No database text and no text of a
 * moment is ever logged or returned in an error (BR11).
 */
export type { Db } from "./types";

export const PROGRAMME_MESSAGES = {
  forbidden: "Non potete modificare il programma.",
  too_many_moments: `Avete raggiunto i ${MAX_MOMENTS} momenti.`,
  delete_failed: "Non è stato possibile eliminare. Riprova.",
} as const;

/** The database has no programme yet (release in progress). */
const NOT_MIGRATED = new Set(["42P01", "PGRST205"]);
const COLUMNS = "id, version, starts_at, title, audience, place, note";

type DbError = { code?: string; message?: string } | null | undefined;
type MomentRow = Pick<
  Tables<"programme_moments">,
  "id" | "version" | "starts_at" | "title" | "audience" | "place" | "note"
>;

/** `time` comes back as `HH:MM:SS`. */
const hourOf = (time: string) => time.slice(0, 5);

const momentOf = (row: MomentRow): Moment => ({
  id: row.id,
  version: row.version,
  starts: hourOf(row.starts_at),
  title: row.title,
  audience: row.audience as Audience,
  place: row.place,
  note: row.note,
});

const columnsOf = (input: MomentInput) => ({
  starts_at: input.starts,
  title: input.title,
  audience: input.audience,
  place: input.place,
  note: input.note,
});

/** May this person write the guests' area? A failed answer is "no": the database decides anyway. */
async function canWriteGuests(db: Db, weddingId: string): Promise<boolean> {
  const allowed = await db.rpc("has_permission", {
    p_wedding_id: weddingId,
    p_area: "guests",
    p_action: "write",
  });
  return allowed.data === true;
}

/** Date and location, only when their decision is taken. They only dress the preview: unreadable = none. */
async function dayAndPlace(db: Db): Promise<{ day: string | null; place: string | null }> {
  try {
    const decisions = await chosenDateAndPlace(db);
    if (decisions.error) return { day: null, place: null };
    const { date, location } = await readDateAndPlace(db, decisions.data ?? []);
    const place = location ? [location.title, location.comune].filter(Boolean).join(", ") : "";
    return { day: date, place: place || null };
  } catch {
    return { day: null, place: null };
  }
}

/** Everything the page of the programme needs. Never throws. */
export async function loadProgramme(db: Db): Promise<ProgrammeLoad> {
  try {
    const [moments, settings, wedding] = await Promise.all([
      db
        .from("programme_moments")
        .select(COLUMNS)
        .is("deleted_at", null)
        .order("starts_at")
        .order("created_at")
        .order("id"),
      db.from("programme_settings").select("visible").maybeSingle(),
      db.from("weddings").select("id").limit(1).maybeSingle(),
    ]);
    for (const error of [moments.error, settings.error]) {
      if (error?.code && NOT_MIGRATED.has(error.code)) return { status: "off" };
    }
    if (moments.error || settings.error || wedding.error || !wedding.data) {
      return { status: "error" };
    }
    const [canWrite, party, chosen, invite] = await Promise.all([
      canWriteGuests(db, wedding.data.id),
      db
        .from("guests")
        .select("id", { count: "exact", head: true })
        .eq("party_only", true)
        .is("deleted_at", null),
      dayAndPlace(db),
      db.from("invite_settings").select("ceremony_time, party_time").maybeSingle(),
    ]);
    const { ceremony_time: ceremony, party_time: partyTime } = invite.data ?? {};
    return {
      status: "ready",
      // the database gives them by time: the small hours go last
      moments: orderMoments((moments.data ?? []).map(momentOf)),
      visible: settings.data?.visible ?? false,
      canWrite,
      partyGuests: (party.count ?? 0) > 0,
      ...chosen,
      times: {
        ceremony: ceremony ? hourOf(ceremony) : null,
        party: partyTime ? hourOf(partyTime) : null,
      },
    };
  } catch {
    return { status: "error" };
  }
}

/** For the box in Inviti: isolated, so a failed read never takes the page down. */
export async function loadProgrammeEntry(db: Db): Promise<ProgrammeSummary> {
  const failed = { count: null, visible: false, canWrite: false };
  try {
    const [moments, settings, wedding] = await Promise.all([
      db.from("programme_moments").select("id", { count: "exact" }).is("deleted_at", null),
      db.from("programme_settings").select("visible").maybeSingle(),
      db.from("weddings").select("id").limit(1).maybeSingle(),
    ]);
    for (const error of [moments.error, settings.error]) {
      if (error?.code && NOT_MIGRATED.has(error.code)) return null;
    }
    if (wedding.error || !wedding.data) return failed;
    const canWrite = await canWriteGuests(db, wedding.data.id);
    if (moments.error || settings.error) return { ...failed, canWrite };
    return { count: moments.count ?? 0, visible: settings.data?.visible ?? false, canWrite };
  } catch {
    return failed;
  }
}

function fail(code: string, message: string): ActionResult<never> {
  return { ok: false, code, message };
}

/** `context.delete`: the generic text of an unknown error is the one of the delete. */
function mapError(error: DbError, context: { delete?: boolean } = {}): ActionResult<never> {
  const kind = classifyDbError(error);
  if (kind === "paused") return fail("unreachable", "L'app è in pausa: riprova più tardi.");
  if (kind === "unreachable") {
    return fail(
      "unreachable",
      "Non riesco a raggiungere il servizio. Controlla la connessione e riprova.",
    );
  }
  if (error?.code === "42501") return fail("forbidden", PROGRAMME_MESSAGES.forbidden);
  if ((error?.message ?? "").trim() === "too_many_moments") {
    return fail("too_many_moments", PROGRAMME_MESSAGES.too_many_moments);
  }
  return fail("unknown", context.delete ? PROGRAMME_MESSAGES.delete_failed : GENERIC_ERROR);
}

/** New moment. The limit of 40 live ones is the database's call. */
export async function addMoment(
  db: Db,
  input: MomentInput,
): Promise<ActionResult<{ id: string; version: number }>> {
  try {
    const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
    if (wedding.error) return mapError(wedding.error);
    if (!wedding.data) return mapError({ code: "42501" });
    const inserted = await db
      .from("programme_moments")
      .insert({ wedding_id: wedding.data.id, ...columnsOf(input) })
      .select("id, version")
      .single();
    if (inserted.error) return mapError(inserted.error);
    return { ok: true, data: { id: inserted.data.id, version: inserted.data.version } };
  } catch (error) {
    return mapError(error as DbError);
  }
}

/** The row under the keys of `Moment`, for the conflict dialog. */
function conflictFields(row: Tables<"programme_moments">): Record<string, unknown> {
  const { starts, title, audience, place, note, version } = momentOf(row);
  return { starts, title, audience, place, note, version };
}

/** One versioned write: a conflict never overwrites; `current: null` = deleted by the other partner. */
async function versioned(
  db: Db,
  userId: string,
  { id, version }: { id: string; version: number },
  patch: VersionedPatch<"programme_moments">,
  context?: { delete?: boolean },
): Promise<VersionedResult> {
  try {
    const result = await versionedUpdate(db, "programme_moments", id, version, patch);
    if (!result.conflict) return { ok: true, data: { version: result.row.version } };
    // Zero rows with the row visible at the SAME version: RLS refused the UPDATE, not a conflict.
    if (result.current && result.current.version === version) {
      return mapError({ code: "42501" }, context);
    }
    // A moment deleted by the other partner is gone, not a row to compare.
    const current = result.current?.deleted_at === null ? result.current : null;
    return await conflictResult(
      db,
      userId,
      current ? conflictFields(current) : null,
      result.changedBy,
      result.changedAt,
    );
  } catch (error) {
    if (error instanceof VersionedUpdateError) {
      return mapError(
        { message: error.message, ...(error.code ? { code: error.code } : {}) },
        context,
      );
    }
    return mapError(null, context);
  }
}

export function updateMoment(
  db: Db,
  userId: string,
  input: MomentInput & { id: string; version: number },
): Promise<VersionedResult> {
  return versioned(db, userId, input, columnsOf(input));
}

export function deleteMoment(db: Db, userId: string, input: { id: string; version: number }) {
  return versioned(db, userId, input, { deleted_at: new Date().toISOString() }, { delete: true });
}

/** "Annulla": at 40 live moments the database refuses it (`too_many_moments`). */
export function restoreMoment(db: Db, userId: string, input: { id: string; version: number }) {
  return versioned(db, userId, input, { deleted_at: null });
}

/** `programme_set_visible`: an explicit value, so "Annulla" is the opposite one. */
export async function setVisible(
  db: Db,
  visible: boolean,
): Promise<ActionResult<{ visible: boolean }>> {
  try {
    const done = await db.rpc("programme_set_visible", { p_visible: visible });
    return done.error ? mapError(done.error) : { ok: true, data: { visible } };
  } catch (error) {
    return mapError(error as DbError);
  }
}
