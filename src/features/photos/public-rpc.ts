import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { LinkPerson, MediaKind, PageState, PreviewSize } from "./contract";
import { hashPhotoToken, isPhotoTokenShape } from "./tokens";

/**
 * Eighth scope of the secret key (ADR-0017): the RPCs behind the guest's page and the byte routes, all
 * `service_role`-only. RPCs only, never a table (pinned by `tests/unit/photos-scope.test.ts`). What leaves this
 * module is rebuilt from closed keys; no message, token, hash or name is logged. `device` and `ipKey` are
 * already digests (`device.ts`), `now` comes from the server's clock.
 */
type Obj = Record<string, unknown>;
type Answer = { data: unknown; error: { code?: string } | null };

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strOrNull = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** The database is behind the code (release window): the function does not exist yet. */
const isMissing = (error: { code?: string }) => error.code === "PGRST202" || error.code === "42883";

/** `null` = no usable answer (infrastructure): the caller says "retry". */
async function run(call: PromiseLike<Answer>): Promise<unknown> {
  try {
    const { data, error } = await call;
    return error ? null : data;
  } catch {
    return null;
  }
}
const runObj = async (call: PromiseLike<Answer>): Promise<Obj | null> => {
  const data = await run(call);
  return isObj(data) ? data : null;
};

/** The generated types do not mark nullable arguments. */
const nullable = <T>(value: T | null) => value as T;

type Base = { token: string; ipKey: string | null; now: Date };

export async function photoGate(
  input: Base & { timeoutMs: number },
): Promise<{ blocked: boolean; retryAfterSeconds: number; themeId: string | null } | null> {
  if (!isPhotoTokenShape(input.token)) return null;
  try {
    const { data, error } = await createAdminClient()
      .rpc("photo_gate", {
        p_token_hash: hashPhotoToken(input.token),
        p_ip_key: nullable(input.ipKey),
        p_now: input.now.toISOString(),
      })
      .abortSignal(AbortSignal.timeout(input.timeoutMs));
    // Without the tables no address works.
    if (error) {
      return isMissing(error) ? { blocked: false, retryAfterSeconds: 0, themeId: null } : null;
    }
    if (!isObj(data)) return null;
    return {
      blocked: data["blocked"] === true,
      retryAfterSeconds: Math.max(0, Math.ceil(num(data["retry_after_seconds"]))),
      themeId: strOrNull(data["theme_id"]),
    };
  } catch {
    return null;
  }
}

export type RawFile = {
  id: string;
  kind: MediaKind;
  state: "uploading" | "ready";
  bytes: number;
  at: string;
  fingerprint: string;
  preview: boolean;
  large: boolean;
};

export type RawPage = {
  trial: boolean;
  state: PageState;
  opensOn: string | null;
  closesOn: string | null;
  couple: [string | null, string | null];
  date: string | null;
  themeId: string | null;
  style: string | null;
  palette: number | null;
  allowVideos: boolean;
  maxPhotoBytes: number;
  maxVideoBytes: number;
  maxGuestBytes: number;
  spaceLeft: number;
  /** The photos of everybody are shown (AC10). Null = no, or the database is older: the page of release 1. */
  gallery: { lastDay: string | null } | null;
  /** The couple's total is used up. */
  full: boolean;
  me: {
    name: string;
    blocked: boolean;
    notice: boolean;
    spaceLeft: number;
    files: RawFile[];
  } | null;
  /** Opened with a personal link: who of it said yes. Missing = the QR or the trial. */
  via?: "link";
  people?: LinkPerson[];
};

const STATES: readonly string[] = ["not_open", "open", "stopped", "closed", "unavailable"];

function pickFile(raw: unknown): RawFile {
  const f = isObj(raw) ? raw : {};
  return {
    id: str(f["id"]),
    kind: f["kind"] === "video" ? "video" : "photo",
    state: f["state"] === "uploading" ? "uploading" : "ready",
    bytes: num(f["bytes"]),
    at: str(f["at"]),
    fingerprint: str(f["fingerprint"]),
    preview: f["preview"] === true,
    large: f["large"] === true,
  };
}

const pickPeople = (raw: unknown): LinkPerson[] =>
  (Array.isArray(raw) ? raw : []).flatMap((p) =>
    isObj(p) && typeof p["id"] === "string" && typeof p["name"] === "string"
      ? [{ id: p["id"], name: p["name"] }]
      : [],
  );

function pickPage(data: Obj): RawPage | null {
  const couple = data["couple"];
  const me = data["me"];
  if (!STATES.includes(str(data["state"])) || !Array.isArray(couple)) return null;
  return {
    trial: data["trial"] === true,
    state: data["state"] as PageState,
    opensOn: strOrNull(data["opens_on"]),
    closesOn: strOrNull(data["closes_on"]),
    couple: [strOrNull(couple[0]), strOrNull(couple[1])],
    date: strOrNull(data["date"]),
    themeId: strOrNull(data["theme_id"]),
    style: strOrNull(data["style"]),
    palette: typeof data["palette"] === "number" ? data["palette"] : null,
    allowVideos: data["allow_videos"] === true,
    maxPhotoBytes: num(data["max_photo_bytes"]),
    maxVideoBytes: num(data["max_video_bytes"]),
    maxGuestBytes: num(data["max_guest_bytes"]),
    spaceLeft: num(data["space_left"]),
    full: data["full"] === true,
    gallery: isObj(data["gallery"]) ? { lastDay: strOrNull(data["gallery"]["last_day"]) } : null,
    me: isObj(me)
      ? {
          name: str(me["name"]),
          blocked: me["blocked"] === true,
          notice: me["notice"] === true,
          spaceLeft: num(me["space_left"]),
          files: Array.isArray(me["files"]) ? me["files"].map(pickFile) : [],
        }
      : null,
    ...(data["via"] === "link" ? { via: "link" as const, people: pickPeople(data["people"]) } : {}),
  };
}

export async function photoPage(
  input: Base & { device: string | null; timeoutMs?: number },
): Promise<{ state: "ok"; page: RawPage } | { state: "neutral" } | { state: "retry" }> {
  if (!isPhotoTokenShape(input.token)) return { state: "neutral" };
  try {
    const call = createAdminClient().rpc("photo_page", {
      p_token_hash: hashPhotoToken(input.token),
      p_ip_key: nullable(input.ipKey),
      p_device_hash: nullable(input.device),
      p_now: input.now.toISOString(),
    });
    const { data, error } = await (input.timeoutMs === undefined
      ? call
      : call.abortSignal(AbortSignal.timeout(input.timeoutMs)));
    if (error) return { state: isMissing(error) ? "neutral" : "retry" };
    if (!isObj(data)) return { state: "retry" };
    if (data["ok"] === false) return { state: "neutral" };
    const page = data["ok"] === true ? pickPage(data) : null;
    return page ? { state: "ok", page } : { state: "retry" };
  } catch {
    return { state: "retry" };
  }
}

// ------------------------------------------------------------------------------------------ how often, how much

/** One call of a phone and an IP. `false` = too many; `null` = no answer. */
export async function photoHit(input: {
  op: "start" | "next" | "finish" | "cancel";
  device: string | null;
  ipKey: string | null;
  now: Date;
}): Promise<boolean | null> {
  const data = await run(
    createAdminClient().rpc("photo_hit", {
      p_op: input.op,
      p_device_hash: nullable(input.device),
      p_ip_key: nullable(input.ipKey),
      p_now: input.now.toISOString(),
    }),
  );
  return typeof data === "boolean" ? data : null;
}

/** A service that did not answer a phone: whether to mark it, and whether this file moves on. null = no answer. */
export async function photoServiceTrouble(
  input: Own & { gone: boolean },
): Promise<{ mark: boolean; move: boolean } | null> {
  const data = await runObj(
    createAdminClient().rpc("photo_service_trouble", {
      p_id: input.id,
      p_device_hash: input.device,
      p_gone: input.gone,
      p_now: input.now.toISOString(),
    }),
  );
  return data ? { mark: data["mark"] === true, move: data["move"] === true } : null;
}

export type GuestTake = "ok" | "file" | "phone" | "budget" | "gone";

/** Bytes a guest makes us carry, counted before they move. `null` = no answer: nothing is sent. */
export async function photoGuestTake(
  id: string,
  what: "relay" | "s" | "m" | "view",
  bytes: number,
  now: Date,
): Promise<GuestTake | null> {
  const data = await run(
    createAdminClient().rpc("photo_guest_take", {
      p_id: id,
      p_what: what,
      p_bytes: bytes,
      p_now: now.toISOString(),
    }),
  );
  return typeof data === "string" ? (data as GuestTake) : null;
}

// ------------------------------------------------------------------------------------------ uploads

export function photoIdentify(
  input: Base & { device: string; name: string; notice: boolean },
): Promise<Obj | null> {
  return runObj(
    createAdminClient().rpc("photo_identify", {
      p_token_hash: hashPhotoToken(input.token),
      p_ip_key: nullable(input.ipKey),
      p_device_hash: input.device,
      p_name: input.name,
      p_notice: input.notice,
      p_now: input.now.toISOString(),
    }),
  );
}

export function photoIdentifyGuest(
  input: Base & { device: string; person: string; notice: boolean },
): Promise<Obj | null> {
  return runObj(
    createAdminClient().rpc("photo_identify_guest", {
      p_token_hash: hashPhotoToken(input.token),
      p_ip_key: nullable(input.ipKey),
      p_device_hash: input.device,
      p_guest_id: input.person,
      p_notice: input.notice,
      p_now: input.now.toISOString(),
    }),
  );
}

export function photoUploadStart(
  input: Base & {
    device: string | null;
    file: { kind: MediaKind; mime: string; bytes: number; fingerprint: string };
  },
): Promise<Obj | null> {
  return runObj(
    createAdminClient().rpc("photo_upload_start", {
      p_token_hash: hashPhotoToken(input.token),
      p_ip_key: nullable(input.ipKey),
      p_device_hash: nullable(input.device),
      p_file: input.file,
      p_now: input.now.toISOString(),
    }),
  );
}

/** One file of one phone. */
export type Own = { id: string; device: string; now: Date };

export function photoUploadOpened(
  input: Own & { ref: string; uploadRef: string; way: "direct" | "relay" },
) {
  return runObj(
    createAdminClient().rpc("photo_upload_opened", {
      p_id: input.id,
      p_device_hash: input.device,
      p_ref: input.ref,
      p_upload_ref: input.uploadRef,
      p_way: input.way,
      p_now: input.now.toISOString(),
    }),
  );
}

export type ServiceRef = {
  id: string;
  kind: "drive" | "b2" | "r2";
  version: number;
  state: "on" | "paused" | "off";
  way: "direct" | "relay";
};

export function pickServiceRef(raw: unknown): ServiceRef | null {
  if (!isObj(raw) || typeof raw["id"] !== "string") return null;
  const kind = raw["kind"];
  if (kind !== "drive" && kind !== "b2" && kind !== "r2") return null;
  return {
    id: raw["id"],
    kind,
    version: num(raw["version"]),
    state: raw["state"] === "on" ? "on" : raw["state"] === "paused" ? "paused" : "off",
    way: raw["way"] === "relay" ? "relay" : "direct",
  };
}

export type UploadRead = {
  state: "uploading" | "ready" | "hidden" | "reported" | "deleting";
  blocked: boolean;
  /** The QR or trial it was started with still works. */
  linked: boolean;
  service: ServiceRef;
  ref: string | null;
  uploadRef: string | null;
  bytes: number;
  way: "direct" | "relay";
  preview: boolean;
  large: boolean;
};

/** `false` = not this phone's file; `null` = no answer. */
export async function photoUploadRead(input: Own): Promise<UploadRead | false | null> {
  const data = await runObj(
    createAdminClient().rpc("photo_upload_read", {
      p_id: input.id,
      p_device_hash: input.device,
      p_now: input.now.toISOString(),
    }),
  );
  if (!data) return null;
  if (data["ok"] !== true) return false;
  const service = pickServiceRef(data["service"]);
  const upload = data["upload"];
  if (!service || !isObj(upload)) return null;
  return {
    state: str(data["state"]) as UploadRead["state"],
    blocked: data["blocked"] === true,
    linked: data["linked"] === true,
    service,
    ref: strOrNull(upload["ref"]),
    uploadRef: strOrNull(upload["upload_ref"]),
    bytes: num(upload["bytes"]),
    way: upload["way"] === "relay" ? "relay" : "direct",
    preview: data["preview"] === true,
    large: data["large"] === true,
  };
}

export function photoUploadSeen(input: Own & { relay: boolean; received?: boolean }) {
  return runObj(
    createAdminClient().rpc("photo_upload_seen", {
      p_id: input.id,
      p_device_hash: input.device,
      p_relay: input.relay,
      p_now: input.now.toISOString(),
      p_received: input.received ?? false,
    }),
  );
}

export function photoUploadMoved(input: Own & { error: string }) {
  return runObj(
    createAdminClient().rpc("photo_upload_moved", {
      p_id: input.id,
      p_device_hash: input.device,
      p_error: input.error,
      p_now: input.now.toISOString(),
    }),
  );
}

export function photoUploadFinished(
  input: Own & { bytes: number; mime: string | null; version: string | null },
) {
  return runObj(
    createAdminClient().rpc("photo_upload_finished", {
      p_id: input.id,
      p_device_hash: input.device,
      p_bytes: input.bytes,
      p_mime: nullable(input.mime),
      p_version: nullable(input.version),
      p_now: input.now.toISOString(),
    }),
  );
}

export function photoUploadPreviews(
  input: Omit<Own, "now"> & {
    size: PreviewSize;
    ref: string;
    version: string | null;
    bytes: number;
    width: number | null;
    height: number | null;
    durationMs: number | null;
    codec: string | null;
  },
) {
  return runObj(
    createAdminClient().rpc("photo_upload_previews", {
      p_id: input.id,
      p_device_hash: input.device,
      p_size: input.size,
      p_ref: input.ref,
      p_version: nullable(input.version),
      p_bytes: input.bytes,
      p_width: nullable(input.width),
      p_height: nullable(input.height),
      p_duration_ms: nullable(input.durationMs),
      p_codec: nullable(input.codec),
    }),
  );
}

// ------------------------------------------------------------------------------------------ removal

/** Everything needed to take one file off its service (`private.photo_object`). */
export type PhotoObject = {
  id: string;
  service: ServiceRef;
  ref: string | null;
  version: string | null;
  uploadRef: string | null;
  way: "direct" | "relay";
  bytes: number;
  finished: boolean;
  previews: { ref: string; version: string | null }[];
};

export type TrashObject = {
  id: number;
  service: ServiceRef;
  ref: string;
  version: string | null;
  uploadRef: string | null;
};

export function pickPhotoObject(raw: unknown): PhotoObject | null {
  if (!isObj(raw)) return null;
  const service = pickServiceRef(raw["service"]);
  if (!service || typeof raw["id"] !== "string") return null;
  return {
    id: raw["id"],
    service,
    ref: strOrNull(raw["ref"]),
    version: strOrNull(raw["version"]),
    uploadRef: strOrNull(raw["upload_ref"]),
    way: raw["upload_way"] === "relay" ? "relay" : "direct",
    bytes: num(raw["bytes"]),
    finished: raw["finished"] === true,
    previews: (Array.isArray(raw["previews"]) ? raw["previews"] : []).flatMap((p) =>
      isObj(p) && typeof p["ref"] === "string"
        ? [{ ref: p["ref"], version: strOrNull(p["version"]) }]
        : [],
    ),
  };
}

function pickTrash(raw: unknown): TrashObject | null {
  if (!isObj(raw)) return null;
  const service = pickServiceRef(raw["service"]);
  if (!service || typeof raw["id"] !== "number" || typeof raw["ref"] !== "string") return null;
  return {
    id: raw["id"],
    service,
    ref: raw["ref"],
    version: strOrNull(raw["version"]),
    uploadRef: strOrNull(raw["upload_ref"]),
  };
}

export function photoDeleteOwn(input: Omit<Own, "now">) {
  return runObj(
    createAdminClient().rpc("photo_delete_own", {
      p_id: input.id,
      p_device_hash: input.device,
    }),
  );
}

export type StoredPhoto = {
  id: string;
  state: UploadRead["state"];
  trial: boolean;
  kind: MediaKind;
  mime: string;
  bytes: number;
  seq: number;
  createdAt: string;
  name: string | null;
  service: ServiceRef;
  ref: string | null;
  version: string | null;
  previews: Record<PreviewSize, { ref: string; bytes: number } | null>;
  /** A person of a personal link: `name` is for the couple, never for the file's name on the service. */
  person: boolean;
};

/** No phone check in the database: the caller has verified a ticket or the phone first. */
export async function photoFileRead(id: string): Promise<StoredPhoto | false | null> {
  const data = await runObj(createAdminClient().rpc("photo_file_read", { p_id: id }));
  if (!data) return null;
  if (data["ok"] !== true) return false;
  const service = pickServiceRef(data["service"]);
  if (!service) return null;
  const preview = (size: PreviewSize) => {
    const ref = strOrNull(data[`${size}_ref`]);
    return ref === null ? null : { ref, bytes: num(data[`${size}_bytes`]) };
  };
  return {
    id,
    state: str(data["state"]) as UploadRead["state"],
    trial: data["trial"] === true,
    kind: data["kind"] === "video" ? "video" : "photo",
    mime: str(data["mime"]),
    bytes: num(data["bytes"]),
    seq: num(data["seq"]),
    createdAt: str(data["created_at"]),
    name: strOrNull(data["name"]),
    service,
    ref: strOrNull(data["ref"]),
    version: strOrNull(data["version"]),
    previews: { s: preview("s"), m: preview("m") },
    person: data["person"] === true,
  };
}

/** The service confirmed. `false` = not recorded (the rows stay and are tried again). */
export async function photoDeleted(ids: string[], trashIds: number[]): Promise<boolean> {
  const data = await run(
    createAdminClient().rpc("photo_deleted", { p_ids: ids, p_trash_ids: trashIds }),
  );
  return typeof data === "number";
}

export async function photoSweep(input: { limit: number; now: Date; weddingId?: string }): Promise<{
  deleting: PhotoObject[];
  trash: TrashObject[];
  services: ServiceRef[];
  left: number;
  trashLeft: number;
} | null> {
  const data = await runObj(
    createAdminClient().rpc("photo_sweep", {
      p_limit: input.limit,
      p_now: input.now.toISOString(),
      p_wedding_id: nullable(input.weddingId ?? null),
    }),
  );
  if (!data) return null;
  const list = <T>(raw: unknown, pick: (v: unknown) => T | null): T[] =>
    (Array.isArray(raw) ? raw : []).flatMap((v) => pick(v) ?? []);
  return {
    deleting: list(data["deleting"], pickPhotoObject),
    trash: list(data["trash"], pickTrash),
    services: list(data["services"], pickServiceRef),
    left: num(data["left"]),
    trashLeft: num(data["trash_left"]),
  };
}

/** `true` counted, `false` over the month's budget (or no answer: we do not send what we cannot count). */
export async function photoTrafficTake(
  purpose: "relay" | "preview" | "original" | "watch",
  bytes: number,
  now: Date,
): Promise<boolean> {
  const data = await run(
    createAdminClient().rpc("photo_traffic_take", {
      p_purpose: purpose,
      p_bytes: bytes,
      p_now: now.toISOString(),
    }),
  );
  return data === true;
}

// ------------------------------------------------------------------------------------------ gallery

/** As `runObj`, but a function the database does not have yet answers `missing`. */
async function runNew(call: PromiseLike<Answer>, missing: Obj): Promise<Obj | null> {
  try {
    const { data, error } = await call;
    if (error) return isMissing(error) ? missing : null;
    return isObj(data) ? data : null;
  } catch {
    return null;
  }
}

/** A refusal in one of the words the caller knows; anything else is `other`. */
function refusedAs<R extends string>(data: Obj, known: readonly R[], other: R) {
  const reason = data["reason"];
  return {
    ok: false as const,
    reason: (known as readonly unknown[]).includes(reason) ? (reason as R) : other,
  };
}

export type RawGalleryFile = {
  id: string;
  kind: MediaKind;
  at: string;
  /** Null = a person deleted for good. */
  name: string | null;
  mine: boolean;
  seen: "all" | "you" | "review";
  preview: boolean;
  large: boolean;
  durationMs: number | null;
  bytes: number;
  play: boolean;
};

function pickGalleryFile(raw: unknown): RawGalleryFile {
  const f = isObj(raw) ? raw : {};
  return {
    id: str(f["id"]),
    kind: f["kind"] === "video" ? "video" : "photo",
    at: str(f["at"]),
    name: strOrNull(f["name"]),
    mine: f["mine"] === true,
    seen: f["seen"] === "all" ? "all" : f["seen"] === "review" ? "review" : "you",
    preview: typeof f["s_bytes"] === "number",
    large: typeof f["m_bytes"] === "number",
    durationMs: typeof f["duration_ms"] === "number" ? f["duration_ms"] : null,
    bytes: num(f["bytes"]),
    play: f["play"] === true,
  };
}

/** No `reason` on a refusal of the database = the address does not work (`link`). `null` = no answer. */
export async function photoGallery(
  input: Base & {
    device: string | null;
    mine: boolean;
    after: { at: string; id: string } | null;
    limit: number;
  },
): Promise<
  | {
      ok: true;
      files: RawGalleryFile[];
      more: boolean;
      photos: number;
      videos: number;
      lastDay: string | null;
    }
  | { ok: false; reason: "link" | "off" | "paused" | "busy" }
  | null
> {
  if (!isPhotoTokenShape(input.token)) return { ok: false, reason: "link" };
  const data = await runNew(
    createAdminClient().rpc("photo_gallery", {
      p_token_hash: hashPhotoToken(input.token),
      p_ip_key: nullable(input.ipKey),
      p_device_hash: nullable(input.device),
      p_mine: input.mine,
      p_after_at: nullable(input.after?.at ?? null),
      p_after_id: nullable(input.after?.id ?? null),
      p_limit: input.limit,
      p_now: input.now.toISOString(),
    }),
    { ok: false, reason: "off" },
  );
  if (!data) return null;
  if (data["ok"] !== true) return refusedAs(data, ["off", "paused", "busy"], "link");
  if (!Array.isArray(data["files"])) return null;
  return {
    ok: true,
    files: data["files"].map(pickGalleryFile),
    more: data["more"] === true,
    photos: num(data["photos"]),
    videos: num(data["videos"]),
    lastDay: strOrNull(data["last_day"]),
  };
}

export type GalleryTake = {
  ok: true;
  serviceId: string;
  ref: string;
  mime: string;
  /** Of this answer: the whole preview, or one piece starting at `start` of a file of `total`. */
  bytes: number;
  start: number;
  total: number;
};

/** One run of a shared address: where to read it, already counted. `null` = no answer: nothing is sent. */
export async function photoGalleryTake(
  id: string,
  what: PreviewSize | "piece",
  n: number,
  now: Date,
): Promise<GalleryTake | { ok: false; reason: "gone" | "runs" | "budget" } | null> {
  const data = await runNew(
    createAdminClient().rpc("photo_gallery_take", {
      p_id: id,
      p_what: what,
      p_n: n,
      p_now: now.toISOString(),
    }),
    { ok: false, reason: "gone" },
  );
  if (!data) return null;
  if (data["ok"] !== true) return refusedAs(data, ["runs", "budget"], "gone");
  const service = pickServiceRef(data["service"]);
  const ref = strOrNull(data["ref"]);
  if (!service || ref === null) return null;
  return {
    ok: true,
    serviceId: service.id,
    ref,
    mime: str(data["mime"]),
    bytes: num(data["bytes"]),
    start: num(data["start"]),
    total: num(data["total"]),
  };
}

/** The read after a take failed: the run is given back (a few times a day). Nothing to do if this fails. */
export async function photoGalleryGiveBack(
  id: string,
  what: PreviewSize | "piece",
  n: number,
  now: Date,
): Promise<void> {
  await run(
    createAdminClient().rpc("photo_gallery_give_back", {
      p_id: id,
      p_what: what,
      p_n: n,
      p_now: now.toISOString(),
    }),
  );
}

/** "Guarda", counted as watched once per phone and day. `null` = no answer. */
export async function photoPlay(
  input: Base & { device: string | null; id: string },
): Promise<
  | { ok: true; how: "far"; serviceId: string; ref: string; mime: string }
  | { ok: true; how: "pieces"; bytes: number; mime: string }
  | { ok: true; how: "none" }
  | { ok: false; reason: "link" | "off" | "busy" }
  | null
> {
  if (!isPhotoTokenShape(input.token)) return { ok: false, reason: "link" };
  const data = await runNew(
    createAdminClient().rpc("photo_play", {
      p_token_hash: hashPhotoToken(input.token),
      p_id: input.id,
      p_now: input.now.toISOString(),
      p_ip_key: nullable(input.ipKey),
      p_device_hash: nullable(input.device),
    }),
    { ok: false, reason: "off" },
  );
  if (!data) return null;
  if (data["ok"] !== true) return refusedAs(data, ["off", "busy"], "link");
  const mime = str(data["mime"]);
  if (data["how"] === "pieces") return { ok: true, how: "pieces", bytes: num(data["bytes"]), mime };
  if (data["how"] !== "far") return { ok: true, how: "none" };
  const service = pickServiceRef(data["service"]);
  const ref = strOrNull(data["ref"]);
  if (!service || ref === null) return null;
  return { ok: true, how: "far", serviceId: service.id, ref, mime };
}

export async function photoReport(
  input: Base & { device: string | null; id: string },
): Promise<
  | { ok: true; hidden: boolean }
  | { ok: false; reason: "link" | "own" | "gone" | "off" | "busy" }
  | null
> {
  if (!isPhotoTokenShape(input.token)) return { ok: false, reason: "link" };
  const data = await runNew(
    createAdminClient().rpc("photo_report", {
      p_token_hash: hashPhotoToken(input.token),
      p_ip_key: nullable(input.ipKey),
      p_device_hash: nullable(input.device),
      p_id: input.id,
      p_now: input.now.toISOString(),
    }),
    { ok: false, reason: "off" },
  );
  if (!data) return null;
  if (data["ok"] !== true) return refusedAs(data, ["own", "gone", "off", "busy"], "link");
  return { ok: true, hidden: data["hidden"] === true };
}

/** The daily job: old reports, phones of deleted people. `null` = not done (no answer). */
export async function photoTidy(now: Date): Promise<{ reports: number; phones: number } | null> {
  const data = await runNew(
    createAdminClient().rpc("photo_tidy", { p_now: now.toISOString() }),
    {},
  );
  return data ? { reports: num(data["reports"]), phones: num(data["phones"]) } : null;
}

// ------------------------------------------------------------------------------------------ the card

/** The personal page never waits longer for the photos. */
export const PHOTOS_CARD_TIMEOUT_MS = 3000;

export type RawPhotoCard = {
  state: PageState;
  opensOn: string | null;
  /** The photos of everybody can be looked at. */
  gallery: boolean;
};

/** For the card of the personal page. Null = no card: feature off, nobody with a yes, or no answer in time. */
export async function photoCard(input: { token: string; now: Date }): Promise<RawPhotoCard | null> {
  if (!isPhotoTokenShape(input.token)) return null;
  try {
    const { data, error } = await createAdminClient()
      .rpc("photo_card", {
        p_token_hash: hashPhotoToken(input.token),
        p_now: input.now.toISOString(),
      })
      .abortSignal(AbortSignal.timeout(PHOTOS_CARD_TIMEOUT_MS));
    if (error || !isObj(data) || data["ok"] !== true) return null;
    if (!STATES.includes(str(data["state"]))) return null;
    return {
      state: data["state"] as PageState,
      opensOn: strOrNull(data["opens_on"]),
      gallery: isObj(data["gallery"]),
    };
  } catch {
    return null;
  }
}
