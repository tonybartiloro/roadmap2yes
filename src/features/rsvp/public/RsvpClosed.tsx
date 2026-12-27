"use client";

import { Lock, TriangleAlert } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { PageHero, type HeroExtras } from "./PageHero";
import { PageLayout, type PageSections } from "./PageLayout";
import { dietRows } from "./columns";
import { RsvpFooter } from "./RsvpFooter";
import { RsvpSummary } from "./RsvpSummary";
import { deadlineDayText, withArticle } from "./format";
import { CARD } from "./styles";
import type { Person } from "./state";

/**
 * "The answers are closed". `refused` = the guest has just sent answers that were NOT saved: the banner is then
 * `role="alert"` and takes the focus when JavaScript is on (DES-91). Always the FIRST element of the page.
 */
export function ClosedBanner({ deadlineOn, refused }: { deadlineOn: string; refused: boolean }) {
  const banner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (refused) banner.current?.focus();
  }, [refused]);
  const Icon = refused ? TriangleAlert : Lock;
  const closedOn = `Le risposte si sono chiuse ${withArticle(deadlineDayText(deadlineOn))}.`;
  const text = `${refused ? `${closedOn} Quello che hai appena scelto non è stato salvato.` : closedOn} Per cambiare qualcosa scrivi a chi ti ha invitato.`;
  return (
    <div
      ref={banner}
      role={refused ? "alert" : "note"}
      tabIndex={refused ? -1 : undefined}
      className={`bg-card flex items-start gap-3 rounded-lg p-4 focus:outline-none lg:rounded-xl ${refused ? "border-border border-4 border-double" : "shadow-card"}`}
      data-testid="rsvp-closed-banner"
    >
      <Icon className="mt-1 size-5 shrink-0" aria-hidden="true" />
      <p>{text}</p>
    </div>
  );
}

/**
 * The page once the responses are closed (AC10, AC11, design §7): no form, no "Modifica", read-only
 * summary. Rendered by the server, so it works without JavaScript.
 */
export function RsvpClosed({
  couple,
  dateLabel,
  locationLabel,
  people,
  deadlineOn,
  refused,
  testLink = false,
  hero,
  sections,
  programme = null,
  moments = 0,
  momentLines = 0,
  photos = null,
  photosButton = false,
  after = null,
}: {
  couple: [string | null, string | null];
  dateLabel: string;
  locationLabel: string;
  people: readonly Person[];
  deadlineOn: string;
  refused: boolean;
  /** The test page: the foot does not say to keep the link. */
  testLink?: boolean;
  hero?: HeroExtras | undefined;
  sections?: PageSections | undefined;
  programme?: ReactNode;
  /** How long the programme is, to share the columns. */
  moments?: number;
  momentLines?: number;
  photos?: ReactNode;
  /** The photo card has its button (uploads are open): it is taller. */
  photosButton?: boolean;
  /** The gift list. */
  after?: ReactNode;
}) {
  const allParty = people.length > 0 && people.every((p) => p.party_only === true);
  return (
    <PageLayout
      banner={<ClosedBanner deadlineOn={deadlineOn} refused={refused} />}
      hero={
        <PageHero {...hero} couple={couple} dateLabel={dateLabel} locationLabel={locationLabel} />
      }
      jumps={{
        answers: people.length === 1 ? "Risposta" : "Risposte",
        programme: Boolean(programme),
        gifts: Boolean(after),
        photos: Boolean(photos),
      }}
      answers={
        <div id="risposte" className={CARD}>
          <RsvpSummary people={people} thanks={false} changed={[]} readOnly />
        </div>
      }
      programme={programme}
      photos={photos}
      gifts={after ? <div className={CARD}>{after}</div> : null}
      sections={sections}
      shape={{
        answers: { people: people.length, known: true, diets: dietRows(people), closed: true },
        programme: programme ? moments : 0,
        programmeLines: momentLines,
        photos: Boolean(photos),
        photosButton,
      }}
      footer={
        <RsvpFooter couple={couple} one={people.length === 1} party={allParty} test={testLink} />
      }
    />
  );
}
