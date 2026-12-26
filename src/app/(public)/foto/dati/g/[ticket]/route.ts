import { sharedBytes } from "@/features/photos/gallery";
import { readSharedTicket } from "@/features/photos/tickets";
import { asWritten, empty, failed, foreignRead, nowOf, shared } from "../../edge";

/**
 * `GET /foto/dati/g/{ticket}.jpg`: a preview every guest may see. The ticket is the permission and the address
 * is the same for everybody, so the shared cache keeps the answer until the address ends (ADR-0017).
 */
export const maxDuration = 30;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ ticket: string }> },
): Promise<Response> {
  if (foreignRead(request)) return empty(403);
  try {
    const started = Date.now();
    const raw = (await params).ticket;
    if (!raw.endsWith(".jpg") || !asWritten(request, `/foto/dati/g/${raw}`)) return empty(404);
    const now = nowOf(request);
    const ticket = readSharedTicket(raw.slice(0, -4), ["ps", "pm"], now);
    if (!ticket) return empty(404);
    const read = await sharedBytes(ticket.id, ticket.purpose === "ps" ? "s" : "m", 0, now);
    if (!read.ok) return empty(read.status);
    // The seconds spent here are not given to the cache.
    const spent = Math.ceil((Date.now() - started) / 1000);
    return shared(read.body, "image/jpeg", ticket.maxAge - spent);
  } catch {
    return failed("g");
  }
}

/** Next would otherwise answer `HEAD` by running `GET`. */
export function HEAD(): Response {
  return empty(404);
}
