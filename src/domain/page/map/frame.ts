/**
 * Web Mercator, from the world to the frame of a drawing: 720 x 441 units, 1600 metres wide around
 * the centre it was drawn for.
 */
import { MAP_FRAME } from "../contract";

export type MapPoint = { lat: number; lon: number };

export const TILE_ZOOM = 14;
const TILES = 2 ** TILE_ZOOM;
const EQUATOR_METRES = 40_075_016.686;
/** Beyond this Mercator has no tiles. */
export const MAX_LATITUDE = 85;

export function isMapPoint({ lat, lon }: MapPoint): boolean {
  return Math.abs(lat) <= MAX_LATITUDE && Math.abs(lon) <= 180;
}

/** 0..1 from the west and from the north. */
function world({ lat, lon }: MapPoint): { x: number; y: number } {
  const sin = Math.sin((lat * Math.PI) / 180);
  return { x: (lon + 180) / 360, y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI) };
}

/** Frame units for one whole world, at the latitude of the centre. */
const unitsPerWorld = (center: MapPoint) =>
  (MAP_FRAME.w * EQUATOR_METRES * Math.cos((center.lat * Math.PI) / 180)) / MAP_FRAME.metres;

export function toFrame(center: MapPoint, point: MapPoint): { x: number; y: number } {
  const k = unitsPerWorld(center);
  const from = world(center);
  const to = world(point);
  return { x: (to.x - from.x) * k + MAP_FRAME.w / 2, y: (to.y - from.y) * k + MAP_FRAME.h / 2 };
}

/** The other way, for a point in percent of the frame (dragging or moving the pin). */
export function fromFrame(center: MapPoint, xPercent: number, yPercent: number): MapPoint {
  const k = unitsPerWorld(center);
  const from = world(center);
  const x = from.x + ((xPercent / 100 - 0.5) * MAP_FRAME.w) / k;
  const y = from.y + ((yPercent / 100 - 0.5) * MAP_FRAME.h) / k;
  return {
    lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
    lon: x * 360 - 180,
  };
}

export type TileAddress = { z: number; x: number; y: number };

/** The tiles under the frame: at most four (a tile is wider than the frame up to 45 degrees north). */
export function tilesFor(center: MapPoint): TileAddress[] {
  if (!isMapPoint(center)) return [];
  const k = unitsPerWorld(center);
  const at = world(center);
  const span = (middle: number, half: number) => {
    const first = Math.max(0, Math.floor((middle - half) * TILES));
    const last = Math.min(TILES - 1, Math.floor((middle + half) * TILES));
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
  };
  const xs = span(at.x, MAP_FRAME.w / 2 / k);
  const ys = span(at.y, MAP_FRAME.h / 2 / k);
  return xs.flatMap((x) => ys.map((y) => ({ z: TILE_ZOOM, x, y })));
}

/** How a point of a tile (in its own units) lands in the frame, and where the tile itself is. */
export function tilePlacement(center: MapPoint, tile: TileAddress, extent: number) {
  const k = unitsPerWorld(center);
  const at = world(center);
  const size = k / 2 ** tile.z;
  const left = tile.x * size - at.x * k + MAP_FRAME.w / 2;
  const top = tile.y * size - at.y * k + MAP_FRAME.h / 2;
  const scale = size / extent;
  return {
    rect: { left, top, right: left + size, bottom: top + size },
    project(points: number[]): number[] {
      return points.map((value, i) => (i % 2 === 0 ? left : top) + value * scale);
    },
  };
}
