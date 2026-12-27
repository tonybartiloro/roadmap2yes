/**
 * The only two calls to the outside, from our server, to the addresses in the configuration: the
 * address search and the map tiles. Only the text searched and the tile numbers leave the app. The
 * answers are kept in Next's data cache and nothing is retried by itself.
 */
import "server-only";
import { z } from "zod";
import { PAGE_LIMITS, type MapDrawing, type MapMetres } from "@/domain/page/contract";
import { drawFromTiles } from "@/domain/page/map/draw";
import { isMapPoint, tilesFor, type MapPoint } from "@/domain/page/map/frame";
import { readMapConfig, type Env } from "@/lib/app-config";

/** The answer of `map_take`: may this call go out, and after how long. */
export type MapTake = () => Promise<{ ok: true; wait_ms: number } | { ok: false }>;

export type MapServiceOptions = {
  take: MapTake;
  env?: Env;
  /** Tests only. */
  requestMs?: number;
  totalMs?: number;
};

export type FoundPlace = { label: string; lat: number; lon: number };
export type PlaceSearch =
  { status: "ok"; places: FoundPlace[] } | { status: "limit" | "off" | "down" };

const REQUEST_MS = 5_000;
const TOTAL_MS = 8_000;
const MAX_RESPONSE_BYTES = 1_048_576;
const MAX_WAIT_MS = 5_000;
const DAY = 86_400;
const MAX_PLACES = 5;

class ServiceError extends Error {
  constructor(readonly status?: number) {
    super("map service");
  }
}

/** The whole body, unless it is bigger than we accept. */
async function readCapped(response: Response): Promise<Uint8Array> {
  if (Number(response.headers.get("content-length")) > MAX_RESPONSE_BYTES) {
    await response.body?.cancel();
    throw new ServiceError();
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (response.body) {
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      // leaving the loop cancels the download
      if (size > MAX_RESPONSE_BYTES) throw new ServiceError();
      chunks.push(chunk);
    }
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

async function get(
  url: string,
  userAgent: string,
  days: number,
  total: AbortSignal,
  requestMs: number,
): Promise<Uint8Array> {
  const response = await fetch(url, {
    headers: { "User-Agent": userAgent },
    redirect: "error",
    signal: AbortSignal.any([total, AbortSignal.timeout(requestMs)]),
    // Next reads a whole 200 body into its cache before `readCapped` sees it: for that copy the only
    // bound is the time limit. Accepted: the two hosts are ours to choose, and the rules ask to cache.
    cache: "force-cache",
    next: { revalidate: days * DAY },
  });
  if (response.status === 204) return new Uint8Array();
  if (response.status !== 200) {
    await response.body?.cancel();
    throw new ServiceError(response.status);
  }
  return readCapped(response);
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** false = over the limit. */
async function allowed(take: MapTake): Promise<boolean> {
  const answer = await take();
  if (!answer.ok) return false;
  if (answer.wait_ms > 0) await pause(Math.min(answer.wait_ms, MAX_WAIT_MS));
  return true;
}

const geocoderAnswer = z.array(z.unknown()).max(100);
const geocoderPlace = z.object({
  display_name: z.string(),
  lat: z.coerce.number(),
  lon: z.coerce.number(),
});

function pickPlaces(bytes: Uint8Array): FoundPlace[] {
  const list = geocoderAnswer.parse(JSON.parse(new TextDecoder().decode(bytes)));
  return list
    .flatMap((raw) => {
      const item = geocoderPlace.safeParse(raw);
      if (!item.success) return [];
      const { lat, lon, display_name } = item.data;
      const label = display_name
        .replace(/[\p{Cc}\p{Cf}]/gu, " ")
        .trim()
        .slice(0, PAGE_LIMITS.address);
      return label && isMapPoint({ lat, lon }) ? [{ label, lat, lon }] : [];
    })
    .slice(0, MAX_PLACES);
}

/** At most five places for what the couple typed, only when they press "Cerca". */
export async function searchPlace(text: string, options: MapServiceOptions): Promise<PlaceSearch> {
  const { geocoderUrl, userAgent } = readMapConfig(options.env);
  if (!geocoderUrl) return { status: "off" };
  const query = text.replace(/\s+/g, " ").trim().slice(0, PAGE_LIMITS.address);
  if (!query) return { status: "ok", places: [] };
  try {
    const url = new URL(geocoderUrl);
    url.search = new URLSearchParams({
      q: query,
      format: "jsonv2",
      limit: String(MAX_PLACES),
      "accept-language": "it",
    }).toString();
    if (!(await allowed(options.take))) return { status: "limit" };
    const total = AbortSignal.timeout(options.totalMs ?? TOTAL_MS);
    const body = await get(url.href, userAgent, 30, total, options.requestMs ?? REQUEST_MS);
    return { status: "ok", places: pickPlaces(body) };
  } catch (error) {
    // the service asks us to slow down
    const busy = error instanceof ServiceError && error.status === 429;
    return { status: busy ? "limit" : "down" };
  }
}

/**
 * The drawing around a point, or null: off, over the limit, or no usable answer. 1600 metres wide,
 * 3200 where that would not say where the place is (one `take` for both).
 */
export async function drawMap(
  point: MapPoint,
  options: MapServiceOptions,
): Promise<MapDrawing | null> {
  const { tilesUrl, userAgent } = readMapConfig(options.env);
  if (!tilesUrl || !isMapPoint(point)) return null;
  const draw = async (metres: MapMetres, total: AbortSignal) => {
    const tiles = tilesFor(point, metres);
    if (tiles.length > 4) return null;
    const loaded = await Promise.all(
      tiles.map(async (tile) => {
        const url = tilesUrl
          .replace("{z}", String(tile.z))
          .replace("{x}", String(tile.x))
          .replace("{y}", String(tile.y));
        const bytes = await get(url, userAgent, 7, total, options.requestMs ?? REQUEST_MS);
        return { ...tile, bytes };
      }),
    );
    return drawFromTiles(point, loaded, metres);
  };
  try {
    if (!(await allowed(options.take))) return null;
    const total = AbortSignal.timeout(options.totalMs ?? TOTAL_MS);
    const near = await draw(1600, total);
    if (near && !near.lost) return near.drawing;
    // one look wider; if that fails, what we have is still a map
    const far = await draw(3200, total).catch(() => null);
    return (far ?? near)?.drawing ?? null;
  } catch {
    return null;
  }
}
