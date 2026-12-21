import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_TEXTS,
  EMAIL_FIELDS,
  EMAIL_KINDS,
  cleanText,
  isEditable,
  resolveTexts,
  type EmailField,
  type EmailKind,
  type ResolvedTexts,
} from "@/domain/email-texts";
import { conflictResult, failure } from "@/features/guests/data";
import { displayName } from "@/lib/display-name";
import type { Database, Tables } from "@/lib/supabase/database.types";
import { classifyDbError } from "@/lib/supabase/errors";
import { versionedUpdate, VersionedUpdateError } from "@/lib/supabase/versioned-update";
import { ERROR_COPY } from "./copy";
import type { EmailTextItem, EmailTextsSnapshot, InvalidField, SaveInput, SaveResult } from "./types";

/**
 * Reads and writes of "Testi delle email" with the USER'S client: RLS and the column grants are the only
 * authorisation, the trigger `email_texts_0_check` the last word on the rules. Nothing here imports Next.js
 * and nothing logs: failures map to fixed texts by code (the couple's text never reaches a log or an error).
 */
export type Db = SupabaseClient<Database>;

type Row = Pick<
  Tables<"email_texts">,
  "id" | "kind" | "subject" | "greeting" | "body" | "version" | "updated_by" | "updated_at"
>;
const ROW_COLUMNS = "id, kind, subject, greeting, body, version, updated_by, updated_at";

/** The table is not there yet (code ahead of the migration). */
const MISSING_TABLE = new Set(["PGRST205", "42P01"]);

export class EmailTextsLoadError extends Error {
  readonly infra: "paused" | "unreachable" | null;
  constructor(what: string, cause: unknown) {
    super(`Testi delle email: ${what}`, { cause });
    this.name = "EmailTextsLoadError";
    this.infra = classifyDbError(cause);
  }
}

function defaultItem(kind: EmailKind): EmailTextItem {
  return {
    kind,
    version: null,
    texts: resolveTexts(kind, null),
    modified: false,
    updatedBy: null,
    updatedAt: null,
  };
}

/** A saved field counts when its resolved value differs from the default (an invalid saved field resolves to it). */
function isModified(kind: EmailKind, texts: ResolvedTexts): boolean {
  const defaults = DEFAULT_TEXTS[kind];
  return EMAIL_FIELDS.some((field) => texts[field] !== defaults[field]);
}

function itemOf(row: Row, userId: string): EmailTextItem {
  const kind = row.kind as EmailKind;
  const texts = resolveTexts(kind, row);
  return {
    kind,
    version: row.version,
    texts,
    modified: isModified(kind, texts),
    updatedBy: row.updated_by === null ? null : row.updated_by === userId ? "me" : "partner",
    updatedAt: row.updated_at,
  };
}

/**
 * The page's data. Order matters (design 1.7): the table first (old schema -> `ready: false`, where
 * `has_permission` is false too), then the wedding and the permission. Defaults for every kind without a row.
 */
export async function loadEmailTexts(db: Db, userId: string): Promise<EmailTextsSnapshot> {
  const defaults = EMAIL_KINDS.map(defaultItem);
  const rows = await db.from("email_texts").select(ROW_COLUMNS);
  if (rows.error) {
    if (rows.error.code && MISSING_TABLE.has(rows.error.code)) {
      return { ready: false, allowed: true, items: defaults, partnerJoined: false, partnerName: null };
    }
    if (rows.error.code === "42501") {
      return { ready: true, allowed: false, items: defaults, partnerJoined: false, partnerName: null };
    }
    throw new EmailTextsLoadError("testi", rows.error);
  }

  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error) throw new EmailTextsLoadError("matrimonio", wedding.error);
  if (!wedding.data) {
    return { ready: true, allowed: false, items: defaults, partnerJoined: false, partnerName: null };
  }
  const allowed = await db.rpc("has_permission", {
    p_wedding_id: wedding.data.id,
    p_area: "email_texts",
    p_action: "read",
  });
  if (allowed.error) throw new EmailTextsLoadError("permesso", allowed.error);
  if (allowed.data !== true) {
    return { ready: true, allowed: false, items: defaults, partnerJoined: false, partnerName: null };
  }

  const partners = await db.from("wedding_partners").select("user_id, first_name, last_name, label");
  // The partner's name is a nicety: without it the fallback "il tuo partner" is used.
  const other = (partners.data ?? []).find((p) => p.user_id !== userId);
  const name = other ? displayName({ firstName: other.first_name, label: other.label }, "") : "";

  const byKind = new Map((rows.data ?? []).map((row) => [row.kind, row as Row]));
  return {
    ready: true,
    allowed: true,
    items: EMAIL_KINDS.map((kind) => {
      const row = byKind.get(kind);
      return row ? itemOf(row, userId) : defaultItem(kind);
    }),
    partnerJoined: Boolean(other?.user_id),
    partnerName: name || null,
  };
}

// ---------------------------------------------------------------------------------------------
// Save
// ---------------------------------------------------------------------------------------------

type Stored = Record<EmailField, string | null>;

const sameStored = (a: Stored, b: Stored) => EMAIL_FIELDS.every((field) => a[field] === b[field]);

/** Normalise and check the three fields; a value equal to its default is stored as null (the default can change). */
function cleanInput(input: SaveInput): { stored: Stored } | { invalid: InvalidField[] } {
  const raw: Record<EmailField, string | null> = {
    subject: input.subject,
    greeting: input.greeting,
    body: input.body,
  };
  const stored: Stored = { subject: null, greeting: null, body: null };
  const invalid: InvalidField[] = [];
  for (const field of EMAIL_FIELDS) {
    const value = raw[field];
    if (value === null || value === undefined) continue;
    const cleaned = cleanText(input.kind, field, value);
    if (!cleaned.ok) {
      invalid.push({ field, reason: cleaned.reason, ...(cleaned.token !== undefined ? { token: cleaned.token } : {}) });
    } else if (cleaned.value !== null && cleaned.value !== DEFAULT_TEXTS[input.kind][field]) {
      stored[field] = cleaned.value;
    }
  }
  return invalid.length > 0 ? { invalid } : { stored };
}

/** The stored fields as the texts in use: what the dialog and the form show (reminder subject stays null). */
function rowStored(row: Row): Stored {
  const kind = row.kind as EmailKind;
  const resolved = resolveTexts(kind, row);
  // Compare what is SAVED after the same cleaning as a write would do: an invalid stored field is "not saved".
  const out: Stored = { subject: null, greeting: null, body: null };
  for (const field of EMAIL_FIELDS) {
    if (!isEditable(kind, field)) continue;
    const value = resolved[field];
    out[field] = value !== null && value !== DEFAULT_TEXTS[kind][field] ? value : null;
  }
  return out;
}

function conflictCurrent(row: Row | null): Record<string, unknown> | null {
  if (!row) return null;
  const texts = resolveTexts(row.kind as EmailKind, row);
  return { subject: texts.subject, greeting: texts.greeting, body: texts.body, version: row.version };
}

async function readRow(db: Db, weddingId: string, kind: EmailKind) {
  return db.from("email_texts").select(ROW_COLUMNS).eq("wedding_id", weddingId).eq("kind", kind).maybeSingle();
}

async function conflictFrom(db: Db, userId: string, row: Row | null): Promise<SaveResult> {
  return (await conflictResult(db, userId, conflictCurrent(row), row?.updated_by ?? null, row?.updated_at ?? null)) as SaveResult;
}

function okResult(kind: EmailKind, row: Row | null, written: boolean): SaveResult {
  return {
    ok: true,
    data: { version: row ? row.version : null, written, texts: resolveTexts(kind, row) },
  };
}

/** Failures by code, with the texts of this page (never the guests wording of `failure`). */
function toFailure(error: { code?: string; message?: string } | null): SaveResult {
  const infra = classifyDbError(error);
  if (infra === "paused") return { ok: false, code: "unreachable", message: ERROR_COPY.paused };
  if (infra === "unreachable") return { ok: false, code: "unreachable", message: ERROR_COPY.unreachable };
  const code = failure(error, ERROR_COPY.generic);
  const mapped = !code.ok ? code.code : "unknown";
  if (mapped === "forbidden") return { ok: false, code: "forbidden", message: ERROR_COPY.forbidden };
  if (mapped === "not_migrated" || mapped === "not_ready") {
    return { ok: false, code: "not_ready", message: ERROR_COPY.notReady };
  }
  return { ok: false, code: mapped === "busy" ? "busy" : "unknown", message: ERROR_COPY.generic };
}

/**
 * Saves one email's texts for the whole wedding (AC3, AC8-AC10).
 * - invalid input: `invalid[]`, nothing is written;
 * - no difference with the saved row (or no row and all defaults): nothing is written, `written: false` (PO-6);
 * - `version: null` = INSERT, and a clash (23505) is a CONFLICT, never an update;
 * - `version: n` = `versionedUpdate`; zero rows at the same version = 42501 (RLS).
 */
export async function saveEmailText(db: Db, userId: string, input: SaveInput): Promise<SaveResult> {
  const cleaned = cleanInput(input);
  if ("invalid" in cleaned) {
    return { ok: false, code: "invalid", message: ERROR_COPY.generic, invalid: cleaned.invalid };
  }
  const { stored } = cleaned;

  try {
    const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
    if (wedding.error) return toFailure(wedding.error);
    if (!wedding.data) return toFailure({ code: "42501" });
    const weddingId = wedding.data.id;

    // The permission is checked BEFORE the "no difference" shortcut: a non-partner never gets "saved".
    const allowed = await db.rpc("has_permission", {
      p_wedding_id: weddingId,
      p_area: "email_texts",
      p_action: "write",
    });
    if (allowed.error) return toFailure(allowed.error);
    if (allowed.data !== true) return toFailure({ code: "42501" });

    const current = await readRow(db, weddingId, input.kind);
    if (current.error) return toFailure(current.error);
    const row = (current.data as Row | null) ?? null;

    // No difference, no write: the version, the date and the author stay (PO-6, P9).
    if (row ? sameStored(rowStored(row), stored) : sameStored({ subject: null, greeting: null, body: null }, stored)) {
      return okResult(input.kind, row, false);
    }

    if (input.version === null) {
      if (row) return conflictFrom(db, userId, row);
      const inserted = await db
        .from("email_texts")
        .insert({ wedding_id: weddingId, kind: input.kind, ...stored })
        .select(ROW_COLUMNS)
        .single();
      if (!inserted.error) return okResult(input.kind, inserted.data as Row, true);
      if (inserted.error.code !== "23505") return toFailure(inserted.error);
      // The other partner saved first: the row exists now. Never an UPDATE here (AC10).
      const clash = await readRow(db, weddingId, input.kind);
      if (clash.error) return toFailure(clash.error);
      const winner = (clash.data as Row | null) ?? null;
      if (winner && sameStored(rowStored(winner), stored)) return okResult(input.kind, winner, false);
      return conflictFrom(db, userId, winner);
    }

    if (!row) return conflictFrom(db, userId, null);
    const result = await versionedUpdate(db, "email_texts", row.id, input.version, stored);
    if (!result.conflict) return okResult(input.kind, result.row as Row, true);
    const latest = (result.current as Row | null) ?? null;
    // The row is visible and still at the expected version: the UPDATE was refused by RLS, not a conflict.
    if (latest && latest.version === input.version) return toFailure({ code: "42501" });
    return conflictFrom(db, userId, latest);
  } catch (error) {
    if (error instanceof VersionedUpdateError) {
      return toFailure({ ...(error.code ? { code: error.code } : {}) });
    }
    // Only the fixed texts of `failure` come back (infra classes by code, never the error's own text).
    return toFailure(error instanceof Error ? error : null);
  }
}
