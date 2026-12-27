import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { buildInviteContent, placeLabel, type InviteContent, type InviteEvent, type InvitePerson } from "@/domain/invites";
import { readRsvpLinkSecret, type Env } from "@/lib/app-config";

/**
 * The two tickets of "Manda una prova" (FEAT-2026-030): nothing is written anywhere, what a test needs travels
 * encrypted. `page` is the address of the test page (72 hours), `mail` what `POST /api/inviti/prova` sends (30 minutes,
 * only for who prepared it).
 *
 * Ticket = base64url of version(1) | nonce(12) | ciphertext | tag(16). AES-256-GCM, key from HKDF-SHA256 over
 * `RSVP_LINK_SECRET` with its own label; the kind (and the user) are in the associated data, the expiry inside the
 * ciphertext. A ticket cannot be revoked alone: changing the version of the label turns all of them off.
 * Nothing here logs, and a failure never says what was inside.
 */

const LABEL = "r2y-invite-test:v1";
const VERSION = 1;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const OVERHEAD = 1 + NONCE_BYTES + TAG_BYTES;

export const PAGE_TICKET_MS = 72 * 60 * 60 * 1000;
export const MAIL_TICKET_MS = 30 * 60 * 1000;
/** Over this the address is too long for a chat: "Troppi nomi per una prova". */
export const MAX_PAGE_DATA_BYTES = 1200;
export const MAX_PAGE_TICKET_CHARS = Math.ceil(((MAX_PAGE_DATA_BYTES + OVERHEAD) * 4) / 3);
export const MAX_MAIL_TICKET_CHARS = 64_000;

/** What the test page is drawn from. No ids of guests: the page makes its own. */
export type PageData = Readonly<{
  event: InviteEvent;
  style: string;
  palette: number;
  /** In the order of the names of this invitation. */
  people: readonly Readonly<{ firstName: string; category: InvitePerson["category"] }>[];
  /** Already in the order the couple chose (`first` = 1 for who reads it). */
  couple: readonly string[];
  date: string | null;
  time: string | null;
  /** Not there or null = none. */
  music?: string | null;
  location: Readonly<{ name: string | null; comune: string | null }> | null;
  /** null = the default one. */
  phrase: string | null;
  responsesUntil: string | null;
  themeId: string;
  /**
   * The wedding, so the page can show what a guest sees now (FEAT-2026-039). It never leaves the server.
   * Not there = a ticket made before: the page is the one from the ticket alone.
   */
  weddingId?: string;
}>;

export type MailData = Readonly<{ subject: string; html: string; text: string; fromName: string }>;

export type TicketRead<T> =
  | { ok: true; data: T; expiresAt: Date }
  | { ok: false; why: "expired" | "bad" };

/** The invitation of a test, the same for the sheet and for the page. */
export function ticketContent(data: PageData): InviteContent | null {
  return buildInviteContent({
    event: data.event,
    people: data.people.map((p, position) => ({ firstName: p.firstName, category: p.category, position })),
    partner1: data.couple[0] ?? null,
    partner2: data.couple[1] ?? null,
    date: data.date,
    time: data.time,
    place: placeLabel(data.location?.name, data.location?.comune),
    style: data.style,
    palette: data.palette,
    music: data.music,
    texts: { phrase: data.phrase },
  });
}

const key = (env: Env): Buffer =>
  Buffer.from(hkdfSync("sha256", readRsvpLinkSecret(env), Buffer.alloc(0), LABEL, 32));

const associated = (kind: "page" | "mail", userId: string): Buffer =>
  Buffer.from(`${LABEL}\u0000${kind}\u0000${userId}`, "utf8");

function seal(plain: Buffer, aad: Buffer, env: Env): string {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key(env), nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(aad);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([Buffer.of(VERSION), nonce, body, cipher.getAuthTag()]).toString("base64url");
}

function open<T>(token: string, maxChars: number, aad: Buffer, now: Date, env: Env): TicketRead<T> {
  const bad = { ok: false, why: "bad" } as const;
  // shape and length first: nothing is decrypted for a string that cannot be a ticket
  if (token.length > maxChars || !/^[A-Za-z0-9_-]+$/.test(token)) return bad;
  const raw = Buffer.from(token, "base64url");
  // one string only for one ticket: the unused bits of the last character are not ignored
  if (raw.length <= OVERHEAD || raw[0] !== VERSION || raw.toString("base64url") !== token) return bad;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(env), raw.subarray(1, 1 + NONCE_BYTES), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(aad);
    decipher.setAuthTag(raw.subarray(raw.length - TAG_BYTES));
    const plain = Buffer.concat([decipher.update(raw.subarray(1 + NONCE_BYTES, raw.length - TAG_BYTES)), decipher.final()]);
    const { x, d } = JSON.parse(plain.toString("utf8")) as { x: number; d: T };
    if (!(now.getTime() < x)) return { ok: false, why: "expired" };
    return { ok: true, data: d, expiresAt: new Date(x) };
  } catch {
    return bad;
  }
}

/** Short keys: every byte makes the link longer. */
type Packed = {
  e: "w" | "p";
  s: string;
  c: number;
  n: string[];
  /** One letter a person: a(dult), c(hild), i(nfant). */
  k: string;
  o: readonly string[];
  d: string | null;
  t: string | null;
  l: [string | null, string | null] | null;
  f: string | null;
  r: string | null;
  h: string;
  /** Only when there is music. */
  m?: string;
  /** The wedding id: its 16 bytes in base64url. */
  w?: string;
};

const HEX_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const packId = (id: string): string => Buffer.from(id.replaceAll("-", ""), "hex").toString("base64url");

function unpackId(packed: string): string | undefined {
  const hex = Buffer.from(packed, "base64url").toString("hex");
  const id = hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  return HEX_ID.test(id) ? id : undefined;
}

const CATEGORY = { a: "adult", c: "child", i: "infant" } as const;

/** null = too much to fit in a link (too many names). */
export function sealPageTicket(data: PageData, now: Date, env: Env = process.env): string | null {
  const packed: Packed = {
    e: data.event === "wedding" ? "w" : "p",
    s: data.style,
    c: data.palette,
    n: data.people.map((p) => p.firstName),
    k: data.people.map((p) => p.category.charAt(0)).join(""),
    o: data.couple,
    d: data.date,
    t: data.time,
    l: data.location ? [data.location.name, data.location.comune] : null,
    f: data.phrase,
    r: data.responsesUntil,
    h: data.themeId,
    ...(data.music ? { m: data.music } : {}),
    ...(data.weddingId && HEX_ID.test(data.weddingId) ? { w: packId(data.weddingId) } : {}),
  };
  const plain = Buffer.from(JSON.stringify({ x: now.getTime() + PAGE_TICKET_MS, d: packed }), "utf8");
  return plain.length > MAX_PAGE_DATA_BYTES ? null : seal(plain, associated("page", ""), env);
}

export function readPageTicket(token: string, now: Date, env: Env = process.env): TicketRead<PageData> {
  const read = open<Packed>(token, MAX_PAGE_TICKET_CHARS, associated("page", ""), now, env);
  if (!read.ok) return read;
  const p = read.data;
  const weddingId = p.w ? unpackId(p.w) : undefined;
  return {
    ...read,
    data: {
      event: p.e === "w" ? "wedding" : "party",
      style: p.s,
      palette: p.c,
      people: p.n.map((firstName, i) => ({ firstName, category: CATEGORY[p.k[i] as keyof typeof CATEGORY] ?? "adult" })),
      couple: p.o,
      date: p.d,
      time: p.t,
      ...(p.m ? { music: p.m } : {}),
      location: p.l ? { name: p.l[0], comune: p.l[1] } : null,
      phrase: p.f,
      responsesUntil: p.r,
      themeId: p.h,
      ...(weddingId ? { weddingId } : {}),
    },
  };
}

export function sealMailTicket(data: MailData, userId: string, now: Date, env: Env = process.env): string {
  const plain = Buffer.from(JSON.stringify({ x: now.getTime() + MAIL_TICKET_MS, d: data }), "utf8");
  return seal(plain, associated("mail", userId), env);
}

export function readMailTicket(token: string, userId: string, now: Date, env: Env = process.env): TicketRead<MailData> {
  return open<MailData>(token, MAX_MAIL_TICKET_CHARS, associated("mail", userId), now, env);
}
