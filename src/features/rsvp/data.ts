import { randomUUID } from "node:crypto";
import type { ActionResult, VersionedResult } from "@/features/decisions/types";
import { mapDbError, versioned, type Db, type RsvpMode } from "@/features/guests/data";
import { addDays, isPlainDate, todayInRome } from "@/lib/dates/plain-date";
import { allPages, chunk, PageReadError } from "@/lib/supabase/all-pages";
import type { Json, Tables } from "@/lib/supabase/database.types";
import { classifyDbError } from "@/lib/supabase/errors";
import type { SplitItem } from "./division";
import { LINK_ERROR, SHARE_ERROR, STALE_MESSAGE } from "./constants";
import type { SharedWhole } from "./invite-send";
import { deriveRsvpToken, hashRsvpToken, rsvpUrl } from "./token";
import {
  restoreItemsOf,
  type MarkChanged,
  type PresenceStatus,
  type ResponseRow,
  type RestoreItem,
  type RsvpLink,
  type LinkTarget,
  type RsvpResponse,
  type RsvpSnapshot,
  type RsvpSplit,
} from "./view";

/**
 * Couple side of RSVP: reads (`loadRsvp`) and writes (links, "Condiviso", mode) with the USER'S
 * client; RLS and the DEFINER RPCs are the only authorization. Nothing here imports Next.js (the
 * integration tests drive it directly), and nothing logs: a result carries only fixed Italian
 * texts chosen by code, never a database message, a token or a hash (ADR-0003).
 *
 * `now` always comes from `getNow()`/`resolveNow()` at the edge (the actions) and is passed as
 * `p_now`; it is never read from a request parameter.
 */

// ---------------------------------------------------------------- reads

/** A failed read. A missing migration is not thrown: `loadRsvp` answers `null` for it. */
export class RsvpLoadError extends Error {
  readonly infra: "paused" | "unreachable" | null;
  constructor(cause: unknown) {
    super("Rsvp: read failed");
    this.name = "RsvpLoadError";
    this.infra = classifyDbError(cause);
  }
}

const NOT_MIGRATED_CODES: ReadonlySet<string> = new Set(["42P01", "42883", "PGRST205", "PGRST202"]);

/**
 * Key of `rsvp_status` that carries the deadline's concurrency token (bumped only by
 * `rsvp_set_deadline`, REV-50): the one place that names it.
 */
const DEADLINE_VERSION_KEY = "deadline_version";

const asString = (v: unknown): string | null => (typeof v === "string" ? v : null);

function toLink(raw: unknown): RsvpLink | null {
  const l = raw as Record<string, unknown> | null;
  if (!l || typeof l["id"] !== "string") return null;
  return {
    id: l["id"],
    groupId: asString(l["group_id"]),
    guestId: asString(l["guest_id"]),
    splitId: asString(l["split_id"]),
    working: l["working"] === true,
    revokedAt: asString(l["revoked_at"]),
    sharedAt: asString(l["shared_at"]),
    // the key is there from M2 on; without it the database has no invitations yet
    ...("invite_at" in l ? { inviteAt: asString(l["invite_at"]) } : {}),
    createdAt: asString(l["created_at"]) ?? "",
  };
}

const isUuid = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** An invitation as `rsvp_status` / `rsvp_set_split` return it; malformed = left out, never half used. */
function toSplit(raw: unknown): RsvpSplit | null {
  const s = raw as Record<string, unknown> | null;
  if (!s || !isUuid(s["id"]) || !isUuid(s["group_id"]) || !Array.isArray(s["guest_ids"]))
    return null;
  const origin = s["origin_guest_id"];
  if (!(origin === null || origin === undefined || isUuid(origin))) return null;
  return {
    id: s["id"],
    groupId: s["group_id"],
    originGuestId: origin ?? null,
    guestIds: s["guest_ids"].filter(isUuid),
  };
}

/**
 * Expiry, links with their `working` flag, "Da rimandare" ids (`rsvp_status`: one source of truth
 * with the public page) and the answers (paged, no truncation). `null` = the migration is not
 * there yet: the list opens without RSVP states (plan, risk "finestra codice nuovo / schema vecchio").
 */
export async function loadRsvp(db: Db, now: Date): Promise<RsvpSnapshot | null> {
  const status = await db.rpc("rsvp_status", { p_now: now.toISOString() });
  if (status.error) {
    if (status.error.code && NOT_MIGRATED_CODES.has(status.error.code)) return null;
    throw new RsvpLoadError(status.error);
  }
  const body = status.data as Record<string, unknown> | null;
  if (!body || !Array.isArray(body["links"]) || !Array.isArray(body["resend_guest_ids"])) {
    throw new RsvpLoadError(null);
  }
  const links = body["links"] as unknown[];
  const resendIds = body["resend_guest_ids"] as unknown[];
  let rows: Pick<
    Tables<"rsvp_responses">,
    "id" | "status" | "diet" | "diet_note" | "answered_at" | "source" | "updated_at"
  >[];
  try {
    rows = await allPages((from, to) =>
      db
        .from("rsvp_responses")
        .select("id, status, diet, diet_note, answered_at, source, updated_at")
        .order("id")
        .range(from, to),
    );
  } catch (error) {
    const code = error instanceof PageReadError ? error.code : undefined;
    if (code && NOT_MIGRATED_CODES.has(code)) return null;
    throw new RsvpLoadError(error);
  }
  const responses: RsvpResponse[] = rows.flatMap((r) =>
    r.status === "yes" || r.status === "no"
      ? [
          {
            guestId: r.id,
            status: r.status as PresenceStatus,
            diet: r.diet,
            dietNote: r.diet_note,
            answeredAt: r.answered_at,
            source: r.source === "guest" ? ("guest" as const) : ("couple" as const),
            // opaque: a string from the database to the client and back, never a Date (QA-30)
            updatedAt: r.updated_at,
          },
        ]
      : [],
  );
  // P6/P12: the new key tells that the migration is there. Without it the couple-side writes are
  // hidden and no deadline exists, whatever else the old function answered.
  const writesReady = Object.hasOwn(body, "responses_until");
  return {
    expiresOn: asString(body["expires_on"]),
    links: links.flatMap((l) => toLink(l) ?? []),
    resendGuestIds: resendIds.filter((id): id is string => typeof id === "string"),
    responses,
    // Absent before M1: no division, the names stay in the order of the list. The keys stay ABSENT
    // (not empty) so the screens can tell an old schema: no "Scegli tu", no "Sposta i nomi" (QA2-2).
    ...(Array.isArray(body["splits"])
      ? { splits: body["splits"].flatMap((s) => toSplit(s) ?? []) }
      : {}),
    ...(Array.isArray(body["people_order"])
      ? { peopleOrder: body["people_order"].filter(isUuid) }
      : {}),
    writesReady,
    responsesUntil: writesReady ? asString(body["responses_until"]) : null,
    deadlineClosed: writesReady && body["deadline_closed"] === true,
    deadlineVersion:
      writesReady && typeof body[DEADLINE_VERSION_KEY] === "number"
        ? body[DEADLINE_VERSION_KEY]
        : 0,
    weddingDate: writesReady ? asString(body["wedding_date"]) : null,
    dateChosenAt: writesReady ? asString(body["date_chosen_at"]) : null,
    dateNoticeDismissedFor: writesReady ? asString(body["date_notice_dismissed_for"]) : null,
  };
}

// ---------------------------------------------------------------- errors

const MESSAGES: Readonly<Record<string, string>> = {
  link_expired: "I link sono scaduti. Se sposti la data, tornano a funzionare da soli.",
  link_not_found: "Questo link non c'è più. Ho ricaricato la pagina.",
  link_not_working: "Questo link ora non copre nessuno: ricarica la pagina.",
  invalid_previous: "Non posso annullare questa azione: ricarica la pagina.",
  guest_not_found: "Questa persona non c'è più. Ho ricaricato la pagina.",
  guest_deleted: "Questa persona è stata eliminata: ripristinala prima di cambiare la presenza.",
  invalid_response: "La risposta non è valida: controlla presenza e preferenze.",
  deadline_invalid: "Questa data non è valida: scegline una entro tre anni da oggi.",
  deadline_past: "Questa data è già passata. Scegline una da oggi in poi.",
  deadline_changed: "Il tuo partner ha appena cambiato la scadenza. Controlla e salva di nuovo.",
  date_changed: "La data è cambiata nel frattempo. Ho ricaricato la pagina.",
  group_changed: "Il tuo partner ha appena cambiato questo gruppo. Ho ricaricato la pagina.",
  invalid_split: "La divisione non è valida: ogni persona deve stare in un solo invito.",
  order_changed: "L'ordine dei nomi è cambiato nel frattempo. Ho ricaricato la pagina.",
  invalid_order: "L'ordine dei nomi non è valido. Ricarica la pagina.",
};

export const SPLIT_ERROR = "Non sono riuscito a salvare la divisione. Riprova.";
export const ORDER_ERROR = "Non sono riuscito a spostare il nome. Riprova.";

export const PRESENCE_ERROR = "Non sono riuscito a salvare la presenza. Riprova.";
const DEADLINE_ERROR = "Non sono riuscito a salvare la scadenza. Riprova.";
const NOTICE_ERROR = "Non sono riuscito a nascondere l'avviso. Riprova.";

function failure(
  error: { code?: string; message?: string } | null,
  generic: string = LINK_ERROR,
): ActionResult<never> {
  const code = (error?.message ?? "").trim();
  if (error?.code === "P0001" && Object.hasOwn(MESSAGES, code)) {
    return { ok: false, code, message: MESSAGES[code]! };
  }
  return { ok: false, ...mapDbError(error, generic) };
}

// ---------------------------------------------------------------- links

export type { LinkTarget };

/** The RPC takes at most 1000 items per call. */
export const CREATE_BATCH = 1000;

/**
 * "Crea link" / "Crea link per tutti": a derived token per target (the link id comes from the
 * server, the DB keeps only sha256). The RPC skips what is not a current recipient or already has
 * a link, so `created` can be lower than the targets. Batches of 1000; a later failure is reported
 * as it is (earlier batches stay created: running it again only fills the gaps).
 */
export async function createLinks(
  db: Db,
  input: { secret: string; now: Date; targets: readonly LinkTarget[] },
): Promise<ActionResult<{ created: number }>> {
  let created = 0;
  for (const batch of chunk([...input.targets], CREATE_BATCH)) {
    const items = batch.map((target) => {
      const linkId = randomUUID();
      return {
        link_id: linkId,
        token_hash: hashRsvpToken(deriveRsvpToken(input.secret, linkId)),
        ...("groupId" in target
          ? { group_id: target.groupId }
          : "splitId" in target
            ? { split_id: target.splitId }
            : { guest_id: target.guestId }),
      };
    });
    const result = await db.rpc("rsvp_create_links", {
      p_items: items as unknown as Json,
      p_now: input.now.toISOString(),
    });
    const body = result.data as { created?: unknown } | null;
    if (result.error || !body || !Array.isArray(body.created)) return failure(result.error);
    created += body.created.length;
  }
  return { ok: true, data: { created } };
}

/**
 * The URL of an existing link, RECOMPUTED from the secret and the link id (read only; the token
 * is never stored). `forbidden` without `guests/write`; a missing or revoked link is `link_not_found`;
 * a recomputed token whose sha256 differs from the stored one (secret rotated) is `stale`
 * ("Questo link va rigenerato"), checked by `rsvp_link_matches` because `token_hash` is unreadable.
 */
export async function getLinkUrl(
  db: Db,
  input: { secret: string; siteUrl: string; linkId: string },
): Promise<ActionResult<{ url: string }>> {
  const token = deriveRsvpToken(input.secret, input.linkId);
  // First call = authorisation (`guests/write`, 42501) + wedding scope (`link_not_found`) + hash:
  // the token is derived, the DB keeps its sha256, so a rotated secret gives another hash.
  const matches = await db.rpc("rsvp_link_matches", {
    p_link_id: input.linkId,
    p_hash: hashRsvpToken(token),
  });
  if (matches.error) return failure(matches.error);
  const row = await db.from("rsvp_links").select("revoked_at").eq("id", input.linkId).maybeSingle();
  if (row.error) return failure(row.error);
  if (!row.data || row.data.revoked_at !== null) {
    return failure({ code: "P0001", message: "link_not_found" });
  }
  if (matches.data !== true) return { ok: false, code: "stale", message: STALE_MESSAGE };
  return { ok: true, data: { url: rsvpUrl(input.siteUrl, token) } };
}

/** "Nuovo link": revokes the current one and creates the next, atomically (AC7). */
export async function rotateLink(
  db: Db,
  input: { secret: string; now: Date; linkId: string },
): Promise<ActionResult<{ linkId: string }>> {
  const newId = randomUUID();
  const result = await db.rpc("rsvp_rotate_link", {
    p_link_id: input.linkId,
    p_new_id: newId,
    p_new_hash: hashRsvpToken(deriveRsvpToken(input.secret, newId)),
    p_now: input.now.toISOString(),
  });
  const body = result.data as { link_id?: unknown } | null;
  if (result.error || !body || typeof body.link_id !== "string") return failure(result.error);
  return { ok: true, data: { linkId: body.link_id } };
}

export async function revokeLink(
  db: Db,
  input: { linkId: string },
): Promise<ActionResult<{ linkId: string }>> {
  const result = await db.rpc("rsvp_revoke_link", { p_link_id: input.linkId });
  const body = result.data as { link_id?: unknown } | null;
  if (result.error || !body || typeof body.link_id !== "string") {
    return failure(result.error, "Non sono riuscito a revocare il link. Riprova.");
  }
  return { ok: true, data: { linkId: body.link_id } };
}

/**
 * "Condiviso il": stamps the link and snapshots the people it covers (AC8). With `invite` it also opens the
 * invitation to the guest (BR16); the answer says whether it did (`invited` false = no partner has a name, BR4).
 * `previous` is kept WHOLE: with the mark it also has `invite_at` and `invite_mark`, and Annulla needs both.
 */
export async function markShared(
  db: Db,
  input: { linkId: string; now: Date; invite?: boolean },
): Promise<ActionResult<{ previous: SharedWhole; invited: boolean }>> {
  const result = await db.rpc("rsvp_mark_shared", {
    p_link_id: input.linkId,
    p_now: input.now.toISOString(),
    ...(input.invite ? { p_invite: true } : {}),
  });
  const body = result.data as { previous?: Record<string, unknown>; invited?: unknown } | null;
  const prev = body?.previous;
  if (result.error || !prev || !Array.isArray(prev["people"])) {
    return failure(result.error, SHARE_ERROR);
  }
  return {
    ok: true,
    data: {
      previous: {
        shared_at: asString(prev["shared_at"]),
        shared_by: asString(prev["shared_by"]),
        people: prev["people"].filter((id): id is string => typeof id === "string"),
        ...("invite_at" in prev ? { invite_at: asString(prev["invite_at"]) } : {}),
        ...(typeof prev["invite_mark"] === "string" ? { invite_mark: prev["invite_mark"] } : {}),
      },
      invited: body?.invited === true,
    },
  };
}

/** Annulla of "Condiviso il": puts back the previous stamp, snapshot and mark. */
export async function unmarkShared(
  db: Db,
  input: { linkId: string; previous: SharedWhole },
): Promise<ActionResult<{ linkId: string }>> {
  const result = await db.rpc("rsvp_unmark_shared", {
    p_link_id: input.linkId,
    p_previous: input.previous as unknown as Json,
  });
  const body = result.data as { link_id?: unknown } | null;
  if (result.error || !body || typeof body.link_id !== "string") {
    return failure(result.error, "Non sono riuscito ad annullare. Riprova.");
  }
  return { ok: true, data: { linkId: body.link_id } };
}

// ---------------------------------------------------------------- group mode

/** "Come rispondono": versioned, so a concurrent edit becomes the conflict dialog (BR1, BR3). */
export function setGroupMode(
  db: Db,
  userId: string,
  input: { groupId: string; version: number; mode: Exclude<RsvpMode, "custom"> },
): Promise<VersionedResult> {
  return versioned(
    db,
    userId,
    "guest_groups",
    input.groupId,
    input.version,
    { rsvp_mode: input.mode },
    (row) => ({ name: row.name, rsvpMode: row.rsvp_mode, version: row.version }),
  );
}

// ---------------------------------------------------------------- division and order of the names

const MAX_INVITATIONS = 200;
const MAX_PEOPLE = 1000;

const unique = (ids: readonly string[]): boolean => new Set(ids).size === ids.length;

/** Same shape rules as `rsvp_set_split`, checked first so the answer is the fixed text of the code. */
function validSplits(mode: RsvpMode, splits: readonly SplitItem[]): boolean {
  if (mode !== "custom") return splits.length === 0;
  const everyone = splits.flatMap((s) => s.guestIds);
  const ids = splits.flatMap((s) => (s.id === null ? [] : [s.id]));
  return (
    splits.length <= MAX_INVITATIONS &&
    everyone.length <= MAX_PEOPLE &&
    everyone.every(isUuid) &&
    ids.every(isUuid) &&
    unique(everyone) &&
    unique(ids) &&
    splits.every(
      (s) =>
        s.guestIds.length > 0 &&
        (s.originGuestId === null ||
          (isUuid(s.originGuestId) && (s.id !== null || s.guestIds.includes(s.originGuestId)))),
    )
  );
}

/**
 * "Come rispondono" with the division (`rsvp_set_split`, `guests/write`): `splits` null/absent keeps the
 * saved one, `[]` removes it; only `custom` takes items. Every call moves the group's version. Codes:
 * `group_changed` (the partner wrote first, or a person left: reload), `invalid_split`.
 */
export async function setSplit(
  db: Db,
  input: {
    groupId: string;
    version: number;
    mode: RsvpMode;
    splits?: readonly SplitItem[] | null;
  },
): Promise<ActionResult<{ version: number; splits: RsvpSplit[] }>> {
  if (input.splits && !validSplits(input.mode, input.splits)) {
    return failure({ code: "P0001", message: "invalid_split" }, SPLIT_ERROR);
  }
  const result = await db.rpc("rsvp_set_split", {
    p_group_id: input.groupId,
    p_expected_version: input.version,
    p_mode: input.mode,
    ...(input.splits
      ? {
          p_splits: input.splits.map((s) => ({
            id: s.id,
            origin_guest_id: s.originGuestId,
            guest_ids: s.guestIds,
          })) as unknown as Json,
        }
      : {}),
  });
  const body = result.data as { version?: unknown; splits?: unknown } | null;
  if (result.error || !body || typeof body.version !== "number" || !Array.isArray(body.splits)) {
    return failure(result.error, SPLIT_ERROR);
  }
  return {
    ok: true,
    data: { version: body.version, splits: body.splits.flatMap((s) => toSplit(s) ?? []) },
  };
}

/**
 * Moves names inside ONE invitation (`rsvp_set_name_order`): `expected` = the order the person saw,
 * `order` = the one wanted (same people). A different stored order is `order_changed`.
 */
export async function setNameOrder(
  db: Db,
  input: { expected: readonly string[]; order: readonly string[] },
): Promise<ActionResult<{ order: string[] }>> {
  const same =
    input.order.length === input.expected.length &&
    input.order.every((id) => input.expected.includes(id));
  if (
    input.order.length === 0 ||
    input.order.length > MAX_PEOPLE ||
    !input.order.every(isUuid) ||
    !unique(input.order) ||
    !same
  ) {
    return failure({ code: "P0001", message: "invalid_order" }, ORDER_ERROR);
  }
  const result = await db.rpc("rsvp_set_name_order", {
    p_expected: [...input.expected],
    p_order: [...input.order],
  });
  const body = result.data as { order?: unknown } | null;
  if (result.error || !body || !Array.isArray(body.order))
    return failure(result.error, ORDER_ERROR);
  return { ok: true, data: { order: body.order.filter(isStr) } };
}

// ---------------------------------------------------------------- answers written by the couple

const isStr = (v: unknown): v is string => typeof v === "string";

/**
 * The generated types give every RPC argument as `string` even where the function accepts null
 * ("In attesa", no token, no deadline): the one cast, here, so the call sites stay honest.
 */
const nullable = (v: string | null): string => v as string;

/** Same bound as `rsvp_set_deadline`: at most 3 years (1096 days) ahead. */
const DEADLINE_MAX_DAYS_AHEAD = 1096;

/** An answer as the RPCs return it; `undefined` = malformed (never trusted, never partially used). */
function toRow(raw: unknown): ResponseRow | undefined {
  const r = raw as Record<string, unknown> | null;
  if (
    !r ||
    (r["status"] !== "yes" && r["status"] !== "no") ||
    !Array.isArray(r["diet"]) ||
    !r["diet"].every(isStr) ||
    !(r["diet_note"] === null || isStr(r["diet_note"])) ||
    (r["source"] !== "guest" && r["source"] !== "couple") ||
    !isStr(r["answered_at"]) ||
    !isStr(r["updated_at"])
  ) {
    return undefined;
  }
  return {
    status: r["status"],
    diet: r["diet"],
    diet_note: r["diet_note"],
    source: r["source"],
    answered_at: r["answered_at"],
    updated_at: r["updated_at"],
  };
}

/** `null` stays `null`, a valid answer is mapped, anything else is `undefined` (= failure). */
const toRowOrNull = (raw: unknown): ResponseRow | null | undefined =>
  raw === null ? null : toRow(raw);

export interface SetResponseOutcome {
  changed: boolean;
  previous: ResponseRow | null;
  response: ResponseRow | null;
}

/** The answer changed since it was read (AC5): `current` is what is stored now (`null` = gone). */
export interface ResponseConflictResult {
  ok: false;
  code: "conflict";
  message: string;
  current: ResponseRow | null;
}

const CONFLICT_MESSAGE = "La risposta è cambiata nel frattempo.";

/**
 * Writes the answer of one person (AC4-AC6). `status` null = "In attesa" (the row is deleted).
 * `expected` is the `updatedAt` read, UNTOUCHED, or null when there was no answer: a different
 * stored one is a `conflict` (never an overwrite). Works at any time: the deadline and the link
 * expiry do not matter (AC4). Needs `guests/write` (the DB answers `forbidden`).
 */
export async function setResponse(
  db: Db,
  input: {
    guestId: string;
    status: PresenceStatus | null;
    diet: readonly string[];
    dietNote: string | null;
    expected: string | null;
  },
): Promise<ActionResult<SetResponseOutcome> | ResponseConflictResult> {
  const result = await db.rpc("rsvp_set_response", {
    p_guest_id: input.guestId,
    p_status: nullable(input.status),
    p_diet: [...input.diet],
    p_diet_note: nullable(input.dietNote),
    p_expected: nullable(input.expected),
  });
  const body = result.data as Record<string, unknown> | null;
  if (result.error || !body) return failure(result.error, PRESENCE_ERROR);
  if (body["ok"] === false && body["conflict"] === true) {
    const current = toRowOrNull(body["current"]);
    if (current === undefined) return failure(null, PRESENCE_ERROR);
    return { ok: false, code: "conflict", message: CONFLICT_MESSAGE, current };
  }
  const previous = toRowOrNull(body["previous"]);
  const response = toRowOrNull(body["response"]);
  if (
    body["ok"] !== true ||
    typeof body["changed"] !== "boolean" ||
    previous === undefined ||
    response === undefined
  ) {
    return failure(null, PRESENCE_ERROR);
  }
  return { ok: true, data: { changed: body["changed"], previous, response } };
}

/** The RPCs take at most 1000 ids / items per call. */
export const PRESENCE_BATCH = 1000;

const PARTIAL_MARK: ActionResult<never> = {
  ok: false,
  code: "partial",
  message: "Ne ho segnate solo alcune. Ricarica la pagina e controlla.",
};

export interface MarkPresenceOutcome {
  changed: MarkChanged[];
  unchanged: number;
  /** Not of this wedding, deleted or unknown: counted together, never told apart. */
  skipped: number;
  /** Of `skipped`, the spouses (AC17: they have no answer to set). Absent = 0 (before M2). */
  skippedSpouses?: number;
}

function toChanged(raw: unknown): MarkChanged | undefined {
  const c = raw as Record<string, unknown> | null;
  if (!c || !isStr(c["id"]) || !(c["token"] === null || isStr(c["token"]))) return undefined;
  const previous = toRowOrNull(c["previous"]);
  return previous === undefined ? undefined : { id: c["id"], previous, token: c["token"] };
}

/**
 * "Segna presenza" (AC7): batches of 1000 ids, each its own transaction. Whoever already has the
 * value is left as is (BR8). BEST EFFORT across batches: when a later batch fails the earlier ones
 * are rolled back with `rsvp_restore_responses` (as `bulkGuests` does); if that cannot restore all
 * of them (a concurrent edit, a dropped connection) the result is `partial`. On success `changed`
 * is what `restoreResponses` needs for Annulla: it holds health data and reaches only a caller
 * with `guests/write`.
 */
export async function markPresence(
  db: Db,
  input: { ids: readonly string[]; status: PresenceStatus | null },
): Promise<ActionResult<MarkPresenceOutcome>> {
  const done: MarkChanged[] = [];
  let unchanged = 0;
  let skipped = 0;
  let skippedSpouses = 0;
  for (const ids of chunk([...new Set(input.ids)], PRESENCE_BATCH)) {
    const result = await db.rpc("rsvp_mark_presence", {
      p_ids: ids,
      p_status: nullable(input.status),
    });
    const body = result.data as Record<string, unknown> | null;
    const changed = body && Array.isArray(body["changed"]) ? body["changed"].map(toChanged) : null;
    if (
      result.error ||
      !body ||
      !changed ||
      changed.includes(undefined) ||
      typeof body["unchanged"] !== "number" ||
      typeof body["skipped"] !== "number"
    ) {
      if (done.length > 0) {
        const rolledBack = await restoreAll(db, restoreItemsOf(done));
        if (!rolledBack.ok || rolledBack.data.restored < done.length) return PARTIAL_MARK;
      }
      return failure(result.error ?? null, PRESENCE_ERROR);
    }
    done.push(...(changed as MarkChanged[]));
    unchanged += body["unchanged"];
    skipped += body["skipped"];
    if (typeof body["skipped_spouses"] === "number") skippedSpouses += body["skipped_spouses"];
  }
  return { ok: true, data: { changed: done, unchanged, skipped, skippedSpouses } };
}

/** Result of one restore call: `left` = changed meanwhile or gone, not touched (BR7). */
export interface RestoreOutcome {
  restored: number;
  left: number;
  /** Of `left`, the spouses (AC17). Absent = 0 (before M2). */
  leftSpouses?: number;
}

/**
 * Annulla of an answer or a "Segna presenza": up to 1000 items, each put back only if its answer is
 * still the one the action left (`token`). Origin and date come back too (D7). The client calls it
 * in chunks (`restoreChunks`) and stops at the first failure.
 */
export async function restoreResponses(
  db: Db,
  input: { items: readonly RestoreItem[] },
): Promise<ActionResult<RestoreOutcome>> {
  const result = await db.rpc("rsvp_restore_responses", {
    p_items: input.items as unknown as Json,
  });
  const body = result.data as { restored?: unknown; left?: unknown; left_spouses?: unknown } | null;
  if (result.error || !body || typeof body.restored !== "number" || typeof body.left !== "number") {
    return failure(result.error, "Non sono riuscito ad annullare. Riprova.");
  }
  const leftSpouses = typeof body.left_spouses === "number" ? body.left_spouses : 0;
  return { ok: true, data: { restored: body.restored, left: body.left, leftSpouses } };
}

async function restoreAll(
  db: Db,
  items: readonly RestoreItem[],
): Promise<ActionResult<RestoreOutcome>> {
  let restored = 0;
  let left = 0;
  let leftSpouses = 0;
  for (const part of chunk([...items], PRESENCE_BATCH)) {
    const result = await restoreResponses(db, { items: part });
    if (!result.ok) return result;
    restored += result.data.restored;
    left += result.data.left;
    leftSpouses += result.data.leftSpouses ?? 0;
  }
  return { ok: true, data: { restored, left, leftSpouses } };
}

// ---------------------------------------------------------------- deadline and date notice

/**
 * "Scadenza delle risposte" (AC9): `until` a plain date, or null to remove it. `expectedVersion` =
 * `deadlineVersion` read (0 = never set). Codes: `deadline_past`, `deadline_changed`. `now` decides
 * what "past" is (Europe/Rome day), so it is the server clock, never a parameter of the request.
 */
export async function setDeadline(
  db: Db,
  input: { until: string | null; expectedVersion: number; now: Date },
): Promise<ActionResult<{ version: number; responsesUntil: string | null }>> {
  // Same bounds as the database (SEC-12), checked first so the answer is the fixed text of the code.
  if (
    input.until !== null &&
    (!isPlainDate(input.until) ||
      input.until > addDays(todayInRome(input.now), DEADLINE_MAX_DAYS_AHEAD))
  ) {
    return failure({ code: "P0001", message: "deadline_invalid" });
  }
  const result = await db.rpc("rsvp_set_deadline", {
    p_until: nullable(input.until),
    p_expected_version: input.expectedVersion,
    p_now: input.now.toISOString(),
  });
  const body = result.data as { version?: unknown; responses_until?: unknown } | null;
  if (result.error || !body || typeof body.version !== "number") {
    return failure(result.error, DEADLINE_ERROR);
  }
  return {
    ok: true,
    data: { version: body.version, responsesUntil: asString(body.responses_until) },
  };
}

/** "Ho capito" (AC14): valid only for the CURRENT `chosen_at`, otherwise `date_changed`. */
export async function dismissDateNotice(
  db: Db,
  input: { chosenAt: string },
): Promise<ActionResult<{ dismissedFor: string }>> {
  const result = await db.rpc("rsvp_dismiss_date_notice", { p_chosen_at: input.chosenAt });
  const body = result.data as { date_notice_dismissed_for?: unknown } | null;
  const dismissedFor = asString(body?.date_notice_dismissed_for);
  if (result.error || dismissedFor === null) return failure(result.error, NOTICE_ERROR);
  return { ok: true, data: { dismissedFor } };
}
