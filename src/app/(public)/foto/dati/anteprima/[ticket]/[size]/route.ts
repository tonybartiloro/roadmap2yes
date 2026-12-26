import { PREVIEW_MAX_BYTES } from "@/features/photos/contract";
import { readTicket } from "@/features/photos/tickets";
import { storePreview } from "@/features/photos/uploads";
import { getNow } from "@/lib/clock";
import { failed, json, phoneOf, readLimited, refuse, writeOrigin } from "../../../edge";

/** `PUT /foto/dati/anteprima/{ticket}/{s|m}`: one preview made by the phone. */
export const maxDuration = 60;

function whole(value: string | null, max: number): number | null {
  if (value === null || !/^\d{1,9}$/.test(value)) return null;
  const n = Number(value);
  return n >= 1 && n <= max ? n : null;
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ ticket: string; size: string }> },
): Promise<Response> {
  if (!writeOrigin(request)) return refuse("bad_request", 403);
  try {
    const now = await getNow();
    const { ticket: raw, size } = await params;
    const ticket = readTicket(raw, ["u"], now);
    const device = phoneOf(request);
    if (!ticket || !device) return refuse("gone", 403);
    if (size !== "s" && size !== "m") return refuse("bad_request", 400);
    const data = await readLimited(request, PREVIEW_MAX_BYTES);
    if (!data) return refuse("bad_request", 413);
    const query = new URL(request.url).searchParams;
    const codec = query.get("c");
    const measures = {
      width: whole(query.get("w"), 100_000),
      height: whole(query.get("h"), 100_000),
      durationMs: whole(query.get("d"), 86_400_000),
      codec: codec && /^[A-Za-z0-9 .,_-]{1,80}$/.test(codec) ? codec : null,
    };
    return json(await storePreview({ id: ticket.id, device, now }, size, data, measures));
  } catch {
    return failed("anteprima");
  }
}
