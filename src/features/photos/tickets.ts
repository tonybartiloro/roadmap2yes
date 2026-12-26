import "server-only";
import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { readRsvpLinkSecret } from "@/lib/app-config";
import { VIDEO_PIECE_BYTES, type PreviewSize } from "./contract";

/**
 * Signed tickets for the byte routes: one file, one purpose, a limited time. No session is needed, so whoever
 * makes a ticket must already have decided that the caller may see (or send) that file.
 * `s`/`m` = see a preview, `o` = open the original (12 hours); `u` = send pieces and previews (24 hours).
 * `gs`/`gm` = a preview shown to the guest who sent it: its views count against that phone's traffic.
 * `ps`/`pm` = a preview shown to every guest, `pv` = the pieces of a video: the address is the same for
 * everybody, so the shared cache answers; it changes at 04:00 UTC and ends two hours later.
 */
export type SharedPurpose = `p${PreviewSize}` | "pv";
type PrivatePurpose = PreviewSize | `g${PreviewSize}` | "o" | "u";
export type TicketPurpose = PrivatePurpose | SharedPurpose;

const HOUR = 3600;
const DAY = 24 * HOUR;
const HOURS: Record<PrivatePurpose, number> = { s: 12, m: 12, gs: 12, gm: 12, o: 12, u: 24 };
/** Seconds after midnight UTC when the shared addresses change (nobody is dancing). */
const SHARED_TURN = 4 * HOUR;
/** How long an address still works after the turn: a page opened just before it keeps showing. */
const SHARED_GRACE = 2 * HOUR;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function mac(body: string): Buffer {
  const key = Buffer.from(
    hkdfSync("sha256", readRsvpLinkSecret(), Buffer.alloc(0), "r2y-foto-biglietto:v1", 32),
  );
  return createHmac("sha256", key).update(body).digest();
}

function endOf(purpose: TicketPurpose, seconds: number): number {
  if (purpose === "ps" || purpose === "pm" || purpose === "pv") {
    const turn = (Math.floor((seconds - SHARED_TURN) / DAY) + 1) * DAY + SHARED_TURN;
    return turn + SHARED_GRACE;
  }
  // Rounded up to the hour, so a reloaded page gets the same address (browser cache).
  return (Math.ceil(seconds / HOUR) + HOURS[purpose]) * HOUR;
}

export function sealTicket(purpose: TicketPurpose, id: string, now: Date): string {
  const body = `${purpose}~${id}~${endOf(purpose, now.getTime() / 1000)}`;
  return `${body}~${mac(body).toString("base64url")}`;
}

function open(ticket: string, purposes: readonly TicketPurpose[], now: Date) {
  if (ticket.length > 200) return null;
  const [purpose, id, exp, signature, extra] = ticket.split("~");
  if (!purpose || !id || !exp || !signature || extra !== undefined) return null;
  if (!(purposes as readonly string[]).includes(purpose) || !UUID.test(id)) return null;
  const given = Buffer.from(signature, "base64url");
  const expected = mac(`${purpose}~${id}~${exp}`);
  // `toString` again: a base64url with stray bits decodes to the same bytes, and is refused.
  if (given.length !== expected.length || given.toString("base64url") !== signature) return null;
  if (!timingSafeEqual(given, expected) || !(Number(exp) * 1000 > now.getTime())) return null;
  return { purpose: purpose as TicketPurpose, id, exp: Number(exp) };
}

/** The file of a ticket that is ours, of one of these purposes and not expired; else null. */
export function readTicket(
  ticket: string,
  purposes: readonly TicketPurpose[],
  now: Date,
): { purpose: TicketPurpose; id: string } | null {
  const read = open(ticket, purposes, now);
  return read && { purpose: read.purpose, id: read.id };
}

/**
 * A shared ticket, with the whole seconds the answer may stay in a cache: never more than the address lives.
 */
export function readSharedTicket(
  ticket: string,
  purposes: readonly SharedPurpose[],
  now: Date,
): { purpose: SharedPurpose; id: string; maxAge: number } | null {
  const read = open(ticket, purposes, now);
  if (!read) return null;
  const maxAge = Math.floor(read.exp - now.getTime() / 1000);
  return { purpose: read.purpose as SharedPurpose, id: read.id, maxAge };
}

export function previewUrl(id: string, size: PreviewSize, now: Date): string {
  return `/foto/dati/m/${sealTicket(size, id, now)}.jpg`;
}

/** The same for the guest's own page. */
export function guestPreviewUrl(id: string, size: PreviewSize, now: Date): string {
  return `/foto/dati/m/${sealTicket(`g${size}`, id, now)}.jpg`;
}

/** In the gallery, for a file everybody sees. Never for a hidden one: that is `guestPreviewUrl`. */
export function sharedPreviewUrl(id: string, size: PreviewSize, now: Date): string {
  return `/foto/dati/g/${sealTicket(`p${size}`, id, now)}.jpg`;
}

/** The addresses of the pieces of a video of `bytes` bytes, in order. */
export function videoPieceUrls(id: string, bytes: number, now: Date): string[] {
  const ticket = sealTicket("pv", id, now);
  const count = Math.ceil(bytes / VIDEO_PIECE_BYTES);
  return Array.from({ length: count }, (_, n) => `/foto/dati/v/${ticket}/${n}`);
}

/** For the couple's pages only. `download` = save with a name instead of opening. */
export function originalUrl(id: string, now: Date, options: { download?: boolean } = {}): string {
  return `/foto/dati/o/${sealTicket("o", id, now)}${options.download ? "?scarica=1" : ""}`;
}
