import "server-only";
import { z } from "zod";
import { MAX_EMAIL_BODY_BYTES, type EmailCard, type EmailBlocked } from "./answer";
import { isInviteGif } from "./gif-check";
import { SEEN_SHAPE } from "./seen";

/** Reading a request that may be anything: who it comes from, how long it is, what is in it (FEAT-2026-026, T28). */

/** The page that asks is ours: a form on another site would carry the cookies too. No `Origin`, or `null`, is a no. */
export function isSameOrigin(headers: Headers): boolean {
  const origin = headers.get("origin");
  // the same rule as Next for the server actions; a page cannot set either header
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  if (!origin || !host || !URL.canParse(origin)) return false;
  return new URL(origin).host === host.toLowerCase();
}

/** The body, or null as soon as it is known to be too long: before reading, or at the byte over the limit. */
export async function readLimited(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    body.set(chunk, at);
    at += chunk.byteLength;
  }
  return body;
}

export const cardShape = {
  linkId: z.guid(),
  event: z.enum(["wedding", "party"]),
  guestId: z.guid(),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
};
const fields = z
  .object({
    ...cardShape,
    /** Empty = no email seen. */
    after: z.union([z.literal("").transform(() => null), z.guid()]),
    /** The email the couple agreed to repeat: a bare "yes" is not enough, so no loop can say it by mistake. */
    confirmed: z.guid().optional(),
    /** What was on screen: words and address, as a mark. Always there, so that no way of sending can forget it. */
    seen: z.string().regex(SEEN_SHAPE),
    gif: z.instanceof(File),
  })
  .strict()
  .refine((v) => v.confirmed === undefined || v.confirmed === v.after);

export type EmailRequest = Readonly<{ card: EmailCard; after: string | null; seen: string; confirmed: boolean; gif: Uint8Array }>;

const badRequest: EmailBlocked = { kind: "stop", why: "bad_request" };

export async function readEmailRequest(
  request: Request,
): Promise<{ ok: true; data: EmailRequest } | { ok: false; answer: EmailBlocked }> {
  const type = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;/i.test(type)) return { ok: false, answer: badRequest };
  let form: FormData;
  try {
    const body = await readLimited(request, MAX_EMAIL_BODY_BYTES);
    if (!body) return { ok: false, answer: { kind: "skip", why: "too_big" } };
    form = await new Response(body, { headers: { "content-type": type } }).formData();
  } catch {
    return { ok: false, answer: badRequest }; // cut off, or not a form
  }
  const entries = [...form.entries()];
  const parsed = fields.safeParse(Object.fromEntries(entries));
  // a field given twice is not a field
  if (!parsed.success || new Set(form.keys()).size !== entries.length) return { ok: false, answer: badRequest };
  const { gif: file, after, seen, confirmed, ...card } = parsed.data;
  const gif = new Uint8Array(await file.arrayBuffer());
  if (!isInviteGif(gif)) return { ok: false, answer: { kind: "skip", why: "bad_gif" } };
  return { ok: true, data: { card, after, seen, confirmed: confirmed !== undefined, gif } };
}
