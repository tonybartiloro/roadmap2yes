import type { InviteEvent, Placeholder } from "@/domain/invites";
import type { ChangedPart } from "./seen";

/**
 * What `POST /api/inviti/email` takes and answers (FEAT-2026-026, T28). Shared by the route and the browser: no server
 * code here. One request = one address. An answer never carries an address, a name or the words of the service.
 */

export const EMAIL_ROUTE = "/api/inviti/email";
export const MAX_EMAIL_GIF_BYTES = 4_000_000;
/** The whole request: the GIF and a few short fields. Vercel takes at most 4.5 MB. */
export const MAX_EMAIL_BODY_BYTES = 4_300_000;

/** One card to one person: the ids, and the hash of the card the GIF was drawn from (`invite_prepare`). */
export type EmailCard = Readonly<{ linkId: string; event: InviteEvent; guestId: string; hash: string }>;

/** Only this person: "Manda a tutti" goes on. */
export type SkipReason =
  /**
   * Without `what`: the card, the event or the person is not this any more, prepare and draw again, once. With it: the
   * words or the address are not the ones on screen (REV4-6), somebody has to look.
   */
  | "changed"
  | "no_address"
  | "invalid_address"
  /** Revoked, expired, without people, or made with another secret: "Nuovo link" or reload. */
  | "link"
  | "too_many_people"
  /** The file is not the animation of an invitation, or it is over 4 MB. */
  | "bad_gif"
  | "too_big";

/** Everybody: "Manda a tutti" stops, the next one would get the same answer. */
export type StopReason =
  | "session"
  | "forbidden"
  /** Emails are off, or their service has a fault: Opzioni, Servizio email. */
  | "off"
  /** The database did not say which service is on: NOT the same as off. */
  | "unknown"
  | "no_date"
  | "no_couple"
  /** 5000 sends in the archive. */
  | "archive_full"
  /** The database does not have the emails yet. */
  | "not_migrated"
  /** Nothing left for the service, but a reservation may be there: read the sends again before going on. */
  | "unavailable"
  | "bad_request";

export type EmailBlocked =
  | Readonly<{ kind: "skip"; why: SkipReason; what?: ChangedPart }>
  | Readonly<{ kind: "stop"; why: StopReason }>
  /** BR5: the text uses data that is missing now (`missing`), or the database refuses it (`invalid`: its code). */
  | Readonly<{
      kind: "stop";
      why: "text";
      event: InviteEvent;
      field: "phrase" | "subject" | "email";
      missing: readonly Placeholder[];
      invalid: string | null;
    }>;

export type EmailAnswer =
  | EmailBlocked
  /** Accepted by the service. `used` of `cap` in the last 24 hours. */
  | Readonly<{ kind: "sent"; sendId: string; used: number; cap: number }>
  /** It did not leave, for this person only: "Non partita" (`emailFailedText(reason)`), "Riprova". */
  | Readonly<{ kind: "failed"; sendId: string; reason: "address" | "refused" | "later" | "connection" }>
  /** Nobody knows. Never sent again by itself. */
  | Readonly<{ kind: "uncertain"; sendId: string }>
  /**
   * Nothing left. `busy`: one is leaving right now. `already`: she has one the partner had not seen, or this very one.
   * `uncertain`: the one before may have arrived. The last two need "Manda di nuovo" (`resendInviteEmail`).
   */
  | Readonly<{
      kind: "skip";
      why: "busy" | "already" | "uncertain";
      sendId: string;
      status: "claimed" | "sent" | "uncertain";
      sentAt: string;
    }>
  /** Our own limit (BR8). `resumeAt` = when the next one can leave. */
  | Readonly<{ kind: "stop"; why: "limit"; used: number; cap: number; resumeAt: string }>
  /** The service itself said stop: "Non partita" for this person. It gives no time. */
  | Readonly<{ kind: "stop"; why: "service_limit" | "service_refused"; sendId: string }>;

/** What the browser gets: also `lost`, when no answer came. The email may have left: read the sends again. */
export type EmailReply = EmailAnswer | Readonly<{ kind: "lost" }>;
