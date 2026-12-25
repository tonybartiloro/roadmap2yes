import { z } from "zod";
import { clientIp } from "@/features/auth/limiter-keys";
import type { CaricoRequest } from "@/features/photos/contract";
import { deviceCookie, deviceHash, newDevice, readDeviceCookie } from "@/features/photos/device";
import { photoGate } from "@/features/photos/public-rpc";
import { isPhotoTokenShape } from "@/features/photos/tokens";
import {
  finishUpload,
  identify,
  nextPlan,
  removeOwn,
  startUpload,
} from "@/features/photos/uploads";
import { resolveNow, TEST_NOW_COOKIE } from "@/lib/clock";
import { failed, json, readLimited, refuse, writeOrigin } from "../edge";

/** `POST /foto/dati/carico`: everything that is not bytes of a file (`contract.ts`). */
export const maxDuration = 60;

const token = z.string().refine(isPhotoTokenShape);
const id = z.uuid();
const schema: z.ZodType<CaricoRequest> = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("identify"),
    token,
    name: z.string().max(200),
    notice: z.boolean(),
  }),
  z.object({
    op: z.literal("start"),
    token,
    file: z.object({
      kind: z.enum(["photo", "video"]),
      mime: z.string().regex(/^(image|video)\/[a-z0-9.+-]{1,60}$/),
      bytes: z.int().positive().max(999_999_999_999),
      fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
    }),
  }),
  z.object({ op: z.literal("next"), token, id, refused: z.boolean().optional() }),
  z.object({ op: z.literal("finish"), token, id }),
  z.object({ op: z.literal("cancel"), token, id }),
  z.object({ op: z.literal("delete"), token, id }),
]);

async function body(request: Request): Promise<CaricoRequest | null> {
  const raw = await readLimited(request, 4096);
  if (!raw) return null;
  try {
    return schema.parse(JSON.parse(Buffer.from(raw).toString("utf8")));
  } catch {
    return null;
  }
}

function cookie(request: Request, name: string): string | undefined {
  return request.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`))?.[1];
}

export async function POST(request: Request): Promise<Response> {
  const origin = writeOrigin(request);
  if (!origin) return refuse("bad_request", 403);
  const input = await body(request);
  if (!input) return refuse("bad_request", 400);
  try {
    const stamp = cookie(request, TEST_NOW_COOKIE);
    const now = resolveNow({ cookieValue: stamp && decodeURIComponent(stamp) });
    const ip = clientIp(request.headers);
    const known = readDeviceCookie(request.headers.get("cookie"));
    const guest = { token: input.token, ip, device: known, now };

    if (input.op === "identify") {
      const device = known ?? newDevice();
      const result = await identify(
        { ...guest, device },
        { name: input.name, notice: input.notice },
      );
      return json(
        result,
        200,
        result.ok ? { "Set-Cookie": deviceCookie(device, origin.startsWith("https:")) } : undefined,
      );
    }
    if (input.op === "start") {
      return json(await startUpload({ ...guest, origin }, input.file));
    }

    // The later steps: the address must still work (BR6, BR19) and the file be of this phone.
    const gate = await photoGate({ token: input.token, ipKey: null, now, timeoutMs: 5000 });
    if (!gate) return json({ ok: false, reason: "retry" });
    if (gate.themeId === null) return json({ ok: false, reason: "link" });
    const device = deviceHash(known);
    // Without the phone's cookie no file is its own.
    if (!device) return json({ ok: false, reason: "gone" });
    const ctx = { id: input.id, device, now, origin };
    if (input.op === "next") return json(await nextPlan(ctx, input.refused));
    if (input.op === "finish") return json(await finishUpload(ctx));
    return json(await removeOwn(ctx));
  } catch {
    return failed(`carico ${input.op}`);
  }
}
