import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { readRsvpLinkSecret, type Env } from "@/lib/app-config";

/**
 * The secret of an external service, encrypted for the database: the password or API key of the email service
 * (ADR-0010), the keys of the photo storage services as JSON (ADR-0017), the signing key of the phone alerts
 * (ADR-0022).
 *
 * Box = version(1) | nonce(12) | ciphertext | tag(16). AES-256-GCM; the key comes from HKDF-SHA256 over
 * `RSVP_LINK_SECRET` with the label of the service's family; the associated data bind the box to wedding +
 * service, so a box copied into another row does not open. Errors carry a fixed code, never a value or the
 * underlying message.
 */
export type SecretBoxContext = { weddingId: string; service: keyof typeof LABELS };
export type SecretBoxErrorCode = "secret_key_missing" | "secret_unreadable";

export class SecretBoxError extends Error {
  readonly code: SecretBoxErrorCode;
  constructor(code: SecretBoxErrorCode) {
    super(code);
    this.name = "SecretBoxError";
    this.code = code;
  }
}

// The email labels must never change: boxes already saved open only with them.
const EMAIL = "r2y-email-service:v1";
const STORAGE = "r2y-photo-storage:v1";
const PUSH = "r2y-web-push:v1";
const LABELS = {
  gmail: EMAIL,
  resend: EMAIL,
  drive: STORAGE,
  b2: STORAGE,
  r2: STORAGE,
  push: PUSH,
} as const;
const VERSION = 1;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
/**
 * The database accepts boxes of 29 to 2048 bytes (1 + 12 + 16 plus 1 to 2019 bytes of secret). The limit is in
 * BYTES of UTF-8 (a character can take up to 4), well inside the database's.
 */
export const MAX_SECRET_BYTES = 1000;
/** Kept for callers written before the byte limit: a string of up to this many characters may still be too long. */
export const MAX_SECRET_CHARS = MAX_SECRET_BYTES;

export function secretFits(secret: string): boolean {
  const bytes = Buffer.byteLength(secret, "utf8");
  return bytes >= 1 && bytes <= MAX_SECRET_BYTES;
}

function deriveKey(env: Env, label: string): Buffer {
  let secret: string;
  try {
    secret = readRsvpLinkSecret(env);
  } catch {
    throw new SecretBoxError("secret_key_missing");
  }
  return Buffer.from(hkdfSync("sha256", secret, Buffer.alloc(0), label, 32));
}

function associatedData(context: SecretBoxContext): Buffer {
  return Buffer.from(
    `${LABELS[context.service]}\u0000${context.weddingId}\u0000${context.service}`,
    "utf8",
  );
}

export function sealSecret(
  secret: string,
  context: SecretBoxContext,
  env: Env = process.env,
): Buffer {
  if (!secretFits(secret)) throw new SecretBoxError("secret_unreadable");
  const key = deriveKey(env, LABELS[context.service]);
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(associatedData(context));
  const body = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.of(VERSION), nonce, body, cipher.getAuthTag()]);
}

/** Opens a box. Any failure (wrong key, other wedding or service, tampering, unknown version) is `secret_unreadable`. */
export function openSecret(
  box: Uint8Array,
  context: SecretBoxContext,
  env: Env = process.env,
): string {
  const key = deriveKey(env, LABELS[context.service]);
  const raw = Buffer.from(box);
  if (raw.length < 1 + NONCE_BYTES + TAG_BYTES + 1 || raw[0] !== VERSION) {
    throw new SecretBoxError("secret_unreadable");
  }
  try {
    const nonce = raw.subarray(1, 1 + NONCE_BYTES);
    const tag = raw.subarray(raw.length - TAG_BYTES);
    const body = raw.subarray(1 + NONCE_BYTES, raw.length - TAG_BYTES);
    const decipher = createDecipheriv("aes-256-gcm", key, nonce, { authTagLength: TAG_BYTES });
    decipher.setAAD(associatedData(context));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    throw new SecretBoxError("secret_unreadable");
  }
}
