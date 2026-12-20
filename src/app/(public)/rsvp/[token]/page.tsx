import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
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
import { getNow } from "@/lib/clock";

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
  const closed = page.deadline?.closed === true;
  const hasList = page.gifts !== null;
  const section =
    hasList || esito === "spenta" || esito === "sparita" ? (
      <GiftSection
        action={chooseGift.bind(null, token)}
        couple={page.couple}
        gifts={page.gifts}
        esito={esito}
        closed={closed}
        warnUnsaved={!closed}
      />
    ) : null;
  const topLink = hasList ? <GiftTopLink /> : null;

  // Closed responses (AC10): the read-only view, server-rendered, no form at all.
  if (page.deadline?.closed) {
    return (
      <RsvpShell>
        <UnavailableBoundary>
          <RsvpClosedGate
            action={submitRsvp.bind(null, token)}
            couple={page.couple}
            dateLabel={dateText(page.date)}
            locationLabel={locationText(page.location)}
            people={minimalPeople(page.people)}
            deadlineOn={page.deadline.on}
            topLink={topLink}
            after={section}
          />
        </UnavailableBoundary>
      </RsvpShell>
    );
  }
  return (
    <RsvpShell>
      <UnavailableBoundary>
        <RsvpForm
          action={submitRsvp.bind(null, token)}
          couple={page.couple}
          dateLabel={dateText(page.date)}
          locationLabel={locationText(page.location)}
          deadlineOn={page.deadline?.on ?? null}
          people={page.people}
          topLink={topLink}
          after={section}
        />
      </UnavailableBoundary>
    </RsvpShell>
  );
}
