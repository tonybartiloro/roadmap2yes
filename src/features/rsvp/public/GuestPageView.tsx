import type { ComponentProps, ReactNode } from "react";
import type { PhotosCard } from "@/features/photos/link/card";
import { PhotosSection, PhotosTopLink } from "@/features/photos/link/PhotosSection";
import { isTestClockAllowed } from "@/lib/clock";
import type { RsvpPageData } from "../public-rpc";
import { DATE_TBC, dateText, locationText } from "./format";
import { GiftSection, GiftTopLink } from "./GiftSection";
import type { Esito } from "./gifts";
import { buildPageInvitation } from "./invitation";
import { ProgrammeSection } from "./ProgrammeSection";
import { someoneComes, type PublicProgramme } from "./programme";
import { RsvpClosedGate } from "./RsvpClosedGate";
import { RsvpForm, type RsvpAction } from "./RsvpForm";
import { RsvpShell } from "./RsvpShell";
import { minimalPeople } from "./state";
import { UnavailableBoundary } from "./UnavailableBoundary";

/**
 * What a guest sees with a working link: invitation, answers, gift list. Used by the real page and by the test
 * page of "Manda una prova" (FEAT-2026-030), so the two cannot drift apart. It reads and writes NOTHING: the
 * actions come from who renders it (no database module may be imported here). The pages CALL it (`await`),
 * they do not mount it: their tests render the result at once.
 */
export async function GuestPageView({
  page,
  invito,
  esito,
  now,
  answer,
  gift,
  savedTitle,
  programme = null,
  photos = null,
}: {
  /** "Foto e video" for this link (FEAT-2026-035); null = none (also the test page). */
  photos?: PhotosCard | null;
  /** The programme of the day for this link (FEAT-2026-037); null = none (the test page). */
  programme?: PublicProgramme | null;
  page: RsvpPageData;
  /** `?invito=` as it came. */
  invito: unknown;
  esito: Esito | null;
  now: Date;
  answer: RsvpAction;
  /** null = there is no gift list to choose from (the test page). */
  gift: ComponentProps<typeof GiftSection>["action"] | null;
  /** The heading of the confirmation, when it is not the usual thanks. */
  savedTitle?: string;
}) {
  // The invitation (FEAT-2026-026): null = the page exactly as before. Built on the server, any failure is null.
  const built = buildPageInvitation(page, { invito, esito, now });
  // Loaded only when there is an invitation: a page without one asks for no font, no layer, no engine.
  // If the layer cannot even be loaded, the page is today's one (also its couple order).
  const stage = built
    ? await import("@/features/invites/public/InviteStage").catch(() => null)
    : null;
  const invitation = stage ? built : null;
  const closed = page.deadline?.closed === true;
  const hasList = page.gifts !== null;
  const section =
    gift && (hasList || esito === "spenta" || esito === "sparita") ? (
      <GiftSection
        action={gift}
        couple={invitation?.couple ?? page.couple}
        gifts={page.gifts}
        esito={esito}
        closed={closed}
        warnUnsaved={!closed}
      />
    ) : null;
  // The photos of the day (FEAT-2026-035), for who comes.
  const card = photos && someoneComes(page.people) ? photos : null;
  const giftLink = hasList ? <GiftTopLink /> : null;
  const topLink = card?.open ? (
    <div className="flex flex-wrap gap-x-6">
      <PhotosTopLink />
      {giftLink}
    </div>
  ) : (
    giftLink
  );

  const couple = invitation?.couple ?? page.couple;
  // The invitation wraps the whole shell; "Rivedi l'invito" is the first thing of the page.
  // `inBody`: the closed view puts the button itself, after its banner (a refusal alert stays first).
  const frame = (body: ReactNode, inBody = false) =>
    invitation && stage ? (
      <stage.InviteStage
        invitations={invitation.invitations}
        arrival={invitation.arrival}
        deadlineLine={invitation.deadlineLine}
        answered={invitation.answered}
        testHooks={isTestClockAllowed()}
      >
        <RsvpShell>
          <div className="flex flex-col gap-6">
            {inBody ? null : <stage.ReviewInviteButton />}
            {body}
          </div>
        </RsvpShell>
      </stage.InviteStage>
    ) : (
      <RsvpShell>{body}</RsvpShell>
    );

  // Closed responses (AC10): the read-only view, server-rendered, no form at all.
  if (page.deadline?.closed) {
    // The programme comes before the gift list; the open form draws its own, from the last answer.
    const day = dateText(page.date);
    const timeline =
      programme && someoneComes(page.people) ? (
        <ProgrammeSection
          programme={programme}
          dayLabel={day === DATE_TBC ? null : day}
          people={page.people}
        />
      ) : null;
    return frame(
      <UnavailableBoundary>
        <RsvpClosedGate
          action={answer}
          couple={couple}
          dateLabel={dateText(page.date)}
          locationLabel={locationText(page.location)}
          people={minimalPeople(page.people)}
          deadlineOn={page.deadline.on}
          topLink={topLink}
          after={
            timeline || card ? (
              <>
                {timeline}
                {card ? <PhotosSection card={card} /> : null}
                {section}
              </>
            ) : (
              section
            )
          }
          lead={invitation && stage ? <stage.ReviewInviteButton /> : null}
        />
      </UnavailableBoundary>,
      true,
    );
  }
  return frame(
    <UnavailableBoundary>
      <RsvpForm
        action={answer}
        couple={couple}
        dateLabel={dateText(page.date)}
        locationLabel={locationText(page.location)}
        deadlineOn={page.deadline?.on ?? null}
        people={page.people}
        topLink={topLink}
        after={section}
        partyLine={invitation?.partyLine ?? null}
        savedTitle={savedTitle}
        // Passed only when there is one: without, the data sent to the browser is the same as before.
        {...(programme ? { programme } : {})}
        {...(photos ? { photos } : {})}
      />
    </UnavailableBoundary>,
  );
}
