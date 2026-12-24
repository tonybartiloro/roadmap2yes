import "server-only";
import { cache } from "react";
import { readEmailCaps, type Env } from "@/lib/app-config";
import { formatFrom } from "./from";
import { createGmailSender } from "./gmail";
import { GUEST_CAPS } from "./guest-cap";
import { ResendSender } from "./resend";
import { createSmtpSender } from "./smtp";
import { openSecret, SecretBoxError } from "./secret-box";
import { readStoredService, reportStoredFailure, takeTestSlot, type StoredEmailService } from "./service-store";
import type { EmailMessage, EmailOutcome, EmailSender, EmailSendResult, GuestEmailSender } from "./types";

/**
 * Which email service is on (ADR-0010). Two readers:
 * - `loadEmailState()`: pages and layout. Same states, limits and fault, but the box is never read and there is no
 *   sender: the secret does not leave the database for a page that only shows a notice.
 * - `loadEmailService()`: only where something is sent. Opens the secret and builds the sender.
 * `state`: `on` (the sender works), `off` (nothing configured, switched off, secret unreadable or access refused),
 * `unknown` (the database was slow or down: not the same as off, never tell anybody emails are off).
 * `problem` is a fixed code or null; it never holds a secret.
 */
export type EmailServiceState = {
  state: "on" | "off" | "unknown";
  source: "env" | "app";
  service: "gmail" | "resend" | "smtp" | null;
  problem: EmailServiceProblem | null;
  replyTo: string | null;
  /** Invitations to guests per day, by service. */
  guestDailyCap: number;
  /** Reminders and digests per day. 20 with Resend so that 80 + 20 fit in its 100 free emails. */
  jobDailyCap: number;
  /** The address the emails leave from (null if none). */
  fromAddress: string | null;
};

export type EmailServiceInfo = EmailServiceState & {
  /** Sends when `on`; answers `email_disabled` otherwise. Hides the transport that holds the password. */
  sender: GuestEmailSender;
};

export type EmailServiceProblem =
  | "smtp_production" // EMAIL_TRANSPORT=smtp on Vercel production
  | "not_configured"
  | "secret_unreadable" // wrong key, rotated RSVP_LINK_SECRET, damaged box (found when sending, then reported)
  | "secret_key_missing" // RSVP_LINK_SECRET missing
  | "access_refused" // the service refused the saved credentials (534/535, Resend 401 and 403): emails stop
  | "database"; // unknown

/** Pages: 1.5 s, no retry. The daily job passes about 10 s and one retry (nobody waits for its answer). */
export const EMAIL_SERVICE_TIMEOUT_MS = 1_500;
export const EMAIL_JOB_TIMEOUT_MS = 10_000;
export type EmailServiceOptions = { limitMs?: number; retries?: number };

export const DEFAULT_GUEST_CAP = {
  gmail: GUEST_CAPS.gmail.default,
  resend: GUEST_CAPS.resend.default,
  smtp: GUEST_CAPS.gmail.default,
} as const;
const RESEND_JOB_CAP = 20;
const LOCAL_FROM = "roadmap2yes <noreply@example.test>";
const SECRET_UNREADABLE = "secret_unreadable";

class OffSender implements GuestEmailSender {
  readonly transport = "none" as const;
  async send(): Promise<EmailSendResult> {
    return { ok: false, error: "email_disabled", retryable: false };
  }
  async deliver(): Promise<EmailOutcome> {
    return { status: "stop", reason: "configuration", code: "email_disabled" };
  }
}

/** "The service refused our key, password or domain": SMTP 534/535, Resend 401 and 403. Nothing temporary. */
export function isRefusedCredentials(error: string): boolean {
  return error === "gmail_auth_failed" || error === "resend_http_401" || error === "resend_http_403";
}

/** Passes everything to the real sender and reports a refused access, so the state shows it. */
class ReportingSender implements GuestEmailSender {
  // `#` fields are invisible to JSON.stringify and console.log: the transport holds the password.
  readonly #inner: GuestEmailSender;
  readonly #row: Pick<StoredEmailService, "id" | "version">;
  readonly #report: typeof reportStoredFailure;
  readonly transport: EmailSender["transport"];
  constructor(
    inner: GuestEmailSender,
    row: Pick<StoredEmailService, "id" | "version">,
    report: typeof reportStoredFailure,
  ) {
    this.#inner = inner;
    this.#row = row;
    this.#report = report;
    this.transport = inner.transport;
  }
  async send(message: EmailMessage): Promise<EmailSendResult> {
    const result = await this.#inner.send(message);
    if (!result.ok && isRefusedCredentials(result.error)) {
      await this.#report(this.#row.id, this.#row.version, result.error).catch(() => false);
    }
    return result;
  }
  async deliver(message: EmailMessage): Promise<EmailOutcome> {
    const outcome = await this.#inner.deliver(message);
    if (outcome.status === "stop" && isRefusedCredentials(outcome.code)) {
      await this.#report(this.#row.id, this.#row.version, outcome.code).catch(() => false);
    }
    return outcome;
  }
}

function state(partial: Partial<EmailServiceState> & Pick<EmailServiceState, "state" | "source">, env: Env) {
  return {
    service: null,
    problem: null,
    replyTo: null,
    guestDailyCap: DEFAULT_GUEST_CAP.gmail,
    jobDailyCap: readEmailCaps(env).daily,
    fromAddress: null,
    ...partial,
  } satisfies EmailServiceState;
}

export { formatFrom };

/**
 * One place of the test-email counter of the wedding of `userId` (5 in 10 minutes, 20 in 24 hours), shared by every
 * test email of the app. `false` = no place: full, not allowed, or the database did not say yes.
 */
export function takeTestEmailSlot(userId: string): Promise<boolean> {
  return takeTestSlot(userId);
}

export type EmailServiceDeps = EmailServiceOptions & {
  env?: Env;
  read?: typeof readStoredService;
  report?: typeof reportStoredFailure;
};

type Resolved =
  | { kind: "final"; state: EmailServiceState; sender: GuestEmailSender }
  | { kind: "row"; row: StoredEmailService };

/** Environment first (smtp / none win), then one read of the stored service within the limit, retried if asked. */
async function resolve(deps: EmailServiceDeps, withSecret: boolean): Promise<Resolved> {
  const env = deps.env ?? process.env;
  const transport = env["EMAIL_TRANSPORT"]?.trim().toLowerCase();
  // `source` is "env" only when EMAIL_TRANSPORT decides (none / smtp); every case the app decides is "app".
  const off = (problem: EmailServiceProblem | null, source: "env" | "app" = "env"): Resolved => ({
    kind: "final",
    state: state({ state: "off", source, problem }, env),
    sender: new OffSender(),
  });

  if (transport === "none") return off(null);
  if (transport === "smtp") {
    const host = env["SMTP_HOST"]?.trim();
    if (env["VERCEL_ENV"] === "production") return off("smtp_production");
    const rawPort = env["SMTP_PORT"]?.trim();
    const port = rawPort ? Number(rawPort) : 1025;
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return off("not_configured");
    return {
      kind: "final",
      state: state({ state: "on", source: "env", service: "smtp", guestDailyCap: DEFAULT_GUEST_CAP.smtp }, env),
      sender: withSecret ? createSmtpSender({ host, port }, env["EMAIL_FROM"]?.trim() || LOCAL_FROM) : new OffSender(),
    };
  }

  const read = deps.read ?? readStoredService;
  const limitMs = deps.limitMs ?? EMAIL_SERVICE_TIMEOUT_MS;
  const attempts = 1 + Math.max(0, deps.retries ?? 0);
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error("timeout"));
        }, limitMs);
      });
      const row = await Promise.race([read({ signal: controller.signal, withSecret }), timeout]);
      if (!row) return off("not_configured", "app");
      return { kind: "row", row };
    } catch {
      // try again, or fall through to unknown
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    kind: "final",
    state: state({ state: "unknown", source: "app", problem: "database" }, env),
    sender: new OffSender(),
  };
}

/** What the row alone says (no secret opened). A failure already marked on the row means off. */
function stateFromRow(row: StoredEmailService, env: Env): EmailServiceState {
  const jobCap = readEmailCaps(env).daily;
  const base = {
    source: "app" as const,
    service: row.service,
    replyTo: row.reply_to,
    guestDailyCap: row.guest_daily_cap ?? DEFAULT_GUEST_CAP[row.service],
    jobDailyCap: row.service === "resend" ? Math.min(jobCap, RESEND_JOB_CAP) : jobCap,
    fromAddress: row.address,
  };
  if (!row.is_active || !row.secret_saved_at) return state({ ...base, state: "off" }, env);
  if (!row.address) return state({ ...base, state: "off", problem: "not_configured" }, env);
  if (row.failed_code) {
    const problem = row.failed_code === SECRET_UNREADABLE ? SECRET_UNREADABLE : "access_refused";
    return state({ ...base, state: "off", problem }, env);
  }
  return state({ ...base, state: "on" }, env);
}

/** Testable core of `loadEmailState`. Never throws; never reads the box. */
export async function loadEmailStateWith(deps: EmailServiceDeps = {}): Promise<EmailServiceState> {
  const env = deps.env ?? process.env;
  const resolved = await resolve(deps, false);
  return resolved.kind === "final" ? resolved.state : stateFromRow(resolved.row, env);
}

/** Testable core of `loadEmailService`. Never throws. */
export async function loadEmailServiceWith(deps: EmailServiceDeps = {}): Promise<EmailServiceInfo> {
  const env = deps.env ?? process.env;
  const resolved = await resolve(deps, true);
  if (resolved.kind === "final") return { ...resolved.state, sender: resolved.sender };

  const row = resolved.row;
  const base = stateFromRow(row, env);
  if (base.state !== "on") return { ...base, sender: new OffSender() };
  const report = deps.report ?? reportStoredFailure;
  const context = { weddingId: row.wedding_id, service: row.service };
  let secret: string;
  try {
    if (!row.secret_box) return { ...base, state: "off", problem: "not_configured", sender: new OffSender() };
    secret = openSecret(Buffer.from(row.secret_box, "base64"), context, env);
  } catch (error) {
    if (error instanceof SecretBoxError && error.code === "secret_key_missing") {
      // A configuration problem of this deployment, not of the saved data: not written to the row.
      return { ...base, state: "off", problem: "secret_key_missing", sender: new OffSender() };
    }
    // Found at sending time: reported, so that the light state shows it too.
    await report(row.id, row.version, SECRET_UNREADABLE).catch(() => false);
    return { ...base, state: "off", problem: "secret_unreadable", sender: new OffSender() };
  }
  const address = row.address as string;
  const from = formatFrom(row.sender_name, address);
  const replyTo = row.reply_to ?? undefined;
  const inner =
    row.service === "gmail"
      ? createGmailSender({ user: address, appPassword: secret.replace(/\s+/g, ""), from, replyTo })
      : new ResendSender(secret, from, undefined, replyTo);
  return { ...base, sender: new ReportingSender(inner, row, report) };
}

const cachedService = cache((limitMs: number, retries: number) => loadEmailServiceWith({ limitMs, retries }));
const cachedState = cache((limitMs: number, retries: number) => loadEmailStateWith({ limitMs, retries }));

/**
 * Where something is sent. One read per request (React `cache`), none between requests: a change in the app
 * counts at once.
 */
export function loadEmailService(options: EmailServiceOptions = {}): Promise<EmailServiceInfo> {
  return cachedService(options.limitMs ?? EMAIL_SERVICE_TIMEOUT_MS, options.retries ?? 0);
}

/** Pages, layout, public pages: the state without the box and without a sender. */
export function loadEmailState(options: EmailServiceOptions = {}): Promise<EmailServiceState> {
  return cachedState(options.limitMs ?? EMAIL_SERVICE_TIMEOUT_MS, options.retries ?? 0);
}
