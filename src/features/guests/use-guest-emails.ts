"use client";

import { useMemo, useState } from "react";
import type { EmailService } from "@/features/invites/couple/EmailOffer";
import {
  emailPlan,
  emailsStarted,
  emailStatusText,
  linkFor,
  recipientEmails,
  type EmailContext,
} from "@/features/invites/couple/email-plan";
import type { TabEmail } from "@/features/invites/couple/InvitesTab";
import type { Recipient } from "@/features/rsvp/view";
import type { GuestView } from "./data";
import type { InvitesProps, RsvpProps } from "./GuestsScreen";

/** Everything the emails to guests are decided from, as the page read it. */
type EmailSource = Readonly<{ recipients: readonly Recipient[]; context: EmailContext }>;

/** The emails to guests on the page of Invitati (FEAT-2026-026, T29): what can leave, and what to say of it. */
export function useGuestEmails({
  rsvp,
  rsvpNow,
  recipients,
  invites,
  live,
  onSendAll,
}: {
  rsvp: RsvpProps | undefined;
  rsvpNow: Date | null;
  recipients: readonly Recipient[] | undefined;
  invites: InvitesProps | undefined;
  live: readonly GuestView[];
  /** Stable. */
  onSendAll: () => void;
}) {
  const sent = invites && invites.state !== "error" ? invites.sent : undefined;
  // commands only with the ledger on hand (it is what stops a second one) and for who can send
  const service: EmailService | null = (rsvp?.canWrite && sent && invites?.email) || null;
  const source = useMemo<EmailSource | null>(
    () =>
      rsvp && rsvpNow && recipients && invites && invites.state !== "error" && sent
        ? {
            recipients,
            context: {
              snapshot: rsvp.snapshot,
              now: rsvpNow,
              guests: live,
              data: invites.state,
              latest: sent.latest,
            },
          }
        : null,
    [rsvp, rsvpNow, recipients, invites, sent, live],
  );
  // A refresh whose reads failed must not take away the sheet or the run at work (as REV3-10).
  const [last, setLast] = useState(source);
  if (source && source !== last) setLast(source);

  const hasCouple = Boolean(invites?.partnerA?.trim() || invites?.partnerB?.trim());
  const hasDate = source !== null && source.context.data.date !== null;
  const canEmail = service === "on" && hasCouple && hasDate;
  const toAll = useMemo(() => {
    if (!canEmail || !source || source.recipients.length === 0) return null;
    const plan = emailPlan(source.recipients, source.context);
    if (plan.expired) return null;
    return {
      left: plan.jobs.length,
      started: emailsStarted(source.context.latest),
      others: plan.outdated.length + plan.chat.length,
      onOpen: onSendAll,
    };
  }, [canEmail, source, onSendAll]);
  /** The words of the emails are choices of the couple: there for who only reads, and whatever the ledger says. */
  const tab: TabEmail | undefined = invites?.email ? { service, toAll } : undefined;

  /** The email to ONE person (AC16): what became of it, and to whom it can be sent now (null = nothing can leave). */
  function ofGuest(guest: GuestView): { text: string; recipient: Recipient | null } | null {
    const recipient = source?.recipients.find((r) => r.memberIds.includes(guest.id));
    if (!source || !recipient || !invites?.email) return null;
    const job = recipientEmails(recipient, source.context).jobs.find((j) => j.ids.includes(guest.id));
    const chance = linkFor(recipient, source.context.snapshot, source.context.now).kind;
    const send = canEmail && (chance === "ready" || chance === "missing");
    // nothing sent and nothing that can be: nothing to say
    if (!job || (job.state === "new" && !send)) return null;
    const status = emailStatusText(job);
    return {
      text: `Email con l'invito: ${status.charAt(0).toLowerCase()}${status.slice(1)}`,
      recipient: send ? recipient : null,
    };
  }

  return {
    canEmail,
    tab,
    last,
    ofGuest,
    /** For "Manda l'invito": the addresses of its people, or why there is no email. */
    offerFor: (recipient: Recipient | undefined) =>
      service && source && recipient && hasCouple
        ? { service, hasDate, ...recipientEmails(recipient, source.context) }
        : null,
  };
}
