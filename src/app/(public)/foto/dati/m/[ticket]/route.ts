import { photoFileRead } from "@/features/photos/public-rpc";
import { noteStorageFailure, openPhotoStorage } from "@/features/photos/service-store";
import { readTicket } from "@/features/photos/tickets";
import { takeGuestTraffic, takeTraffic } from "@/features/photos/traffic";
import { getNow } from "@/lib/clock";
import { BASE_HEADERS, empty, failed, foreignRead } from "../../edge";

/** `GET /foto/dati/m/{ticket}.jpg`: a preview. The ticket is the permission: no cookie, no session. */
export const maxDuration = 30;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ ticket: string }> },
): Promise<Response> {
  if (foreignRead(request)) return empty(403);
  try {
    const now = await getNow();
    const raw = (await params).ticket;
    const ticket = raw.endsWith(".jpg")
      ? readTicket(raw.slice(0, -4), ["s", "m", "gs", "gm"], now)
      : null;
    if (!ticket) return empty(404);
    const stored = await photoFileRead(ticket.id);
    if (stored === null) return empty(503);
    const guest = ticket.purpose.startsWith("g");
    const preview = stored && stored.previews[ticket.purpose.slice(-1) as "s" | "m"];
    if (!stored || stored.state === "deleting" || !preview) return empty(404);
    // A guest's looks come out of that phone's share and the guests' part of the month, never the couple's.
    const counted = guest
      ? (await takeGuestTraffic(ticket.id, "view", preview.bytes, now)) === "ok"
      : await takeTraffic("preview", preview.bytes, now);
    if (!counted) return empty(429);
    const opened = await openPhotoStorage(stored.service.id);
    if (!opened) return empty(404);
    let source: Response;
    try {
      source = await opened.storage.read(preview.ref);
    } catch (error) {
      await noteStorageFailure(opened.service, 6, error);
      return empty(502);
    }
    return new Response(source.body, {
      headers: {
        ...BASE_HEADERS,
        "Cache-Control": "private, max-age=3600",
        "Content-Type": "image/jpeg",
        "Content-Length": String(preview.bytes),
      },
    });
  } catch {
    return failed("m");
  }
}
