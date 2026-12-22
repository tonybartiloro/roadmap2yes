import "server-only";
import nodemailer from "nodemailer";
import { isSingleAddress, singleLine } from "./escape";
import { cleanHeaders, type MailTransport } from "./smtp";
import type { EmailMessage, EmailSender, EmailSendResult } from "./types";

type SmtpError = { code?: unknown; command?: unknown; responseCode?: unknown };

/**
 * Production sender without a domain of our own: a dedicated Gmail mailbox over TLS, with a Google "app
 * password". Unlike Resend there is no idempotency key, so a send whose fate is unknown (the connection died
 * after the text was handed over) is NOT retried: better one missing reminder than the same one twice.
 * Errors are fixed codes: Google's answers can quote the account.
 */
export class GmailSender implements EmailSender {
  readonly transport = "gmail" as const;

  constructor(
    private readonly mail: MailTransport,
    private readonly from: string,
  ) {}

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (!isSingleAddress(message.to)) {
      return { ok: false, error: "invalid_recipient", retryable: false };
    }
    try {
      const info = await this.mail.sendMail({
        from: this.from,
        to: singleLine(message.to),
        subject: singleLine(message.subject),
        html: message.html,
        text: message.text,
        headers: cleanHeaders(message.headers),
      });
      return info.messageId ? { ok: true, id: info.messageId } : { ok: true };
    } catch (error) {
      return failure(error as SmtpError);
    }
  }
}

function failure(error: SmtpError | null): EmailSendResult {
  if (error?.code === "EAUTH") {
    return { ok: false, error: "gmail_auth_failed", retryable: false };
  }
  const status = typeof error?.responseCode === "number" ? error.responseCode : null;
  if (status !== null) {
    // 4xx = try later; 5xx = refused (Google's daily limit too, far above our own EMAIL_DAILY_CAP).
    return { ok: false, error: `gmail_smtp_${status}`, retryable: status >= 400 && status < 500 };
  }
  const afterText = error?.command === "DATA";
  return { ok: false, error: "gmail_network_error", retryable: !afterText };
}

export function createGmailSender(config: {
  user: string;
  appPassword: string;
  from: string;
}): GmailSender {
  const mail = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true, // TLS from the first byte; the certificate is verified (nodemailer's default)
    auth: { user: config.user, pass: config.appPassword },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return new GmailSender(mail, config.from);
}
