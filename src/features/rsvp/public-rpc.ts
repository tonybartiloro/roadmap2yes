import "server-only";
import { isMusicId, type MusicId } from "@/domain/invites/music";
import { isPaletteNumber, type PaletteNumber } from "@/domain/invites/styles";
import {
  pickInfo,
  type ImageSize,
  type ImageSlot,
  type WeddingPageInfo,
} from "@/domain/page/contract";
import { readSupabaseSecretKey } from "@/lib/app-config";
import { createAdminClient } from "@/lib/supabase/admin";
import { rsvpIpKey } from "./limiter";
import {
  isGiftKind,
  isGiftOp,
  isGiftUuid,
  pickGifts,
  pickOutcome,
  type PublicGifts,
  type RpcOutcome,
} from "./public/gifts";
import { pickProgramme, someoneComes, type PublicProgramme } from "./public/programme";
import { hashRsvpToken, isRsvpTokenShape } from "./token";

/**
 * The public RSVP edge to the database (ADR-0003, fifth scope of `admin.ts`): ONLY `rsvp_gate`,
 * `rsvp_page`, `rsvp_submit`, `rsvp_gift_choose`, `rsvp_programme`, `rsvp_info`,
 * `rsvp_info_image`, and for the test page `test_page` and `test_page_image` (read-only, by the
 * wedding id of an encrypted ticket), all `service_role`-only. Rules:
 *   - every result is a closed state; Postgres messages, codes, token, hash, IP and answers are
 *     NEVER returned or logged (REV-2: any error that is not `invalid_answers`, NUL included, is the
 *     generic `retry`);
 *   - a malformed token never reaches the DB (QA-15); a well-formed unknown one does (and counts);
 *   - `now` comes from the caller (`resolveNow()` on the request cookie, QA-1), never from the client;
 *   - no IP gives `p_ip_key: null`, passed explicitly (`rsvp_submit` has no default): no IP limit (P5).
 */

export type RsvpPerson = {
  id: string;
  first_name: string;
  last_name: string | null;
  category: "adult" | "child" | "infant";
  status: "yes" | "no" | null;
  diet: string[];
  diet_note: string | null;
  answered_at: string | null;
  /** Invited to the party only (FEAT-2026-012). Present only when true; absent = everything. */
  party_only?: boolean;
};

/** The response deadline as the guest sees it: `on` = "YYYY-MM-DD" (Europe/Rome day, last open day). */
export type RsvpDeadline = { on: string; closed: boolean };

/**
 * Exactly the AC3 data plus the deadline (AC10); the theme id is the gate's business (proxy), not the
 * page's. `deadline` is null with no deadline AND on the old schema, which has no such key (P12).
 */
export type RsvpPageData = {
  couple: [string | null, string | null];
  date: string | null;
  location: { name: string; comune: string | null } | null;
  deadline: RsvpDeadline | null;
  people: RsvpPerson[];
  /** The guests' gift list (FEAT-2026-016); null = off, empty, or old schema (no section). */
  gifts: PublicGifts | null;
  /** The invitation (FEAT-2026-026); null = not sent, no couple name, old schema or anything odd. */
  invitation: RsvpInvitation | null;
};

/** One event of the invitation, as the couple chose it. `phrase` null = the default one. */
export type RsvpInvitationPart = {
  style: string;
  palette: PaletteNumber;
  phrase: string | null;
  /** "HH:MM" or null. */
  time: string | null;
  /** The music of the opening; not there = none. */
  music?: MusicId;
};

/** `first` = which partner of `couple` ([A, B] as stored) comes first; `people` = guest ids in the order of the names. */
export type RsvpInvitation = {
  first: 1 | 2;
  people: string[];
  wedding: RsvpInvitationPart | null;
  party: RsvpInvitationPart | null;
};

/** One answer as the form sends it; `status: null` = no choice (nothing is written). */
export type RsvpAnswer = {
  id: string;
  status: "yes" | "no" | null;
  diet: string[];
  diet_note: string | null;
  seen_at: string | null;
};

export type GateResult = { blocked: boolean; retryAfterSeconds: number; themeId: string | null };

/** `neutral` = the one answer for every link that does not work; `retry` = infrastructure, try again. */
export type PageResult =
  { state: "ok"; page: RsvpPageData } | { state: "neutral" } | { state: "retry" };

export type SubmitResult =
  | { state: "ok"; people: RsvpPerson[]; changedMeanwhile: string[] }
  | { state: "neutral" }
  /** Responses are closed (AC11): nothing was written; `people` = what is saved. */
  | { state: "closed"; deadlineOn: string; people: RsvpPerson[] }
  | { state: "blocked"; retryAfterSeconds: number }
  | { state: "invalid" }
  | { state: "retry" };

/** `gifts` is null when the list went off (`list_off`) or emptied. `invalid` = bad item/op, never sent to the DB. */
export type GiftChoiceResult =
  | { state: "ok"; outcome: RpcOutcome; gifts: PublicGifts | null }
  | { state: "neutral" }
  | { state: "blocked"; retryAfterSeconds: number }
  | { state: "invalid" }
  | { state: "retry" };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

const DIET = ["vegetarian", "vegan", "gluten_free", "lactose_free"];
const strOrNull = (v: unknown): string | null | undefined =>
  v === null ? null : typeof v === "string" ? v : undefined;

/**
 * Defence in depth (REV-117): what leaves this module to the browser is rebuilt from the AC3 keys
 * only, so a key added to the SQL one day (email, side, table...) can never reach a page or a
 * server-action response. A malformed person is `null` (the caller answers `retry`).
 */
function pickPerson(raw: unknown): RsvpPerson | null {
  if (!isObj(raw)) return null;
  const { id, first_name, category, status, diet } = raw;
  const last = strOrNull(raw["last_name"]);
  const note = strOrNull(raw["diet_note"]);
  const answered = strOrNull(raw["answered_at"]);
  if (typeof id !== "string" || typeof first_name !== "string") return null;
  if (last === undefined || note === undefined || answered === undefined) return null;
  if (category !== "adult" && category !== "child" && category !== "infant") return null;
  if (status !== null && status !== "yes" && status !== "no") return null;
  if (!Array.isArray(diet)) return null;
  // Strict boolean; absent (old DB) = false. Only `true` is kept as a key.
  const partyOnly = raw["party_only"];
  if (partyOnly !== undefined && typeof partyOnly !== "boolean") return null;
  return {
    ...(partyOnly === true ? { party_only: true } : {}),
    id,
    first_name,
    last_name: last,
    category,
    status,
    diet: diet.filter((d): d is string => typeof d === "string" && DIET.includes(d)),
    diet_note: note,
    answered_at: answered,
  };
}

function pickPeople(raw: unknown): RsvpPerson[] | null {
  if (!Array.isArray(raw)) return null;
  const people = raw.map(pickPerson);
  return people.every((p): p is RsvpPerson => p !== null) ? people : null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** `undefined`/`null` = no deadline (null; old schema included); anything malformed = `undefined`. */
function pickDeadline(raw: unknown): RsvpDeadline | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (!isObj(raw)) return undefined;
  const { on, closed } = raw;
  if (typeof on !== "string" || !DAY.test(on) || typeof closed !== "boolean") return undefined;
  return { on, closed };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function pickPart(raw: unknown): RsvpInvitationPart | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (!isObj(raw)) return undefined;
  const { style, palette } = raw;
  const phrase = strOrNull(raw["phrase"]);
  const time = strOrNull(raw["time"]);
  if (typeof style !== "string" || phrase === undefined || time === undefined) return undefined;
  if (!isPaletteNumber(palette)) return undefined;
  if (time !== null && !TIME.test(time.slice(0, 5))) return undefined;
  // the extra of an extra: a track this app does not know is no music
  const music = isMusicId(raw["music"]) ? { music: raw["music"] } : {};
  return { style, palette, phrase, time: time === null ? null : time.slice(0, 5), ...music };
}

/**
 * Only the closed keys pass. Anything malformed is `null`, never an error: the page is then the one of
 * today (the invitation is an extra, it must not take the answers away).
 */
function pickInvitation(raw: unknown): RsvpInvitation | null {
  if (!isObj(raw)) return null;
  const { first, people } = raw;
  if (first !== 1 && first !== 2) return null;
  if (!Array.isArray(people) || !people.every((id) => typeof id === "string")) return null;
  const wedding = pickPart(raw["wedding"]);
  const party = pickPart(raw["party"]);
  if (wedding === undefined || party === undefined) return null;
  if (wedding === null && party === null) return null;
  return { first, people: [...(people as string[])], wedding, party };
}

/** `undefined` = malformed. */
function pickLocation(raw: unknown): RsvpPageData["location"] | undefined {
  if (raw === null || raw === undefined) return null;
  const comune = isObj(raw) ? strOrNull(raw["comune"]) : undefined;
  if (!isObj(raw) || typeof raw["name"] !== "string" || comune === undefined) return undefined;
  return { name: raw["name"], comune };
}

function pickPage(data: Obj): RsvpPageData | null {
  const people = pickPeople(data["people"]);
  const couple = data["couple"];
  if (!people || !Array.isArray(couple)) return null;
  const [a, b] = [strOrNull(couple[0]), strOrNull(couple[1])];
  const date = strOrNull(data["date"]);
  if (a === undefined || b === undefined || date === undefined) return null;
  const location = pickLocation(data["location"]);
  if (location === undefined) return null;
  const deadline = pickDeadline(data["deadline"]);
  if (deadline === undefined) return null;
  const gifts = pickGifts(data["gifts"]);
  if (gifts === undefined) return null;
  return {
    couple: [a, b],
    date,
    location,
    deadline,
    people,
    gifts,
    invitation: pickInvitation(data["invitation"]),
  };
}

function ipKeyFor(ip: string | null): string | null {
  return ip === null ? null : rsvpIpKey(readSupabaseSecretKey(), ip);
}

/** The only error that is forwarded as a state: a bad payload on a working link. */
function isInvalidAnswers(error: { code?: string; message?: string }): boolean {
  return error.code === "P0001" && error.message === "invalid_answers";
}

/**
 * Proxy step (AC10): is this IP blocked, and which theme does a working link have? `null` on any
 * failure or timeout (the proxy then lets the request through: the page decides anyway).
 */
export async function rsvpGate(input: {
  token: string;
  ip: string | null;
  now: Date;
  timeoutMs: number;
}): Promise<GateResult | null> {
  if (!isRsvpTokenShape(input.token)) return null;
  try {
    const { data, error } = await createAdminClient()
      .rpc("rsvp_gate", {
        p_token_hash: hashRsvpToken(input.token),
        p_ip_key: ipKeyFor(input.ip) ?? undefined,
        p_now: input.now.toISOString(),
      })
      .abortSignal(AbortSignal.timeout(input.timeoutMs));
    if (error || !isObj(data)) return null;
    const seconds = Number(data["retry_after_seconds"]);
    return {
      blocked: data["blocked"] === true,
      retryAfterSeconds: Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0,
      themeId: typeof data["theme_id"] === "string" ? data["theme_id"] : null,
    };
  } catch {
    return null;
  }
}

/** Page load (T7). A failed or odd answer is `retry`, never an exception and never a message. */
export async function rsvpLoadPage(input: {
  token: string;
  ip: string | null;
  now: Date;
  /** The proxy bounds the call (fail-open); the page does not. */
  timeoutMs?: number;
}): Promise<PageResult> {
  if (!isRsvpTokenShape(input.token)) return { state: "neutral" };
  try {
    const call = createAdminClient().rpc("rsvp_page", {
      p_token_hash: hashRsvpToken(input.token),
      p_ip_key: ipKeyFor(input.ip) ?? undefined,
      p_now: input.now.toISOString(),
    });
    const { data, error } = await (input.timeoutMs === undefined
      ? call
      : call.abortSignal(AbortSignal.timeout(input.timeoutMs)));
    if (error || !isObj(data)) return { state: "retry" };
    if (data["ok"] === false) return { state: "neutral" };
    if (data["ok"] !== true) return { state: "retry" };
    const page = pickPage(data);
    return page ? { state: "ok", page } : { state: "retry" };
  } catch {
    return { state: "retry" };
  }
}

/** The page never waits longer than this for the programme. */
export const PROGRAMME_TIMEOUT_MS = 3000;

/**
 * The programme of the day for one link (FEAT-2026-037), filtered by the database. Call it ONLY after
 * `rsvp_page` or `rsvp_submit` answered for the same link: those count the attempts, this one does not.
 * Nobody with a yes = no call. `null` = no section; `undefined` = NOT READ (error, missing function, timeout):
 * the page lives without it and the answers keep working (AC8). Only a fixed line is logged.
 */
export async function rsvpLoadProgramme(input: {
  token: string;
  people: readonly RsvpPerson[];
  now: Date;
}): Promise<PublicProgramme | null | undefined> {
  if (!isRsvpTokenShape(input.token) || !someoneComes(input.people)) return null;
  try {
    const { data, error } = await createAdminClient()
      .rpc("rsvp_programme", {
        p_token_hash: hashRsvpToken(input.token),
        p_now: input.now.toISOString(),
      })
      .abortSignal(AbortSignal.timeout(PROGRAMME_TIMEOUT_MS));
    if (!error && isObj(data)) {
      if (data["ok"] === false) return null;
      if (data["ok"] === true) return pickProgramme(data["programme"]);
    }
  } catch {
    // same as an error answer
  }
  console.error("[rsvp] programme:not_read");
  return undefined;
}

/** The wedding page never makes a guest wait longer than this. */
export const INFO_TIMEOUT_MS = 3000;

/**
 * What the couple wrote for the page (FEAT-2026-039), switched-on parts only. Call it ONLY after `rsvp_page`
 * answered for the same link: that one counts the attempts. `null` = not there or not read (old database,
 * error, timeout): the page is the one without it. Only a fixed line is logged.
 */
export async function rsvpLoadInfo(input: {
  token: string;
  now: Date;
}): Promise<WeddingPageInfo | null> {
  if (!isRsvpTokenShape(input.token)) return null;
  try {
    const { data, error } = await createAdminClient()
      .rpc("rsvp_info", {
        p_token_hash: hashRsvpToken(input.token),
        p_now: input.now.toISOString(),
      })
      .abortSignal(AbortSignal.timeout(INFO_TIMEOUT_MS));
    if (!error && isObj(data)) return data["ok"] === true ? pickInfo(data["info"]) : null;
  } catch {
    // same as an error answer
  }
  console.error("[rsvp] info:not_read");
  return null;
}

/** One photo of the page as JPEG bytes; `null` for every other case. A dead link counts against the IP. */
export async function rsvpLoadImage(input: {
  token: string;
  ip: string | null;
  slot: ImageSlot;
  size: ImageSize;
  stamp: string;
  now: Date;
}): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!isRsvpTokenShape(input.token)) return null;
  try {
    const { data, error } = await createAdminClient()
      .rpc("rsvp_info_image", {
        p_token_hash: hashRsvpToken(input.token),
        p_ip_key: ipKeyFor(input.ip) as string,
        p_slot: input.slot,
        p_size: input.size,
        p_stamp: input.stamp,
        p_now: input.now.toISOString(),
      })
      .abortSignal(AbortSignal.timeout(INFO_TIMEOUT_MS));
    if (!error && isObj(data)) {
      const bytes = data["ok"] === true ? data["data"] : null;
      return typeof bytes === "string" ? new Uint8Array(Buffer.from(bytes, "base64")) : null;
    }
  } catch {
    // same as an error answer
  }
  console.error("[rsvp] image:not_read");
  return null;
}

/** What a guest of the wedding would see now, for the test page. */
export type TestPageRead = Pick<RsvpPageData, "date" | "location" | "deadline" | "gifts"> & {
  info: WeddingPageInfo;
  /** The one of who says yes; null = none. */
  programme: PublicProgramme | null;
  /** The card of the photos, as `photo_card` gives it; null = switched off. */
  photos: { state: PhotoState; opensOn: string | null; gallery: boolean } | null;
};

const PHOTO_STATES = ["not_open", "open", "stopped", "closed", "unavailable"] as const;
type PhotoState = (typeof PHOTO_STATES)[number];

function pickPhotos(raw: unknown): TestPageRead["photos"] {
  if (!isObj(raw)) return null;
  const state = PHOTO_STATES.find((s) => s === raw["state"]);
  return state
    ? { state, opensOn: strOrNull(raw["opens_on"]) ?? null, gallery: isObj(raw["gallery"]) }
    : null;
}

/**
 * The test page of "Manda una prova" (FEAT-2026-039). The wedding id comes ONLY from a ticket already opened by
 * the server. `null` = not read (database without the function, error, timeout): the page is the one from the
 * ticket alone. Only a fixed line is logged.
 */
export async function rsvpLoadTestPage(input: {
  weddingId: string;
  party: boolean;
  now: Date;
}): Promise<TestPageRead | null> {
  try {
    const { data, error } = await createAdminClient()
      .rpc("test_page", {
        p_wedding: input.weddingId,
        p_party: input.party,
        p_now: input.now.toISOString(),
      })
      .abortSignal(AbortSignal.timeout(INFO_TIMEOUT_MS));
    if (!error && isObj(data)) {
      if (data["ok"] !== true) return null;
      const date = strOrNull(data["date"]);
      const location = pickLocation(data["location"]);
      const deadline = pickDeadline(data["deadline"]);
      const gifts = pickGifts(data["gifts"]);
      if (
        date !== undefined &&
        location !== undefined &&
        deadline !== undefined &&
        gifts !== undefined
      ) {
        return {
          date,
          location,
          deadline,
          gifts,
          info: pickInfo(data["info"]),
          programme: pickProgramme(data["programme"]),
          photos: pickPhotos(data["photos"]),
        };
      }
    }
  } catch {
    // same as an error answer
  }
  console.error("[rsvp] test:not_read");
  return null;
}

/** One photo of the page for the test, as `rsvpLoadImage`. */
export async function rsvpLoadTestImage(input: {
  weddingId: string;
  slot: ImageSlot;
  size: ImageSize;
  stamp: string;
}): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const { data, error } = await createAdminClient()
      .rpc("test_page_image", {
        p_wedding: input.weddingId,
        p_slot: input.slot,
        p_size: input.size,
        p_stamp: input.stamp,
      })
      .abortSignal(AbortSignal.timeout(INFO_TIMEOUT_MS));
    if (!error && isObj(data)) {
      const bytes = data["ok"] === true ? data["data"] : null;
      return typeof bytes === "string" ? new Uint8Array(Buffer.from(bytes, "base64")) : null;
    }
  } catch {
    // same as an error answer
  }
  console.error("[rsvp] test:not_read");
  return null;
}

/**
 * One action on the gift list (FEAT-2026-016). Item id and `op` are validated BEFORE any DB call
 * (SEC-3); every DB error, `invalid_choice` and `invalid_key` included, is the generic `retry`;
 * nothing (token, item id, message) is returned or logged.
 */
export async function rsvpGiftChoose(input: {
  token: string;
  ip: string | null;
  itemId: string;
  op: string;
  /** The kind the page showed; a mismatch (the couple changed it) answers `gone` (stale page). */
  kind: string;
  now: Date;
}): Promise<GiftChoiceResult> {
  if (!isRsvpTokenShape(input.token)) return { state: "neutral" };
  if (!isGiftUuid(input.itemId) || !isGiftOp(input.op) || !isGiftKind(input.kind)) {
    return { state: "invalid" };
  }
  try {
    const { data, error } = await createAdminClient().rpc("rsvp_gift_choose", {
      p_token_hash: hashRsvpToken(input.token),
      // No default in SQL: an absent IP is an explicit null (no per-IP limit).
      p_ip_key: ipKeyFor(input.ip) as string,
      p_item_id: input.itemId,
      p_op: input.op,
      p_kind: input.kind,
      p_now: input.now.toISOString(),
    });
    if (error || !isObj(data)) return { state: "retry" };
    if (data["ok"] === true) {
      const outcome = pickOutcome(data["outcome"]);
      const gifts = pickGifts(data["gifts"]);
      return outcome && gifts !== undefined ? { state: "ok", outcome, gifts } : { state: "retry" };
    }
    if (data["blocked"] === true) {
      const seconds = Number(data["retry_after_seconds"]);
      return {
        state: "blocked",
        retryAfterSeconds: Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0,
      };
    }
    return data["ok"] === false ? { state: "neutral" } : { state: "retry" };
  } catch {
    return { state: "retry" };
  }
}

/** Submit (T7). `answers` is passed as is: the DB validates it as a whole before writing anything. */
export async function rsvpSubmit(input: {
  token: string;
  ip: string | null;
  answers: RsvpAnswer[];
  now: Date;
}): Promise<SubmitResult> {
  if (!isRsvpTokenShape(input.token)) return { state: "neutral" };
  try {
    const { data, error } = await createAdminClient().rpc("rsvp_submit", {
      p_token_hash: hashRsvpToken(input.token),
      // No default in SQL: an absent IP is an explicit null (no per-IP limit). The generated type
      // says `string`; the SQL parameter accepts null.
      p_ip_key: ipKeyFor(input.ip) as string,
      p_answers: input.answers,
      p_now: input.now.toISOString(),
    });
    if (error) return isInvalidAnswers(error) ? { state: "invalid" } : { state: "retry" };
    if (!isObj(data)) return { state: "retry" };
    if (data["ok"] === true) {
      const changed = data["changed_meanwhile"];
      const people = pickPeople(data["people"]);
      if (!people || !Array.isArray(changed)) return { state: "retry" };
      return {
        state: "ok",
        people,
        changedMeanwhile: changed.filter((id): id is string => typeof id === "string"),
      };
    }
    if (data["closed"] === true) {
      const deadline = pickDeadline(data["deadline"]);
      const people = pickPeople(data["people"]);
      if (!deadline || !people) return { state: "retry" };
      return { state: "closed", deadlineOn: deadline.on, people };
    }
    if (data["blocked"] === true) {
      const seconds = Number(data["retry_after_seconds"]);
      return {
        state: "blocked",
        retryAfterSeconds: Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0,
      };
    }
    return data["ok"] === false ? { state: "neutral" } : { state: "retry" };
  } catch {
    return { state: "retry" };
  }
}
