"use client";

import { Button } from "@/components/ui/button";
import { TroubleText } from "./EmailPreviewBox";
import type { EmailJob, WithoutAddress } from "./email-plan";
import { EMAIL_OFF, EMAIL_UNKNOWN } from "./email-words";

/** State of the service as the page read it. */
export type EmailService = "on" | "off" | "unknown";

/** Emails that cannot leave now, and why (design 2.1); nothing when they can. */
export function EmailServiceNote({ service }: { service: EmailService }) {
  if (service === "on") return null;
  return <TroubleText role="note" trouble={service === "off" ? EMAIL_OFF : EMAIL_UNKNOWN} />;
}

/** Nobody of a card has an address: who to open to write one. */
export function MissingAddress({
  without,
  onOpenGuest,
}: {
  without: readonly WithoutAddress[];
  onOpenGuest: (guestId: string) => void;
}) {
  return without.map(({ event, people }) => (
    <div key={event} role="note" className="border-border flex flex-col items-start gap-2 rounded-md border p-3 text-base">
      <p>
        {`${event === "party" ? "Per mandare per email l'invito al party" : "Per mandarlo per email"} serve un indirizzo: scrivilo nella scheda, sotto Altri dati.`}
      </p>
      <div className="flex max-w-full flex-wrap gap-2">
        {people.map((person) => (
          <Button
            key={person.id}
            type="button"
            variant="outline"
            className="h-auto min-h-11 max-w-full whitespace-normal"
            onClick={() => onOpenGuest(person.id)}
          >
            {`Apri la scheda di ${person.firstName}`}
          </Button>
        ))}
      </div>
    </div>
  ));
}

/** The email in "Manda l'invito": a way to its own sheet, or why there is none. */
export function EmailOffer({
  service,
  hasDate,
  jobs,
  without,
  onOpen,
  onOpenGuest,
}: {
  service: EmailService;
  /** Without a day nothing leaves by email (BR4). */
  hasDate: boolean;
  jobs: readonly EmailJob[];
  without: readonly WithoutAddress[];
  onOpen: () => void;
  onOpenGuest: (guestId: string) => void;
}) {
  if (service !== "on") return <EmailServiceNote service={service} />;
  // the way to choose it is right above, with the video
  if (!hasDate) return <p className="text-base">Senza data non parte nemmeno per email.</p>;
  if (jobs.length === 0) return <MissingAddress without={without} onOpenGuest={onOpenGuest} />;
  return (
    <Button type="button" variant="outline" className="min-h-11" onClick={onOpen}>
      Manda per email
    </Button>
  );
}
