import "server-only";
import { z } from "zod";
import type { Db } from "@/features/guests/data";
import type { EmailOutcome, EmailServiceInfo } from "@/lib/email";
import { guestInviteMessage } from "@/lib/email/templates";
import type { EmailAnswer } from "./answer";
import { blockedBy, composeEmail } from "./compose";
import { changedPart, seenMark } from "./seen";
import { isSameOrigin, readEmailRequest, type EmailRequest } from "./request";

/**
 * `POST /api/inviti/email` (FEAT-2026-026 plan section 5, ADR-0013): one GIF in, one email out. The checks are in the
 * order of the plan, and nothing is reserved until all of them pass. Then reserve, send, settle: from the reservation on
 * the work no longer looks at the connection. If the function dies in between, the row stays `claimed`, which reads as
 * "Non sappiamo se è partita" after 2 minutes; nothing here or elsewhere sends it again.
 *
 * PERSONAL DATA RULE: logs carry codes only.
 *
 * KEY RULE (SEC4-1): the claim gives a one-time key and only who has it can write the outcome. The browser has the same
 * session, so the key stays between the claim and `settle`: never in an answer, a log or an error.
 */

/** `maxDuration` of the route. */
export const FUNCTION_MS = 60_000;
/** Kept for the settle, whatever the service does. */
const SETTLE_MS = 6_000;
const SETTLE_ATTEMPT_MS = 2_500;
/** With less time than this nothing is reserved: a slow upload must not become an email nobody knows of. */
const MIN_SEND_MS = 15_000;
const CLAIM_MS = 10_000;

export type SendDeps = Readonly<{
  /** The user's client, or null without a session. */
  session(): Promise<Db | null>;
  service(): Promise<EmailServiceInfo>;
  now(): Promise<Date>;
  /** Keeps the function alive until the work is over, also when nobody waits for the answer. */
  keepAlive(work: Promise<unknown>): void;
  /** Milliseconds of the whole request, for the tests. */
  limitMs?: number;
}>;

const claimAnswer = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("claimed"),
    send_id: z.guid(),
    key: z.string().min(1),
    to: z.string(),
    updated: z.boolean(),
    used: z.number(),
    cap: z.number(),
  }),
  z.object({ state: z.enum(["changed", "no_date", "no_address", "invalid_address"]) }),
  z.object({ state: z.literal("limit"), used: z.number(), cap: z.number(), resume_at: z.string() }),
  z.object({
    state: z.enum(["busy", "already", "uncertain"]),
    send_id: z.guid(),
    status: z.enum(["claimed", "sent", "uncertain"]),
    sent_at: z.string(),
  }),
]);

const log = (code: string) => console.error(`[invite-email] ${code}`);
const stop = (why: Extract<EmailAnswer, { kind: "stop" }>["why"] & string) => ({ kind: "stop", why }) as EmailAnswer;

/** `guests/write` of the caller in their wedding; null = the database did not answer. */
async function canWrite(db: Db): Promise<boolean | null> {
  const wedding = await db.from("weddings").select("id").limit(1).maybeSingle();
  if (wedding.error) return null;
  if (!wedding.data) return false;
  const allowed = await db.rpc("has_permission", { p_wedding_id: wedding.data.id, p_area: "guests", p_action: "write" });
  return allowed.error ? null : allowed.data === true;
}

export async function handleInviteEmail(request: Request, deps: SendDeps): Promise<Response> {
  const work = answerTo(request, deps, performance.now() + (deps.limitMs ?? FUNCTION_MS)).catch((): EmailAnswer => {
    log("unexpected");
    return stop("unavailable");
  });
  deps.keepAlive(work);
  const answer = await work;
  return Response.json(answer, { status: statusOf(answer), headers: { "Cache-Control": "private, no-store" } });
}

function statusOf(answer: EmailAnswer): number {
  switch ("why" in answer ? answer.why : null) {
    case "session":
      return 401;
    case "forbidden":
      return 403;
    case "too_big":
      return 413;
    case "bad_request":
    case "bad_gif":
      return 400;
    case "unknown":
    case "unavailable":
      return 503;
    default:
      return 200;
  }
}

async function answerTo(request: Request, deps: SendDeps, end: number): Promise<EmailAnswer> {
  if (!isSameOrigin(request.headers)) return stop("forbidden");
  const db = await deps.session();
  if (!db) return stop("session");
  const allowed = await canWrite(db);
  if (allowed !== true) return stop(allowed === null ? "unavailable" : "forbidden");
  const service = await deps.service();
  if (service.state !== "on" || !service.service) return stop(service.state === "unknown" ? "unknown" : "off");
  const read = await readEmailRequest(request);
  if (!read.ok) return read.answer;
  return sendOne(db, read.data, { ...service, service: service.service }, await deps.now(), end);
}

async function sendOne(
  db: Db,
  { card, after, seen, confirmed, gif }: EmailRequest,
  service: EmailServiceInfo & { service: string },
  now: Date,
  end: number,
): Promise<EmailAnswer> {
  const composed = await composeEmail(db, card, now);
  if (!composed.ok) return composed.answer;
  const { email } = composed;
  // what leaves is what was on screen (REV4-6); without an address the reservation says it better
  const what = email.to === null ? null : changedPart(seen, seenMark(email.words, email.to));
  if (what) return { kind: "skip", why: "changed", what };
  if (end - performance.now() < SETTLE_MS + MIN_SEND_MS) {
    log("too_late_to_send");
    return stop("unavailable");
  }

  const claim = await db
    .rpc("invite_email_claim", {
      p_link_id: card.linkId,
      p_event: card.event,
      p_guest_id: card.guestId,
      p_hash: card.hash,
      p_texts: email.templates,
      p_service: service.service,
      p_confirmed: confirmed,
      p_cap: service.guestDailyCap,
      p_now: now.toISOString(),
      ...(after ? { p_after: after } : {}),
    })
    .abortSignal(AbortSignal.timeout(CLAIM_MS));
  if (claim.error) return blockedBy(claim.error, card.event);
  const parsed = claimAnswer.safeParse(claim.data);
  if (!parsed.success) {
    log("claim_answer");
    return stop("unavailable");
  }
  const state = parsed.data;
  switch (state.state) {
    case "claimed":
      break;
    case "no_date":
      return stop("no_date");
    case "limit":
      return { kind: "stop", why: "limit", used: state.used, cap: state.cap, resumeAt: state.resume_at };
    case "busy":
    case "already":
    case "uncertain":
      return { kind: "skip", why: state.state, sendId: state.send_id, status: state.status, sentAt: state.sent_at };
    default:
      return { kind: "skip", why: state.state };
  }

  // From here on the reservation exists: every way out goes through `settle`.
  const sendId = state.send_id;
  if (state.to.toLowerCase() !== email.to?.toLowerCase()) {
    // changed between the read above and the reservation: closed, and nothing leaves
    await settle(db, { sendId, key: state.key }, { status: "failed", reason: "address_changed" });
    return { kind: "skip", why: "changed", what: "address" };
  }
  const outcome = await deliver(end, () =>
    service.sender.deliver(
      guestInviteMessage({ to: state.to, rendered: email.render(state.updated), content: email.content, gif, sendId }),
    ),
  );
  if (outcome.status !== "sent") log(outcome.code);
  await settle(db, { sendId, key: state.key }, outcome);
  switch (outcome.status) {
    case "sent":
      return { kind: "sent", sendId, used: state.used, cap: state.cap };
    case "uncertain":
      return { kind: "uncertain", sendId };
    case "failed":
      return { kind: "failed", sendId, reason: outcome.reason };
    case "stop":
      return { kind: "stop", why: outcome.reason === "limit" ? "service_limit" : "service_refused", sendId };
  }
}

/** The service gets the time there is, minus what the settle needs. Past it nobody knows. */
async function deliver(end: number, send: () => Promise<EmailOutcome>): Promise<EmailOutcome> {
  let sending: Promise<EmailOutcome>;
  try {
    sending = send();
  } catch {
    // the message could not even be written: nothing left
    return { status: "failed", reason: "refused", code: "not_composed" };
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<EmailOutcome>((resolve) => {
    timer = setTimeout(
      () => resolve({ status: "uncertain", code: "no_answer_in_time" }),
      Math.max(0, end - performance.now() - SETTLE_MS),
    );
  });
  try {
    return await Promise.race([sending, late]);
  } catch {
    return { status: "uncertain", code: "sender_error" }; // `deliver` never throws; if it did, nobody knows
  } finally {
    clearTimeout(timer);
  }
}

/** Two attempts. If both fail the row reads as uncertain in 2 minutes: the answer still says what really happened. */
async function settle(db: Db, { sendId, key }: { sendId: string; key: string }, outcome: EmailOutcome | { status: "failed"; reason: "address_changed" }): Promise<void> {
  const reason = outcome.status === "sent" ? null : outcome.status === "uncertain" ? outcome.code : outcome.reason;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const result = await db
        .rpc("invite_email_settle", {
          p_send_id: sendId,
          p_key: key,
          p_status: outcome.status === "stop" ? "failed" : outcome.status,
          ...(reason ? { p_reason: reason } : {}),
        })
        .abortSignal(AbortSignal.timeout(SETTLE_ATTEMPT_MS));
      if (!result.error) return;
    } catch {
      // again
    }
  }
  log("not_settled");
}
