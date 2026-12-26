import "server-only";
import { cleanHeaders } from "./smtp";
import { isSingleAddress, singleLine } from "./escape";
import { withFromName } from "./from";
import type { EmailMessage, EmailOutcome, EmailSendResult, GuestEmailSender } from "./types";

export const RESEND_API_URL = "https://api.resend.com/emails";

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/** An email to a guest carries an image of up to 4 MB. Two attempts and the wait stay under 50 seconds. */
const GUEST_ATTEMPT_MS = 20_000;
const WAIT_MS = 1_000;
const MAX_WAIT_MS = 5_000;

/** One attempt: a final outcome, or a reason to try once more with the same key. */
type Attempt =
  | { kind: "final"; outcome: EmailOutcome }
  /** Refused for speed: it did not leave. */
  | { kind: "slow_down"; code: string; waitMs: number }
  /** It may have left. */
  | { kind: "doubt"; code: string };

/**
 * Production sender: plain `fetch` to the Resend REST API (no SDK, plan §7). The API key is only
 * placed in the Authorization header; it is never logged or put in a returned error.
 */
export class ResendSender implements GuestEmailSender {
  readonly transport = "resend" as const;

  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly doFetch: FetchLike = fetch,
    private readonly replyTo?: string,
    private readonly wait: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms)),
  ) {}

  private request(message: EmailMessage): { headers: Record<string, string>; body: string } {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
    };
    if (message.idempotencyKey) headers["Idempotency-Key"] = singleLine(message.idempotencyKey);
    const replyTo = message.replyTo ?? this.replyTo;
    // What a message does not use adds no key at all: the emails of before stay as they were.
    const body = {
      from: withFromName(this.from, message.fromName),
      to: [singleLine(message.to)],
      subject: singleLine(message.subject),
      html: message.html,
      text: message.text,
      headers: cleanHeaders(message.headers),
      ...(replyTo ? { reply_to: singleLine(replyTo) } : {}),
      ...(message.attachments?.length
        ? {
            attachments: message.attachments.map((file) => ({
              filename: singleLine(file.filename),
              content: Buffer.from(file.content).toString("base64"),
              content_type: singleLine(file.contentType),
              content_id: singleLine(file.cid),
            })),
          }
        : {}),
    };
    return { headers, body: JSON.stringify(body) };
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (!isSingleAddress(message.to)) {
      return { ok: false, error: "invalid_recipient", retryable: false };
    }

    let response: Response;
    try {
      response = await this.doFetch(RESEND_API_URL, {
        method: "POST",
        ...this.request(message),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      return { ok: false, error: "resend_network_error", retryable: true };
    }

    if (response.ok) {
      const id = await sentId(response);
      return id === undefined ? { ok: true } : { ok: true, id };
    }
    if (response.status === 401 || response.status === 403) {
      const refused = refusedCode(response.status, await errorName(response));
      return refused
        ? { ok: false, error: refused, retryable: false }
        : { ok: false, error: `resend_blocked_${response.status}`, retryable: true };
    }
    let retryable = response.status === 429 || response.status >= 500;
    if (response.status === 409) {
      // 409 is retryable only while the first request with this key is still in flight.
      const raw = await response.text().catch(() => "");
      retryable = raw.includes("concurrent_idempotent_requests");
    }
    return { ok: false, error: `resend_http_${response.status}`, retryable };
  }

  /**
   * One email to a guest. At most ONE new attempt, with the same key and the same bytes, so Resend sends it once.
   * If the first attempt may have left, only an acceptance settles it: any other second answer stays uncertain.
   */
  async deliver(message: EmailMessage): Promise<EmailOutcome> {
    if (!isSingleAddress(message.to)) return { status: "failed", reason: "address", code: "invalid_recipient" };
    const replyTo = message.replyTo ?? this.replyTo;
    // BR17: the address on the domain may have no mailbox, answers would be lost.
    if (!replyTo || !isSingleAddress(replyTo)) {
      return { status: "stop", reason: "configuration", code: "invalid_reply_to" };
    }
    const request = this.request(message);
    const first = await this.attempt(request);
    if (first.kind === "final") return first.outcome;
    if (first.kind === "doubt" && !message.idempotencyKey) return { status: "uncertain", code: first.code };

    await this.wait(first.kind === "slow_down" ? first.waitMs : WAIT_MS);
    const second = await this.attempt(request);
    if (second.kind === "final" && (second.outcome.status === "sent" || first.kind === "slow_down")) {
      return second.outcome;
    }
    if (first.kind === "slow_down" && second.kind === "slow_down") {
      return { status: "failed", reason: "later", code: second.code };
    }
    return { status: "uncertain", code: first.kind === "doubt" ? first.code : (second as { code: string }).code };
  }

  private async attempt(request: { headers: Record<string, string>; body: string }): Promise<Attempt> {
    let response: Response;
    try {
      response = await this.doFetch(RESEND_API_URL, {
        method: "POST",
        ...request,
        signal: AbortSignal.timeout(GUEST_ATTEMPT_MS),
      });
    } catch {
      return { kind: "doubt", code: "resend_network_error" };
    }
    if (response.ok) {
      const id = await sentId(response);
      return { kind: "final", outcome: id === undefined ? { status: "sent" } : { status: "sent", id } };
    }
    return readRefusal(response);
  }
}

async function sentId(response: Response): Promise<string | undefined> {
  try {
    const json = (await response.json()) as { id?: unknown };
    return typeof json.id === "string" ? json.id : undefined;
  } catch {
    return undefined;
  }
}

/** The `name` of Resend's error (a fixed code), never its `message`, which can quote an address. */
async function errorName(response: Response): Promise<string | null> {
  try {
    const { name } = (await response.json()) as { name?: unknown };
    return typeof name === "string" && /^[a-z_]{1,60}$/.test(name) ? name : null;
  } catch {
    return null;
  }
}

/** Resend's own names for a refused key (`resend_http_401`) or a domain to verify (`resend_http_403`). */
const REFUSED: Readonly<Record<401 | 403, Readonly<Record<string, "resend_http_401" | "resend_http_403">>>> = {
  401: { missing_api_key: "resend_http_401", validation_error: "resend_http_401" },
  403: {
    restricted_api_key: "resend_http_401", // "API key is not active"
    suspended_api_key: "resend_http_401",
    invalid_permission: "resend_http_401",
    // When sending, never about the recipient alone: "only to your own address" is said to a sender on `resend.dev`.
    validation_error: "resend_http_403",
  },
};

/**
 * Both codes switch the emails off until somebody acts (ADR-0010 §9), so only an answer that is really Resend's gets
 * one. `null` = any other 401 or 403 (a firewall page, a proxy): that send failed and nothing more (SEC4-2).
 */
function refusedCode(status: 401 | 403, name: string | null): "resend_http_401" | "resend_http_403" | null {
  const codes = REFUSED[status];
  return name !== null && Object.hasOwn(codes, name) ? codes[name]! : null;
}

/** Resend's refusals (resend.com/docs/api-reference/errors, read on 2026-12-23). Unknown = doubt. */
async function readRefusal(response: Response): Promise<Attempt> {
  const { status } = response;
  const name = await errorName(response);
  // 40 characters at most: the length of `sent_invites.reason`.
  const code = `resend_http_${status}${name ? `_${name}` : ""}`.slice(0, 40);
  const final = (outcome: EmailOutcome): Attempt => ({ kind: "final", outcome });

  if (status === 401 || status === 403) {
    const refused = refusedCode(status, name);
    return final(
      refused
        ? { status: "stop", reason: "configuration", code: refused }
        : { status: "failed", reason: "later", code: `resend_blocked_${status}` },
    );
  }
  if (status === 429) {
    if (name === "daily_quota_exceeded" || name === "monthly_quota_exceeded") {
      return final({ status: "stop", reason: "limit", code });
    }
    const seconds = Number(response.headers.get("retry-after"));
    const waitMs = Number.isFinite(seconds) ? Math.min(Math.max(seconds * 1_000, WAIT_MS), MAX_WAIT_MS) : WAIT_MS;
    return { kind: "slow_down", code, waitMs };
  }
  // The key was already used with another body: something with this key has left, asking again is useless.
  if (status === 409 && name === "invalid_idempotent_request") return final({ status: "uncertain", code });
  if (status === 409 || status === 408 || status < 400 || status >= 500) return { kind: "doubt", code };
  return final({ status: "failed", reason: "refused", code });
}
