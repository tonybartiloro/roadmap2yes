import "server-only";

export type {
  EmailAttachment,
  EmailMessage,
  EmailOutcome,
  EmailSender,
  EmailSendResult,
  GuestEmailSender,
  RenderedEmail,
  UnsubscribableKind,
} from "./types";

/**
 * The single entry point to "which email service is on, and a sender for it" (ADR-0010).
 * `loadEmailServiceWith` is always a fresh read (no per-request cache): for a long run that must
 * notice a change midway.
 */
export {
  EMAIL_JOB_TIMEOUT_MS,
  loadEmailService,
  loadEmailServiceWith,
  loadEmailState,
  loadEmailStateWith,
  takeTestEmailSlot,
  type EmailServiceInfo,
  type EmailServiceState,
  type EmailServiceProblem,
} from "./service";
