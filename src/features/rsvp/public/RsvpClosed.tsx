"use client";

import { Lock, TriangleAlert } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { RsvpFooter, RsvpHeader } from "./RsvpHeader";
import { RsvpSummary } from "./RsvpSummary";
import { deadlineDayText, withArticle } from "./format";
import type { Person } from "./state";

/**
 * The page once the responses are closed (AC10, AC11, design §7): no form, no "Modifica", read-only
 * summary. Rendered by the server, so it works without JavaScript. `refused` = the guest has just
 * sent answers that were NOT saved: the banner is then the FIRST element (before the `<h1>`),
 * `role="alert"`, and takes the focus when JavaScript is on (DES-91); without JavaScript it is simply
 * the first content of the page.
 */
export function RsvpClosed({
  couple,
  dateLabel,
  locationLabel,
  people,
  deadlineOn,
  refused,
  topLink,
  after,
  bare = false,
  lead,
}: {
  /** "Rivedi l'invito": after the banner, so a refusal alert stays the first element (DES-91). */
  lead?: ReactNode;
  bare?: boolean;
  /** FEAT-2026-016 slots: the "Vai alla lista nozze" link under the header, the gift section after the summary. */
  topLink?: ReactNode;
  after?: ReactNode;
  couple: [string | null, string | null];
  dateLabel: string;
  locationLabel: string;
  people: readonly Person[];
  deadlineOn: string;
  refused: boolean;
}) {
  const banner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (refused) banner.current?.focus();
  }, [refused]);
  const Icon = refused ? TriangleAlert : Lock;
  const closedOn = `Le risposte si sono chiuse ${withArticle(deadlineDayText(deadlineOn))}.`;
  const text = `${refused ? `${closedOn} Quello che hai appena scelto non è stato salvato.` : closedOn} Per cambiare qualcosa scrivi a chi ti ha invitato.`;

  const body = (
    <>
      <div
        ref={banner}
        role={refused ? "alert" : "note"}
        tabIndex={refused ? -1 : undefined}
        className={`bg-card focus-visible:ring-ring flex items-start gap-3 rounded-lg p-4 focus-visible:ring-2 focus-visible:ring-offset-2 lg:rounded-xl ${refused ? "border-border border-4 border-double" : "shadow-card"}`}
        data-testid="rsvp-closed-banner"
      >
        <Icon className="mt-1 size-5 shrink-0" aria-hidden="true" />
        <p>{text}</p>
      </div>
      {lead}
      <RsvpHeader couple={couple} dateLabel={dateLabel} locationLabel={locationLabel} closed />
      {topLink}
      <RsvpSummary people={people} thanks={false} changed={[]} readOnly />
    </>
  );
  // `bare`: the parent (RsvpForm) owns the wrapper, the gift slot and the footer, so the slot keeps
  // its place in the tree when the open form turns into this view.
  if (bare) return body;
  return (
    <div className="flex flex-col gap-6">
      {body}
      {after}
      <RsvpFooter couple={couple} />
    </div>
  );
}
