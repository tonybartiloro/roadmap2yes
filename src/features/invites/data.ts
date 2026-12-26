import type { InviteEvent, MusicId, TextField } from "@/domain/invites";
import {
  DEFAULT_PALETTE,
  DEFAULT_STYLE,
  STYLES,
  TEXT_FIELDS,
  isMusicId,
  isPaletteNumber,
  isStyleId,
  isTime,
  placeLabel,
} from "@/domain/invites";
import type { Db } from "@/features/guests/data";
import { allPages, PageReadError } from "@/lib/supabase/all-pages";
import type { Json } from "@/lib/supabase/database.types";

/**
 * Couple side of the invitation (FEAT-2026-026, T11): reads of the choices, texts and what the invitation needs
 * (date, place, which links are open), and the two saves. The USER'S client only: RLS and the DEFINER functions of
 * M2 decide. Nothing here imports Next.js; no result carries a database message or a text the couple wrote.
 */

export type FirstPartner = 1 | 2;

export type InviteSettings = Readonly<{
  weddingStyle: string;
  weddingPalette: number;
  partyStyle: string;
  partyPalette: number;
  /** `HH:MM` or null (no line on the invitation). */
  ceremonyTime: string | null;
  partyTime: string | null;
  firstPartner: FirstPartner;
  /** Of the opening; null = "Nessuna musica". */
  weddingMusic: MusicId | null;
  partyMusic: MusicId | null;
  saveTheDateMusic: MusicId | null;
  /** 0 = nothing saved yet. */
  version: number;
}>;

export const DEFAULT_SETTINGS: InviteSettings = {
  weddingStyle: DEFAULT_STYLE.wedding,
  weddingPalette: DEFAULT_PALETTE,
  partyStyle: DEFAULT_STYLE.party,
  partyPalette: DEFAULT_PALETTE,
  ceremonyTime: null,
  partyTime: null,
  firstPartner: 1,
  weddingMusic: null,
  partyMusic: null,
  saveTheDateMusic: null,
  version: 0,
};

/** Fields of `invite_settings_save`; a missing key stays, `null` goes back to the default. */
export type SettingsPatch = Partial<{
  wedding_style: string;
  wedding_palette: number;
  party_style: string;
  party_palette: number;
  ceremony_time: string | null;
  party_time: string | null;
  first_partner: FirstPartner;
  wedding_music: MusicId | null;
  party_music: MusicId | null;
  save_the_date_music: MusicId | null;
}>;

/** The texts the couple edits: the phrase in Aspetto; chat, subject and email in Messaggi. */
export type EditableText = TextField;
export type SavedText = Readonly<{ value: string | null; version: number }>;
export type InviteTexts = Readonly<Record<InviteEvent, Readonly<Record<EditableText, SavedText>>>>;

const NO_TEXT: SavedText = { value: null, version: 0 };
const NONE_SAVED = { phrase: NO_TEXT, chat: NO_TEXT, subject: NO_TEXT, email: NO_TEXT };
export const NO_TEXTS: InviteTexts = { wedding: NONE_SAVED, party: NONE_SAVED };

export type InvitesData = Readonly<{
  settings: InviteSettings;
  texts: InviteTexts;
  /** `YYYY-MM-DD` of a fixed date; null when none is chosen or only a period (BR4). */
  date: string | null;
  datePeriod: boolean;
  /** Name and town of the chosen location, or null (BR3). */
  place: string | null;
  /** Links the invitation was SENT on (`sentOnLink`, plus `withCopies`): one only opened by "Scarica il video" is not here. */
  openLinkIds: readonly string[];
}>;

const NOT_MIGRATED = new Set(["42P01", "PGRST205", "PGRST202", "42703"]);

export class InvitesLoadError extends Error {
  constructor() {
    super("Inviti: lettura non riuscita");
    this.name = "InvitesLoadError";
  }
}

/** Reads the choices as the function of the database returns them (also defaults, `version` 0). */
export function parseSettings(raw: unknown): InviteSettings | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return null;
  const wedding = r["wedding_style"];
  const party = r["party_style"];
  const time = (v: unknown): string | null => (isTime(v) ? v.slice(0, 5) : null);
  // an app older than its database, or the other way round: a track it does not know is none, the rest stays
  const music = (v: unknown): MusicId | null => (isMusicId(v) ? v : null);
  if (!isStyleId(wedding) || STYLES[wedding].event !== "wedding") return null;
  if (!isStyleId(party) || STYLES[party].event !== "party") return null;
  if (!isPaletteNumber(r["wedding_palette"]) || !isPaletteNumber(r["party_palette"])) return null;
  if (r["first_partner"] !== 1 && r["first_partner"] !== 2) return null;
  if (typeof r["version"] !== "number") return null;
  return {
    weddingStyle: wedding,
    weddingPalette: r["wedding_palette"],
    partyStyle: party,
    partyPalette: r["party_palette"],
    ceremonyTime: time(r["ceremony_time"]),
    partyTime: time(r["party_time"]),
    firstPartner: r["first_partner"],
    weddingMusic: music(r["wedding_music"]),
    partyMusic: music(r["party_music"]),
    saveTheDateMusic: music(r["save_the_date_music"]),
    version: r["version"],
  };
}

/** The mark is written with the share, a moment after it (`clock_timestamp` against `now`), waits included. */
const SAME_SEND_MS = 60_000;

/**
 * Whether the invitation left on a link (REV3-7). `rsvp_mark_shared` of release 2 and every send with a copy write
 * "Condiviso" and the mark together; "Scarica il video" writes only the mark. So: shared, and the first mark is not
 * later than that share. A link of before the invitations, only opened since, has its mark after its share.
 * Known and left so: "Condiviso" written while no partner had a name, on a link a download had opened before, counts
 * as sent; nothing in the database tells it from a send of release 2.
 */
export function sentOnLink(link: { shared_at: string | null; invite_marks: readonly string[] | null }): boolean {
  const first = link.invite_marks?.[0];
  return Boolean(link.shared_at && first) && Date.parse(first!) <= Date.parse(link.shared_at!) + SAME_SEND_MS;
}

/**
 * A link with a copy on it was sent on, whatever its marks say: it keeps only the last ten, and many downloads can push
 * out the one of the send (REV3-7). `copies`: the last send of every person, already read by the page.
 */
export function withCopies(state: InvitesData, copies: readonly { linkId: string | null }[]): InvitesData {
  const ids = new Set(state.openLinkIds);
  for (const { linkId } of copies) if (linkId !== null) ids.add(linkId);
  return ids.size === state.openLinkIds.length ? state : { ...state, openLinkIds: [...ids] };
}

/** The chosen date and location: the first step of `readDateAndPlace`, also for the save the date. */
export const chosenDateAndPlace = (db: Db) =>
  db.from("decisions").select("key, chosen_option_id").in("key", ["date", "location"]).eq("status", "taken");

/** The fixed date and the location behind the choices of `chosenDateAndPlace`. */
export async function readDateAndPlace(db: Db, decisions: readonly { key: string; chosen_option_id: string | null }[]) {
  const chosen = new Map(decisions.map((d) => [d.key, d.chosen_option_id]));
  const dateOption = chosen.get("date") ?? null;
  const placeOption = chosen.get("location") ?? null;
  const [scenario, location] = await Promise.all([
    dateOption ? db.from("date_scenarios").select("kind, date_from").eq("option_id", dateOption).maybeSingle() : null,
    placeOption ? db.from("decision_options").select("title, comune").eq("id", placeOption).maybeSingle() : null,
  ]);
  if (scenario?.error || location?.error) throw new InvitesLoadError();
  return {
    /** `YYYY-MM-DD` of a fixed date; null when none is chosen or only a period. */
    date: scenario?.data?.kind === "fixed" ? scenario.data.date_from : null,
    datePeriod: scenario?.data?.kind === "period",
    location: location?.data ?? null,
  };
}

/** The choices, texts and what the invitation needs; `null` while the database has no M2 (the tab stays away). */
export async function loadInvites(db: Db): Promise<InvitesData | null> {
  const [settings, texts, decisions, marked] = await Promise.all([
    db.from("invite_settings").select("*").maybeSingle(),
    db.from("invite_texts").select("event, field, value, version").in("field", [...TEXT_FIELDS]),
    chosenDateAndPlace(db),
    // the links outgrow one response of the API: paged, with a unique order, as every other read of the list
    allPages((from, to) =>
      db.from("rsvp_links").select("id, shared_at, invite_marks").not("invite_at", "is", null).is("revoked_at", null).order("id").range(from, to),
    ).then(
      (data) => ({ data, error: null }),
      (error: unknown) => ({ data: null, error: { code: error instanceof PageReadError ? error.code : undefined } }),
    ),
  ]);
  for (const result of [settings, texts, decisions, marked]) {
    if (result.error) {
      if (result.error.code && NOT_MIGRATED.has(result.error.code)) return null;
      throw new InvitesLoadError();
    }
  }
  const { date, datePeriod, location } = await readDateAndPlace(db, decisions.data ?? []);

  const saved: Record<InviteEvent, Record<EditableText, SavedText>> = {
    wedding: { ...NO_TEXTS.wedding },
    party: { ...NO_TEXTS.party },
  };
  for (const row of texts.data ?? []) {
    const field = TEXT_FIELDS.find((name) => name === row.field);
    if ((row.event === "wedding" || row.event === "party") && field) {
      saved[row.event][field] = { value: row.value, version: row.version };
    }
  }
  const row = settings.data;
  return {
    settings: row
      ? (parseSettings({
          wedding_style: row.wedding_style,
          wedding_palette: row.wedding_palette,
          party_style: row.party_style,
          party_palette: row.party_palette,
          ceremony_time: row.ceremony_time,
          party_time: row.party_time,
          first_partner: row.first_partner,
          wedding_music: row.wedding_music,
          party_music: row.party_music,
          save_the_date_music: row.save_the_date_music,
          version: row.version,
        }) ?? DEFAULT_SETTINGS)
      : DEFAULT_SETTINGS,
    texts: saved,
    date,
    datePeriod,
    place: location ? placeLabel(location.title, location.comune) : null,
    openLinkIds: (marked.data ?? []).filter(sentOnLink).map((l) => l.id),
  };
}

// ---------------------------------------------------------------- writes

export const SAVE_ERROR = "Non sono riuscito a salvare. Riprova.";
const FORBIDDEN = "Non hai il permesso di cambiare gli inviti.";

export type SaveFailure =
  | { ok: false; code: "changed_elsewhere" }
  | { ok: false; code: "invalid_text"; field: string; reason: string }
  | { ok: false; code: "forbidden" | "session" | "error"; message: string };

export type SaveSettingsResult = { ok: true; settings: InviteSettings } | SaveFailure;
export type SaveTextResult = { ok: true; value: string | null; version: number } | SaveFailure;

type DbError = { code?: string; message?: string; details?: string } | null;

function failure(error: DbError): SaveFailure {
  if (error?.code === "42501") return { ok: false, code: "forbidden", message: FORBIDDEN };
  if (error?.code === "P0001" && error.message === "changed_elsewhere") return { ok: false, code: "changed_elsewhere" };
  if (error?.code === "P0001" && error.message === "invalid_text") {
    const [field = "", reason = ""] = (error.details ?? "").split(":");
    return { ok: false, code: "invalid_text", field, reason };
  }
  return { ok: false, code: "error", message: SAVE_ERROR };
}

/** `invite_settings_save`: `version` is the one the person saw (0 = nothing saved yet). */
export async function saveSettings(db: Db, version: number, patch: SettingsPatch): Promise<SaveSettingsResult> {
  const result = await db.rpc("invite_settings_save", { p_expected_version: version, p_fields: patch as Json });
  if (result.error) return failure(result.error);
  const settings = parseSettings(result.data);
  return settings ? { ok: true, settings } : { ok: false, code: "error", message: SAVE_ERROR };
}

/** `invite_text_save`: empty or null = the default text. */
export async function saveText(
  db: Db,
  input: { event: InviteEvent; field: EditableText; version: number; value: string | null },
): Promise<SaveTextResult> {
  const result = await db.rpc("invite_text_save", {
    p_event: input.event,
    p_field: input.field,
    p_expected_version: input.version,
    // generated types say `string` for every argument; the function accepts null
    p_value: input.value as string,
  });
  const body = result.data as { value?: unknown; version?: unknown } | null;
  if (result.error) return failure(result.error);
  if (!body || typeof body.version !== "number" || !(body.value === null || typeof body.value === "string")) {
    return { ok: false, code: "error", message: SAVE_ERROR };
  }
  return { ok: true, value: body.value, version: body.version };
}
