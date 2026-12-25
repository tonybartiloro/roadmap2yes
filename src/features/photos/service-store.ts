import "server-only";
import { openSecret, sealSecret } from "@/lib/email/secret-box";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  driveStorage,
  errorCode,
  s3Storage,
  serviceFailed,
  StorageError,
  type DriveConfig,
  type DriveSecret,
  type S3Config,
  type S3Secret,
  type ServiceKind,
  type Storage,
} from "@/lib/storage";

/**
 * Ninth scope of the secret key (ADR-0017): the stored photo services, the only place that opens or seals their
 * keys. RPCs only, never a table (pinned by `tests/unit/photos-scope.test.ts`). Nothing here logs a value.
 *
 * What a box holds (JSON): `DriveSecret` or `S3Secret`; while a Google consent is waiting, the pending box holds
 * `{clientId, clientSecret}`. `config` (not secret) is `DriveConfig` or `S3Config`.
 */
export class PhotoStoreError extends Error {
  constructor(readonly code = "photo_store_failed") {
    super(code);
    this.name = "PhotoStoreError";
  }
}

export type StoredPhotoService = {
  id: string;
  wedding_id: string;
  kind: ServiceKind;
  state: "on" | "paused" | "off";
  config: Record<string, unknown>;
  way: "direct" | "relay";
  version: number;
  failed_code: string | null;
  checked_at: string | null;
  check_code: string | null;
  space_limit: number | null;
  space_used: number | null;
  pending: boolean;
  /** Base64, only when asked with the secret. */
  secret_box?: string | null;
  pending_box?: string | null;
};

const fail = (message: string | undefined) =>
  new PhotoStoreError(/^[a-z_]{3,40}$/.test(message ?? "") ? message : undefined);

/** By id, or by the partner acting and the kind (the RPC checks the permission again). null = nothing stored. */
export async function readPhotoService(
  who: { id: string } | { actorId: string; kind: ServiceKind },
  options: { withSecret?: boolean } = {},
): Promise<StoredPhotoService | null> {
  const { data, error } = await createAdminClient().rpc("photo_service_read", {
    ...("id" in who ? { p_id: who.id } : { p_actor: who.actorId, p_kind: who.kind }),
    p_with_secret: options.withSecret ?? false,
  });
  if (error) throw fail(error.message);
  return (data ?? null) as unknown as StoredPhotoService | null;
}

/**
 * Saves on behalf of a partner: `pending` (box = credentials waiting for the check), `check` (fields
 * `{check_code}`), `activate` (fields `{account_key, config, way, space_limit, space_used}`, box = the secret to
 * keep, null = the one already there). `account_key` is 64 hex: hash `account` before passing it.
 */
export async function savePhotoService(input: {
  actorId: string;
  kind: ServiceKind;
  action: "pending" | "check" | "activate";
  fields?: Record<string, unknown>;
  box?: Uint8Array | null;
}): Promise<{ id: string; version: number }> {
  const hex = input.box ? `\\x${Buffer.from(input.box).toString("hex")}` : null;
  const { data, error } = await createAdminClient().rpc("photo_service_save", {
    p_actor: input.actorId,
    p_kind: input.kind,
    p_action: input.action,
    p_fields: (input.fields ?? {}) as Record<string, string>,
    p_box: hex as string,
  });
  if (error) throw fail(error.message);
  return data as unknown as { id: string; version: number };
}

/** A service that refused (`code`) is skipped for new files until it answers again (`null`). Never throws. */
export async function reportPhotoService(
  id: string,
  version: number,
  code: string | null,
): Promise<boolean> {
  try {
    const { data, error } = await createAdminClient().rpc("photo_service_report", {
      p_id: id,
      p_version: version,
      p_code: code as string,
    });
    return !error && data === true;
  } catch {
    return false;
  }
}

export async function savePhotoSpace(
  id: string,
  space: { limit: number | null; used: number },
): Promise<boolean> {
  const { error } = await createAdminClient().rpc("photo_service_space", {
    p_id: id,
    p_limit: space.limit as number,
    p_used: space.used,
  });
  return !error;
}

export function sealStorageSecret(
  value: DriveSecret | S3Secret | { clientId: string; clientSecret: string },
  weddingId: string,
  kind: ServiceKind,
): Buffer {
  return sealSecret(JSON.stringify(value), { weddingId, service: kind });
}

/** `box` as `photo_service_read` returns it (base64). Throws `secret_unreadable`. */
export function openStorageSecret<T = Record<string, string>>(
  box: string,
  weddingId: string,
  kind: ServiceKind,
): T {
  return JSON.parse(openSecret(Buffer.from(box, "base64"), { weddingId, service: kind })) as T;
}

/**
 * The value of the 10-minute cookie of the Google consent (state and PKCE verifier), encrypted and bound to the
 * wedding. `openOauthCookie` gives null for anything altered, expired or of another wedding.
 */
export function sealOauthCookie(
  data: { state: string; verifier: string },
  weddingId: string,
  now: Date,
): string {
  const value = { t: "oauth", s: data.state, v: data.verifier, e: now.getTime() + 600_000 };
  return sealSecret(JSON.stringify(value), { weddingId, service: "drive" }).toString("base64url");
}

export function openOauthCookie(
  cookie: string,
  weddingId: string,
  now: Date,
): { state: string; verifier: string } | null {
  try {
    const value = openStorageSecret<Record<string, unknown>>(
      Buffer.from(cookie, "base64url").toString("base64"),
      weddingId,
      "drive",
    );
    const { t, s, v, e } = value;
    if (t !== "oauth" || typeof s !== "string" || typeof v !== "string") return null;
    return typeof e === "number" && e > now.getTime() ? { state: s, verifier: v } : null;
  } catch {
    return null;
  }
}

/** The connector of a connected service, keys opened. null = disconnected or unreadable. */
export async function openPhotoStorage(
  serviceId: string,
): Promise<{ storage: Storage; service: StoredPhotoService } | null> {
  const service = await readPhotoService({ id: serviceId }, { withSecret: true });
  if (!service?.secret_box) return null;
  const { kind, wedding_id: weddingId, config } = service;
  try {
    const storage =
      kind === "drive"
        ? driveStorage({
            config: config as DriveConfig,
            secret: openStorageSecret<DriveSecret>(service.secret_box, weddingId, kind),
          })
        : s3Storage(kind, {
            config: config as S3Config,
            secret: openStorageSecret<S3Secret>(service.secret_box, weddingId, kind),
          });
    return { storage, service };
  } catch {
    return null;
  }
}

/**
 * After a failed call: when the service as a whole cannot take files, notes it (the couple gets the notice) and
 * says true. A rate limit of Google Drive passes by itself: the file moves on, the service is not marked.
 */
export async function noteStorageFailure(
  service: { id: string; version: number; kind: ServiceKind },
  step: number,
  error: unknown,
): Promise<boolean> {
  const code = errorCode(service.kind, step, error);
  console.warn(`foto: ${code}`);
  if (!serviceFailed(error)) return false;
  // A cap reached while reading (6) passes with the day and says nothing about uploads: the service is not
  // marked and the file stays where it is (BR12).
  if (step === 6 && error instanceof StorageError && error.word === "LIMITE") return false;
  // Refused while reading (6) or removing (7) one file: that file, not the whole service.
  const oneFile =
    (step === 6 || step === 7) &&
    error instanceof StorageError &&
    (error.word === "PERMESSO" || (!error.word && error.status === 403));
  if (oneFile) return false;
  const passing =
    service.kind === "drive" && error instanceof StorageError && error.word === "LIMITE";
  if (!passing) await reportPhotoService(service.id, service.version, code);
  return true;
}
