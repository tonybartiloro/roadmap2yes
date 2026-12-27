import { describe, expect, it } from "vitest";
import { fromFrame, tilesFor, toFrame } from "./frame";
import { clipLine, clipRing, doubleArea, joinLines, pathData, simplify } from "./geometry";

const rect = { left: 0, top: 0, right: 100, bottom: 100 };

describe("geometry", () => {
  it("cuts a line into the pieces inside", () => {
    expect(clipLine([-50, 50, 50, 50, 150, 50], rect)).toEqual([[0, 50, 50, 50, 100, 50]]);
    expect(clipLine([10, 10, 150, 10, 150, 20, 10, 20], rect)).toEqual([
      [10, 10, 100, 10],
      [100, 20, 10, 20],
    ]);
    expect(clipLine([200, 200, 300, 300], rect)).toEqual([]);
  });

  it("cuts a ring and keeps its direction", () => {
    const ring = [-50, -50, 150, -50, 150, 150, -50, 150];
    const cut = clipRing(ring, rect);
    expect(Math.abs(doubleArea(cut))).toBe(20_000);
    expect(Math.sign(doubleArea(cut))).toBe(Math.sign(doubleArea(ring)));
    expect(clipRing([200, 200, 300, 200, 300, 300], rect)).toEqual([]);
  });

  it("joins pieces end to end, whatever their direction", () => {
    expect(
      joinLines([
        [0, 0, 10, 0],
        [20, 0, 10, 0],
        [20, 0, 30, 0],
      ]),
    ).toEqual([[30, 0, 20, 0, 10, 0, 0, 0]]);
  });

  it("drops the points that change nothing", () => {
    expect(simplify([0, 0, 10, 0.2, 20, 0, 30, 30], 1)).toEqual([0, 0, 20, 0, 30, 30]);
  });

  it("writes compact paths and nothing for a dot", () => {
    expect(pathData([10, 20, 13, 16, 18, 22], false)).toBe("M10 20l3-4 5 6");
    expect(pathData([-1, -2, 3, 4, 5, 0], true)).toBe("M-1-2l4 6 2-4z");
    expect(pathData([10, 10, 10.2, 10.1], false)).toBe("");
    expect(pathData([0, 0, 5, 0], true)).toBe("");
  });
});

describe("frame", () => {
  const center = { lat: 43.8069, lon: 11.2932 };
  const view = { center, metres: 1600 as const };

  it("puts the centre in the middle and goes back", () => {
    expect(toFrame(view, center)).toEqual({ x: 360, y: 220.5 });
    const point = fromFrame(view, 75, 20);
    const back = toFrame(view, point);
    expect(back.x).toBeCloseTo(540, 6);
    expect(back.y).toBeCloseTo(88.2, 6);
  });

  it("spans 1600 metres", () => {
    const east = fromFrame(view, 100, 50);
    const metres = (east.lon - center.lon) * 111_320 * Math.cos((center.lat * Math.PI) / 180) * 2;
    expect(metres).toBeGreaterThan(1590);
    expect(metres).toBeLessThan(1610);
  });

  it("asks for at most four tiles anywhere in Italy", () => {
    for (let lat = 35.5; lat < 47; lat += 0.0517) {
      expect(tilesFor({ lat, lon: lat / 3 }).length).toBeLessThanOrEqual(4);
    }
    expect(tilesFor({ lat: 100, lon: 0 })).toEqual([]);
  });
});
