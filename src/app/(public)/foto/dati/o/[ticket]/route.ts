import { fileName } from "@/domain/photos";
import { photoFileRead } from "@/features/photos/public-rpc";
import { noteStorageFailure, openPhotoStorage } from "@/features/photos/service-store";
import { readTicket } from "@/features/photos/tickets";
import { takeTraffic } from "@/features/photos/traffic";
import { getNow } from "@/lib/clock";
import { BASE_HEADERS, empty, failed, foreignRead } from "../../edge";

/**
 * `GET /foto/dati/o/{ticket}[?scarica=1]`: an original, for the couple (the ticket is only ever made for them).
 * Backblaze sends it itself through a signed address of one hour; Google Drive has none, so it passes through
 * here, with `Range`, within the month's budget. It opens in its own tab, never inside our pages.
 */
export const maxDuration = 300;

/** One range, inside the file; anything else is ignored and the whole file is sent. */
function oneRange(header: string | null, bytes: number): { from: number; to: number } | null {
  const match = header?.match(/^bytes=(\d{0,12})-(\d{0,12})$/);
  if (!match || (!match[1] && !match[2])) return null;
  const from = match[1] ? Number(match[1]) : Math.max(0, bytes - Number(match[2]));
  const to = match[1] && match[2] ? Math.min(Number(match[2]), bytes - 1) : bytes - 1;
  return from <= to && from < bytes ? { from, to } : null;
}

/** Over the budget: the file is still the couple's, on their own Drive. */
function overBudget(ref: string): Response {
  const href = `https://drive.google.com/file/d/${encodeURIComponent(ref)}/view`;
  return new Response(
    `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>Traffico del mese finito</title></head><body style="font:18px/1.5 system-ui,sans-serif;padding:24px"><h1>Traffico gratuito del mese finito</h1><p>Questo file per ora non passa dall'app.</p><p><a href="${href}" rel="noopener noreferrer">Apri in Google Drive</a></p></body></html>`,
    { status: 429, headers: { ...BASE_HEADERS, "Content-Type": "text/html; charset=utf-8" } },
  );
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ ticket: string }> },
): Promise<Response> {
  if (foreignRead(request)) return empty(403);
  try {
    const now = await getNow();
    const ticket = readTicket((await params).ticket, ["o"], now);
    if (!ticket) return empty(404);
    const stored = await photoFileRead(ticket.id);
    if (stored === null) return empty(503);
    if (!stored || stored.state === "deleting" || stored.state === "uploading" || !stored.ref) {
      return empty(404);
    }
    const opened = await openPhotoStorage(stored.service.id);
    if (!opened) return empty(404);
    const download = new URL(request.url).searchParams.get("scarica") === "1";
    const name = fileName({
      at: new Date(stored.createdAt),
      name: stored.name,
      n: stored.seq,
      mime: stored.mime,
    });
    const signed = await opened.storage.viewUrl(stored.ref, {
      expiresSeconds: 3600,
      mime: stored.mime,
      ...(download ? { downloadName: name } : {}),
    });
    if (signed) return empty(302, { Location: signed });

    const range = oneRange(request.headers.get("range"), stored.bytes);
    const length = range ? range.to - range.from + 1 : stored.bytes;
    if (!(await takeTraffic("original", length, now))) return overBudget(stored.ref);
    let source: Response;
    try {
      source = await opened.storage.read(
        stored.ref,
        range ? `bytes=${range.from}-${range.to}` : undefined,
      );
    } catch (error) {
      await noteStorageFailure(opened.service, 6, error);
      return empty(502);
    }
    const partial = range !== null && source.status === 206;
    return new Response(source.body, {
      status: partial ? 206 : 200,
      headers: {
        ...BASE_HEADERS,
        // The type is the one read from the content when the file arrived: a photo or a video, never a page.
        "Content-Type": stored.mime,
        "Content-Length": String(partial ? length : stored.bytes),
        "Accept-Ranges": "bytes",
        ...(partial ? { "Content-Range": `bytes ${range.from}-${range.to}/${stored.bytes}` } : {}),
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(name)}`,
      },
    });
  } catch {
    return failed("o");
  }
}
