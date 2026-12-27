import { clientIp } from "@/features/auth/limiter-keys";
import { rsvpLoadImage } from "@/features/rsvp/public-rpc";
import { isRsvpTokenShape } from "@/features/rsvp/token";
import { getNow } from "@/lib/clock";

/**
 * A photo of the wedding page (FEAT-2026-039): `{slot}-{size}-{stamp}.jpg`. Ending in `.jpg` it is outside the
 * proxy, and the stamp changes at every save, so the browser may keep it for ever. Every other case is an
 * empty 404.
 */
const FILE = /^(cover|story)-(large|small)-([0-9a-f]{8})\.jpg$/;

const missing = () =>
  new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });

export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string; file: string }> },
): Promise<Response> {
  const { token, file } = await params;
  const match = FILE.exec(file);
  if (!match || !isRsvpTokenShape(token)) return missing();
  const bytes = await rsvpLoadImage({
    token,
    ip: clientIp(request.headers),
    slot: match[1] as "cover" | "story",
    size: match[2] as "large" | "small",
    stamp: match[3]!,
    now: await getNow(),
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
