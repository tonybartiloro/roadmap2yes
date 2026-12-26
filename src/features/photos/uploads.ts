import "server-only";
import { cleanJpeg, fileName, sniffMime } from "@/domain/photos";
// By the full path: a source test reads "./service-store" as the email one.
import {
  noteStorageFailure,
  openPhotoStorage,
  reportPhotoService,
} from "@/features/photos/service-store";
import {
  errorCode,
  StorageError,
  unanswered,
  type Plan,
  type Storage,
  type Upload,
  type Way,
} from "@/lib/storage";
import {
  PIECE_MAX_BYTES,
  type FileToSend,
  type FinishResponse,
  type IdentifyResponse,
  type NextResponse,
  type PageResult,
  type PieceResponse,
  type PreviewResponse,
  type PreviewSize,
  type Reason,
  type Refusal,
  type RemoveResponse,
  type AliveResponse,
  type StartResponse,
} from "./contract";
import { deviceHash, photoIpKey } from "./device";
import {
  photoDeleteOwn,
  photoFileRead,
  photoHit,
  photoIdentify,
  photoIdentifyGuest,
  photoPage,
  photoServiceTrouble,
  photoUploadFinished,
  photoUploadMoved,
  photoUploadOpened,
  photoUploadPreviews,
  photoUploadRead,
  photoUploadSeen,
  photoUploadStart,
  pickPhotoObject,
  pickServiceRef,
  type ServiceRef,
  type StoredPhoto,
  type UploadRead,
} from "./public-rpc";
import { removeNow } from "./removal";
import { guestPreviewUrl, sealTicket } from "./tickets";
import { takeGuestTraffic } from "./traffic";

/**
 * The life of one upload (plan "Solution"): the server decides (who, limits, which service), the browser sends,
 * the server then asks the service what really arrived. `ip` is the address of the request, `device` the value of
 * the phone's cookie: both become digests here and are never logged.
 */
export type Guest = { token: string; ip: string | null; device: string | null; now: Date };

type Obj = Record<string, unknown>;
type Ctx = { id: string; device: string; now: Date; origin: string };
type Op = "start" | "next" | "finish" | "cancel";

const REASONS: ReadonlySet<string> = new Set<Reason>([
  "bad_name",
  "notice_needed",
  "busy",
  "no_name",
  "blocked",
  "not_open",
  "stopped",
  "closed",
  "not_media",
  "videos_off",
  "too_big",
  "too_many",
  "no_space",
  "unavailable",
  "size",
]);

const no = (reason: Reason): Refusal => ({ ok: false, reason });
const RETRY = no("retry");
const GONE = no("gone");

/** A refusal of the database, in our words. `fallback` = it gave no reason. */
function refusal(data: Obj | null, fallback: Reason): Refusal {
  if (!data) return RETRY;
  const raw = data["reason"];
  const reason: Reason =
    raw === "none_left"
      ? "unavailable"
      : typeof raw === "string" && REASONS.has(raw)
        ? (raw as Reason)
        : fallback;
  return {
    ok: false,
    reason,
    ...(typeof data["max_bytes"] === "number" ? { maxBytes: data["max_bytes"] } : {}),
    ...(typeof data["space_left"] === "number" ? { spaceLeft: data["space_left"] } : {}),
  };
}

/**
 * Null = go on; else the answer to give: `busy` (the page waits and asks again) past the numbers of a phone or an
 * IP, `retry` without an answer.
 */
export async function tooOften(
  op: Op,
  who: { device: string | null; ip: string | null; now: Date },
): Promise<Refusal | null> {
  const allowed = await photoHit({
    op,
    device: who.device,
    ipKey: photoIpKey(who.ip),
    now: who.now,
  });
  return allowed === null ? RETRY : allowed ? null : no("busy");
}

// ------------------------------------------------------------------------------------------ page, name

/** For the server page of `/foto/{token}`: `readGuestContext()` gives `ip`, `device`, `now`. */
export async function loadPhotoPage(guest: Guest): Promise<PageResult> {
  const read = await photoPage({
    token: guest.token,
    ipKey: photoIpKey(guest.ip),
    device: deviceHash(guest.device),
    now: guest.now,
  });
  if (read.state !== "ok") return read;
  const { me, ...page } = read.page;
  return {
    state: "ok",
    page: {
      ...page,
      me: me && {
        ...me,
        files: me.files.map(({ preview, large, ...file }) => ({
          ...file,
          preview: preview ? guestPreviewUrl(file.id, "s", guest.now) : null,
          large: large ? guestPreviewUrl(file.id, "m", guest.now) : null,
        })),
      },
    },
  };
}

export async function identify(
  guest: Guest & { device: string },
  input: { name: string; notice: boolean },
): Promise<IdentifyResponse> {
  const device = deviceHash(guest.device);
  if (!device) return no("bad_request");
  const data = await photoIdentify({
    token: guest.token,
    ipKey: photoIpKey(guest.ip),
    device,
    ...input,
    now: guest.now,
  });
  if (data?.["ok"] !== true) return refusal(data, "link");
  return { ok: true, name: String(data["name"]), blocked: data["blocked"] === true };
}

/** "Chi sei?" on a personal link: this phone is that person, from now on (AC12). */
export async function choosePerson(
  guest: Guest & { device: string },
  input: { person: string; notice: boolean },
): Promise<IdentifyResponse> {
  const device = deviceHash(guest.device);
  if (!device) return no("bad_request");
  const data = await photoIdentifyGuest({
    token: guest.token,
    ipKey: photoIpKey(guest.ip),
    device,
    ...input,
    now: guest.now,
  });
  if (data?.["ok"] !== true) return refusal(data, "link");
  return { ok: true, name: String(data["name"]), blocked: data["blocked"] === true };
}

// ------------------------------------------------------------------------------------------ plan

function planned(
  ctx: Ctx,
  plan: Plan,
  way: Way,
  stored: Record<PreviewSize, boolean>,
): NextResponse {
  const ticket = sealTicket("u", ctx.id, ctx.now);
  return {
    ok: true,
    plan: {
      sends:
        way === "relay"
          ? plan.sends.map((s) => ({ ...s, url: `/foto/dati/pezzo/${ticket}?da=${s.from}` }))
          : plan.sends,
      parallel: plan.parallel,
      received: plan.received,
      previewUrls: {
        s: `/foto/dati/anteprima/${ticket}/s`,
        m: `/foto/dati/anteprima/${ticket}/m`,
      },
      stored,
    },
  };
}

/** The name on the service. A person of a personal link is "Ospite": it could not be taken back there (BR8). */
export const remoteName = (stored: StoredPhoto) =>
  fileName({
    at: new Date(stored.createdAt),
    name: stored.person ? null : stored.name,
    n: stored.seq,
    mime: stored.mime,
  });

/** The next service takes the file, or none is left (the row is then gone). */
async function move(ctx: Ctx, error: string): Promise<ServiceRef | Refusal> {
  const data = await photoUploadMoved({ ...ctx, error });
  if (data?.["ok"] !== true) return refusal(data, "gone");
  return pickServiceRef(data["service"]) ?? RETRY;
}

/**
 * After a failed call on the file's service: true = the file goes to the next one. A service that refuses is
 * marked at once; one that does not answer only after more than one phone saw it (BR12).
 */
async function failing(
  ctx: Ctx,
  service: { id: string; version: number; kind: ServiceRef["kind"] },
  step: number,
  error: unknown,
): Promise<boolean> {
  if (await noteStorageFailure(service, step, error)) return true;
  if (!unanswered(error)) return false;
  const gone = error instanceof StorageError && error.word === "NON-TROVATO";
  const trouble = await photoServiceTrouble({ ...ctx, gone });
  if (trouble?.mark) {
    await reportPhotoService(service.id, service.version, errorCode(service.kind, step, error));
  }
  return trouble?.move ?? false;
}

/** Opens a session on `service` (or the ones after it, if it cannot take files) and plans the sends. */
async function openSession(ctx: Ctx, service: ServiceRef): Promise<NextResponse> {
  let target = service;
  for (let hop = 0; hop < 3; hop++) {
    const opened = await openPhotoStorage(target.id).catch(() => null);
    if (opened) {
      const stored = await photoFileRead(ctx.id);
      if (!stored) return stored === false ? GONE : RETRY;
      try {
        const session = await opened.storage.open({
          name: remoteName(stored),
          mime: stored.mime,
          bytes: stored.bytes,
          origin: ctx.origin,
          way: opened.service.way,
        });
        const upload: Upload = { ...session, bytes: stored.bytes };
        const saved = await photoUploadOpened({ ...ctx, ...session });
        if (saved?.["ok"] !== true) {
          await opened.storage.abort(upload).catch(() => undefined);
          return saved ? GONE : RETRY;
        }
        return planned(ctx, await opened.storage.next(upload), session.way, {
          s: stored.previews.s !== null,
          m: stored.previews.m !== null,
        });
      } catch (error) {
        if (!(await failing(ctx, opened.service, 5, error))) return RETRY;
      }
    }
    const next = await move(ctx, "service_failed");
    if ("ok" in next) return next;
    target = next;
  }
  return no("unavailable");
}

async function moveAndOpen(ctx: Ctx): Promise<NextResponse> {
  const next = await move(ctx, "service_failed");
  return "ok" in next ? next : openSession(ctx, next);
}

/** A tiny file of our own: the only way to see why a service refuses what the browser sends it. */
async function probe(storage: Storage): Promise<void> {
  const { ref, version } = await storage.put("prova.txt", "text/plain", new Uint8Array([111]));
  await storage.remove(ref, version);
}

const uploadOf = (read: UploadRead): Upload | null =>
  read.ref && read.uploadRef
    ? { ref: read.ref, uploadRef: read.uploadRef, bytes: read.bytes, way: read.way }
    : null;

export async function nextPlan(ctx: Ctx, refused = false): Promise<NextResponse> {
  const read = await photoUploadRead(ctx);
  if (!read) return read === false ? GONE : RETRY;
  if (read.state === "deleting") return GONE;
  const stored = { s: read.preview, m: read.large };
  if (read.state !== "uploading") {
    return planned(ctx, { sends: [], parallel: 1, received: read.bytes }, "direct", stored);
  }
  if (read.blocked) return no("blocked");
  const seen = await photoUploadSeen({ ...ctx, relay: false });
  if (seen?.["ok"] !== true) return refusal(seen, "gone");

  let upload = uploadOf(read);
  if (!upload) return openSession(ctx, read.service);
  const opened = await openPhotoStorage(read.service.id).catch(() => null);
  if (!opened) return moveAndOpen(ctx);
  try {
    let plan = await opened.storage.next(upload);
    // The service holds bytes of it: its space stays reserved for longer.
    if (plan.received > 0) await photoUploadSeen({ ...ctx, relay: false, received: true });
    if (refused) {
      if (read.service.kind === "drive" && upload.way === "direct" && plan.received === 0) {
        // Plan "Per file too": nothing arrived straight from the browser, so this file goes through us.
        const fallen = await photoUploadSeen({ ...ctx, relay: true });
        if (fallen?.["ok"] !== true) return refusal(fallen, "gone");
        upload = { ...upload, way: "relay" };
        plan = await opened.storage.next(upload);
      } else {
        await probe(opened.storage);
      }
    }
    return planned(ctx, plan, upload.way, stored);
  } catch (error) {
    if (error instanceof StorageError && error.word === "SESSIONE") {
      return openSession(ctx, read.service);
    }
    return (await failing(ctx, opened.service, 5, error)) ? moveAndOpen(ctx) : RETRY;
  }
}

export async function startUpload(
  guest: Guest & { origin: string },
  file: FileToSend,
): Promise<StartResponse> {
  const device = deviceHash(guest.device);
  const data = await photoUploadStart({
    token: guest.token,
    ipKey: photoIpKey(guest.ip),
    device,
    file,
    now: guest.now,
  });
  if (data?.["ok"] !== true || !device) return refusal(data, "link");
  const id = String(data["photo_id"]);
  if (data["action"] === "duplicate") return { ok: true, action: "duplicate", id };
  const ctx: Ctx = { id, device, now: guest.now, origin: guest.origin };
  const service = pickServiceRef(data["service"]);
  if (!service) return RETRY;
  if (data["action"] === "resume") {
    // Going on asks the service what it holds, as `next` does.
    const busy = await tooOften("next", { device, ip: guest.ip, now: guest.now });
    if (busy) return busy;
  }
  const next = data["action"] === "resume" ? await nextPlan(ctx) : await openSession(ctx, service);
  return next.ok ? { ok: true, action: "send", id, plan: next.plan } : next;
}

// ------------------------------------------------------------------------------------------ finish, remove

/**
 * Pieces going straight to a service pass nowhere near us: the page says it is still sending, and the space
 * stays reserved. No counter: one update of this phone's own row.
 */
export async function keepAlive(ctx: Ctx): Promise<AliveResponse> {
  const seen = await photoUploadSeen({ ...ctx, relay: false });
  return seen?.["ok"] === true ? { ok: true } : refusal(seen, "gone");
}

/** Takes a file of this phone off the database (at once) and off the service (now, else the job). */
export async function removeOwn(input: { id: string; device: string }): Promise<RemoveResponse> {
  const data = await photoDeleteOwn(input);
  if (!data) return RETRY;
  // Already gone, or never of this phone: nothing to do, and nothing to tell.
  const object = data["ok"] === true ? pickPhotoObject(data["object"]) : null;
  if (object) await removeNow(object);
  return { ok: true };
}

/** What the database refused stays "deleting": the object goes, then the row. */
async function refused(ctx: Ctx, data: Obj | null): Promise<Refusal> {
  if (!data) return RETRY;
  if (typeof data["reason"] !== "string") return GONE;
  await removeOwn(ctx);
  return refusal(data, "gone");
}

/** The first bytes of what the service holds; a service that ignores the range is cut there. */
async function firstBytes(storage: Storage, ref: string): Promise<Uint8Array> {
  const response = await storage.read(ref, "bytes=0-4095");
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (reader && length < 4096) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    length += value.length;
  }
  await reader?.cancel().catch(() => undefined);
  return Buffer.concat(chunks).subarray(0, 4096);
}

export async function finishUpload(ctx: Ctx): Promise<FinishResponse> {
  const read = await photoUploadRead(ctx);
  if (!read) return read === false ? GONE : RETRY;
  if (read.state === "deleting") {
    return refused(ctx, await photoUploadFinished({ ...ctx, bytes: 0, mime: null, version: null }));
  }
  if (read.state !== "uploading") return { ok: true, id: ctx.id };
  const upload = uploadOf(read);
  if (!upload) return no("incomplete");

  const opened = await openPhotoStorage(read.service.id).catch(() => null);
  const onFailure = async (step: number, error: unknown): Promise<FinishResponse> => {
    if (opened && !(await failing(ctx, opened.service, step, error))) return RETRY;
    // The file starts again on the next service: the page asks `next`.
    const next = await move(ctx, "service_failed");
    return "ok" in next ? next : no("incomplete");
  };
  if (!opened) return onFailure(5, null);

  let done: { bytes: number; version?: string };
  let head: Uint8Array;
  try {
    done = await opened.storage.finish(upload);
    head = await firstBytes(opened.storage, upload.ref);
  } catch (error) {
    const word = error instanceof StorageError ? error.word : undefined;
    if (word === "INCOMPLETO" || word === "SESSIONE") return no("incomplete");
    if (word === "DIMENSIONE") {
      return refused(
        ctx,
        await photoUploadFinished({ ...ctx, bytes: 0, mime: null, version: null }),
      );
    }
    return onFailure(6, error);
  }
  const data = await photoUploadFinished({
    ...ctx,
    bytes: done.bytes,
    mime: sniffMime(head),
    version: done.version ?? null,
  });
  return data?.["ok"] === true ? { ok: true, id: ctx.id } : refused(ctx, data);
}

// ------------------------------------------------------------------------------------------ bytes

export async function relayPiece(ctx: Ctx, from: number, data: Uint8Array): Promise<PieceResponse> {
  if (data.length === 0 || data.length > PIECE_MAX_BYTES) return no("bad_request");
  const read = await photoUploadRead(ctx);
  if (!read) return read === false ? GONE : RETRY;
  if (read.state !== "uploading") return GONE;
  // The ticket outlives "Cambia il codice", the switch and the trial: the address is looked at again.
  if (!read.linked) return no("link");
  if (read.blocked) return no("blocked");
  const upload = uploadOf(read);
  if (!upload || upload.way !== "relay" || read.service.kind !== "drive") return no("incomplete");
  const seen = await photoUploadSeen({ ...ctx, relay: false });
  if (seen?.["ok"] !== true) return refusal(seen, "gone");

  const elsewhere = async (why: string): Promise<PieceResponse> => {
    const next = await move(ctx, why);
    return "ok" in next ? next : no("incomplete");
  };
  // Counted before it goes. Over the month's budget the file takes the next service.
  const taken = await takeGuestTraffic(ctx.id, "relay", data.length, ctx.now);
  if (taken === null) return RETRY;
  if (taken === "budget") return elsewhere("relay_budget");
  if (taken !== "ok") return taken === "gone" ? GONE : no("unavailable");
  const opened = await openPhotoStorage(read.service.id).catch(() => null);
  if (!opened) return elsewhere("service_failed");
  try {
    const { received } = await opened.storage.append(upload, from, data);
    return { ok: true, received };
  } catch (error) {
    const word = error instanceof StorageError ? error.word : undefined;
    if (word === "DIMENSIONE") return no("bad_request");
    if (word === "SESSIONE") return no("incomplete");
    return (await failing(ctx, opened.service, 5, error)) ? elsewhere("service_failed") : RETRY;
  }
}

export async function storePreview(
  ctx: Omit<Ctx, "origin">,
  size: PreviewSize,
  data: Uint8Array,
  measures: {
    width: number | null;
    height: number | null;
    durationMs: number | null;
    codec: string | null;
  },
): Promise<PreviewResponse> {
  // BR10: a preview never carries where the photo was taken.
  if (!cleanJpeg(data)) return no("not_media");
  const read = await photoUploadRead(ctx);
  if (!read) return read === false ? GONE : RETRY;
  if (read.state !== "uploading") return GONE;
  if (!read.linked) return no("link");
  if (read.blocked) return no("blocked");
  const taken = await takeGuestTraffic(ctx.id, size, data.length, ctx.now);
  if (taken === null) return RETRY;
  if (taken !== "ok") return taken === "gone" ? GONE : no("unavailable");
  const opened = await openPhotoStorage(read.service.id).catch(() => null);
  if (!opened) return RETRY;
  try {
    const stored = await opened.storage.put(`anteprima-${size}.jpg`, "image/jpeg", data);
    const saved = await photoUploadPreviews({
      id: ctx.id,
      device: ctx.device,
      size,
      ref: stored.ref,
      version: stored.version ?? null,
      bytes: data.length,
      ...measures,
    });
    if (saved?.["ok"] === true) return { ok: true };
    await opened.storage.remove(stored.ref, stored.version).catch(() => undefined);
    return saved ? GONE : RETRY;
  } catch (error) {
    // A missing preview never stops the file (BR15): finishing will move it if the service is gone.
    await noteStorageFailure(opened.service, 5, error);
    return RETRY;
  }
}
