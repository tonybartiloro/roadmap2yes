import { sharedBytes } from "@/features/photos/gallery";
import { readSharedTicket } from "@/features/photos/tickets";
import { asWritten, empty, failed, foreignRead, nowOf, shared } from "../../../edge";

/**
 * `GET /foto/dati/v/{ticket}/{n}`: piece `n` of a video, joined by the phone. Same rules as `g`: one address for
 * everybody, kept by the shared cache.
 */
export const maxDuration = 60;

/** 0, 1, 2... written one way only. */
const PIECE = /^(0|[1-9]\d{0,2})$/;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ ticket: string; n: string }> },
): Promise<Response> {
  if (foreignRead(request)) return empty(403);
  try {
    const started = Date.now();
    const { ticket: raw, n } = await params;
    if (!PIECE.test(n) || !asWritten(request, `/foto/dati/v/${raw}/${n}`)) return empty(404);
    const now = nowOf(request);
    const ticket = readSharedTicket(raw, ["pv"], now);
    if (!ticket) return empty(404);
    const read = await sharedBytes(ticket.id, "piece", Number(n), now);
    if (!read.ok) return empty(read.status);
    const spent = Math.ceil((Date.now() - started) / 1000);
    // Not the video's type: a piece alone is nothing to open.
    return shared(read.body, "application/octet-stream", ticket.maxAge - spent);
  } catch {
    return failed("v");
  }
}

/** Next would otherwise answer `HEAD` by running `GET`. */
export function HEAD(): Response {
  return empty(404);
}
