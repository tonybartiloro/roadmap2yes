import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { InviteContent } from "@/domain/invites";
import type { Db } from "@/features/guests/data";
import type { EmailMessage, EmailOutcome, EmailServiceInfo } from "@/lib/email";
import { guestInviteMessage } from "@/lib/email/templates";
import { MAX_EMAIL_BODY_BYTES, MAX_EMAIL_GIF_BYTES } from "../email/answer";
import { isInviteGif } from "../email/gif-check";
import { isSameOrigin, readLimited } from "../email/request";
import type { TestEmailReply } from "./contract";
import { MAX_MAIL_TICKET_CHARS, readMailTicket } from "./ticket";

/**
 * `POST /api/inviti/prova` (FEAT-2026-030): the email of a test, to ONE address written by hand. What leaves is in the
 * ticket, which only the server can write; the request adds the address and the GIF. Nothing of the guests is read or
 * written. The place in the counter is taken LAST, just before sending: without it nothing leaves. One attempt, never
 * a second one.
 *
 * PERSONAL DATA RULE: logs carry codes only; no answer carries the address, a name or the ticket.
 */

/** `maxDuration` of the route. */
export const FUNCTION_MS = 60_000;
/** The same room as the real email, plus the longest ticket. */
export const MAX_TEST_BODY_BYTES = MAX_EMAIL_BODY_BYTES + MAX_MAIL_TICKET_CHARS;
/** Kept to answer, whatever the service does. */
const ANSWER_MS = 2_000;
/** With less time than this no place is taken and nothing is sent. */
const MIN_SEND_MS = 15_000;
const SLOT_MS = 8_000;

export type TestSendDeps = Readonly<{
  /** The user's client and id, or null without a session. */
  session(): Promise<Readonly<{ db: Db; userId: string }> | null>;
  service(): Promise<EmailServiceInfo>;
  now(): Promise<Date>;
  takeSlot(userId: string): Promise<boolean>;
  /** Keeps the function alive until the work is over, also when nobody waits for the answer. */
  keepAlive(work: Promise<unknown>): void;
  /** Milliseconds of the whole request, for the tests. */
  limitMs?: number;
}>;

type Why = Extract<TestEmailReply, { kind: "refused" }>["why"];
const refused = (why: Why): TestEmailReply => ({ kind: "refused", why });
const log = (code: string) => console.error(`[invite-test-email] ${code}`);

/** The rule of `invite_email_claim`: a comma, a bracket or a line break would be read as more than one address. */
const BAD = String.raw`\s<>",;:()\[\]\\\u0000-\u001F\u007F-\u009F@`;
const ADDRESS = new RegExp(`^[^${BAD}]+@[^${BAD}]+\\.[^${BAD}]+$`);
const MAX_ADDRESS = 254;

const fields = z.object({ ticket: z.string(), to: z.string(), gif: z.instanceof(File) }).strict();

export async function handleTestEmail(request: Request, deps: TestSendDeps): Promise<Response> {
  const work = answerTo(request, deps, performance.now() + (deps.limitMs ?? FUNCTION_MS)).catch((): TestEmailReply => {
    log("unexpected");
    return refused("unavailable");
  });
  deps.keepAlive(work);
  const reply = await work;
  return Response.json(reply, { status: statusOf(reply), headers: { "Cache-Control": "private, no-store" } });
}

function statusOf(reply: TestEmailReply): number {
  switch (reply.kind === "refused" ? reply.why : null) {
    case "session":
      return 401;
    case "forbidden":
      return 403;
    case "too_big":
      return 413;
    case "bad_request":
    case "address":
      return 400;
    case "unavailable":
      return 503;
    default:
      return 200;
  }
}

/** `guests/write` of the caller in their wedding; null = the database did not answer. */
async function canWrite(db: Db): Promise<boolean | null> {
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error) return null;
  if (!wedding.data) return false;
  const allowed = await db.rpc("has_permission", { p_wedding_id: wedding.data.id, p_area: "guests", p_action: "write" });
  return allowed.error ? null : allowed.data === true;
}

async function read(
  request: Request,
): Promise<{ ok: true; ticket: string; to: string; gif: Uint8Array } | { ok: false; why: Why }> {
  const bad = { ok: false, why: "bad_request" } as const;
  const type = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;/i.test(type)) return bad;
  let form: FormData;
  try {
    const body = await readLimited(request, MAX_TEST_BODY_BYTES);
    if (!body) return { ok: false, why: "too_big" };
    form = await new Response(body, { headers: { "content-type": type } }).formData();
  } catch {
    return bad; // cut off, or not a form
  }
  const entries = [...form.entries()];
  const parsed = fields.safeParse(Object.fromEntries(entries));
  // a field given twice is not a field: two addresses are two fields
  if (!parsed.success || new Set(form.keys()).size !== entries.length) return bad;
  const { ticket, to, gif: file } = parsed.data;
  if (to.length > MAX_ADDRESS || !ADDRESS.test(to)) return { ok: false, why: "address" };
  if (file.size > MAX_EMAIL_GIF_BYTES) return { ok: false, why: "too_big" };
  const gif = new Uint8Array(await file.arrayBuffer());
  if (!isInviteGif(gif)) return bad;
  return { ok: true, ticket, to, gif };
}

async function answerTo(request: Request, deps: TestSendDeps, end: number): Promise<TestEmailReply> {
  if (!isSameOrigin(request.headers)) return refused("forbidden");
  const session = await deps.session();
  if (!session) return refused("session");
  const allowed = await canWrite(session.db);
  if (allowed !== true) return refused(allowed === null ? "unavailable" : "forbidden");
  const service = await deps.service();
  if (service.state !== "on") return refused(service.state === "unknown" ? "unavailable" : "off");
  const input = await read(request);
  if (!input.ok) return refused(input.why);
  const mail = readMailTicket(input.ticket, session.userId, await deps.now());
  if (!mail.ok) return refused(mail.why === "expired" ? "expired" : "bad_request");
  const { fromName, ...rendered } = mail.data;
  const message = guestInviteMessage({
    to: input.to,
    rendered,
    // of the invitation only the name of the sender is used
    content: { coupleText: fromName } as InviteContent,
    gif: input.gif,
    sendId: randomUUID(),
  });

  if (end - performance.now() < SLOT_MS + MIN_SEND_MS) {
    log("too_late_to_send");
    return refused("unavailable");
  }
  // LAST: from here the place is used up, whatever happens to the email
  const slot = await within(SLOT_MS, deps.takeSlot(session.userId));
  if (slot === "late") {
    log("no_counter");
    return refused("unavailable");
  }
  if (!slot) return refused("limit");
  return replyOf(await deliver(end, service, message));
}

async function within<T>(ms: number, work: Promise<T>): Promise<T | "late"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => {
    timer = setTimeout(() => resolve("late"), Math.max(0, ms));
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Past the time of the function, or if the sender throws, nobody knows: never sent again. */
async function deliver(end: number, service: EmailServiceInfo, message: EmailMessage): Promise<EmailOutcome> {
  try {
    const outcome = await within(end - performance.now() - ANSWER_MS, service.sender.deliver(message));
    return outcome === "late" ? { status: "uncertain", code: "no_answer_in_time" } : outcome;
  } catch {
    return { status: "uncertain", code: "sender_error" };
  }
}

/**
 * "limit" in the reply is only the counter of the tests: the daily limit of the service is "unavailable". A refused
 * access is already marked by the sender, so the emails are now off.
 */
function replyOf(outcome: EmailOutcome): TestEmailReply {
  if (outcome.status === "sent") return { kind: "sent" };
  log(outcome.code);
  if (outcome.status === "uncertain") return { kind: "uncertain" };
  if (outcome.status === "stop") return refused(outcome.reason === "configuration" ? "off" : "unavailable");
  return refused(outcome.reason === "address" || outcome.reason === "refused" ? "rejected" : "unavailable");
}
