"use client";

import { createContext, useContext } from "react";
import { Button } from "@/components/ui/button";
import {
  markReason,
  markText,
  recipientKey,
  type InviteRow,
} from "@/features/invites/couple/marks";
import { linkStateText, type LinkState, type Recipient } from "@/features/rsvp/view";

/** What `GuestsScreen` gives to the rows of the list about the invitations sent. */
export interface InviteList {
  rows: ReadonlyMap<string, InviteRow>;
  canWrite: boolean;
  /** "Manda l'invito" of a recipient, or only its "Inviti mandati". */
  onOpen: (sheet: "invite" | "archive", recipient: Recipient) => void;
}

/** Null while the database has no archive, or it could not be read: the rows are those of before (T21). */
export const InviteListContext = createContext<InviteList | null>(null);

export function useInviteRow(recipient: Recipient | null | undefined): InviteRow | null {
  const list = useContext(InviteListContext);
  return (recipient && list?.rows.get(recipientKey(recipient))) || null;
}

/** The one mark of a recipient (AC16) and, under it, the reason. Without `row`, the state of the link. */
export function MarkLines({ row, state }: { row: InviteRow | null; state: LinkState | string }) {
  const reason = row ? markReason(row.mark) : null;
  const text = row ? markText(row.mark) : typeof state === "string" ? state : linkStateText(state);
  return (
    <>
      <span className={row?.mark.kind === "resend" ? "text-foreground font-semibold" : ""}>
        {text}
      </span>
      {reason ? <span className="block [overflow-wrap:anywhere]">{reason}</span> : null}
    </>
  );
}

/** "Nuovo link" when the one they have stopped working, "Link" next to "Manda l'invito", else "Invia" as before. */
export function linkButton(name: string, row: InviteRow | null, dead: boolean) {
  if (dead) return { text: "Nuovo link", label: `Nuovo link per ${name}` };
  return { text: row?.sendable ? "Link" : "Invia", label: `Invia il link di ${name}` };
}

export const sendLabel = (name: string) => `Manda l'invito a ${name}`;
export const archiveLabel = (name: string) => `Inviti mandati a ${name}`;

/**
 * "Manda l'invito" on a working link (its sheet has "Inviti mandati" too); without it, or without the permission to
 * send, "Inviti mandati" when something was sent.
 */
export function InviteButton({ row, className }: { row: InviteRow | null; className?: string }) {
  const list = useContext(InviteListContext);
  if (!row || !list) return null;
  const { recipient } = row;
  const send = list.canWrite && row.sendable;
  if (!send && !row.archived) return null;
  return (
    <Button
      type="button"
      variant="outline"
      className={`min-h-11 shrink-0 px-3 ${className ?? ""}`}
      aria-label={send ? sendLabel(recipient.name) : archiveLabel(recipient.name)}
      onClick={() => list.onOpen(send ? "invite" : "archive", recipient)}
    >
      {send ? "Manda l'invito" : "Inviti mandati"}
    </Button>
  );
}
