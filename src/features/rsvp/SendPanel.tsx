"use client";

import { lazy, Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { InviteContent } from "@/domain/invites";
import {
  missingText,
  NO_COUPLE_NOTE,
  OLD_LINK_NOTE,
  PLACE_NOT_CHOSEN,
  type SendPlan,
} from "./invite-send";

/** The animation and the fonts come only when an invitation is about to be sent: the list never downloads them. */
const InvitePreview = lazy(() =>
  import("@/features/invites/couple/InvitePreview").then((m) => ({ default: m.InvitePreview })),
);

const linkClass = "text-primary inline-flex min-h-11 items-center underline underline-offset-4";

/**
 * The exact invitation that will go to these people (AC19), the same card the guest sees. `still` draws it instead of
 * the live preview, while the video is being made: one drawing at a time.
 */
export function SendPreview({
  plan,
  still,
}: {
  plan: SendPlan;
  still?: (content: InviteContent) => ReactNode;
}) {
  const [which, setWhich] = useState<"wedding" | "party">("wedding");
  if (plan.kind === "plain") return null;
  const party = plan.kind === "invite" ? plan.party : null;
  const content = party && which === "party" ? party : plan.content;
  return (
    <div className="flex flex-col gap-2">
      {party ? (
        <div role="group" aria-label="Quale invito vedere" className="flex gap-2">
          {(["wedding", "party"] as const).map((key) => (
            <Button
              key={key}
              type="button"
              variant={which === key ? "default" : "outline"}
              aria-pressed={which === key}
              className="min-h-11"
              onClick={() => setWhich(key)}
            >
              {key === "wedding" ? "Matrimonio" : "Party"}
            </Button>
          ))}
        </div>
      ) : null}
      {still ? still(content) : <PreviewFrame content={content} />}
    </div>
  );
}

function PreviewFrame({ content }: { content: InviteContent }) {
  return (
    <Suspense
      fallback={
        <div
          role="status"
          aria-label="Preparo l'anteprima"
          className="bg-muted h-40 animate-pulse rounded-md"
        />
      }
    >
      <InvitePreview content={content} heading={`Anteprima per ${content.namesText}`} />
    </Suspense>
  );
}

/**
 * What the couple must know before sending (BR4, BR5). The date's warning is the sheet's own (`DATE_NOT_CHOSEN`),
 * already shown there; this adds the rest. `oldLink`: shared before the invitation existed, and not yet sent as one.
 */
export function SendNotes({ plan, oldLink }: { plan: SendPlan; oldLink: boolean }) {
  const note = "border-border flex flex-col items-start rounded-md border p-3 text-base";
  return (
    <>
      {plan.kind === "plain" && plan.why === "no_couple" ? (
        <div role="note" className={note}>
          <p>{NO_COUPLE_NOTE}</p>
          <Link href="/altro/profili" className={linkClass}>
            Vai a Opzioni
          </Link>
        </div>
      ) : null}
      {plan.kind === "blocked" ? (
        <p role="note" className={note}>
          {missingText(plan.missing)}
        </p>
      ) : null}
      {plan.kind === "invite" && !plan.content.placeKnown ? (
        <div role="note" className={note}>
          <p>{PLACE_NOT_CHOSEN}</p>
          <Link href="/scelte/location" className={linkClass}>
            Vai a Data e location
          </Link>
        </div>
      ) : null}
      {plan.kind === "invite" && oldLink ? <p className="text-base">{OLD_LINK_NOTE}</p> : null}
    </>
  );
}
