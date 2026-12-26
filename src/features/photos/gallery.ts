import "server-only";
// By the full path: a source test reads "./service-store" as the email one.
import { noteStorageFailure, openPhotoStorage } from "@/features/photos/service-store";
import {
  GALLERY_PAGE,
  type GalleryCursor,
  type GalleryFile,
  type ListResponse,
  type PlayResponse,
  type PreviewSize,
  type ReportResponse,
} from "./contract";
import { deviceHash, photoIpKey } from "./device";
import {
  photoGallery,
  photoGalleryGiveBack,
  photoGalleryTake,
  photoPlay,
  photoReport,
  type RawGalleryFile,
} from "./public-rpc";
import { guestPreviewUrl, sharedPreviewUrl, videoPieceUrls } from "./tickets";

/**
 * The gallery of the guests (AC10, AC11, BR16): the database decides who sees what and counts the bytes; here
 * only the addresses are written and the bytes fetched. No answer ever names a service. `ip` and `device` are
 * the values of the request, as in `uploads.ts`.
 */
type Looker = { token: string; ip: string | null; device: string | null; now: Date };

const RETRY = { ok: false, reason: "retry" } as const;

/** What everybody sees has the address of everybody; one's own hidden or waiting file a private one. */
function galleryFile(raw: RawGalleryFile, now: Date): GalleryFile {
  const { preview, large, name, ...file } = raw;
  const url = file.seen === "all" ? sharedPreviewUrl : guestPreviewUrl;
  const address = (stored: boolean, size: PreviewSize) => (stored ? url(file.id, size, now) : null);
  const video = file.kind === "video";
  return {
    ...file,
    name: name ?? "Un ospite",
    preview: address(preview, "s"),
    large: address(large, "m"),
    durationMs: video ? file.durationMs : null,
    play: video && file.play,
  };
}

export async function listGallery(
  guest: Looker,
  input: { mine: boolean; after?: GalleryCursor },
): Promise<ListResponse> {
  const read = await photoGallery({
    token: guest.token,
    ipKey: photoIpKey(guest.ip),
    device: deviceHash(guest.device),
    mine: input.mine,
    after: input.after ?? null,
    limit: GALLERY_PAGE,
    now: guest.now,
  });
  if (!read) return RETRY;
  if (!read.ok) return read;
  const last = read.files.at(-1);
  return {
    ok: true,
    files: read.files.map((file) => galleryFile(file, guest.now)),
    // `at` goes back to the database as it came: its microseconds are part of the place.
    next: read.more && last ? { at: last.at, id: last.id } : null,
    photos: read.photos,
    videos: read.videos,
    lastDay: read.lastDay,
  };
}

export async function playVideo(guest: Looker, id: string): Promise<PlayResponse> {
  const play = await photoPlay({
    token: guest.token,
    ipKey: photoIpKey(guest.ip),
    device: deviceHash(guest.device),
    id,
    now: guest.now,
  });
  if (!play) return RETRY;
  if (!play.ok) return play;
  if (play.how === "none") return { ok: true, how: "none" };
  if (play.how === "pieces") {
    const pieces = videoPieceUrls(id, play.bytes, guest.now);
    return { ok: true, how: "pieces", pieces, bytes: play.bytes, mime: play.mime };
  }
  const opened = await openPhotoStorage(play.serviceId).catch(() => null);
  const url = await opened?.storage.viewUrl(play.ref, { expiresSeconds: 3600, mime: play.mime });
  return url ? { ok: true, how: "far", url } : { ok: true, how: "none" };
}

export async function reportFile(guest: Looker, id: string): Promise<ReportResponse> {
  const report = await photoReport({
    token: guest.token,
    ipKey: photoIpKey(guest.ip),
    device: deviceHash(guest.device),
    id,
    now: guest.now,
  });
  if (!report) return RETRY;
  if (report.ok) return report;
  // The page never offers it for one's own file.
  return { ok: false, reason: report.reason === "own" ? "bad_request" : report.reason };
}

/** The body if it is exactly `bytes` long; a service that sends more is cut there. */
async function exactly(response: Response, bytes: number): Promise<Uint8Array | null> {
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    length += value.length;
    if (length > bytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
  }
  return length === bytes ? Buffer.concat(chunks) : null;
}

export type SharedRead =
  { ok: true; body: Uint8Array; mime: string } | { ok: false; status: 404 | 429 | 502 | 503 };

/**
 * A preview or a piece of video behind a shared address. The database has counted it before a byte is asked;
 * only the whole of it is given back, because what leaves here stays in a cache for a day.
 */
export async function sharedBytes(
  id: string,
  what: PreviewSize | "piece",
  n: number,
  now: Date,
): Promise<SharedRead> {
  const take = await photoGalleryTake(id, what, n, now);
  if (!take) return { ok: false, status: 503 };
  if (!take.ok) return { ok: false, status: take.reason === "gone" ? 404 : 429 };
  const failed = async (status: 404 | 502): Promise<SharedRead> => {
    await photoGalleryGiveBack(id, what, n, now);
    return { ok: false, status };
  };
  const opened = await openPhotoStorage(take.serviceId).catch(() => null);
  if (!opened) return failed(404);
  const range =
    take.bytes < take.total ? `bytes=${take.start}-${take.start + take.bytes - 1}` : undefined;
  try {
    const body = await exactly(await opened.storage.read(take.ref, range), take.bytes);
    return body ? { ok: true, body, mime: take.mime } : failed(502);
  } catch (error) {
    await noteStorageFailure(opened.service, 6, error);
    return failed(502);
  }
}
