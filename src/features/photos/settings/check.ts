import "server-only";
import { createHash } from "node:crypto";
// By the full path: a source test reads "./service-store" as the email one.
import {
  openStorageSecret,
  readPhotoService,
  savePhotoService,
  sealStorageSecret,
} from "@/features/photos/service-store";
import { takeTraffic } from "@/features/photos/traffic";
import {
  DRIVE_CHUNK_BYTES,
  driveStorage,
  errorCode,
  s3Storage,
  setUpDrive,
  StorageError,
  storageCode,
  type DriveConfig,
  type DriveSecret,
  type S3Config,
  type S3Secret,
  type Send,
  type Storage,
  type StorageWord,
  type Upload,
  type Way,
} from "@/lib/storage";
import { PIECE_MAX_BYTES } from "../contract";
import { CODE_LETTER, TEST_BYTES, type CheckKind } from "./codes";

/**
 * The connection check, the real trial of a service (plan "Connecting"): steps 1-4 here, 5 from the browser,
 * 6-7 here again. Only what passed all of them is switched on; what was in use stays in use until then.
 *
 * Between the steps the secret waits in `pending_box`, and the browser holds a sealed ticket (which upload).
 * No value of a secret, and nothing a service said, ever leaves this file: only our codes (and, for Backblaze and
 * Cloudflare, the signed address the browser reads the test file back from).
 */
export type Actor = { userId: string; weddingId: string; origin: string; now: Date };

/** What a sealed box holds besides the keys: who the account is, and the folder or bucket. */
export type Boxed = Partial<DriveSecret> &
  Partial<S3Secret> & { account?: string; config?: Record<string, string> };

export type Failed = { ok: false; code: string };
export type Sending = { ok: true; ticket: string; way: Way; sends: Send[] };
export type StartResult = Sending | Failed | { ok: false; code: "nothing" };
/** `notice` "misura": a part of another length than the declared one was taken (nothing to do). */
export type VerifyResult = { ok: true; way: Way; notice?: "misura" } | Failed;

const CHECK_NAME = "roadmap2yes-prova.bin";
const CHECK_MIME = "application/octet-stream";
const TICKET_MS = 3600_000;

const failed = (code: string): Failed => ({ ok: false, code });
const at = (kind: CheckKind, step: number, detail: StorageWord | number) =>
  failed(storageCode(kind, step, detail));

/** The keys waiting for the check, else the ones in use. null = nothing to check. */
export async function readSecrets(
  actor: Actor,
  kind: CheckKind,
): Promise<{ box: Boxed; waiting: boolean } | null> {
  const row = await readPhotoService({ actorId: actor.userId, kind }, { withSecret: true });
  if (!row) return null;
  // A "Ricollega" given up halfway leaves an incomplete box waiting: the keys in use are still there.
  for (const sealed of [row.pending_box, row.secret_box]) {
    if (!sealed) continue;
    const box = openStorageSecret<Boxed>(sealed, actor.weddingId, kind);
    if (!(kind === "drive" ? box.refreshToken : box.keyId && box.key)) continue;
    const waiting = sealed === row.pending_box;
    if (!box.config && !waiting) box.config = row.config as Record<string, string>;
    return { box, waiting };
  }
  return null;
}

export function sealBox(box: Boxed, weddingId: string, kind: CheckKind): Buffer {
  return sealStorageSecret(box as DriveSecret, weddingId, kind);
}

export async function savePending(actor: Actor, kind: CheckKind, box: Boxed): Promise<void> {
  await savePhotoService({
    actorId: actor.userId,
    kind,
    action: "pending",
    box: sealBox(box, actor.weddingId, kind),
  });
}

/** Never throws: the code is also on the screen. */
export async function saveCheckCode(actor: Actor, kind: CheckKind, code: string): Promise<void> {
  try {
    await savePhotoService({
      actorId: actor.userId,
      kind,
      action: "check",
      fields: { check_code: code },
    });
  } catch {
    // Nothing stored yet for this kind, or the database is away.
  }
}

function connector(kind: CheckKind, box: Boxed): Storage {
  return kind === "drive"
    ? driveStorage({ config: box.config as DriveConfig, secret: box as DriveSecret })
    : s3Storage(kind, { config: box.config as S3Config, secret: box as S3Secret });
}

type Ticket = { r: string; u: string; w: Way; e: number };

function sealTicket(upload: Upload, actor: Actor, kind: CheckKind): string {
  const value: Ticket = {
    r: upload.ref,
    u: upload.uploadRef,
    w: upload.way,
    e: actor.now.getTime() + TICKET_MS,
  };
  return sealStorageSecret(value as unknown as DriveSecret, actor.weddingId, kind).toString(
    "base64url",
  );
}

export function openTicket(ticket: string, actor: Actor, kind: CheckKind): Upload | null {
  try {
    const value = openStorageSecret<Partial<Ticket>>(
      Buffer.from(ticket, "base64url").toString("base64"),
      actor.weddingId,
      kind,
    );
    const { r, u, w, e } = value;
    if (typeof r !== "string" || typeof u !== "string" || typeof e !== "number") return null;
    if (e <= actor.now.getTime() || (w !== "direct" && w !== "relay")) return null;
    return { ref: r, uploadRef: u, way: w, bytes: TEST_BYTES };
  } catch {
    return null;
  }
}

async function openCheckUpload(
  actor: Actor,
  kind: CheckKind,
  box: Boxed,
  way: Way,
): Promise<Sending> {
  const storage = connector(kind, box);
  const opened = await storage.open({
    name: CHECK_NAME,
    mime: CHECK_MIME,
    bytes: TEST_BYTES,
    origin: actor.origin,
    way,
  });
  const upload: Upload = { ...opened, bytes: TEST_BYTES };
  const plan = await storage.next(upload);
  return { ok: true, ticket: sealTicket(upload, actor, kind), way: upload.way, sends: plan.sends };
}

/** Steps 1-4, then the upload of step 5 is opened. */
export async function checkStart(actor: Actor, kind: CheckKind): Promise<StartResult> {
  let step = 1;
  try {
    const found = await readSecrets(actor, kind);
    if (!found) return { ok: false, code: "nothing" };
    let box = found.box;
    if (kind === "drive") {
      step = 2;
      const set = await setUpDrive(box as DriveSecret);
      box = { ...box, config: set.config, account: set.account };
    } else {
      step = 3;
      if (!box.config || !box.account) return { ok: false, code: "nothing" };
    }
    step = 4;
    const space = await connector(kind, box).space();
    const reserve = kind === "drive" ? 1_000_000_000 : 500_000_000;
    if (space.limit !== null && space.limit - reserve - space.used < TEST_BYTES) {
      return at(kind, 4, "PIENO");
    }
    await savePending(actor, kind, box);
    step = 5;
    return await openCheckUpload(actor, kind, box, "direct");
  } catch (error) {
    return failed(errorCode(kind, step, error));
  }
}

/** Between the two parts, and after them: how many bytes the service holds. */
export async function checkArrived(
  actor: Actor,
  kind: CheckKind,
  ticket: string,
): Promise<{ ok: true; received: number } | Failed> {
  try {
    const upload = openTicket(ticket, actor, kind);
    const found = upload && (await readSecrets(actor, kind));
    if (!upload || !found) return at(kind, 5, "SESSIONE");
    const plan = await connector(kind, found.box).next(upload);
    return { ok: true, received: plan.received };
  } catch (error) {
    return failed(errorCode(kind, 5, error));
  }
}

/** Google Drive only: the browser could not send, so the same file goes through our server. */
export async function checkRelay(
  actor: Actor,
  kind: CheckKind,
  ticket: string,
): Promise<Sending | Failed> {
  try {
    const upload = openTicket(ticket, actor, kind);
    const found = upload && (await readSecrets(actor, kind));
    if (kind !== "drive" || !upload || !found) return at(kind, 5, "SESSIONE");
    await connector(kind, found.box)
      .abort(upload)
      .catch(() => undefined);
    return await openCheckUpload(actor, kind, found.box, "relay");
  } catch (error) {
    return failed(errorCode(kind, 5, error));
  }
}

/** One piece of the relay way. Counted in the month's budget before it is passed on. */
export async function checkPiece(
  actor: Actor,
  kind: CheckKind,
  ticket: string,
  from: number,
  data: Uint8Array,
): Promise<{ ok: true; received: number } | Failed> {
  try {
    const upload = openTicket(ticket, actor, kind);
    const found = upload && (await readSecrets(actor, kind));
    if (!upload || !found || upload.way !== "relay") return at(kind, 5, "SESSIONE");
    if (!Number.isInteger(from) || data.length > PIECE_MAX_BYTES) return at(kind, 5, "DIMENSIONE");
    if (!(await takeTraffic("relay", data.length, actor.now))) return at(kind, 5, 429);
    const { received } = await connector(kind, found.box).append(upload, from, data);
    return { ok: true, received };
  } catch (error) {
    return failed(errorCode(kind, 5, error));
  }
}

const isGone = (error: unknown) =>
  error instanceof StorageError && (error.word === "NON-TROVATO" || error.status === 404);

/**
 * Google does not document cancelling an upload session, and the guest's phone holds its address: the check cancels
 * one of its own and then tries to send to it. "refuses" is what we want; anything else is written in the result.
 */
async function cancelledSession(
  storage: Storage,
  origin: string,
  way: Way,
): Promise<"refuses" | "accepts" | "unknown"> {
  const bytes = Math.min(1024, DRIVE_CHUNK_BYTES.relay);
  try {
    const opened = await storage.open({ name: CHECK_NAME, mime: CHECK_MIME, bytes, origin, way });
    const upload: Upload = { ...opened, bytes };
    await storage.abort(upload);
    try {
      await storage.append(upload, 0, new Uint8Array(bytes));
    } catch (error) {
      return error instanceof StorageError && error.word === "SESSIONE" ? "refuses" : "unknown";
    }
    await storage.remove(upload.ref);
    return "accepts";
  } catch {
    return "unknown";
  }
}

/**
 * R2 does not say it refuses a part of another length than the signed one (`finish` checks the sizes anyway): the
 * check tries it once, to know. Never fails the check.
 */
async function takesWrongLength(storage: Storage, origin: string): Promise<boolean> {
  try {
    const bytes = 1024;
    const opened = await storage.open({
      name: CHECK_NAME,
      mime: CHECK_MIME,
      bytes,
      origin,
      way: "direct",
    });
    const upload: Upload = { ...opened, bytes };
    try {
      const [part] = (await storage.next(upload)).sends;
      if (!part) return false;
      const answer = await fetch(part.url, {
        method: "PUT",
        body: new Uint8Array(bytes + 1),
        signal: AbortSignal.timeout(15_000),
      });
      await answer.body?.cancel();
      return answer.ok;
    } finally {
      await storage.abort(upload);
    }
  } catch {
    return false;
  }
}

/**
 * Step 6 for Backblaze and Cloudflare, first half: the upload is closed and the browser gets a signed address to
 * read it back, as "Scarica tutto" will. The server then reads it too (`checkVerify`).
 */
export async function checkRead(
  actor: Actor,
  kind: CheckKind,
  ticket: string,
): Promise<{ ok: true; url: string } | Failed> {
  let step = 5;
  try {
    const upload = openTicket(ticket, actor, kind);
    const found = upload && (await readSecrets(actor, kind));
    if (kind === "drive" || !upload || !found) return at(kind, 5, "SESSIONE");
    const storage = connector(kind, found.box);
    const done = await storage.finish(upload);
    step = 6;
    if (done.bytes !== TEST_BYTES) return at(kind, 6, "DIMENSIONE");
    return { ok: true, url: (await storage.directRead(upload.ref)).url };
  } catch (error) {
    return failed(errorCode(kind, step, error));
  }
}

/** "Scollega": Google's permission is taken back too. null = nothing to revoke. */
export async function driveSecretInUse(actor: {
  userId: string;
  weddingId: string;
}): Promise<DriveSecret | null> {
  try {
    const row = await readPhotoService(
      { actorId: actor.userId, kind: "drive" },
      { withSecret: true },
    );
    if (!row?.secret_box) return null;
    const box = openStorageSecret<Boxed>(row.secret_box, actor.weddingId, "drive");
    return box.refreshToken ? (box as DriveSecret) : null;
  } catch {
    return null;
  }
}

/** Steps 6 and 7; if both pass the service is switched on with these keys. `hash` = SHA-256 of what was sent. */
export async function checkVerify(
  actor: Actor,
  kind: CheckKind,
  ticket: string,
  hash: string,
): Promise<VerifyResult> {
  let step = 5;
  try {
    const upload = openTicket(ticket, actor, kind);
    const found = upload && (await readSecrets(actor, kind));
    if (!upload || !found?.box.account) return at(kind, 5, "SESSIONE");
    const { box } = found;
    const storage = connector(kind, box);
    const done = await storage.finish(upload);
    step = 6;
    if (done.bytes !== TEST_BYTES) return at(kind, 6, "DIMENSIONE");
    const read = Buffer.from(await (await storage.read(upload.ref)).arrayBuffer());
    if (createHash("sha256").update(read).digest("hex") !== hash) return at(kind, 6, "HASH");
    step = 7;
    await storage.remove(upload.ref, done.version);
    try {
      await (await storage.read(upload.ref)).body?.cancel();
      return at(kind, 7, "RIMASTO");
    } catch (error) {
      if (!isGone(error)) throw error;
    }
    const cancel =
      kind === "drive" ? await cancelledSession(storage, actor.origin, upload.way) : "refuses";
    const wrongLength = kind === "r2" && (await takesWrongLength(storage, actor.origin));
    const space = await storage.space();
    const { config: known, ...keys } = box;
    const config = { ...known };
    delete config.cancel;
    delete config.length;
    if (cancel !== "refuses") config.cancel = cancel;
    if (wrongLength) config.length = "accepts";
    await savePhotoService({
      actorId: actor.userId,
      kind,
      action: "activate",
      fields: {
        account_key: createHash("sha256").update(box.account!).digest("hex"),
        config,
        way: upload.way,
        space_limit: space.limit,
        space_used: space.used,
      },
      box: sealBox(keys, actor.weddingId, kind),
    });
    return { ok: true, way: upload.way, ...(wrongLength ? { notice: "misura" as const } : {}) };
  } catch (error) {
    if (error instanceof Error && error.message.includes("other_account")) {
      return failed(`${CODE_LETTER[kind]}7-ALTRO-ACCOUNT`);
    }
    return failed(errorCode(kind, step, error));
  }
}

/** The browser gave up: the unfinished upload goes, the code is kept. */
export async function checkAbandon(
  actor: Actor,
  kind: CheckKind,
  ticket: string | null,
): Promise<void> {
  try {
    const upload = ticket ? openTicket(ticket, actor, kind) : null;
    const found = upload && (await readSecrets(actor, kind));
    if (!upload || !found) return;
    const storage = connector(kind, found.box);
    await storage.abort(upload);
    // Given up after the reading address was asked: the file is already whole, and goes too.
    if (kind !== "drive") await storage.remove(upload.ref);
  } catch {
    // What stays is one small unfinished file.
  }
}
