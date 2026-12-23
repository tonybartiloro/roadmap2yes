import "server-only";
import { z } from "zod";
import { STYLES_BY_EVENT, isPaletteNumber, isStyleId } from "@/domain/invites";
import { laterThan, type LatestSent, type SentCopy, type SentInvite } from "@/domain/invites/sent";
import type { Db } from "@/features/guests/data";
import { isPlainDate } from "@/lib/dates/plain-date";
import { classifyDbError, type DbErrorKind } from "@/lib/supabase/errors";

/**
 * Reads of the invitations sent (FEAT-2026-026, T20 and T28), with the USER'S client: `invite_sent_list` and
 * `invite_sent_latest` check guests/read themselves. A failure is never an empty archive, and carries only a code:
 * nothing here logs, and no result has a database message or a value that did not pass (names, BR12).
 * Emails come in keys of their own: a database without them, or without any, reads as in release 3.
 */

export type SentFailure =
  /** `not_migrated`: the database has no archive yet, the screens leave it out. */
  | Readonly<{ ok: false; code: "forbidden" | "not_migrated" | "invalid_answer" }>
  | Readonly<{ ok: false; code: "error"; infra: DbErrorKind | null }>;

export type SentPage = Readonly<{
  ok: true;
  /** Chat and emails together, by the time they left. */
  items: SentInvite[];
  /** Opaque (microseconds): goes back as `before` untouched. Null = no more. */
  next: string | null;
}>;
export type SentLatest = Readonly<{ ok: true }> & LatestSent;

const NOT_MIGRATED = new Set(["42P01", "42883", "PGRST205", "PGRST202"]);

const event = z.enum(["wedding", "party"]);
const instant = z.iso.datetime({ offset: true });

const person = z
  .object({
    part: event,
    guest_id: z.guid().nullable(),
    first_name: z.string().min(1).nullable(),
    address: z.string().nullable(),
  })
  // deleted for good = all three empty, never a nameless person
  .refine((p) => (p.guest_id === null) === (p.first_name === null) && (p.guest_id !== null || p.address === null))
  .transform((p) => ({ part: p.part, guestId: p.guest_id, firstName: p.first_name, address: p.address }));

const copyFields = {
  id: z.guid(),
  link_id: z.guid().nullable(),
  channel: z.enum(["video", "message"]),
  event,
  sent_at: instant,
  sent_by: z.guid(),
  style: z.string().refine(isStyleId),
  palette: z.number().refine(isPaletteNumber),
  couple: z.array(z.string()).min(1).max(2),
  date: z.string().refine(isPlainDate).nullable(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  place: z.string().nullable(),
  people: z.array(person).min(1),
};
const emailFields = {
  ...copyFields,
  channel: z.literal("email"),
  service: z.enum(["gmail", "resend", "smtp"]),
  status: z.enum(["claimed", "sent", "failed", "uncertain"]),
  reason: z.string().regex(/^[a-z0-9_]{1,40}$/).nullable(),
  subject: z.string().min(1),
};
const textFields = { phrase: z.string().min(1), message: z.string().nullable(), message_text: z.string().nullable() };

const ownStyle = (c: { event: "wedding" | "party"; style: SentCopy["style"] }) => STYLES_BY_EVENT[c.event].includes(c.style);
const copyRow = z.object(copyFields).refine(ownStyle);
const inviteRow = z.object({ ...copyFields, ...textFields }).refine(ownStyle);
const emailRow = z.object(emailFields).refine(ownStyle);
const emailInviteRow = z.object({ ...emailFields, ...textFields }).refine(ownStyle);

const toCopy = (row: z.infer<typeof copyRow> | z.infer<typeof emailRow>): SentCopy => ({
  id: row.id,
  linkId: row.link_id,
  channel: row.channel,
  event: row.event,
  sentAt: row.sent_at,
  sentBy: row.sent_by,
  style: row.style,
  palette: row.palette,
  couple: row.couple,
  date: row.date,
  time: row.time,
  place: row.place,
  people: row.people,
  ...(row.channel === "email"
    ? { email: { service: row.service, status: row.status, reason: row.reason, subject: row.subject } }
    : {}),
});
const toInvite = (row: z.infer<typeof inviteRow> | z.infer<typeof emailInviteRow>): SentInvite => ({
  ...toCopy(row),
  phrase: row.phrase,
  message: row.message,
  messageText: row.message_text,
});
const newestFirst = <T extends SentCopy>(copies: readonly T[]): T[] =>
  copies.toSorted((a, b) => (a.sentAt === b.sentAt ? 0 : laterThan(a.sentAt, b.sentAt) ? -1 : 1));

const listAnswer = z.object({
  items: z.array(inviteRow),
  emails: z.array(emailInviteRow).optional(),
  next: instant.nullable(),
});
const byGuest = z.record(z.guid(), z.guid());
const allThere = (copies: readonly { id: string }[], ...books: Record<string, string>[]): boolean => {
  const ids = new Set(copies.map((c) => c.id));
  return books.every((book) => Object.values(book).every((id) => ids.has(id)));
};
const latestAnswer = z
  .object({
    copies: z.array(copyRow),
    latest: byGuest,
    emails: z.array(emailRow).default([]),
    email_latest: byGuest.default({}),
    email_received: byGuest.default({}),
  })
  .refine((a) => allThere(a.copies, a.latest) && allThere(a.emails, a.email_latest, a.email_received));

function failure(error: { code?: string }): SentFailure {
  if (error.code === "42501") return { ok: false, code: "forbidden" };
  if (error.code && NOT_MIGRATED.has(error.code)) return { ok: false, code: "not_migrated" };
  return { ok: false, code: "error", infra: classifyDbError(error) };
}

/** "Inviti mandati" of these people, newest first, whatever link or invitation they were in (AC18). `limit` 1-50. */
export async function loadSentInvites(
  db: Db,
  input: { guestIds: readonly string[]; before?: string | null; limit?: number },
): Promise<SentPage | SentFailure> {
  const result = await db.rpc("invite_sent_list", {
    p_guest_ids: [...input.guestIds],
    ...(input.before ? { p_before: input.before } : {}),
    ...(input.limit ? { p_limit: input.limit } : {}),
  });
  if (result.error) return failure(result.error);
  const answer = listAnswer.safeParse(result.data);
  if (!answer.success) return { ok: false, code: "invalid_answer" };
  const { items, emails, next } = answer.data;
  // without emails the order stays the one of the database
  return { ok: true, items: emails ? newestFirst([...items, ...emails].map(toInvite)) : items.map(toInvite), next };
}

/** The last send of every live person, of any channel: what `resendReasons` starts from (AC12), and the last emails. */
export async function loadLatestSent(db: Db): Promise<SentLatest | SentFailure> {
  const result = await db.rpc("invite_sent_latest");
  if (result.error) return failure(result.error);
  const answer = latestAnswer.safeParse(result.data);
  if (!answer.success) return { ok: false, code: "invalid_answer" };
  const { latest, email_latest: lastEmails, email_received: received } = answer.data;
  const chat = answer.data.copies.map(toCopy);
  if (answer.data.emails.length === 0) return { ok: true, copies: chat, byGuest: latest };

  const emails = answer.data.emails.map(toCopy);
  const sentAt = new Map([...chat, ...emails].map((copy) => [copy.id, copy.sentAt]));
  const last: Record<string, string> = { ...latest };
  for (const [guest, id] of Object.entries(received)) {
    const other = last[guest];
    if (other === undefined || laterThan(sentAt.get(id)!, sentAt.get(other)!)) last[guest] = id;
  }
  // an email that did not leave stays out of `copies`: its link was not sent (BR16)
  const left = new Set(Object.values(received));
  return {
    ok: true,
    copies: newestFirst([...chat, ...emails.filter((copy) => left.has(copy.id))]),
    byGuest: last,
    emails: { copies: emails, byGuest: lastEmails },
  };
}
