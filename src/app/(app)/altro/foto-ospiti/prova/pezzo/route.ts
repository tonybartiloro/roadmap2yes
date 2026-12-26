import { PIECE_MAX_BYTES } from "@/features/photos/contract";
import { checkPiece } from "@/features/photos/settings/check";
import { getWriter } from "@/features/photos/settings/session";
import { readSiteUrl } from "@/lib/app-config";
import { getNow } from "@/lib/clock";

export const maxDuration = 60;

const no = (status: number) => new Response(null, { status });

/** One piece of the check's file when Google Drive is fed through our server. Partner with write only. */
export async function PUT(request: Request) {
  const site = new URL(readSiteUrl()).origin;
  if (request.headers.get("origin") !== site) return no(403);
  const writer = await getWriter();
  if (!writer) return no(403);
  const data = new Uint8Array(await request.arrayBuffer());
  if (data.length > PIECE_MAX_BYTES) return no(413);
  const result = await checkPiece(
    { userId: writer.userId, weddingId: writer.weddingId, origin: site, now: await getNow() },
    "drive",
    request.headers.get("x-r2y-ticket") ?? "",
    Number(new URL(request.url).searchParams.get("da")),
    data,
  );
  return result.ok
    ? Response.json(result, { headers: { "cache-control": "no-store" } })
    : Response.json(result, { status: 502, headers: { "cache-control": "no-store" } });
}
