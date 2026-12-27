import type { ComponentProps, ReactNode } from "react";
import { formatTimeIt } from "@/domain/invites";
import { weddingPassed } from "@/domain/page/after";
import type { ImageSlot, PageImage, PageLinks, WeddingPageInfo } from "@/domain/page/contract";
import type { PhotosCard } from "@/features/photos/link/card";
import { PhotosSection } from "@/features/photos/link/PhotosSection";
import { isTestClockAllowed } from "@/lib/clock";
import type { RsvpPageData } from "../public-rpc";
import { DATE_TBC, dateText, locationText } from "./format";
import { DressSection, LONG_NAME } from "./DressSection";
import { GiftSection } from "./GiftSection";
import type { Esito } from "./gifts";
import { buildPageInvitation } from "./invitation";
import type { HeroExtras } from "./PageHero";
import type { PageSections } from "./PageLayout";
import { programmeLines } from "./columns";
import { PlaceSection } from "./PlaceSection";
import { ProgrammeSection } from "./ProgrammeSection";
import { someoneComes, type PublicProgramme } from "./programme";
import { RsvpClosedGate } from "./RsvpClosedGate";
import { RsvpForm, type RsvpAction } from "./RsvpForm";
import { RsvpShell } from "./RsvpShell";
import { minimalPeople } from "./state";
import { StorySection } from "./StorySection";
import { UnavailableBoundary } from "./UnavailableBoundary";

const LIST = new Intl.ListFormat("it-IT", { style: "long", type: "conjunction" });

/** The two sizes of a photo: the small one has its longer side at 1200. */
function sources(links: PageLinks, slot: ImageSlot, image: PageImage) {
  const small = Math.round(image.w * Math.min(1, 1200 / Math.max(image.w, image.h)));
  const large = links.image(slot, "large", image.stamp);
  return {
    src: large,
    srcSet: `${links.image(slot, "small", image.stamp)} ${small}w, ${large} ${image.w}w`,
  };
}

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
  testLink = false,
  programme = null,
  photos = null,
  info = null,
  links = null,
}: {
  /** What the couple wrote for the page (FEAT-2026-039), only the parts switched on; null = none. */
  info?: WeddingPageInfo | null;
  /** How the addresses of photos and calendar are made; null = neither. */
  links?: PageLinks | null;
  /** "Foto e video" for this link (FEAT-2026-035); null = none. */
  photos?: PhotosCard | null;
  /** The programme of the day for this link (FEAT-2026-037); null = none. */
  programme?: PublicProgramme | null;
  page: RsvpPageData;
  /** `?invito=` as it came. */
  invito: unknown;
  esito: Esito | null;
  now: Date;
  answer: RsvpAction;
  /** null = there is no gift list to choose from. */
  gift: ComponentProps<typeof GiftSection>["action"] | null;
  /** The heading of the confirmation, when it is not the usual thanks. */
  savedTitle?: string;
  /** The test page of "Manda una prova". */
  testLink?: boolean;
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

  const couple = invitation?.couple ?? page.couple;
  // Party guests only (rules 5 and 8): the party's time, and nothing says there is anything before it.
  const partyPeople = page.people.filter((p) => p.party_only === true);
  const allParty = page.people.length > 0 && partyPeople.length === page.people.length;
  const event = allParty ? "party" : "wedding";
  const time = formatTimeIt(event, page.invitation?.[event]?.time);
  // After the day nothing is left to put in a calendar, and nobody is awaited.
  const past = weddingPassed(page.date, now);
  const calendar = (of: "wedding" | "party") =>
    page.date && !past ? (links?.calendar(of) ?? null) : null;
  const partyTime = formatTimeIt("party", page.invitation?.party?.time);
  const mixed =
    !allParty && partyPeople.length > 0
      ? {
          line: `Per ${LIST.format(partyPeople.map((p) => p.first_name))}: il party${
            partyTime ? `, ${partyTime}` : ""
          }`,
          calendar: calendar("party"),
        }
      : null;
  const cover = links && info?.cover ? sources(links, "cover", info.cover) : null;
  const sections: PageSections = {
    place: info?.place ? (
      <PlaceSection venue={page.location?.name ?? null} place={info.place} />
    ) : null,
    story: info?.story ? (
      <StorySection
        text={info.story.text}
        photo={links && info.story.photo ? sources(links, "story", info.story.photo) : null}
      />
    ) : null,
    dress: info?.dress ? (
      <DressSection text={info.dress.text} colours={info.dress.colours} />
    ) : null,
    shape: {
      place: info?.place
        ? { map: info.place.map !== null, note: info.place.note?.length ?? 0 }
        : null,
      story: info?.story
        ? {
            paragraphs: info.story.text.split(/\n\s*\n/).map((p) => p.length),
            photo: Boolean(links && info.story.photo),
          }
        : null,
      dress: info?.dress
        ? {
            chars: info.dress.text.length,
            colours: info.dress.colours.length,
            longNames: info.dress.colours.some((c) => c.name.length > LONG_NAME),
          }
        : null,
    },
  };
  const hero: HeroExtras = {
    time,
    kicker:
      allParty && !past ? `${page.people.length > 1 ? "Vi" : "Ti"} aspettiamo al party` : null,
    cover,
    arrive: Boolean(info?.place),
    calendar: calendar(event),
    party: mixed,
    review:
      invitation && stage ? (
        <stage.ReviewInviteButton className="glass-bead inline-flex min-h-11 items-center rounded-full pr-4 pl-10 text-[15px] font-semibold" />
      ) : null,
  };
  // The invitation wraps the whole shell; "Rivedi l'invito" sits at the top of the page, in the header (in the
  // closed view after its banner: a refusal alert stays first).
  const frame = (body: ReactNode) =>
    invitation && stage ? (
      <stage.InviteStage
        invitations={invitation.invitations}
        arrival={invitation.arrival}
        deadlineLine={invitation.deadlineLine}
        answered={invitation.answered}
        testHooks={isTestClockAllowed()}
      >
        <RsvpShell wide>{body}</RsvpShell>
      </stage.InviteStage>
    ) : (
      <RsvpShell wide>{body}</RsvpShell>
    );

  // Closed responses (AC10): the read-only view, server-rendered, no form at all.
  if (page.deadline?.closed) {
    // The open form draws its own programme, from the last answer.
    const day = dateText(page.date);
    return frame(
      <UnavailableBoundary>
        <RsvpClosedGate
          action={answer}
          couple={couple}
          dateLabel={dateText(page.date)}
          locationLabel={locationText(page.location)}
          people={minimalPeople(page.people)}
          deadlineOn={page.deadline.on}
          hero={hero}
          sections={sections}
          moments={programme?.moments.length ?? 0}
          momentLines={programmeLines(programme, page.people)}
          programme={
            programme && someoneComes(page.people) ? (
              <ProgrammeSection
                programme={programme}
                dayLabel={day === DATE_TBC ? null : day}
                people={page.people}
              />
            ) : null
          }
          photos={card ? <PhotosSection card={card} /> : null}
          photosButton={Boolean(card?.button)}
          after={section}
          testLink={testLink}
        />
      </UnavailableBoundary>,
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
        hero={hero}
        sections={sections}
        after={section}
        partyLine={invitation?.partyLine ?? null}
        past={past}
        savedTitle={savedTitle}
        testLink={testLink}
        // Passed only when there is one: without, the data sent to the browser is the same as before.
        {...(programme ? { programme } : {})}
        {...(photos ? { photos } : {})}
      />
    </UnavailableBoundary>,
  );
}
