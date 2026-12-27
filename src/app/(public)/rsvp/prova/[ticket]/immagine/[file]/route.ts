import { ticketWedding } from "@/features/invites/test/live";
import { rsvpLoadTestImage } from "@/features/rsvp/public-rpc";
import { getNow } from "@/lib/clock";

/**
 * A photo of the wedding page for a test (FEAT-2026-039), with the address and the headers of the real one. The
 * ticket is checked again here: it is the only way in. Every other case is an empty 404.
 */
const FILE = /^(cover|story)-(large|small)-([0-9a-f]{8})\.jpg$/;

const missing = () =>
  new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ ticket: string; file: string }> },
): Promise<Response> {
  const { ticket, file } = await params;
  const match = FILE.exec(file);
  const data = match ? ticketWedding(ticket, await getNow()) : null;
  if (!match || !data) return missing();
  const bytes = await rsvpLoadTestImage({
    weddingId: data.weddingId,
    slot: match[1] as "cover" | "story",
    size: match[2] as "large" | "small",
    stamp: match[3]!,
  });
  if (!bytes) return missing();
  return new Response(bytes, {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
