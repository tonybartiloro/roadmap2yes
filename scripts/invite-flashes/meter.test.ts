import { describe, expect, it } from "vitest";
import { COLUMNS, measureFlashes } from "./meter";

const FPS = 60;
/** Four seconds; `light(second, x, y)` is the luminance of a block. */
const film = (light: (s: number, x: number, y: number) => number) =>
  Array.from({ length: FPS * 4 }, (_, f) =>
    Float32Array.from({ length: COLUMNS * 30 }, (_, b) => light(f / FPS, b % COLUMNS, Math.floor(b / COLUMNS))),
  );
const wave = (s: number, hz: number, size = 0.2) => 0.3 + size * Math.sin(s * Math.PI * 2 * hz);

describe("measureFlashes", () => {
  it("sees a flashing screen, at most half a flash too many", () => {
    for (const hz of [2, 3, 5]) {
      const { perSecond } = measureFlashes(film((s) => wave(s, hz)), FPS);
      expect(perSecond).toBeGreaterThanOrEqual(hz);
      expect(perSecond).toBeLessThanOrEqual(hz + 0.5);
    }
  });
  it("ignores a still picture, a weak change and a small area", () => {
    expect(measureFlashes(film(() => 0.5), FPS).perSecond).toBe(0);
    expect(measureFlashes(film((s) => wave(s, 5, 0.04)), FPS).perSecond).toBe(0);
    expect(measureFlashes(film((s, x, y) => (x < 3 && y < 3 ? wave(s, 5) : 0.3)), FPS).perSecond).toBe(0);
  });
  it("is stricter than the rule: a strong flash on less than a quarter of the field counts too", () => {
    const report = measureFlashes(film((s, x, y) => (x < 5 && y < 5 ? wave(s, 5) : 0.3)), FPS);
    expect(report.perSecond).toBeGreaterThanOrEqual(5);
  });
  it("counts one slow fade as half a flash and says when", () => {
    const { perSecond, at } = measureFlashes(film((s) => Math.min(0.7, 0.1 + s * 0.3)), FPS);
    expect(perSecond).toBe(0.5);
    expect(at[0]).toBeCloseTo(1 / 3, 1);
  });
});
