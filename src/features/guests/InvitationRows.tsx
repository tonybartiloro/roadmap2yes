"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { NameOrderList, type OrderedPerson } from "@/features/rsvp/NameOrder";
import type { Recipient } from "@/features/rsvp/view";
import { InviteButton, linkButton, MarkLines, useInviteRow } from "./InviteRowParts";
import type { InvitationRsvp } from "./rsvp-model";

/** Names, the one mark with its reason, who answered, and the buttons of one invitation. */
function InvitationLine({
  invitation: { recipient, state, summary },
  canWrite,
  onSend,
}: {
  invitation: InvitationRsvp;
  canWrite: boolean;
  onSend: (recipient: Recipient) => void;
}) {
  const invite = useInviteRow(recipient);
  const button = linkButton(recipient.name, invite, state.kind === "resend");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-base font-medium [overflow-wrap:anywhere]">{recipient.name}</p>
        <p className="text-muted-foreground text-sm">
          <MarkLines row={invite} state={state} />
        </p>
        {summary ? <p className="text-muted-foreground text-sm">{summary}</p> : null}
      </div>
      <div className="flex max-w-full flex-wrap gap-2">
        <InviteButton row={invite} />
        {canWrite ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 shrink-0 px-3"
            aria-label={button.label}
            onClick={() => onSend(recipient)}
          >
            {button.text}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * One row per invitation of a group divided in "Scegli tu" (design §2.3, AC17): the names of all its
 * people, one sign (the state of its link), who answered, "Invia" and, to the couple, the order of the
 * names ("Sposta su / giù"). Read-only people see the same text without commands.
 */
export function InvitationRows({
  invitations,
  people,
  canWrite,
  onSend,
  onSplit,
}: {
  /** Only the invitations (`kind: "split"`): a person on their own has their own row below. */
  invitations: readonly InvitationRsvp[];
  people: ReadonlyMap<string, OrderedPerson>;
  canWrite: boolean;
  onSend: (recipient: Recipient) => void;
  /** "Dividi il gruppo" again, to move people between invitations. */
  onSplit?: () => void;
}) {
  const [ordering, setOrdering] = useState<string | null>(null);
  return (
    <div className="border-border border-b" data-testid="invitation-rows">
      <ul className="flex flex-col">
        {invitations.map(({ recipient, state, summary }) => {
          const open = ordering === recipient.id;
          const orderId = `order-${recipient.id}`;
          return (
            <li
              key={recipient.id}
              data-testid="invitation-row"
              className="border-border flex flex-col gap-1 border-b px-3 py-2 last:border-b-0"
            >
              <InvitationLine
                invitation={{ recipient, state, summary }}
                canWrite={canWrite}
                onSend={onSend}
              />
              {canWrite && recipient.memberIds.length > 1 ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-11 self-start px-2"
                    aria-expanded={open}
                    aria-controls={orderId}
                    aria-label={`Sposta i nomi: ${recipient.name}`}
                    onClick={() => setOrdering(open ? null : recipient.id)}
                  >
                    Sposta i nomi
                  </Button>
                  {open ? (
                    <div id={orderId}>
                      <NameOrderList ids={recipient.memberIds} people={people} canWrite />
                    </div>
                  ) : null}
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
      {canWrite && onSplit ? (
        <div className="px-3 py-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={onSplit}>
            Dividi il gruppo
          </Button>
        </div>
      ) : null}
    </div>
  );
}
