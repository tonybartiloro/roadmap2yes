import { createHash, createHmac, randomUUID } from "node:crypto";
import { readRsvpLinkSecret, readSiteUrl, type Env } from "@/lib/app-config";

/**
 * The addresses of the guest page (plan "Addresses and secrets", ADR-0003 pattern). The token is derived from
 * `RSVP_LINK_SECRET` and the id kept in `photo_settings`; the database has only its sha256.
 * No `server-only`: the e2e seed may reuse it.
 */
export type PhotoTokenKind = "qr" | "trial";

const CONTEXT: Record<PhotoTokenKind, string> = {
  qr: "r2y-foto:v1:",
  trial: "r2y-foto-prova:v1:",
};

export function derivePhotoToken(secret: string, kind: PhotoTokenKind, id: string): string {
  return createHmac("sha256", secret).update(`${CONTEXT[kind]}${id}`).digest("base64url");
}

/** PostgREST bytea literal of sha256(token): what the RPCs take. */
export function hashPhotoToken(token: string): string {
  return `\\x${createHash("sha256").update(token).digest("hex")}`;
}

export function isPhotoTokenShape(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

/** The address to show, copy or draw as a QR, from `qr_id` or `trial_id`. */
export function photoUrl(kind: PhotoTokenKind, id: string, env: Env = process.env): string {
  return `${readSiteUrl(env)}/foto/${derivePhotoToken(readRsvpLinkSecret(env), kind, id)}`;
}

/** A fresh id with what `photo_qr_set` / `photo_trial_set` store (`p_id`, `p_hash`), and its address. */
export function newPhotoAddress(
  kind: PhotoTokenKind,
  env: Env = process.env,
): { id: string; hash: string; url: string } {
  const id = randomUUID();
  const token = derivePhotoToken(readRsvpLinkSecret(env), kind, id);
  return { id, hash: hashPhotoToken(token), url: photoUrl(kind, id, env) };
}
