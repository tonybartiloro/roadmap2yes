import { ROOM, type Rect } from "@/domain/guests";
import type { RoomItem } from "./MapTable";
import { AROUND, AROUND_MARK, seatPoints } from "./SeatMarks";

/** What the map writes from 1024 px, and where: every name on the page is placed here, in one pass. */

/** Text size 11 px (10 on a small map) with a 13 px line. */
export const LINE_PX = 13;
/** Air between a name and a chair, a table or another name. */
const AIR_PX = 2;

export const mapFontPx = (cellPx: number) => (cellPx < 16 ? 10 : 11);

/** Width of a semibold text, a little generous: narrow, wide, capital and other letters. */
export function textPx(text: string, fontPx: number): number {
  let em = 0;
  for (const c of text) {
    if (/[ .,'’!ijl|]/.test(c)) em += 0.28;
    else if (/[mwMW⇄]/.test(c)) em += 0.86;
    else if (/[A-ZÀ-Ý]/.test(c)) em += 0.66;
    else em += 0.57;
  }
  return em * fontPx;
}

/** Whole words on each line; a word wider than a line is broken. */
export function wrapText(text: string, fontPx: number, maxPx: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (textPx(joined, fontPx) <= maxPx) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const c of word) {
      if (line && textPx(line + c, fontPx) > maxPx) {
        lines.push(line);
        line = "";
      }
      line += c;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** The couple's own table says "Sposi". */
export const mapName = (item: RoomItem): string =>
  item.spouses && /\bsposi$/i.test(item.label) ? "Sposi" : item.label;

export const mapCount = (item: RoomItem): string =>
  item.capacity === null ? String(item.seated) : `${item.seated} / ${item.capacity}`;

/** Width taken by "!" and "⇄" after the count. */
const marksPx = (item: RoomItem) => (item.over > 0 ? 8 : 0) + (item.touching.length > 0 ? 12 : 0);

/**
 * Whether a name `width` px wide, on the line just above the centre, keeps its air from every chair
 * of its own table, wherever the chairs are.
 */
function clearOfChairs(item: RoomItem, width: number, cellPx: number): boolean {
  const { fp, seats } = item;
  const radius = (AROUND_MARK / 2) * cellPx;
  const pair = item.spouses && item.capacity === null && seats === 2;
  // the ink of that line, in px from the centre of the table
  const [top, bottom] = [-11, -2];
  return (
    width <= (fp.w - 2 * AROUND) * cellPx &&
    seatPoints(item.table.shape ?? "round", seats, fp, AROUND, pair).every((chair) => {
      const x = (chair.left / 100 - 0.5) * fp.w * cellPx;
      const y = (chair.top / 100 - 0.5) * fp.h * cellPx;
      const dx = Math.max(Math.abs(x) - width / 2, 0);
      const dy = Math.max(top - y, 0, y - bottom);
      return Math.hypot(dx, dy) - radius >= AIR_PX;
    })
  );
}

/** Which of name and count fit inside the table top. */
export function insideFit(item: RoomItem, cellPx: number) {
  const fontPx = mapFontPx(cellPx);
  // what the chairs leave free: they rest a little on the rim of the table
  const clear = 2 * (AROUND + AROUND_MARK / 2);
  const w = (item.fp.w - clear) * cellPx;
  const h = (item.fp.h - clear) * cellPx;
  const round = (item.table.shape ?? "round") === "round";
  return {
    name: h >= 2 * LINE_PX && clearOfChairs(item, textPx(mapName(item), fontPx) * 0.96, cellPx),
    count: h >= LINE_PX && textPx(mapCount(item), fontPx) + marksPx(item) <= w,
  };
}

const meet = (a: Rect, b: Rect, air: number) =>
  a.x < b.x + b.w + air &&
  b.x < a.x + a.w + air &&
  a.y < b.y + b.h + air &&
  b.y < a.y + a.h + air;

const within = (value: number, max: number) => Math.min(Math.max(value, 0), max);

/**
 * Where a name of `size` goes: under the table, else above, at its right or at its left, the first
 * that is inside the room and clear of every obstacle; `null` when none is. In cells.
 */
export function outsidePlace(
  at: Rect,
  size: { w: number; h: number },
  obstacles: readonly Rect[],
  air = 0,
): Rect | null {
  const x = within(at.x + at.w / 2 - size.w / 2, ROOM.cols - size.w);
  const y = within(at.y + at.h / 2 - size.h / 2, ROOM.rows - size.h);
  const places = [
    { x, y: at.y + at.h + air },
    { x, y: at.y - size.h - air },
    { x: at.x + at.w + air, y },
    { x: at.x - size.w - air, y },
  ];
  const found = places.find(
    (p) =>
      p.x >= 0 &&
      p.y >= 0 &&
      p.x + size.w <= ROOM.cols &&
      p.y + size.h <= ROOM.rows &&
      !obstacles.some((o) => meet({ ...p, ...size }, o, air / 2)),
  );
  return found ? { ...found, ...size } : null;
}

export type MapLabel =
  | { kind: "inside" }
  /** Whole, outside the table: `box` in cells; `count` when the count goes with the name. */
  | { kind: "outside"; box: Rect; lines: string[]; count: boolean }
  /** No room for the name: the short sign, and "I tavoli" says it in full. */
  | { kind: "sign" };

/**
 * One pass over the tables in room order: each name placed is an obstacle for the next ones, so a
 * name never covers a chair, a count, another name, and never leaves the room.
 */
export function placeLabels(
  tables: readonly { item: RoomItem; at: Rect }[],
  cellPx: number,
): Map<string, MapLabel> {
  const labels = new Map<string, MapLabel>();
  if (cellPx <= 0) return labels;
  const fontPx = mapFontPx(cellPx);
  const obstacles: Rect[] = tables.map((t) => t.at);
  for (const { item, at } of tables) {
    const inside = insideFit(item, cellPx);
    if (inside.name) {
      labels.set(item.table.id, { kind: "inside" });
      continue;
    }
    const count = !inside.count;
    const lines = wrapText(mapName(item), fontPx, Math.max(item.fp.w * cellPx + 32, 112));
    const widthPx =
      Math.max(
        ...lines.map((l) => textPx(l, fontPx)),
        count ? textPx(mapCount(item), fontPx) + marksPx(item) : 0,
      ) + 6;
    const heightPx = LINE_PX * (lines.length + (count ? 1 : 0));
    const box = outsidePlace(
      at,
      { w: widthPx / cellPx, h: heightPx / cellPx },
      obstacles,
      AIR_PX / cellPx,
    );
    if (box) obstacles.push(box);
    labels.set(
      item.table.id,
      box ? { kind: "outside", box, lines, count } : { kind: "sign" },
    );
  }
  return labels;
}
