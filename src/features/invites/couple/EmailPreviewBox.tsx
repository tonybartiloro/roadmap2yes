"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { PREVIEW_SANDBOX } from "../email/preview";
import { PREVIEW_BUTTON, type Trouble } from "./email-words";
import type { EmailDraft } from "./use-email-draft";

const linkClass = "text-primary inline-flex min-h-11 items-center underline underline-offset-4";

/** What went wrong, with the way to fix it when there is one. */
export function TroubleText({
  trouble,
  role = "alert",
}: {
  trouble: Trouble;
  role?: "alert" | "note";
}) {
  return (
    // The link's own height already leaves room under it: less padding there keeps the box even.
    <div
      role={role}
      className={cn(
        "bg-muted flex flex-col items-start rounded-md p-3 text-base",
        trouble.fix && "pb-1",
      )}
    >
      <p>{trouble.text}</p>
      {trouble.fix ? (
        <Link href={trouble.fix.href} className={linkClass}>
          {trouble.fix.label}
        </Link>
      ) : null}
    </div>
  );
}

/** The exact email on screen (AC13): who it comes from, its subject, and the message with its animation. */
export function EmailPreviewBox({
  draft,
  names,
  to,
  onAgain,
}: {
  draft: EmailDraft;
  names: string;
  /** The address the screen shows next to this. */
  to: string;
  onAgain: () => void;
}) {
  if (draft.phase === "blocked") {
    return (
      <div className="flex flex-col items-start gap-2">
        <TroubleText trouble={draft.trouble} />
        <Button type="button" variant="outline" className="min-h-11" onClick={onAgain}>
          Riprova
        </Button>
      </div>
    );
  }
  if (draft.phase !== "ready") {
    const percent = draft.phase === "making" ? draft.percent : 0;
    return (
      <div className="flex flex-col gap-2">
        <p role="status" className="sr-only">
          {percent < 25 ? "Preparo l'email" : `Preparo l'email: ${Math.floor(percent / 25) * 25}%`}
        </p>
        <p aria-hidden className="text-base">{`Preparo l'email… ${percent}%`}</p>
        <Progress value={percent} aria-label="Preparo l'email" />
        <div
          aria-hidden
          className="bg-muted h-64 animate-pulse rounded-md motion-reduce:animate-none"
        />
      </div>
    );
  }
  const { mail, document } = draft;
  return (
    <section aria-label="Anteprima dell'email" className="flex min-w-0 flex-col gap-2">
      <p role="status" className="sr-only">
        Email pronta
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-base [&>dd]:min-w-0 [&>dd]:[overflow-wrap:anywhere] [&>dt]:font-medium">
        {/* the address is already on screen: here only when it is not that one any more */}
        {mail.to === to ? null : (
          <>
            <dt>Ora va a</dt>
            <dd>{mail.to ?? "nessun indirizzo"}</dd>
          </>
        )}
        <dt>Da</dt>
        <dd>{mail.fromName}</dd>
        <dt>Oggetto</dt>
        <dd>{mail.subject}</dd>
      </dl>
      {/* no script, no origin, no way out: a tap on its button opens nothing */}
      <iframe
        title={`Anteprima dell'email per ${names}`}
        sandbox={PREVIEW_SANDBOX}
        srcDoc={document}
        className="h-[60dvh] w-full rounded-lg border bg-white"
      />
      <p className="text-muted-foreground text-sm">{PREVIEW_BUTTON}</p>
    </section>
  );
}
