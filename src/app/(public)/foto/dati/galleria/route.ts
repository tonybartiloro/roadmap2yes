import { z } from "zod";
import { clientIp } from "@/features/auth/limiter-keys";
import type { GalleriaRequest } from "@/features/photos/contract";
import { deviceCookie, newDevice, readDeviceCookie } from "@/features/photos/device";
import { listGallery, playVideo, reportFile } from "@/features/photos/gallery";
import { isPhotoTokenShape } from "@/features/photos/tokens";
import { failed, json, nowOf, readLimited, refuse, writeOrigin } from "../edge";

/** `POST /foto/dati/galleria`: the list, "Guarda" and "Chiedi di toglierla" (`contract.ts`). Never cached. */
export const maxDuration = 30;

const token = z.string().refine(isPhotoTokenShape);
const id = z.uuid();
const schema: z.ZodType<GalleriaRequest> = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("list"),
    token,
    mine: z.boolean(),
    after: z.object({ at: z.iso.datetime({ offset: true }), id }).optional(),
  }),
  z.object({ op: z.literal("play"), token, id }),
  z.object({ op: z.literal("report"), token, id }),
]);

async function body(request: Request): Promise<GalleriaRequest | null> {
  const raw = await readLimited(request, 1024);
  if (!raw) return null;
  try {
    return schema.parse(JSON.parse(Buffer.from(raw).toString("utf8")));
  } catch {
    return null;
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!writeOrigin(request)) return refuse("bad_request", 403);
  const input = await body(request);
  if (!input) return refuse("bad_request", 400);
  try {
    const known = readDeviceCookie(request.headers.get("cookie"));
    const guest = {
      token: input.token,
      ip: clientIp(request.headers),
      device: known,
      now: nowOf(request),
    };
    if (input.op === "list") {
      const list = await listGallery(guest, input);
      // A phone that only looks has no cookie yet: with one, its numbers and its videos are its own.
      const secure = request.headers.get("origin")!.startsWith("https:");
      return json(
        list,
        200,
        !known && list.ok ? { "Set-Cookie": deviceCookie(newDevice(), secure) } : undefined,
      );
    }
    if (input.op === "play") return json(await playVideo(guest, input.id));
    return json(await reportFile(guest, input.id));
  } catch {
    return failed(`galleria ${input.op}`);
  }
}
