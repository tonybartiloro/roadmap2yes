import { coupleNames, isPaletteNumber, isStyleId, type InviteEvent, type PaletteNumber, type StyleId } from "@/domain/invites";
import { cleanTown, type SaveTheDateCard, type SentSaveTheDate } from "@/domain/invites/save-the-date";
import { nameBook, type PartnerRow } from "@/features/decisions/model";
import type { Db } from "@/features/guests/data";
import { displayName } from "@/lib/display-name";
import { chosenDateAndPlace, DEFAULT_SETTINGS, parseSettings, readDateAndPlace } from "../data";

/**
 * Save the date (FEAT-2026-028): what the sheet and the summary read, and the two writes of the archive. The USER'S
 * client only: RLS and the database functions decide. Nothing here logs, and no result carries a database message.
 */

export const STEP_KEY = "save-the-date";

export type SaveTheDateLook = Readonly<{ style: StyleId; palette: PaletteNumber }>;

export type SaveTheDateData = Readonly<{
  /** `userId:weddingId`, for the drafts kept on the phone. */
  scope: string;
  /** In the order chosen for the invitations; empty = no name written. */
  couple: readonly string[];
  /** `YYYY-MM-DD` of a fixed date. */
  date: string | null;
  datePeriod: boolean;
  town: string | null;
  /** Style and colours chosen for the invitations: where the card starts (AC3). */
  looks: Readonly<Record<InviteEvent, SaveTheDateLook>>;
  cards: readonly SentSaveTheDate[];
  /** First names by user id. */
  senders: Readonly<Record<string, string>>;
  /** The step still to do; null when done, removed, or this person cannot complete it (AC11). */
  step: Readonly<{ id: string; version: number }> | null;
}>;

const NOT_MIGRATED = new Set(["42P01", "PGRST205"]);

export class SaveTheDateLoadError extends Error {
  constructor() {
    super("Save the date: lettura non riuscita");
    this.name = "SaveTheDateLoadError";
  }
}

/** Everything above; `null` while the database has no archive (the entry point stays away, plan Solution 8). */
export async function loadSaveTheDate(db: Db): Promise<SaveTheDateData | null> {
  const [sent, decisions, settings, partners, wedding, claims] = await Promise.all([
    // at most 500 rows for a wedding, under the 1000 of one response
    db.from("sent_save_the_dates").select("*").order("sent_at", { ascending: false }).order("id"),
    chosenDateAndPlace(db),
    db.from("invite_settings").select("*").maybeSingle(),
    db.from("wedding_partners").select("user_id, slot, first_name, last_name, label"),
    db.from("weddings").select("id").limit(1).maybeSingle(),
    db.auth.getClaims(),
  ]);
  if (sent.error?.code && NOT_MIGRATED.has(sent.error.code)) return null;
  if (sent.error || decisions.error || settings.error || partners.error || wedding.error || !wedding.data) {
    throw new SaveTheDateLoadError();
  }

  const [{ date, datePeriod, location }, allowed, task] = await Promise.all([
    readDateAndPlace(db, decisions.data ?? []),
    db.rpc("has_permission", { p_wedding_id: wedding.data.id, p_area: "tasks", p_action: "write" }),
    db.from("tasks").select("id, version").eq("template_key", STEP_KEY).eq("status", "todo").is("deleted_at", null).limit(1),
  ]);

  const rows = partners.data ?? [];
  const nameOf = (slot: string) => {
    const row = rows.find((p) => p.slot === slot);
    return displayName(row ? { firstName: row.first_name, label: row.label } : null, "") || null;
  };
  const book = nameBook(rows as PartnerRow[], "");
  const row = settings.data;
  const chosen = (row ? parseSettings(row) : null) ?? DEFAULT_SETTINGS;
  const step = allowed.data === true ? (task.data?.[0] ?? null) : null;

  return {
    scope: `${claims.data?.claims?.sub ?? ""}:${wedding.data.id}`,
    couple: coupleNames(nameOf("A"), nameOf("B"), chosen.firstPartner),
    date,
    datePeriod,
    town: cleanTown(location?.comune),
    looks: {
      wedding: { style: chosen.weddingStyle as StyleId, palette: chosen.weddingPalette as PaletteNumber },
      party: { style: chosen.partyStyle as StyleId, palette: chosen.partyPalette as PaletteNumber },
    },
    cards: (sent.data ?? []).flatMap((c) =>
      isStyleId(c.style) && isPaletteNumber(c.palette)
        ? [
            {
              id: c.id,
              channel: c.channel === "video" ? ("video" as const) : ("message" as const),
              event: c.event === "party" ? ("party" as const) : ("wedding" as const),
              style: c.style,
              palette: c.palette,
              couple: c.couple,
              date: c.date,
              town: c.town,
              phrase: c.phrase,
              message: c.message,
              sentAt: c.sent_at,
              sentBy: c.sent_by,
            },
          ]
        : [],
    ),
    senders: Object.fromEntries(rows.flatMap((p) => (p.user_id ? [[p.user_id, book.nameOf(p.user_id)]] : []))),
    step: step ? { id: step.id, version: step.version } : null,
  };
}

// ---------------------------------------------------------------- writes

export const MARK_ERROR = "Non sono riuscito a segnare l'invio. Riprova: non si raddoppia.";
export const UNMARK_ERROR = "Non sono riuscito ad annullare. Riprova.";

/** `final`: the database will never take this card. */
export type MarkResult = { ok: true; sentAt: string } | { ok: false; message: string; final?: true };
const REFUSED = "Questa cartolina non si può segnare tra i mandati. Il messaggio può essere partito lo stesso.";
export type UnmarkResult = { ok: true } | { ok: false; message: string };

type DbError = { code?: string; message?: string };

function refusal(error: DbError, fallback: string): { ok: false; message: string } {
  if (error.code === "42501") return { ok: false, message: "Non hai il permesso di segnare gli invii." };
  if (error.message === "too_many_sent") {
    return { ok: false, message: "Avete già 500 invii segnati: togline qualcuno con Annulla." };
  }
  return { ok: false, message: fallback };
}

/** `save_the_date_mark_sent`: the same `id` again writes nothing more. */
export async function markSaveTheDate(db: Db, id: string, card: SaveTheDateCard): Promise<MarkResult> {
  const { data, error } = await db.rpc("save_the_date_mark_sent", { p_id: id, p_card: { ...card, couple: [...card.couple] } });
  if (error?.message === "invalid_card") return { ok: false, message: REFUSED, final: true };
  if (error) return refusal(error, MARK_ERROR);
  const sentAt = (data as { sent_at?: unknown } | null)?.sent_at;
  return typeof sentAt === "string" ? { ok: true, sentAt } : { ok: false, message: MARK_ERROR };
}

export async function unmarkSaveTheDate(db: Db, id: string): Promise<UnmarkResult> {
  const { error } = await db.rpc("save_the_date_unmark_sent", { p_id: id });
  return error ? refusal(error, UNMARK_ERROR) : { ok: true };
}
