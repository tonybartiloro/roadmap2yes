"use client";

import { useSyncExternalStore } from "react";
import type { InviteContent } from "@/domain/invites";
import { InviteCard } from "../public/InviteCard";

const still = () => () => {};

/** The invitation as a small still picture. */
function Thumb({ content }: { content: InviteContent }) {
  return (
    <span className="relative block aspect-[4/5] w-full overflow-hidden rounded-[10px] shadow-[0_0_0_1px_var(--border)]" aria-hidden>
      <span className="pointer-events-none absolute inset-0 block overflow-hidden" inert>
        <InviteCard content={content} />
      </span>
    </span>
  );
}

const WITH_THUMB = "grid grid-cols-[64px_minmax(0,1fr)] items-start gap-3 md:grid-cols-[88px_minmax(0,1fr)] md:gap-3.5";

/** The chat message as it arrives: the video, the words and the link of that guest. */
export function FinishedChat({ content, text }: { content: InviteContent; text: string }) {
  // an example of the address: the real one is the private one of each guest
  const host = useSyncExternalStore(still, () => window.location.host, () => "roadmap2yes");
  return (
    <div className={`bg-muted rounded-[18px] rounded-bl-[4px] p-3 ${WITH_THUMB}`} data-testid="finished-chat">
      <Thumb content={content} />
      <div className="min-w-0">
        <p className="break-words whitespace-pre-line">{text}</p>
        <p className="text-primary underline [overflow-wrap:anywhere]">{`${host}/rsvp/il-loro-link`}</p>
      </div>
    </div>
  );
}

/** The email as it arrives: sender, subject, words and the button the app adds. */
export function FinishedEmail({
  content,
  from,
  subject,
  text,
}: {
  content: InviteContent;
  from: string;
  subject: string;
  text: string;
}) {
  return (
    <div className="border-border overflow-hidden rounded-[18px] border" data-testid="finished-email">
      <div className="border-border border-b px-4 py-3 text-sm break-words">
        <p className="text-muted-foreground">{`Da ${from}`}</p>
        <p className="font-semibold">{subject}</p>
      </div>
      <div className={`p-4 ${WITH_THUMB}`}>
        <Thumb content={content} />
        <div className="min-w-0">
          <p className="break-words whitespace-pre-line">{text}</p>
          <span className="bg-primary text-primary-foreground mt-2.5 inline-flex h-9 items-center rounded-[18px] px-4 text-sm font-semibold">
            Apri l&apos;invito
          </span>
        </div>
      </div>
    </div>
  );
}
