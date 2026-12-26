import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { clientIp } from "@/features/auth/limiter-keys";
import { ipBucket } from "@/features/rsvp/limiter";
import { readSupabaseSecretKey } from "@/lib/app-config";
import { getNow } from "@/lib/clock";
import { DEVICE_COOKIE } from "./contract";

/**
 * Which phone is this (plan "Addresses and secrets"): 32 random bytes in an httpOnly cookie, of which the
 * database keeps only the sha256. The IP is only ever a keyed digest.
 */
const SHAPE = /^[A-Za-z0-9_-]{43}$/;
const YEAR_SECONDS = 365 * 24 * 3600;

export function newDevice(): string {
  return randomBytes(32).toString("base64url");
}

/** PostgREST bytea literal of the cookie's hash; null when there is no usable cookie. */
export function deviceHash(value: string | null | undefined): string | null {
  if (!value || !SHAPE.test(value)) return null;
  return `\\x${createHash("sha256").update(value).digest("hex")}`;
}

export function deviceCookie(value: string, secure: boolean): string {
  return `${DEVICE_COOKIE}=${value}; Path=/foto; Max-Age=${YEAR_SECONDS}; HttpOnly; SameSite=Lax${
    secure ? "; Secure" : ""
  }`;
}

export function readDeviceCookie(header: string | null): string | null {
  for (const part of (header ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === DEVICE_COOKIE && value && SHAPE.test(value)) return value;
  }
  return null;
}

/** Own HMAC context: a key of this limiter never collides with the RSVP or login ones. */
export function photoIpKey(ip: string | null): string | null {
  if (ip === null) return null;
  return `\\x${createHmac("sha256", readSupabaseSecretKey())
    .update(`r2y-foto:ip:${ipBucket(ip)}`)
    .digest("hex")}`;
}

/** What a server page needs to call `loadPhotoPage`. */
export async function readGuestContext(): Promise<{
  ip: string | null;
  device: string | null;
  now: Date;
}> {
  return {
    ip: clientIp(await headers()),
    device: (await cookies()).get(DEVICE_COOKIE)?.value ?? null,
    now: await getNow(),
  };
}
