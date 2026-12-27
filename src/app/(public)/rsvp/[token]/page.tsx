import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { ServiceDownPage } from "@/components/ServiceDownPage";
import { clientIp } from "@/features/auth/limiter-keys";
import { loadPhotosCard } from "@/features/photos/link/load";
import { rsvpLoadInfo, rsvpLoadPage, rsvpLoadProgramme } from "@/features/rsvp/public-rpc";
import { submitRsvp } from "@/features/rsvp/public-actions";
import { chooseGift } from "@/features/rsvp/gift-actions";
import { GuestPageView } from "@/features/rsvp/public/GuestPageView";
import { parseEsito } from "@/features/rsvp/public/gifts";
import { LinkUnavailable } from "@/features/rsvp/public/LinkUnavailable";
import { RsvpShell } from "@/features/rsvp/public/RsvpShell";
import { isRsvpTokenShape } from "@/features/rsvp/token";
import { getNow } from "@/lib/clock";

/**
 * Static on purpose: the preview and the tab never carry names (design §1.1), and there is no image.
 * There is no `not-found.tsx` and no `notFound()` here: the 404 of a dead link is answered by the
 * proxy with a script-free body (Arbitrato S3).
 */
export const metadata: Metadata = {
  title: { absolute: "Il tuo invito" },
  description: "Ci vuole un minuto",
  robots: { index: false, follow: false },
  openGraph: { title: "Il tuo invito", description: "Ci vuole un minuto" },
};

/**
 * The answer of this page tells the couple's phones in `after()`, which waits 30 seconds to gather who answers
 * together (FEAT-2026-039): the function must be allowed to live that long.
 */
export const maxDuration = 60;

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
  // Read together, after the page answered for the link; what is unreadable is not there: the programme
  // of the day (FEAT-2026-037), "Foto e video" (FEAT-2026-035) and what the couple wrote (FEAT-2026-039).
  const now = await getNow();
  const [programme, photos, info] = await Promise.all([
    rsvpLoadProgramme({ token, people: page.people, now }),
    loadPhotosCard({ token, people: page.people, now }),
    rsvpLoadInfo({ token, now }),
  ]);
  const address = `/rsvp/${token}`;
  return GuestPageView({
    page,
    programme: programme ?? null,
    photos,
    info,
    links: {
      image: (slot, size, stamp) => `${address}/immagine/${slot}-${size}-${stamp}.jpg`,
      calendar: (event) => `${address}/calendario?per=${event}`,
    },
    invito: (await searchParams).invito,
    esito,
    now: await getNow(),
    answer: submitRsvp.bind(null, token),
    gift: chooseGift.bind(null, token),
  });
}
