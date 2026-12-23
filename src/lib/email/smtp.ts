import "server-only";
import nodemailer from "nodemailer";
import { isSingleAddress, singleLine } from "./escape";
import { withFromName } from "./from";
import { smtpOutcome } from "./smtp-outcome";
import type { EmailMessage, EmailOutcome, EmailSendResult, GuestEmailSender } from "./types";

export interface MailOptions {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
  replyTo?: string;
  attachments?: {
    filename: string;
    contentType: string;
    content: Buffer;
    cid: string;
    contentDisposition: "inline";
  }[];
}

/** Minimal slice of a nodemailer transport (lets tests inject a mock). */
export interface MailTransport {
  sendMail(options: MailOptions): Promise<{ messageId?: string }>;
}

export function cleanHeaders(headers: EmailMessage["headers"]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers ?? {})) {
    out[singleLine(name)] = singleLine(value);
  }
  return out;
}

/** A message for nodemailer (Gmail and the local catcher). What a message does not use adds no key at all. */
export function mailOptions(message: EmailMessage, from: string, replyTo?: string): MailOptions {
  const answers = message.replyTo ?? replyTo;
  return {
    from: withFromName(from, message.fromName),
    to: singleLine(message.to),
    subject: singleLine(message.subject),
    html: message.html,
    text: message.text,
    headers: cleanHeaders(message.headers),
    ...(answers ? { replyTo: singleLine(answers) } : {}),
    ...(message.attachments?.length
      ? {
          attachments: message.attachments.map((file) => ({
            filename: singleLine(file.filename),
            contentType: singleLine(file.contentType),
            content: Buffer.from(file.content),
            cid: singleLine(file.cid),
            contentDisposition: "inline" as const,
          })),
        }
      : {}),
  };
}

/**
 * One email to a guest over SMTP, with its outcome. No second attempt: SMTP has no idempotency key.
 * `limitMs` covers every step; past it the message may be on its way, so the outcome is uncertain.
 */
export async function deliverOverSmtp(
  mail: MailTransport,
  message: EmailMessage,
  options: { transport: "gmail" | "smtp"; from: string; replyTo?: string | undefined; limitMs: number },
): Promise<EmailOutcome> {
  if (!isSingleAddress(message.to)) return { status: "failed", reason: "address", code: "invalid_recipient" };
  if (message.replyTo !== undefined && !isSingleAddress(message.replyTo)) {
    return { status: "stop", reason: "configuration", code: "invalid_reply_to" };
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const tooLong = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject({ code: "ELIMIT" }), options.limitMs);
    });
    const info = await Promise.race([mail.sendMail(mailOptions(message, options.from, options.replyTo)), tooLong]);
    return info.messageId ? { status: "sent", id: info.messageId } : { status: "sent" };
  } catch (error) {
    return smtpOutcome(error, options.transport);
  } finally {
    clearTimeout(timer);
  }
}

/** An email to a guest carries an image of up to 3 MB: more time than the 25 seconds of the others. */
export const GUEST_SEND_LIMIT_MS = 40_000;

/** Local/CI sender (Mailpit catcher). Never used in production. */
export class SmtpSender implements GuestEmailSender {
  readonly transport = "smtp" as const;

  constructor(
    private readonly mail: MailTransport,
    private readonly from: string,
  ) {}

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (!isSingleAddress(message.to)) {
      return { ok: false, error: "invalid_recipient", retryable: false };
    }
    try {
      const info = await this.mail.sendMail(mailOptions(message, this.from));
      return info.messageId ? { ok: true, id: info.messageId } : { ok: true };
    } catch {
      // The error may embed the connection string: report a fixed, value-free message.
      return { ok: false, error: "smtp_send_failed", retryable: true };
    }
  }

  deliver(message: EmailMessage): Promise<EmailOutcome> {
    return deliverOverSmtp(this.mail, message, {
      transport: "smtp",
      from: this.from,
      limitMs: GUEST_SEND_LIMIT_MS,
    });
  }
}

export function createSmtpSender(config: { host: string; port: number }, from: string): SmtpSender {
  const mail = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: false,
    ignoreTLS: true, // local catcher only
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    socketTimeout: 10_000,
  });
  return new SmtpSender(mail, from);
}
