import {
  emailMark,
  recipientMark,
  resendReasons,
  resendReasonText,
  type LatestSent,
  type RecipientMark,
} from "@/domain/invites/sent";
import type { GuestView } from "@/features/guests/data";
import {
  linkOf,
  linkState,
  linkStateText,
  type LinkState,
  type Recipient,
  type RsvpSnapshot,
} from "@/features/rsvp/view";
import type { InvitesData } from "../data";
import { linkFor } from "./email-plan";

/**
 * What the guest list knows about the invitation of each recipient (FEAT-2026-026, T21), pure: the ONE mark with its
 * reason (AC12, AC16), whether "Manda l'invito" makes sense and whether there is something in "Inviti mandati".
 */

/** The archive as the page read it: the last sends, and the first name of who sent them by user id. */
export type SentBook = Readonly<{ latest: LatestSent; senders: Readonly<Record<string, string>> }>;

export type InviteRow = Readonly<{
  recipient: Recipient;
  /** State of the link, `withoutInvite` also when a download only opened it. */
  state: LinkState;
  mark: RecipientMark;
  /** The invitation left on the link in use. */
  sent: boolean;
  /** The link works: the invitation can leave on it. */
  sendable: boolean;
  /** Somebody has an address, and there is a link or the app can create the first one. */
  emailable: boolean;
  /** Something was sent to at least one of these people. */
  archived: boolean;
}>;

export const recipientKey = (recipient: Pick<Recipient, "kind" | "id">): string =>
  `${recipient.kind}:${recipient.id}`;

export function inviteRows(input: {
  recipients: readonly Recipient[];
  snapshot: RsvpSnapshot;
  now: Date;
  guests: readonly GuestView[];
  data: InvitesData;
  latest: LatestSent;
}): ReadonlyMap<string, InviteRow> {
  const { snapshot, now, data, latest } = input;
  const byId = new Map(input.guests.map((g) => [g.id, g]));
  const facts = {
    date: data.date,
    place: data.place,
    ceremonyTime: data.settings.ceremonyTime,
    partyTime: data.settings.partyTime,
  };
  return new Map(
    input.recipients.map((recipient) => {
      const link = linkOf(recipient, snapshot.links);
      const sent = link !== null && data.openLinkIds.includes(link.id);
      const known = linkState(recipient, snapshot, now);
      // shared before the invitations and only opened since, by a download: the invitation never left (REV3-7)
      const state =
        known.kind === "shared" && link?.inviteAt && !sent
          ? { ...known, withoutInvite: true as const }
          : known;
      const people = recipient.memberIds.flatMap((id) => byId.get(id) ?? []);
      const linkId = link?.id ?? null;
      const reasons = resendReasons({ people, facts, latest, linkId });
      const chance = linkFor(recipient, snapshot, now).kind;
      return [
        recipientKey(recipient),
        {
          recipient,
          state,
          mark: recipientMark({ link: state, reasons, email: emailMark({ people, latest, linkId }) }),
          sendable: state.kind === "shared" || state.kind === "to_share",
          emailable: (chance === "ready" || chance === "missing") && people.some((p) => Boolean(p.email?.trim())),
          sent,
          // an email that did not leave is in the archive too
          archived:
            sent ||
            recipient.memberIds.some(
              (id) => latest.byGuest[id] !== undefined || latest.emails?.byGuest[id] !== undefined,
            ),
        },
      ];
    }),
  );
}

/** The words of a mark, never colour alone. The states of the link keep the words they have everywhere else. */
export function markText(mark: RecipientMark): string {
  switch (mark.kind) {
    case "link_dead":
      return linkStateText({ kind: "resend", guestIds: [] });
    case "resend":
      return "Da rimandare";
    case "email_failed":
      return "Non partita";
    case "email_uncertain":
      return "Non sappiamo se è partita";
    default:
      return linkStateText(mark);
  }
}

/** Why, in words, under the mark; null when the mark says it all. */
export function markReason(mark: RecipientMark): string | null {
  if (mark.kind === "resend") return mark.reasons.map(resendReasonText).join(" · ");
  return mark.kind === "email_failed" ? mark.reason : null;
}
