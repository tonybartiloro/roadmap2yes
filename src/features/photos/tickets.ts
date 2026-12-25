import "server-only";
import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { readRsvpLinkSecret } from "@/lib/app-config";
import type { PreviewSize } from "./contract";

/**
 * Signed tickets for the byte routes: one file, one purpose, a limited time. No session is needed, so whoever
 * makes a ticket must already have decided that the caller may see (or send) that file.
 * `s`/`m` = see a preview, `o` = open the original (12 hours); `u` = send pieces and previews (24 hours).
 * `gs`/`gm` = a preview shown to the guest who sent it: its views count against that phone's traffic.
 */
export type TicketPurpose = PreviewSize | `g${PreviewSize}` | "o" | "u";

const HOUR = 3600;
const HOURS: Record<TicketPurpose, number> = { s: 12, m: 12, gs: 12, gm: 12, o: 12, u: 24 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function mac(body: string): Buffer {
  const key = Buffer.from(
    hkdfSync("sha256", readRsvpLinkSecret(), Buffer.alloc(0), "r2y-foto-biglietto:v1", 32),
  );
  return createHmac("sha256", key).update(body).digest();
}

/** The end is rounded up to the hour, so a reloaded page gets the same address (browser cache). */
export function sealTicket(purpose: TicketPurpose, id: string, now: Date): string {
  const exp = (Math.ceil(now.getTime() / 1000 / HOUR) + HOURS[purpose]) * HOUR;
  const body = `${purpose}~${id}~${exp}`;
  return `${body}~${mac(body).toString("base64url")}`;
}

/** The file of a ticket that is ours, of one of these purposes and not expired; else null. */
export function readTicket(
  ticket: string,
  purposes: readonly TicketPurpose[],
  now: Date,
): { purpose: TicketPurpose; id: string } | null {
  if (ticket.length > 200) return null;
  const [purpose, id, exp, signature, extra] = ticket.split("~");
  if (!purpose || !id || !exp || !signature || extra !== undefined) return null;
  if (!(purposes as readonly string[]).includes(purpose) || !UUID.test(id)) return null;
  const given = Buffer.from(signature, "base64url");
  const expected = mac(`${purpose}~${id}~${exp}`);
  // `toString` again: a base64url with stray bits decodes to the same bytes, and is refused.
  if (given.length !== expected.length || given.toString("base64url") !== signature) return null;
  if (!timingSafeEqual(given, expected) || !(Number(exp) * 1000 > now.getTime())) return null;
  return { purpose: purpose as TicketPurpose, id };
}

export function previewUrl(id: string, size: PreviewSize, now: Date): string {
  return `/foto/dati/m/${sealTicket(size, id, now)}.jpg`;
}

/** The same for the guest's own page. */
export function guestPreviewUrl(id: string, size: PreviewSize, now: Date): string {
  return `/foto/dati/m/${sealTicket(`g${size}`, id, now)}.jpg`;
}

/** For the couple's pages only. `download` = save with a name instead of opening. */
export function originalUrl(id: string, now: Date, options: { download?: boolean } = {}): string {
  return `/foto/dati/o/${sealTicket("o", id, now)}${options.download ? "?scarica=1" : ""}`;
}
