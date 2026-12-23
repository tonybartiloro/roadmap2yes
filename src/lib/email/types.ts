/** Email layer contracts (plan §7). Pure types: safe to import anywhere. */

/** Email that a user can switch off (AC52). Invite, security and reset emails are NOT listed. */
export type UnsubscribableKind = "reminders" | "digest";

/** An image inside the message: `<img src="cid:{cid}">` in the HTML shows it. */
export interface EmailAttachment {
  filename: string;
  contentType: string;
  content: Uint8Array;
  /** Without `<>`, less than 128 characters (Resend). */
  cid: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  /** Plain-text alternative (always present). */
  text: string;
  /** Extra headers (`List-Unsubscribe`...). CR/LF are stripped by the senders. */
  headers?: Readonly<Record<string, string>>;
  /** Passed to Resend as `Idempotency-Key` (e.g. the reminder `batch_key`). */
  idempotencyKey?: string;
  /** Inline images, the same on every transport. */
  attachments?: readonly EmailAttachment[];
  /** Name of the sender for this message; the address stays the one of the service. */
  fromName?: string;
  /** Where the answers go for this message; without it, the address saved for the service. */
  replyTo?: string;
}

export type EmailSendResult =
  | { ok: true; id?: string }
  /** `retryable`: a later attempt may succeed (network, 429, 5xx). Never contains secrets. */
  | {
      ok: false;
      error: string;
      retryable: boolean;
      /** The email may have left: only from a sender without idempotency keys. Never send it again. */
      uncertain?: true;
    };

/**
 * What happened to ONE email to a guest (plan §5). `reason` is a closed list, for the database and the page;
 * `code` is a fixed technical code for the logs. Both fit `sent_invites.reason` (`[a-z0-9_]{1,40}`) and never hold the provider's words, an address or a name.
 */
export type EmailOutcome =
  /** Accepted by the service (not: received). */
  | { status: "sent"; id?: string }
  /** It did not leave, and neither would the next ones: stop everything. */
  | { status: "stop"; reason: "limit" | "configuration"; code: string }
  /** It did not leave, for this person only. */
  | { status: "failed"; reason: "address" | "refused" | "later" | "connection"; code: string }
  /** Nobody knows: never sent again by the app. */
  | { status: "uncertain"; code: string };

/** The single sending interface. `send` never throws: failures come back as a result. */
export interface EmailSender {
  readonly transport: "smtp" | "resend" | "gmail" | "none";
  send(message: EmailMessage): Promise<EmailSendResult>;
}

/** A sender that can also write to the guests. `deliver` never throws and takes less than 50 seconds. */
export interface GuestEmailSender extends EmailSender {
  deliver(message: EmailMessage): Promise<EmailOutcome>;
}

/** What every template returns: ready for `EmailSender.send` once `to` is added. */
export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}
