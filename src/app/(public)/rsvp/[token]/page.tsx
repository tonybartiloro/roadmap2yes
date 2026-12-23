import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { buildPageInvitation } from "@/features/rsvp/public/invitation";
import { ServiceDownPage } from "@/components/ServiceDownPage";
import { clientIp } from "@/features/auth/limiter-keys";
import { rsvpLoadPage } from "@/features/rsvp/public-rpc";
import { submitRsvp } from "@/features/rsvp/public-actions";
import { chooseGift } from "@/features/rsvp/gift-actions";
import { GiftSection, GiftTopLink } from "@/features/rsvp/public/GiftSection";
import { UnavailableBoundary } from "@/features/rsvp/public/UnavailableBoundary";
import { parseEsito } from "@/features/rsvp/public/gifts";
import { LinkUnavailable } from "@/features/rsvp/public/LinkUnavailable";
import { RsvpClosedGate } from "@/features/rsvp/public/RsvpClosedGate";
import { RsvpForm } from "@/features/rsvp/public/RsvpForm";
import { minimalPeople } from "@/features/rsvp/public/state";
import { RsvpShell } from "@/features/rsvp/public/RsvpShell";
import { dateText, locationText } from "@/features/rsvp/public/format";
import { isRsvpTokenShape } from "@/features/rsvp/token";
import { getNow, isTestClockAllowed } from "@/lib/clock";

/**
 * Static on purpose: the preview and the tab never carry names (design §1.1), and there is no image.
 * There is no `not-found.tsx` and no `notFound()` here: the 404 of a dead link is answered by the
 * proxy with a script-free body (Arbitrato S3).
 */
export const metadata: Metadata = {
  title: { absolute: "Conferma la tua presenza" },
  description: "Ci vuole un minuto",
  robots: { index: false, follow: false },
  openGraph: { title: "Conferma la tua presenza", description: "Ci vuole un minuto" },
};

/**
 * Guest page (ADR-0003). The token is shape-checked before any DB call. A link that does not work
 * normally never gets here (the proxy answers the neutral 404); if it does (the proxy gate timed
 * out, or a race), the same neutral view is rendered with status 200. `rsvp_page` never writes
 * except a failed lookup, which the DB counts per IP. The proxy sets `Referrer-Policy:
 * same-origin` (DES-37), `no-store` and, for a working link, the theme header.
 */
export default async function RsvpPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await connection();
  const { token } = await params;
  const neutral = (
    <RsvpShell>
      <LinkUnavailable />
    </RsvpShell>
  );
  if (!isRsvpTokenShape(token)) return neutral;

  const result = await rsvpLoadPage({
    token,
    ip: clientIp(await headers()),
    now: await getNow(),
  });
  if (result.state === "neutral") return neutral;
  if (result.state === "retry") {
    return (
      <RsvpShell>
        <ServiceDownPage reason="unreachable" />
      </RsvpShell>
    );
  }

  const { page } = result;
  // Gift list (FEAT-2026-016): the outcome of a no-JS choice comes from a closed list of codes.
  const esitoParam = (await searchParams).esito;
  const esito = parseEsito(Array.isArray(esitoParam) ? undefined : esitoParam);
  // The invitation (FEAT-2026-026): null = the page exactly as before. Built on the server, any failure is null.
  const built = buildPageInvitation(page, {
    invito: (await searchParams).invito,
    esito,
    now: await getNow(),
  });
  // Loaded only when there is an invitation: a page without one asks for no font, no layer, no engine.
  // If the layer cannot even be loaded, the page is today's one (also its couple order).
  const stage = built ? await import("@/features/invites/public/InviteStage").catch(() => null) : null;
  const invitation = stage ? built : null;
  const closed = page.deadline?.closed === true;
  const hasList = page.gifts !== null;
  const section =
    hasList || esito === "spenta" || esito === "sparita" ? (
      <GiftSection
        action={chooseGift.bind(null, token)}
        couple={invitation?.couple ?? page.couple}
        gifts={page.gifts}
        esito={esito}
        closed={closed}
        warnUnsaved={!closed}
      />
    ) : null;
  const topLink = hasList ? <GiftTopLink /> : null;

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
    return frame(
      <UnavailableBoundary>
        <RsvpClosedGate
          action={submitRsvp.bind(null, token)}
          couple={couple}
          dateLabel={dateText(page.date)}
          locationLabel={locationText(page.location)}
          people={minimalPeople(page.people)}
          deadlineOn={page.deadline.on}
          topLink={topLink}
          after={section}
          lead={invitation && stage ? <stage.ReviewInviteButton /> : null}
        />
      </UnavailableBoundary>,
      true,
    );
  }
  return frame(
    <UnavailableBoundary>
      <RsvpForm
        action={submitRsvp.bind(null, token)}
        couple={couple}
        dateLabel={dateText(page.date)}
        locationLabel={locationText(page.location)}
        deadlineOn={page.deadline?.on ?? null}
        people={page.people}
        topLink={topLink}
        after={section}
        partyLine={invitation?.partyLine ?? null}
      />
    </UnavailableBoundary>,
  );
}
