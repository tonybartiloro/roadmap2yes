import "server-only";
import nodemailer from "nodemailer";
import { isSingleAddress, singleLine } from "./escape";
import { cleanHeaders, type MailTransport } from "./smtp";
import type { EmailMessage, EmailSender, EmailSendResult } from "./types";

/** The fields nodemailer puts on its errors (tested against a fake server, not only against this type). */
type SmtpError = {
  code?: unknown;
  /** The system error under `code: "ESOCKET"`. */
  originalCode?: unknown;
  timeoutType?: unknown;
  responseCode?: unknown;
};

/** A send, all its steps included: `/accesso` and the cron have 60 seconds in all. */
const SEND_LIMIT_MS = 25_000;

/**
 * Production sender without a domain of our own: a dedicated Gmail mailbox over TLS, with a Google "app
 * password". Unlike Resend there is no idempotency key, so a send whose fate is unknown (the connection died and
 * the text may have been handed over) is `uncertain` and must not be repeated: better one missing reminder than
 * the same one twice.
 * Errors are fixed codes: Google's answers can quote the account.
 */
export class GmailSender implements EmailSender {
  readonly transport = "gmail" as const;

  constructor(
    private readonly mail: MailTransport,
    private readonly from: string,
    private readonly limitMs: number = SEND_LIMIT_MS,
    private readonly replyTo?: string,
  ) {}

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (!isSingleAddress(message.to)) {
      return { ok: false, error: "invalid_recipient", retryable: false };
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const sending = this.mail.sendMail({
        from: this.from,
        to: singleLine(message.to),
        subject: singleLine(message.subject),
        html: message.html,
        text: message.text,
        headers: cleanHeaders(message.headers),
        ...(this.replyTo ? { replyTo: singleLine(this.replyTo) } : {}),
      });
      const tooLong = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject({ code: "ELIMIT" } satisfies SmtpError), this.limitMs);
      });
      const info = await Promise.race([sending, tooLong]);
      return info.messageId ? { ok: true, id: info.messageId } : { ok: true };
    } catch (error) {
      return failure(error as SmtpError);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** The connection never got as far as the message: nothing can have been sent. */
const NEVER_CONNECTED = new Set(["ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH", "ENOTFOUND", "EAI_AGAIN"]);
const BEFORE_MESSAGE = new Set(["CONNECTION_TIMEOUT", "GREETING_TIMEOUT"]);

function failure(error: SmtpError | null): EmailSendResult {
  const status = typeof error?.responseCode === "number" ? error.responseCode : null;
  // 4xx = try later; 5xx = refused (Google's daily limit too, far above our own EMAIL_DAILY_CAP).
  const later = status !== null && status >= 400 && status < 500;
  // Only 534/535 say the password was refused. A temporary 4xx ("too many login attempts") or an
  // EAUTH with no code says nothing about the password: never mark a good one as refused.
  if (error?.code === "EAUTH" && (status === 534 || status === 535)) {
    return { ok: false, error: "gmail_auth_failed", retryable: false };
  }
  if (error?.code === "EAUTH" && status === null) return { ok: false, error: "gmail_auth_unclear", retryable: true };
  if (status !== null) return { ok: false, error: `gmail_smtp_${status}`, retryable: later };
  const notSent =
    error?.code === "EDNS" ||
    error?.code === "ETLS" ||
    NEVER_CONNECTED.has(String(error?.originalCode)) ||
    BEFORE_MESSAGE.has(String(error?.timeoutType));
  if (notSent) return { ok: false, error: "gmail_network_error", retryable: true };
  // Every other silence or cut looks the same to nodemailer before and after the text: assume the worst.
  return { ok: false, error: "gmail_outcome_unknown", retryable: false, uncertain: true };
}

/** Exported for the test that pins them: TLS from the first byte, certificate verified (nodemailer's default). */
export const GMAIL_SERVER = {
  host: "smtp.gmail.com",
  port: 465,
  secure: true,
  connectionTimeout: 8_000,
  greetingTimeout: 8_000,
  socketTimeout: 10_000,
} as const;

export function createGmailSender(config: {
  user: string;
  appPassword: string;
  from: string;
  replyTo?: string;
}): GmailSender {
  const mail = nodemailer.createTransport({
    ...GMAIL_SERVER,
    auth: { user: config.user, pass: config.appPassword },
  });
  return new GmailSender(mail, config.from, undefined, config.replyTo);
}
