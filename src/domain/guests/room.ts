/**
 * The room (FEAT-2026-010, R-06): a fixed grid, tables as integer footprints on it. Pure functions;
 * `drawnPosition` is the ONE position used by the map, the checks, the print and the save.
 */

/** Grid of the room. It must match the check on `guest_tables.pos_x/pos_y` (M1): x 0..47, y 0..29. */
export const ROOM = { cols: 48, rows: 30 } as const;

export const TABLE_SHAPES = ["round", "rect", "rect_v"] as const;
export type TableShape = (typeof TABLE_SHAPES)[number];

/** Whole cell, top left of the table's box. */
export type Position = { x: number; y: number };
/** Size in cells, chairs included. */
export type Footprint = { w: number; h: number };
export type Rect = Position & Footprint;
export type Direction = "up" | "down" | "left" | "right";

/** Side `s` of the box by seats (design.md): 1-4 → 4, 5-8 → 5, 9-12 → 6, 13-20 → 8, 21+ → 10. */
export function tableSide(seatCount: number): number {
  if (seatCount <= 4) return 4;
  if (seatCount <= 8) return 5;
  if (seatCount <= 12) return 6;
  if (seatCount <= 20) return 8;
  return 10;
}

/** Box of a table: round `s × s`, `rect` `ceil(1.5 s) × s`, `rect_v` `s × ceil(1.5 s)`. */
export function footprint(shape: TableShape, seatCount: number): Footprint {
  const s = tableSide(seatCount);
  const long = Math.ceil(1.5 * s);
  if (shape === "rect") return { w: long, h: s };
  if (shape === "rect_v") return { w: s, h: long };
  return { w: s, h: s };
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * Where a table is drawn: the stored position, stopped at the room edge when its footprint would
 * go past it (a position valid in the database can still overflow, e.g. a wide rect at column 47).
 */
export function drawnPosition(position: Position, fp: Footprint): Position {
  return {
    x: clamp(position.x, 0, Math.max(0, ROOM.cols - fp.w)),
    y: clamp(position.y, 0, Math.max(0, ROOM.rows - fp.h)),
  };
}

/** Box a table occupies as drawn, or `null` when it has no position ("Da posizionare"). */
export function drawnRect(position: Position | null, fp: Footprint): Rect | null {
  return position ? { ...drawnPosition(position, fp), ...fp } : null;
}

/** "Touching" = sharing at least one cell. Side by side, edge to edge, is NOT touching. */
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** A box fits when it lies wholly inside the room (positions are whole cells). */
const insideRoom = (r: Rect) =>
  Number.isInteger(r.x) &&
  Number.isInteger(r.y) &&
  r.x >= 0 &&
  r.y >= 0 &&
  r.x + r.w <= ROOM.cols &&
  r.y + r.h <= ROOM.rows;

/**
 * Can a table of footprint `fp` be dropped at `at`? Only inside the room and on no other drawn
 * table. `others` are the drawn boxes of the OTHER live tables (BR4: the server asks the same).
 */
export function canDrop(fp: Footprint, at: Position, others: readonly Rect[]): boolean {
  const box = { ...at, ...fp };
  return insideRoom(box) && !others.some((o) => overlaps(box, o));
}

/** First free spot, from the top then from the left (BR5); `null` when the room is full. */
export function firstFree(fp: Footprint, others: readonly Rect[]): Position | null {
  for (let y = 0; y + fp.h <= ROOM.rows; y += 1) {
    for (let x = 0; x + fp.w <= ROOM.cols; x += 1) {
      if (canDrop(fp, { x, y }, others)) return { x, y };
    }
  }
  return null;
}

/**
 * Each table, in the given order, takes the first free spot left by the others and by the ones placed before it.
 * Tables that do not fit come back in `unplaced`.
 */
export function placeAll(
  tables: readonly { id: string; fp: Footprint }[],
  others: readonly Rect[],
): { placed: { id: string; position: Position }[]; unplaced: string[] } {
  const taken = [...others];
  const placed: { id: string; position: Position }[] = [];
  const unplaced: string[] = [];
  for (const t of tables) {
    const spot = firstFree(t.fp, taken);
    if (!spot) {
      unplaced.push(t.id);
      continue;
    }
    placed.push({ id: t.id, position: spot });
    taken.push({ ...spot, ...t.fp });
  }
  return { placed, unplaced };
}

/** Free cells between two tables, at most: more would only push the last ones out. */
const MAX_GAP = 4;

/** The box with `gap` cells around it. */
const grown = (r: Rect, gap: number): Rect => ({ x: r.x - gap, y: r.y - gap, w: r.w + 2 * gap, h: r.h + 2 * gap });

type Placed = { id: string; position: Position };

type Boxed = { id: string; fp: Footprint };

const widthOf = (row: readonly Boxed[], gap: number) =>
  row.reduce((sum, t) => sum + t.fp.w, 0) + gap * Math.max(0, row.length - 1);
const heightOf = (row: readonly Boxed[]) => Math.max(...row.map((t) => t.fp.h));

/** The tables in order, a new row when the next one goes past the wall or the row already has `most`. */
function rowsOf(tables: readonly Boxed[], gap: number, most: number): Boxed[][] {
  const rows: Boxed[][] = [];
  for (const t of tables) {
    const row = rows.at(-1);
    if (row && row.length < most && widthOf([...row, t], gap) <= ROOM.cols) row.push(t);
    else rows.push([t]);
  }
  return rows;
}

/**
 * The whole room from nothing, in even rows `gap` cells apart: each row in the middle of the room, each table in the
 * middle of its row. `null` when the rows do not all fit.
 */
function inRows(tables: readonly Boxed[], gap: number): Placed[] | null {
  const full = rowsOf(tables, gap, Infinity);
  if (full.length === 0) return [];
  const even = rowsOf(tables, gap, Math.ceil(tables.length / full.length));
  const rows = even.length === full.length ? even : full; // 3 and 3 rather than 5 and 1
  const height = rows.reduce((sum, row) => sum + heightOf(row), 0) + gap * (rows.length - 1);
  if (height > ROOM.rows) return null;
  const placed: Placed[] = [];
  let y = Math.floor((ROOM.rows - height) / 2);
  for (const row of rows) {
    const h = heightOf(row);
    let x = Math.floor((ROOM.cols - widthOf(row, gap)) / 2);
    for (const { id, fp } of row) {
      placed.push({ id, position: { x, y: y + Math.floor((h - fp.h) / 2) } });
      x += fp.w + gap;
    }
    y += h + gap;
  }
  return placed;
}

/** As `inRows`, but each table takes the first spot it finds: holes in the rows, and more tables in the room. */
function packed(tables: readonly Boxed[], gap: number): Placed[] | null {
  const taken: Rect[] = [];
  for (const { fp } of tables) {
    const spot = firstFree(fp, taken.map((r) => grown(r, gap)));
    if (!spot) return null;
    taken.push({ ...spot, ...fp });
  }
  const dx = Math.floor((ROOM.cols - Math.max(0, ...taken.map((r) => r.x + r.w))) / 2);
  const dy = Math.floor((ROOM.rows - Math.max(0, ...taken.map((r) => r.y + r.h))) / 2);
  return taken.map((r, i) => ({ id: tables[i]!.id, position: { x: r.x + dx, y: r.y + dy } }));
}

/**
 * "Posiziona tutti": the tables with no `rect` get a place, with room to walk between them. `tables` = every live
 * table, in the order they are placed. An empty room gets even rows in the middle, with the widest space that lets them
 * all in. In a room with tables already there each one takes the first spot with that space around it, or with less
 * when more would leave out one of the next: the room holds as many as with `placeAll`.
 *
 * Two partners may ask for it together, and one reads what the other has half written, so both must work out the same
 * places: the space and the rows come from ALL the tables, and each spot only from the tables before it and the ones
 * still to come, never from how many were found to place.
 */
export function spreadAll(
  tables: readonly { id: string; fp: Footprint; rect: Rect | null }[],
): { placed: Placed[]; unplaced: string[] } {
  const pending = tables.filter((t) => t.rect === null);
  const there = tables.flatMap((t) => (t.rect ? [t.rect] : []));
  let gap = MAX_GAP;
  let whole = inRows(tables, gap);
  while (!whole && gap > 1) whole = inRows(tables, --gap);
  if (!whole) {
    gap = MAX_GAP;
    whole = packed(tables, gap);
    while (!whole && gap > 0) whole = packed(tables, --gap);
  }
  const spots = new Map(whole?.map((p) => [p.id, p.position]));
  const inGroup = tables.every(({ id, rect }) => {
    const spot = spots.get(id);
    return rect === null ? spot !== undefined : rect.x === spot?.x && rect.y === spot?.y;
  });
  if (inGroup) {
    return { placed: pending.map(({ id }) => ({ id, position: spots.get(id)! })), unplaced: [] };
  }
  const taken = [...there];
  const placed: Placed[] = [];
  const unplaced: string[] = [];
  pending.forEach(({ id, fp }, i) => {
    const next = pending.slice(i + 1);
    let spot = firstFree(fp, taken);
    if (!spot) return void unplaced.push(id);
    for (let g = gap; g > 0; g -= 1) {
      const wide = firstFree(fp, taken.map((r) => grown(r, g)));
      if (wide && placeAll(next, [...taken, { ...wide, ...fp }]).unplaced.length === 0) {
        spot = wide;
        break;
      }
    }
    placed.push({ id, position: spot });
    taken.push({ ...spot, ...fp });
  });
  return { placed, unplaced };
}

/** Pairs of tables whose drawn boxes touch (AC11), in input order; each pair once. */
export function touchingPairs(tables: readonly { id: string; rect: Rect }[]): [string, string][] {
  const pairs: [string, string][] = [];
  for (let i = 0; i < tables.length; i += 1) {
    for (let j = i + 1; j < tables.length; j += 1) {
      if (overlaps(tables[i]!.rect, tables[j]!.rect)) pairs.push([tables[i]!.id, tables[j]!.id]);
    }
  }
  return pairs;
}

const DELTA: Record<Direction, Position> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** One arrow press (`amount` cells, 5 with Shift): stops at the room edge, never leaves it. */
export function step(
  position: Position,
  fp: Footprint,
  direction: Direction,
  amount = 1,
): Position {
  const d = DELTA[direction];
  return drawnPosition({ x: position.x + d.x * amount, y: position.y + d.y * amount }, fp);
}

/** Shortest side of a table on the map, in px, for a cell of `cellPx`. */
export const tableSidePx = (seatCount: number, cellPx: number): number =>
  tableSide(seatCount) * cellPx;

/** DES-28: names at the seats only when the table side is at least 96 px. */
export const NAMES_MIN_SIDE_PX = 96;
export const canShowNames = (sidePx: number): boolean => sidePx >= NAMES_MIN_SIDE_PX;

/** A name chip as drawn (11 px text, 16 px line, "Mario R.") and the centre text block it must clear. */
const CHIP = { w: 47, h: 16 } as const;
const CENTRE = { w: 44, h: 26 } as const;
/** The seat ring sits 0.75 cell inside every edge (SeatMarks). */
const RING_INSET_CELLS = 0.75;

/**
 * DESV-14: the seats (1-based) of a table of `sidePx` that may show a name: from the 96 px floor,
 * walking the seats in order, a chip is kept only if it clears the centre text and every chip kept
 * before it; the other seats stay plain marks. Computed on the round ring (a rectangle has a longer
 * ring, so this is the safe side).
 */
export function nameSeats(sidePx: number, seats: number): ReadonlySet<number> {
  const kept = new Set<number>();
  if (!canShowNames(sidePx)) return kept;
  const n = Math.min(Math.max(seats, 1), 60);
  const cell = sidePx / tableSide(n);
  const radius = (sidePx - 2 * RING_INSET_CELLS * cell) / 2;
  const hit = (dx: number, dy: number, w: number, h: number) =>
    Math.abs(dx) < w && Math.abs(dy) < h;
  const placed: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i += 1) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const at = { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
    const clear =
      !hit(at.x, at.y, (CHIP.w + CENTRE.w) / 2, (CHIP.h + CENTRE.h) / 2) &&
      placed.every((p) => !hit(at.x - p.x, at.y - p.y, CHIP.w, CHIP.h));
    if (clear) {
      placed.push(at);
      kept.add(i + 1);
    }
  }
  return kept;
}

/** Some seat of the table can show a name. */
export const namesFit = (sidePx: number, seats: number): boolean =>
  nameSeats(sidePx, seats).size > 0;
