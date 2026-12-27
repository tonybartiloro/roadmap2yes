/**
 * From vector tiles of OpenStreetMap ("shortbread" layers) to the compact drawing that is saved
 * once. Pure; the tiles are untrusted, so anything odd ends in `null`.
 */
import { MAP_FRAME, MAP_LAYERS, type MapDrawing, type MapLayer, type MapMetres } from "../contract";
import { isMapPoint, tilePlacement, type MapCover, type MapPoint, type TileAddress } from "./frame";
import {
  clipLine,
  clipRing,
  doubleArea,
  grow,
  intersect,
  joinLines,
  lineLength,
  pathData,
  simplify,
  type Rect,
} from "./geometry";
import { placeLabels, type LabelCandidate } from "./labels";
import { readTile, type TileFeature, type TileValue } from "./tile";

/** The drawing as JSON never weighs more (the database takes up to 60,000). */
export const MAP_MAX_BYTES = 32 * 1024;

/** Lines go a little past the edge, so that their round ends are out of sight. */
const FRAME_RECT: Rect = { left: -8, top: -8, right: MAP_FRAME.w + 8, bottom: MAP_FRAME.h + 8 };
const VISIBLE: Rect = { left: 0, top: 0, right: MAP_FRAME.w, bottom: MAP_FRAME.h };

const LAYERS = new Set([
  "land",
  "ocean",
  "water_polygons",
  "water_lines",
  "water_polygons_labels",
  "water_lines_labels",
  "buildings",
  "streets",
  "street_labels",
  "place_labels",
]);

const GREEN = new Set(
  (
    "allotments cemetery forest garden golf_course grass grassland grave_yard heath meadow orchard " +
    "park playground recreation_ground scrub village_green vineyard wood"
  ).split(" "),
);
const MAIN = new Set("motorway trunk primary secondary tertiary".split(" "));
const STREETS = new Set("unclassified residential living_street pedestrian busway road".split(" "));
/** Smaller ways, drawn only where there is little else: each with the road length that stops them. */
const EXTRA: [string[], number][] = [
  [["service"], 4500],
  [["track"], 3000],
  [["path", "footway", "steps", "cycleway"], 2000],
];

const PLACE_RANK: Record<string, number> = {
  state_capital: 0,
  city: 0,
  town: 1,
  village: 2,
  suburb: 6,
  quarter: 6,
  neighbourhood: 7,
  hamlet: 8,
  locality: 14,
  isolated_dwelling: 15,
};
const STREET_RANK: Record<string, number> = {
  motorway: 3,
  trunk: 3,
  primary: 3,
  secondary: 4,
  tertiary: 5,
  pedestrian: 9,
  unclassified: 10,
  residential: 10,
  living_street: 10,
  track: 16,
};

/** One path piece and how much it matters when the drawing is too heavy. */
type Piece = { d: string; weight: number };

type Gathered = {
  lines: Record<string, number[][]>;
  areas: Record<"green" | "water" | "buildings", Piece[]>;
  named: Map<string, { kind: "street" | "green"; rank: number; lines: number[][] }>;
  points: LabelCandidate[];
};

const word = (value: TileValue | undefined) => (typeof value === "string" ? value : "");

/** Names are untrusted: no control or direction characters, and short enough to be read. */
function cleanName(value: TileValue | undefined): string {
  const text = word(value)
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length <= 32 ? text : "";
}

/** Outer rings with their holes, as one piece of path each. */
function polygons(feature: TileFeature, project: (p: number[]) => number[], rect: Rect): Piece[] {
  const pieces: Piece[] = [];
  let open: Piece | null = null;
  for (const raw of feature.parts) {
    const ring = project(raw);
    const hole = doubleArea(ring) < 0;
    const clipped = clipRing(ring, rect);
    const area = Math.abs(doubleArea(clipped)) / 2;
    // simplify as a closed line, then drop the repeated first point
    const closed = clipped.length ? [...clipped, clipped[0]!, clipped[1]!] : [];
    const d = area > 4 ? pathData(simplify(closed, 1).slice(0, -2), true) : "";
    if (hole) {
      if (open && d) open.d += d;
      continue;
    }
    open = d ? { d, weight: area } : null;
    if (open) pieces.push(open);
  }
  return pieces;
}

function gather(view: MapCover, tiles: (TileAddress & { bytes: Uint8Array })[]): Gathered | null {
  const out: Gathered = {
    lines: {},
    areas: { green: [], water: [], buildings: [] },
    named: new Map(),
    points: [],
  };
  const addName = (
    kind: "street" | "green",
    name: string,
    rank: number,
    lines: number[][],
  ): void => {
    if (!name || lines.length === 0) return;
    const key = `${kind}:${name}`;
    const known = out.named.get(key);
    if (!known) out.named.set(key, { kind, rank, lines });
    else {
      known.rank = Math.min(known.rank, rank);
      for (const line of lines) known.lines.push(line);
    }
  };

  for (const tile of tiles) {
    const layers = readTile(tile.bytes, LAYERS);
    if (!layers) return null;
    for (const layer of layers) {
      const { rect, project } = tilePlacement(view, tile, layer.extent);
      // polygons overlap by a hair, so no seam shows between two tiles
      const areaRect = intersect(grow(rect, 0.8), FRAME_RECT);
      const lineRect = intersect(rect, FRAME_RECT);
      const nameRect = intersect(rect, VISIBLE);
      const lines = (feature: TileFeature, within: Rect) =>
        feature.parts.flatMap((part) => clipLine(project(part), within));
      for (const feature of layer.features) {
        const kind = word(feature.tags["kind"]);
        const name = cleanName(feature.tags["name"]);
        if (layer.name === "buildings" && feature.type === 3) {
          for (const piece of polygons(feature, project, areaRect)) out.areas.buildings.push(piece);
        } else if (layer.name === "land" && feature.type === 3 && GREEN.has(kind)) {
          for (const piece of polygons(feature, project, areaRect)) out.areas.green.push(piece);
        } else if (
          (layer.name === "ocean" || layer.name === "water_polygons") &&
          feature.type === 3
        ) {
          for (const piece of polygons(feature, project, areaRect)) out.areas.water.push(piece);
        } else if (layer.name === "water_lines" && feature.type === 2) {
          if (feature.tags["tunnel"] === true || !/^(river|canal|stream)$/.test(kind)) continue;
          for (const line of lines(feature, lineRect)) (out.lines["river"] ??= []).push(line);
        } else if (layer.name === "streets" && feature.type === 2) {
          if (feature.tags["tunnel"] === true) continue;
          for (const line of lines(feature, lineRect)) (out.lines[kind] ??= []).push(line);
        } else if (layer.name === "street_labels" && feature.type === 2) {
          const rank = STREET_RANK[kind];
          if (rank !== undefined) addName("street", name, rank, lines(feature, nameRect));
        } else if (layer.name === "water_lines_labels" && feature.type === 2) {
          if (kind === "river" || kind === "canal")
            addName("green", name, 4, lines(feature, nameRect));
          else if (kind === "stream") addName("green", name, 12, lines(feature, nameRect));
        } else if (feature.type === 1 && name) {
          const [x, y] = project(feature.parts[0] ?? []) as [number, number];
          if (!(x >= 0 && x <= MAP_FRAME.w && y >= 0 && y <= MAP_FRAME.h)) continue;
          if (layer.name === "place_labels") {
            const rank = PLACE_RANK[kind];
            if (rank !== undefined)
              out.points.push({ text: name, kind: "place", rank, at: { x, y } });
          } else if (layer.name === "water_polygons_labels") {
            out.points.push({ text: name, kind: "green", rank: 11, at: { x, y } });
          }
        }
      }
    }
  }
  return out;
}

/** Main roads, and as many of the smaller ways as the area needs not to look empty. */
function roads(lines: Gathered["lines"]) {
  const of = (kinds: Iterable<string>) => [...kinds].flatMap((kind) => lines[kind] ?? []);
  const length = (list: number[][]) => list.reduce((sum, line) => sum + lineLength(line), 0);
  const main = of(MAIN);
  const minor = of(STREETS);
  let total = length(main) + length(minor);
  for (const [kinds, enough] of EXTRA) {
    if (total >= enough) break;
    const more = of(kinds);
    for (const line of more) minor.push(line);
    total += length(more);
  }
  return { main, minor };
}

function linePieces(lines: number[][], tolerance: number): Piece[] {
  return joinLines(lines).flatMap((line) => {
    const d = pathData(simplify(line, tolerance), false);
    // a stub of a few metres is only a dot
    const weight = lineLength(line);
    return d && weight >= 6 ? [{ d, weight }] : [];
  });
}

const bytesOf = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

/** Which pieces go in: by layer in order of importance, the biggest first, until the weight is full. */
function fit(pieces: Record<MapLayer, Piece[]>, room: number): Record<MapLayer, string> {
  const order: MapLayer[] = ["main", "water", "river", "minor", "green", "buildings"];
  const paths = Object.fromEntries(MAP_LAYERS.map((layer) => [layer, ""])) as Record<
    MapLayer,
    string
  >;
  for (const layer of order) {
    const chosen: string[] = [];
    for (const piece of [...pieces[layer]].sort((a, b) => b.weight - a.weight)) {
      if (piece.d.length > room) continue;
      room -= piece.d.length;
      chosen.push(piece.d);
    }
    paths[layer] = chosen.join("");
  }
  return paths;
}

/** The settlements a guest may know by name; a lone farm or a locality says nothing. */
const KNOWN = 8;

/**
 * A drawing that does not say where the place is: no main road, and no name of a town, village or
 * hamlet that shows on a phone. Then a wider frame is worth drawing.
 */
export function isLost({ paths, labels }: MapDrawing, known: ReadonlySet<string>): boolean {
  return paths.main === "" && !labels.some((label) => label.phone && known.has(label.text));
}

export function drawFromTiles(
  center: MapPoint,
  tiles: (TileAddress & { bytes: Uint8Array })[],
  metres: MapMetres = 1600,
): { drawing: MapDrawing; lost: boolean } | null {
  if (!isMapPoint(center)) return null;
  const found = gather({ center, metres }, tiles);
  if (!found) return null;

  const { main, minor } = roads(found.lines);
  const candidates: LabelCandidate[] = [...found.points];
  for (const [key, { kind, rank, lines }] of found.named) {
    const longest = joinLines(lines).sort((a, b) => lineLength(b) - lineLength(a))[0];
    if (longest) {
      const text = key.slice(key.indexOf(":") + 1);
      // of two roads of the same class, the longer one first
      const order = rank + 0.5 / (1 + lineLength(longest) / 100);
      candidates.push({ text, kind, rank: order, line: longest });
    }
  }
  const drawing: MapDrawing = {
    v: 1,
    ...MAP_FRAME,
    metres,
    center: { lat: center.lat, lon: center.lon },
    paths: { green: "", water: "", river: "", buildings: "", minor: "", main: "" },
    labels: placeLabels(candidates),
  };
  drawing.paths = fit(
    {
      main: linePieces(main, 1),
      minor: linePieces(minor, 1),
      river: linePieces(found.lines["river"] ?? [], 1.2),
      water: found.areas.water,
      green: found.areas.green,
      buildings: found.areas.buildings.filter((piece) => piece.weight >= 10),
    },
    MAP_MAX_BYTES - bytesOf(drawing),
  );
  // nothing but a pin on an empty box is not a map
  if (Object.values(drawing.paths).every((d) => d === "")) return null;
  const known = new Set(
    found.points.flatMap((p) => (p.kind === "place" && p.rank <= KNOWN ? [p.text] : [])),
  );
  return { drawing, lost: isLost(drawing, known) };
}
