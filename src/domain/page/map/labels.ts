/**
 * Where the names go. They are HTML over the drawing at a fixed 12 px, so the room they take depends
 * on the width of the map: collisions are worked out at a narrow phone and at 560 px. What fits at
 * one width still fits at any wider one (the centres move apart, the boxes stay the same size).
 */
import { MAP_FRAME, type MapLabel } from "../contract";
import { lineLength } from "./geometry";

/** Narrower than 280 px: the map in a card on a 320 px screen is about 240 px. */
export const PHONE_WIDTH = 240;
export const WIDE_WIDTH = 560;

/** Sizes in CSS pixels, the same as `map.module.css`. */
export const LABEL_HEIGHT = 16;
/** The pin stands on the point: this far above it, this far to the sides and below. */
export const PIN_BOX = { up: 44, side: 19, down: 7 } as const;
/** The "© OpenStreetMap" corner. */
export const ATTRIBUTION_BOX = { w: 122, h: 24 } as const;
const EDGE = 4;
const CORNER = 12;
const GAP = 3;
const MAX_PHONE = 5;
const MAX_WIDE = 12;
const MAX_CANDIDATES = 400;

const NARROW = /[ .,:;'’|!()\-iIjlrtf1]/;
const WIDE = /[mwMW@%—]/;

/** A generous estimate of the width of a name in Figtree 12 px semibold, halo included. */
export function textWidth(text: string): number {
  let width = 6;
  for (const char of text) {
    if (NARROW.test(char)) width += 4.2;
    else if (WIDE.test(char)) width += 10.6;
    else if (char !== char.toLowerCase()) width += 8.4;
    else width += 6.7;
  }
  return Math.ceil(width);
}

export type LabelCandidate = {
  text: string;
  kind: MapLabel["kind"];
  /** Smaller is placed first. */
  rank: number;
} & ({ line: number[] } | { at: { x: number; y: number } });

/** A turned rectangle in pixels: centre, half sizes, unit vector of its baseline. */
export type Box = { x: number; y: number; hw: number; hh: number; cos: number; sin: number };

/** Separating axes: two rectangles are apart if one of their four directions says so. */
export function overlap(a: Box, b: Box): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return [a, a, b, b].every((box, i) => {
    const ax = i % 2 === 0 ? box.cos : -box.sin;
    const ay = i % 2 === 0 ? box.sin : box.cos;
    const reach = (r: Box) =>
      r.hw * Math.abs(r.cos * ax + r.sin * ay) + r.hh * Math.abs(-r.sin * ax + r.cos * ay);
    return Math.abs(dx * ax + dy * ay) < reach(a) + reach(b);
  });
}

const plain = (left: number, top: number, w: number, h: number): Box => ({
  x: left + w / 2,
  y: top + h / 2,
  hw: w / 2,
  hh: h / 2,
  cos: 1,
  sin: 0,
});

/** What a name must never cover: the pin, the attribution and the rounded corners. */
export function obstacles(width: number): Box[] {
  const height = (width * MAP_FRAME.h) / MAP_FRAME.w;
  const { up, side, down } = PIN_BOX;
  return [
    plain(width / 2 - side, height / 2 - up, side * 2, up + down),
    plain(
      width - ATTRIBUTION_BOX.w,
      height - ATTRIBUTION_BOX.h,
      ATTRIBUTION_BOX.w,
      ATTRIBUTION_BOX.h,
    ),
    plain(0, 0, CORNER, CORNER),
    plain(width - CORNER, 0, CORNER, CORNER),
    plain(0, height - CORNER, CORNER, CORNER),
  ];
}

/** The box of a label at a given map width, as it is drawn. */
export function labelBox(label: Pick<MapLabel, "text" | "x" | "y" | "r">, width: number): Box {
  const height = (width * MAP_FRAME.h) / MAP_FRAME.w;
  const turn = (label.r * Math.PI) / 180;
  return {
    x: (label.x / 100) * width,
    y: (label.y / 100) * height,
    hw: textWidth(label.text) / 2,
    hh: LABEL_HEIGHT / 2,
    cos: Math.cos(turn),
    sin: Math.sin(turn),
  };
}

export function insideMap(box: Box, width: number): boolean {
  const height = (width * MAP_FRAME.h) / MAP_FRAME.w;
  const w = box.hw * Math.abs(box.cos) + box.hh * Math.abs(box.sin);
  const h = box.hw * Math.abs(box.sin) + box.hh * Math.abs(box.cos);
  return (
    box.x - w >= EDGE &&
    box.x + w <= width - EDGE &&
    box.y - h >= EDGE &&
    box.y + h <= height - EDGE
  );
}

/** The point `distance` along a polyline. */
function along(line: number[], distance: number): { x: number; y: number } {
  let left = distance;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const dx = line[i + 2]! - line[i]!;
    const dy = line[i + 3]! - line[i + 1]!;
    const length = Math.hypot(dx, dy);
    if (length >= left && length > 0) {
      return { x: line[i]! + (dx * left) / length, y: line[i + 1]! + (dy * left) / length };
    }
    left -= length;
  }
  return { x: line[line.length - 2]!, y: line[line.length - 1]! };
}

type Spot = { x: number; y: number; r: number };

/** The places a name could go, in frame units, best first. */
function spots(candidate: LabelCandidate, width: number): Spot[] {
  const unit = MAP_FRAME.w / width;
  if ("at" in candidate) {
    const { x, y } = candidate.at;
    // on the point, else just below or above it, else beside it
    return [
      [0, 0],
      [0, 20],
      [0, -20],
      [textWidth(candidate.text) / 2 + 14, -8],
      [-textWidth(candidate.text) / 2 - 14, -8],
      [0, -52],
    ].map(([dx, dy]) => ({ x: x + dx! * unit, y: y + dy! * unit, r: 0 }));
  }
  const total = lineLength(candidate.line);
  const room = textWidth(candidate.text) * unit;
  if (total < room * 0.85) return [];
  return [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9].flatMap((share) => {
    const middle = Math.max(room / 2, Math.min(total - room / 2, total * share));
    const from = along(candidate.line, middle - room / 2);
    const to = along(candidate.line, middle + room / 2);
    const chord = Math.hypot(to.x - from.x, to.y - from.y);
    if (chord < room * 0.8) return [];
    const x = (from.x + to.x) / 2;
    const y = (from.y + to.y) / 2;
    // the road must stay close to the straight name over its whole length
    for (const t of [0.25, 0.5, 0.75]) {
      const on = along(candidate.line, middle - room / 2 + room * t);
      const off = Math.abs(
        ((to.x - from.x) * (on.y - from.y) - (to.y - from.y) * (on.x - from.x)) / chord,
      );
      if (off > 8 * unit) return [];
    }
    let r = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
    if (r > 90) r -= 180;
    if (r < -90) r += 180;
    return [{ x, y, r }];
  });
}

const percent = (value: number, of: number) => Math.round((value / of) * 1000) / 10;

/** Places the names: first those that fit on a phone, then more for wider maps. */
export function placeLabels(candidates: LabelCandidate[]): MapLabel[] {
  const sorted = [...candidates].sort((a, b) => a.rank - b.rank).slice(0, MAX_CANDIDATES);
  const labels: MapLabel[] = [];
  const taken = new Set<string>();
  for (const phone of [true, false]) {
    const width = phone ? PHONE_WIDTH : WIDE_WIDTH;
    const fixed = obstacles(width);
    const boxes = labels.map((label) => labelBox(label, width));
    for (const candidate of sorted) {
      if (labels.length >= (phone ? MAX_PHONE : MAX_WIDE)) break;
      const name = candidate.text.toLowerCase();
      if (taken.has(name)) continue;
      for (const spot of spots(candidate, width)) {
        const label: MapLabel = {
          text: candidate.text,
          x: percent(spot.x, MAP_FRAME.w),
          y: percent(spot.y, MAP_FRAME.h),
          r: Math.round(spot.r),
          kind: candidate.kind,
          phone,
        };
        const box = labelBox(label, width);
        if (!insideMap(box, width)) continue;
        const padded = { ...box, hw: box.hw + GAP, hh: box.hh + GAP };
        if ([...fixed, ...boxes].some((other) => overlap(padded, other))) continue;
        labels.push(label);
        boxes.push(box);
        taken.add(name);
        break;
      }
    }
  }
  return labels;
}
