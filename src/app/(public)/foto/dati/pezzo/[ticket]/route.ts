import { PIECE_MAX_BYTES } from "@/features/photos/contract";
import { readTicket } from "@/features/photos/tickets";
import { relayPiece } from "@/features/photos/uploads";
import { getNow } from "@/lib/clock";
import { failed, json, phoneOf, readLimited, refuse, writeOrigin } from "../../edge";

/** `PUT /foto/dati/pezzo/{ticket}?da={offset}`: one piece of the relay way, passed on to the service. */
export const maxDuration = 120;

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ ticket: string }> },
): Promise<Response> {
  const origin = writeOrigin(request);
  if (!origin) return refuse("bad_request", 403);
  try {
    const now = await getNow();
    const ticket = readTicket((await params).ticket, ["u"], now);
    const device = phoneOf(request);
    if (!ticket || !device) return refuse("gone", 403);
    const offset = new URL(request.url).searchParams.get("da") ?? "";
    if (!/^\d{1,12}$/.test(offset)) return refuse("bad_request", 400);
    const data = await readLimited(request, PIECE_MAX_BYTES);
    if (!data) return refuse("bad_request", 413);
    return json(await relayPiece({ id: ticket.id, device, now, origin }, Number(offset), data));
  } catch {
    return failed("pezzo");
  }
}
