import { createHash } from "node:crypto";
import { calendarFile, type CalendarEvent } from "@/domain/page/calendar";
import { clientIp } from "@/features/auth/limiter-keys";
import { neutralHtml } from "@/features/rsvp/neutral-html";
import { rsvpLoadInfo, rsvpLoadPage } from "@/features/rsvp/public-rpc";
import { isRsvpTokenShape } from "@/features/rsvp/token";
import { readSiteUrl } from "@/lib/app-config";
import { getNow } from "@/lib/clock";
import type { PlainDate } from "@/lib/dates/plain-date";

/**
 * "Aggiungi al calendario" of a personal link (FEAT-2026-039, rule 12). `?per=party` on a link with someone
 * invited to the party only gives the party; a link of party guests only never gives anything else, whatever
 * it asks. `inline` on purpose: Safari on iPhone then opens the event with "Aggiungi", while an `attachment`
 * only lands in the downloads. A dead link and a wedding without a date answer the neutral 404.
 */
const neutral = () =>
  new Response(neutralHtml(), {
    status: 404,
    headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" },
  });

const unreachable = () =>
  new Response("Non riesco a preparare il calendario. Riprova fra poco.", {
    status: 503,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
  });

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  const { token } = await params;
  if (!isRsvpTokenShape(token)) return neutral();
  const now = await getNow();
  const result = await rsvpLoadPage({ token, ip: clientIp(request.headers), now });
  if (result.state === "neutral") return neutral();
  if (result.state === "retry") return unreachable();
  const { page } = result;
  if (!page.date) return neutral();

  const partyOnly = page.people.filter((p) => p.party_only === true).length;
  const asked = new URL(request.url).searchParams.get("per");
  const event: CalendarEvent =
    partyOnly > 0 && (partyOnly === page.people.length || asked === "party") ? "party" : "wedding";

  let url: string;
  try {
    url = `${readSiteUrl()}/rsvp/${token}`;
  } catch {
    return unreachable();
  }
  const info = await rsvpLoadInfo({ token, now });
  const [a, b] = page.couple;
  const couple = page.invitation?.first === 2 ? [b, a] : [a, b];
  const file = calendarFile({
    event,
    couple: couple.filter((name): name is string => Boolean(name)),
    date: page.date as PlainDate,
    time: page.invitation?.[event]?.time ?? null,
    location: [page.location?.name, info?.place?.address ?? page.location?.comune],
    url,
    uid: `${createHash("sha256").update(`ics:${token}`).digest("hex").slice(0, 32)}-${event}@roadmap2yes`,
    now,
  });
  return new Response(file, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="${event === "party" ? "party" : "matrimonio"}.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
