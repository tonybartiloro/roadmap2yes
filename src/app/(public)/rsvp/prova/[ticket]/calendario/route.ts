import { createHash } from "node:crypto";
import { calendarFile } from "@/domain/page/calendar";
import { testLive, ticketWedding } from "@/features/invites/test/live";
import { neutralHtml } from "@/features/rsvp/neutral-html";
import { readSiteUrl } from "@/lib/app-config";
import { getNow } from "@/lib/clock";
import type { PlainDate } from "@/lib/dates/plain-date";

/**
 * "Aggiungi al calendario" of a test (FEAT-2026-039): the file a guest of the same event would get, with the test's
 * own address. A party test never gives anything but the party. A ticket that does not work, and a wedding without
 * a date, answer the neutral 404.
 */
const neutral = () =>
  new Response(neutralHtml(), {
    status: 404,
    headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" },
  });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ ticket: string }> },
): Promise<Response> {
  const { ticket } = await params;
  const now = await getNow();
  const data = ticketWedding(ticket, now);
  const live = data ? await testLive(ticket, data, now) : null;
  if (!data || !live?.page.date) return neutral();
  const [a, b] = live.page.couple;
  const event = data.event;
  const file = calendarFile({
    event,
    couple: [a, b].filter((name): name is string => Boolean(name)),
    date: live.page.date as PlainDate,
    time: live.page.invitation?.[event]?.time ?? null,
    location: [live.page.location?.name, live.info.place?.address ?? live.page.location?.comune],
    url: `${readSiteUrl()}/rsvp/prova/${ticket}`,
    uid: `${createHash("sha256").update(`ics:${ticket}`).digest("hex").slice(0, 32)}-${event}@roadmap2yes`,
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
