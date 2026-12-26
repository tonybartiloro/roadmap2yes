import type { Palette } from "gifenc";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createGifWriter, screenOf, tableOf } from "./gif-writer";

/** The pictures as a real decoder (libvips) shows them, each over the ones before: three bytes a pixel. */
async function shown(gif: Uint8Array): Promise<{ delays: number[]; at: (page: number) => Buffer }> {
  const image = sharp(gif, { animated: true });
  const { pages = 1, pageHeight, width, height, delay = [] } = await image.metadata();
  const rows = pageHeight ?? height!;
  const data = await image.removeAlpha().raw().toBuffer();
  const size = width! * rows * 3;
  expect(data.length).toBe(size * pages);
  return { delays: delay, at: (page) => data.subarray(page * size, (page + 1) * size) };
}

let seed = 7;
const random = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) >> 8;
const greys: Palette = Array.from({ length: 255 }, (_, i) => [i, i, i]);
const rgba = (grey: readonly number[]) =>
  new Uint8ClampedArray(grey.flatMap((v) => [v, v, v, 255]));
const greyOf = (data: Buffer) => Array.from({ length: data.length / 3 }, (_, i) => data[i * 3]!);

describe("createGifWriter", () => {
  it("noise long enough to fill the dictionary many times is read back as it was painted", async () => {
    const [w, h] = [160, 120];
    const screen = screenOf(w * h);
    const gif = createGifWriter(w, h, greys);
    const seen: number[][] = [];
    for (let n = 0; n < 3; n++) {
      const frame = Array.from({ length: w * h }, () => random() % 255);
      gif.frame(rgba(frame), tableOf(greys), screen, 120, n * 20);
      seen.push(Array.from({ length: w * h }, (_, i) => screen.colors[i * 3]!));
      // never further than asked; the table of 5-6-5 bits and the "hardly changed" margin add a few steps
      const far = Math.max(...frame.map((v, i) => Math.abs(v - screen.colors[i * 3]!)));
      expect(far).toBeLessThanOrEqual((n * 20) / Math.sqrt(3) + 5);
    }
    const file = await shown(gif.finish());
    expect(file.delays).toEqual([120, 120, 120]);
    seen.forEach((frame, n) => expect(greyOf(file.at(n))).toEqual(frame));
  });

  it("reads back with every size of palette", async () => {
    for (const colors of [2, 3, 31, 63, 64, 127, 255]) {
      const palette: Palette = Array.from({ length: colors }, (_, i) => {
        const v = Math.round((i * 255) / (colors - 1));
        return [v, v, v];
      });
      const [w, h] = [90, 70];
      const screen = screenOf(w * h);
      const gif = createGifWriter(w, h, greys);
      gif.frame(rgba(Array.from({ length: w * h }, () => 128)), tableOf(greys), screen, 120, 0);
      gif.frame(
        rgba(Array.from({ length: w * h }, () => random() % 256)),
        tableOf(palette),
        screen,
        120,
        0,
      );
      const file = await shown(gif.finish());
      expect(file.at(1).equals(Buffer.from(screen.colors)), `${colors} colours`).toBe(true);
    }
  });

  it("paints a band at its place, with the nearest of its 256 colours, over what was there", async () => {
    const [w, h] = [40, 30];
    const gif = createGifWriter(w, h, greys);
    gif.frame(
      rgba(Array.from({ length: w * h }, () => 200)),
      tableOf(greys),
      screenOf(w * h),
      120,
      0,
    );
    const all: Palette = Array.from({ length: 256 }, (_, i) => [i, 255 - i, 9]);
    const band = new Uint8ClampedArray(
      Array.from({ length: w * 10 }, (_, i) => [i % 256, 255 - (i % 256), 9, 255]).flat(),
    );
    gif.band(band, all, 20, 20);
    const file = await shown(gif.finish());
    const end = file.at(1);
    // above the band the first picture stays, in the colour nearest to 200 for a table of 5-6-5 bits
    expect(end.subarray(0, w * 20 * 3).equals(file.at(0).subarray(0, w * 20 * 3))).toBe(true);
    expect(Math.abs(end[0]! - 200)).toBeLessThanOrEqual(4);
    for (let i = 0; i < w * 10; i++)
      expect([...end.subarray((w * 20 + i) * 3, (w * 20 + i) * 3 + 3)]).toEqual([
        i % 256,
        255 - (i % 256),
        9,
      ]);
    expect(file.delays).toEqual([120, 20]);
  });

  it("a loss makes the file lighter; a still picture costs next to nothing", () => {
    const [w, h] = [200, 200];
    const slope = (shift: number) =>
      rgba(Array.from({ length: w * h }, (_, i) => ((i % w) + shift + (random() % 9)) % 240));
    const first = slope(0);
    const second = slope(40);
    const weigh = (loss: number) => {
      const gif = createGifWriter(w, h, greys);
      const screen = screenOf(w * h);
      gif.frame(first, tableOf(greys), screen, 120, loss);
      const before = gif.size();
      gif.frame(second, tableOf(greys), screen, 120, loss);
      const moved = gif.size();
      gif.frame(second, tableOf(greys), screen, 120, 0);
      return { moved: moved - before, still: gif.size() - moved };
    };
    expect(weigh(20).moved).toBeLessThan(weigh(0).moved * 0.75);
    expect(weigh(0).still).toBeLessThan(1500);
  });
});
