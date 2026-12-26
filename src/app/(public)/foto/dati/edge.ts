import "server-only";
import type { Reason } from "@/features/photos/contract";
import { deviceHash, readDeviceCookie } from "@/features/photos/device";

/**
 * What every `/foto/dati/*` route does for itself, since the proxy does not see them (ADR-0017): where the
 * request comes from, how much of its body is read, and the headers of the answer.
 */
export const BASE_HEADERS = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

/** The host the browser asked for. A page of another site cannot forge `Origin`, `Host` or their forwards. */
function ownHost(request: Request): string {
  return (
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    new URL(request.url).host
  );
}

/** The `Origin` of a write from our own pages; null = missing or another site. */
export function writeOrigin(request: Request): string | null {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  try {
    return new URL(origin).host === ownHost(request) ? origin : null;
  } catch {
    return null;
  }
}

/** For reads: an image or a link sends no `Origin`; what it sends must still not be of another site. */
export function foreignRead(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return true;
  return request.headers.get("origin") !== null && writeOrigin(request) === null;
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...BASE_HEADERS, ...headers } });
}

export const refuse = (reason: Reason, status: number) => json({ ok: false, reason }, status);

export function empty(status: number, headers: Record<string, string> = {}): Response {
  return new Response(null, { status, headers: { ...BASE_HEADERS, ...headers } });
}

/** The body, at most `max` bytes: the limit holds while reading, whatever the request declares. */
export async function readLimited(request: Request, max: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get("content-length") ?? 0) > max) return null;
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    length += value.length;
    if (length > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
}

/** The hash of the phone's cookie, or null. */
export const phoneOf = (request: Request) =>
  deviceHash(readDeviceCookie(request.headers.get("cookie")));

/** Only a code, never an address, a name or a message. */
export function failed(where: string): Response {
  console.error(`foto: ${where} failed`);
  return json({ ok: false, reason: "retry" }, 503);
}
