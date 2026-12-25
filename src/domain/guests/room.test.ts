import { describe, expect, it } from "vitest";
import {
  NAMES_MIN_SIDE_PX,
  ROOM,
  canDrop,
  canShowNames,
  namesFit,
  nameSeats,
  drawnPosition,
  drawnRect,
  firstFree,
  footprint,
  overlaps,
  placeAll,
  spreadAll,
  step,
  tableSide,
  tableSidePx,
  touchingPairs,
  type Footprint,
  type Rect,
} from ".";

const box = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

describe("grid constants (QA-16: must match the M1 check, x 0..47 and y 0..29)", () => {
  it("is 48 x 30", () => {
    expect(ROOM).toEqual({ cols: 48, rows: 30 });
  });
});

describe("footprint (BR3, design table)", () => {
  it.each([
    [1, "round", 4, 4],
    [4, "round", 4, 4],
    [5, "round", 5, 5],
    [8, "round", 5, 5],
    [9, "round", 6, 6],
    [12, "round", 6, 6],
    [13, "round", 8, 8],
    [20, "round", 8, 8],
    [21, "round", 10, 10],
    [4, "rect", 6, 4],
    [5, "rect", 8, 5],
    [8, "rect", 8, 5],
    [9, "rect", 9, 6],
    [13, "rect", 12, 8],
    [20, "rect", 12, 8],
    [21, "rect", 15, 10],
    [4, "rect_v", 4, 6],
    [8, "rect_v", 5, 8],
    [12, "rect_v", 6, 9],
    [13, "rect_v", 8, 12],
    [21, "rect_v", 10, 15],
  ] as const)("%i seats, %s: %i x %i", (seats, shape, w, h) => {
    expect(footprint(shape, seats)).toEqual({ w, h });
  });

  it("BR6: depends only on shape and seats; 0 seats is the smallest step", () => {
    expect(footprint("round", 0)).toEqual({ w: 4, h: 4 });
    expect(tableSide(50)).toBe(10);
  });
});

describe("drawnPosition (QA-2: the one position)", () => {
  it("keeps a position that fits", () => {
    expect(drawnPosition({ x: 3, y: 4 }, { w: 6, h: 4 })).toEqual({ x: 3, y: 4 });
  });
  it("stops a footprint past the edge: a wide rect at column 47", () => {
    expect(drawnPosition({ x: 47, y: 0 }, { w: 6, h: 4 })).toEqual({ x: 42, y: 0 });
    expect(drawnPosition({ x: 0, y: 29 }, { w: 4, h: 6 })).toEqual({ x: 0, y: 24 });
    expect(drawnPosition({ x: 47, y: 29 }, { w: 15, h: 10 })).toEqual({ x: 33, y: 20 });
  });
  it("drawnRect is null for 'Da posizionare' and uses the drawn position", () => {
    expect(drawnRect(null, { w: 4, h: 4 })).toBeNull();
    expect(drawnRect({ x: 47, y: 29 }, { w: 4, h: 4 })).toEqual(box(44, 26, 4, 4));
  });
  it("overlap and touching use the drawn box, so a stored overflow is seen", () => {
    const a = drawnRect({ x: 47, y: 0 }, { w: 6, h: 4 })!; // drawn at 42..47
    const b = box(44, 0, 4, 4);
    expect(overlaps(a, b)).toBe(true);
    expect(
      touchingPairs([
        { id: "a", rect: a },
        { id: "b", rect: b },
      ]),
    ).toEqual([["a", "b"]]);
  });
});

describe("overlaps: touching = sharing a cell (P2)", () => {
  it("adjacent edge to edge is allowed", () => {
    expect(overlaps(box(0, 0, 6, 6), box(6, 0, 6, 6))).toBe(false);
    expect(overlaps(box(0, 0, 6, 6), box(0, 6, 6, 6))).toBe(false);
    expect(overlaps(box(0, 0, 6, 6), box(6, 6, 6, 6))).toBe(false);
  });
  it("one shared cell is overlapping, in either order", () => {
    expect(overlaps(box(0, 0, 6, 6), box(5, 5, 6, 6))).toBe(true);
    expect(overlaps(box(5, 5, 6, 6), box(0, 0, 6, 6))).toBe(true);
    expect(overlaps(box(0, 0, 10, 10), box(3, 3, 2, 2))).toBe(true);
  });
});

describe("canDrop (BR4, AC5)", () => {
  const fp = { w: 6, h: 6 };
  it("accepts a free spot and refuses an occupied one", () => {
    expect(canDrop(fp, { x: 6, y: 0 }, [box(0, 0, 6, 6)])).toBe(true);
    expect(canDrop(fp, { x: 5, y: 0 }, [box(0, 0, 6, 6)])).toBe(false);
  });
  it("refuses a box that leaves the room, accepts the last valid spot", () => {
    expect(canDrop(fp, { x: ROOM.cols - fp.w, y: ROOM.rows - fp.h }, [])).toBe(true);
    expect(canDrop(fp, { x: ROOM.cols - fp.w + 1, y: 0 }, [])).toBe(false);
    expect(canDrop(fp, { x: 0, y: ROOM.rows - fp.h + 1 }, [])).toBe(false);
    expect(canDrop(fp, { x: -1, y: 0 }, [])).toBe(false);
    expect(canDrop(fp, { x: 1.5, y: 0 }, [])).toBe(false);
    expect(canDrop(fp, { x: Number.NaN, y: 0 }, [])).toBe(false);
  });
});

describe("firstFree / placeAll (BR5, AC4)", () => {
  const six = { w: 6, h: 6 };
  it("picks the top-left spot, then the next to the right, then the next row", () => {
    expect(firstFree(six, [])).toEqual({ x: 0, y: 0 });
    expect(firstFree(six, [box(0, 0, 6, 6)])).toEqual({ x: 6, y: 0 });
    const row = Array.from({ length: 8 }, (_, i) => box(i * 6, 0, 6, 6));
    expect(firstFree(six, row)).toEqual({ x: 0, y: 6 });
  });
  it("finds a gap left by a deleted table and one a bigger table cannot use", () => {
    const others = [box(0, 0, 6, 6), box(12, 0, 6, 6)];
    expect(firstFree(six, others)).toEqual({ x: 6, y: 0 });
    expect(firstFree({ w: 8, h: 8 }, others)).toEqual({ x: 18, y: 0 });
  });
  it("BR2: 40 round tables of 10 seats fit, the 41st finds the room full", () => {
    const tables = Array.from({ length: 41 }, (_, i) => ({
      id: `t${i + 1}`,
      fp: footprint("round", 10),
    }));
    const result = placeAll(tables, []);
    expect(result.placed).toHaveLength(40);
    expect(result.unplaced).toEqual(["t41"]);
    const rects = result.placed.map((p) => ({ id: p.id, rect: { ...p.position, ...six } }));
    expect(touchingPairs(rects)).toEqual([]);
    expect(result.placed[39]!.position).toEqual({ x: 42, y: 24 });
  });
  it("placeAll honours the existing tables and the order given", () => {
    const result = placeAll(
      [
        { id: "a", fp: six },
        { id: "b", fp: six },
      ],
      [box(0, 0, 6, 6)],
    );
    expect(result.placed).toEqual([
      { id: "a", position: { x: 6, y: 0 } },
      { id: "b", position: { x: 12, y: 0 } },
    ]);
  });
  it("a table bigger than the room never fits", () => {
    expect(firstFree({ w: 49, h: 4 }, [])).toBeNull();
  });
});

describe("spreadAll, \"Posiziona tutti\" (FEAT-2026-033, AC8)", () => {
  const six = { w: 6, h: 6 };
  const many = (n: number, fp = six) =>
    Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, fp, rect: null as Rect | null }));
  const rects = (plan: ReturnType<typeof spreadAll>, fp = six) =>
    plan.placed.map((p) => ({ id: p.id, rect: { ...p.position, ...fp } }));
  /** The narrowest free space between two boxes that share a row or a column. */
  const narrowest = (list: readonly { rect: Rect }[]) =>
    Math.min(
      ...list.flatMap(({ rect: a }, i) =>
        list.slice(i + 1).map(({ rect: b }) =>
          Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h),
        ),
      ),
    );

  it("ten tables: four free cells between them, and the group in the middle of the empty room", () => {
    const plan = spreadAll(many(10));
    expect(plan.unplaced).toEqual([]);
    expect(narrowest(rects(plan))).toBe(4);
    const xs = plan.placed.map((p) => p.position.x);
    const ys = plan.placed.map((p) => p.position.y);
    expect([Math.min(...xs), ROOM.cols - Math.max(...xs) - 6]).toEqual([1, 1]);
    expect([Math.min(...ys), ROOM.rows - Math.max(...ys) - 6]).toEqual([7, 7]);
  });
  it("even rows: tables of different sizes stand on the same line, and no row has a hole", () => {
    const sizes = [box(0, 0, 6, 4), ...[5, 6, 6, 5, 5, 6, 6, 5].map((s) => box(0, 0, s, s))];
    const tables = sizes.map(({ w, h }, i) => ({ id: `t${i}`, fp: { w, h }, rect: null }));
    const at = spreadAll(tables).placed.map((p, i) => ({ ...p.position, ...tables[i]!.fp }));
    const rows = [at.slice(0, 5), at.slice(5)];
    for (const row of rows) {
      const middles = row.map((r) => r.y + r.h / 2);
      expect(Math.max(...middles) - Math.min(...middles)).toBeLessThanOrEqual(0.5); // half a cell: odd sizes
      for (const [i, r] of row.slice(1).entries()) expect(r.x - row[i]!.x - row[i]!.w).toBe(4);
      const right = ROOM.cols - row.at(-1)!.x - row.at(-1)!.w;
      expect(Math.abs(right - row[0]!.x)).toBeLessThanOrEqual(1);
    }
    // six tables: three and three, not five and one
    const six6 = spreadAll(many(6)).placed.map((p) => p.position.y);
    expect(six6.filter((y) => y === six6[0])).toHaveLength(3);
  });
  it("more tables, less space, and never one out for the space", () => {
    for (const n of [1, 15, 16, 24, 28, 35, 40]) {
      const plan = spreadAll(many(n));
      expect(plan.placed.map((p) => p.id), `${n}`).toEqual(many(n).map((t) => t.id));
      expect(touchingPairs(rects(plan)), `${n}`).toEqual([]);
      for (const { rect } of rects(plan)) {
        expect(rect.x >= 0 && rect.y >= 0 && rect.x + 6 <= ROOM.cols && rect.y + 6 <= ROOM.rows).toBe(true);
      }
    }
    expect(narrowest(rects(spreadAll(many(40))))).toBe(0);
    expect(spreadAll(many(41))).toEqual(placeAll(many(41), []));
  });
  it("tables already in the room are not moved: the others keep away from them", () => {
    const there = box(20, 10, 6, 6);
    const plan = spreadAll([{ id: "there", fp: six, rect: there }, ...many(6)]);
    expect(narrowest([...rects(plan), { rect: there }])).toBe(4);
    expect(plan.placed[0]!.position).toEqual({ x: 0, y: 0 });
  });
  it("two partners at once: whoever reads the room half written works out the same places", () => {
    for (const start of [[], [{ id: "first", fp: six, rect: box(0, 0, 6, 6) }]]) {
      const tables = [...start, ...many(20, { w: 5, h: 5 }), ...many(3, { w: 8, h: 5 }).map((t) => ({ ...t, id: `r${t.id}` }))];
      const { placed } = spreadAll(tables);
      expect(placed).toHaveLength(23);
      for (let k = 1; k < placed.length; k += 1) {
        const written = new Map(placed.slice(0, k).map((p) => [p.id, p.position]));
        const half = tables.map((t) => (written.has(t.id) ? { ...t, rect: { ...written.get(t.id)!, ...t.fp } } : t));
        expect(spreadAll(half).placed, `after ${k}`).toEqual(placed.slice(k));
      }
    }
  });
  it("two partners at once in crowded rooms: same places, and as many tables as without the space", () => {
    // small generator with a fixed seed: the same rooms at every run
    let seed = 33;
    const pick = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
    const sizes: Footprint[] = [box(0, 0, 9, 6), box(0, 0, 6, 4), box(0, 0, 12, 8), box(0, 0, 4, 4), box(0, 0, 6, 9), box(0, 0, 8, 12), box(0, 0, 5, 5)].map(({ w, h }) => ({ w, h }));
    const size = () => sizes[pick(sizes.length)]!;
    const check = (tables: Parameters<typeof spreadAll>[0]) => {
      const { placed, unplaced } = spreadAll(tables);
      const there = tables.flatMap((t) => (t.rect ? [t.rect] : []));
      expect(unplaced.length).toBeLessThanOrEqual(placeAll(tables.filter((t) => !t.rect), there).unplaced.length);
      for (const k of [1, Math.floor(placed.length / 2), placed.length - 1]) {
        const written = new Map(placed.slice(0, Math.max(0, k)).map((p) => [p.id, p.position]));
        const half = tables.map((t) => (written.has(t.id) ? { ...t, rect: { ...written.get(t.id)!, ...t.fp } } : t));
        expect(spreadAll(half)).toEqual({ placed: placed.slice(Math.max(0, k)), unplaced });
      }
    };
    // found by the review: the second partner read the room after three tables
    const byHand = [box(7, 20, 6, 9), box(29, 6, 6, 4), box(23, 21, 12, 8), box(38, 5, 8, 12), box(8, 1, 8, 12)];
    const asked = [[9, 6], [6, 4], [12, 8], [4, 4], [6, 9], [9, 6], [8, 12], [5, 8]];
    check([
      ...byHand.map((r, i) => ({ id: `h${i}`, fp: { w: r.w, h: r.h }, rect: r })),
      ...asked.map(([w, h], i) => ({ id: `a${i}`, fp: { w: w!, h: h! }, rect: null })),
    ]);
    for (let round = 0; round < 150; round += 1) {
      const there: Rect[] = [];
      for (let i = 0; i < 6; i += 1) {
        const fp = size();
        const at = { x: pick(ROOM.cols - fp.w + 1), y: pick(ROOM.rows - fp.h + 1) };
        if (canDrop(fp, at, there)) there.push({ ...at, ...fp });
      }
      check([
        ...there.map((r, i) => ({ id: `h${i}`, fp: { w: r.w, h: r.h }, rect: r })),
        ...Array.from({ length: 4 + pick(12) }, (_, i) => ({ id: `a${i}`, fp: size(), rect: null })),
      ]);
    }
  });
  it("a crowded room: no table is left out for the space", () => {
    const row = Array.from({ length: 16 }, (_, i) => ({ id: `o${i}`, fp: six, rect: box((i % 8) * 6, i < 8 ? 0 : 12, 6, 6) }));
    const plan = spreadAll([...row, ...many(24)]);
    expect(plan.unplaced).toEqual([]);
    expect(touchingPairs([...rects(plan), ...row])).toEqual([]);
  });
  it("nothing to place", () => {
    expect(spreadAll([])).toEqual({ placed: [], unplaced: [] });
  });
});

describe("touchingPairs (AC11)", () => {
  it("lists each touching pair once and ignores adjacent tables", () => {
    const pairs = touchingPairs([
      { id: "t3", rect: box(0, 0, 6, 6) },
      { id: "t5", rect: box(5, 0, 6, 6) },
      { id: "t7", rect: box(11, 0, 6, 6) },
      { id: "t9", rect: box(30, 20, 6, 6) },
    ]);
    expect(pairs).toEqual([["t3", "t5"]]);
  });
  it("is empty for no tables", () => {
    expect(touchingPairs([])).toEqual([]);
  });
});

describe("step (AC6, AC8)", () => {
  const fp = { w: 6, h: 4 };
  it("moves one cell, five with Shift", () => {
    expect(step({ x: 5, y: 5 }, fp, "right")).toEqual({ x: 6, y: 5 });
    expect(step({ x: 5, y: 5 }, fp, "up", 5)).toEqual({ x: 5, y: 0 });
    expect(step({ x: 5, y: 5 }, fp, "left")).toEqual({ x: 4, y: 5 });
    expect(step({ x: 5, y: 5 }, fp, "down")).toEqual({ x: 5, y: 6 });
  });
  it("stops at the edges of the room", () => {
    expect(step({ x: 0, y: 0 }, fp, "left")).toEqual({ x: 0, y: 0 });
    expect(step({ x: 0, y: 0 }, fp, "up", 5)).toEqual({ x: 0, y: 0 });
    expect(step({ x: 42, y: 26 }, fp, "right")).toEqual({ x: 42, y: 26 });
    expect(step({ x: 40, y: 25 }, fp, "down", 5)).toEqual({ x: 40, y: 26 });
    expect(step({ x: 40, y: 25 }, fp, "right", 5)).toEqual({ x: 42, y: 25 });
  });
  it("can pass over another table (canDrop is what refuses to put it down)", () => {
    const other = box(6, 5, 6, 4);
    const next = step({ x: 5, y: 5 }, fp, "right");
    expect(canDrop(fp, next, [other])).toBe(false);
  });
});

describe("names on the map (DES-28)", () => {
  it("shows names only from a 96 px side", () => {
    expect(NAMES_MIN_SIDE_PX).toBe(96);
    expect(canShowNames(95.9)).toBe(false);
    expect(canShowNames(96)).toBe(true);
  });
  it("side 6 passes the 96 px floor from 16 px a cell, not at 14.7 px", () => {
    expect(canShowNames(tableSidePx(10, 16))).toBe(true);
    expect(canShowNames(tableSidePx(10, 14.7))).toBe(false);
  });
  it("DESV-14: a 10-seat table of 98 px keeps only the chips that do not collide", () => {
    const kept = nameSeats(98, 10);
    expect(kept.has(1)).toBe(true);
    expect(kept.size).toBeGreaterThan(0);
    expect(kept.size).toBeLessThan(10);
    expect(kept.has(2)).toBe(false); // 36 degrees from seat 1: its chip would overlap
    expect(namesFit(98, 10)).toBe(true);
  });
  it("a 2-seat table has room for both names", () => {
    expect([...nameSeats(120, 2)]).toEqual([1, 2]);
  });
  it("never under the 96 px floor, however few the seats", () => {
    expect(nameSeats(95, 2).size).toBe(0);
    expect(namesFit(95, 2)).toBe(false);
  });
  it("a bigger table keeps more names", () => {
    expect(nameSeats(300, 10).size).toBeGreaterThan(nameSeats(98, 10).size);
  });
  it("the smallest table is 24 px at 320 px of room (6 px a cell)", () => {
    expect(tableSidePx(1, 288 / 48)).toBe(24);
  });
});
