// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sampleContent } from "@/domain/invites";
import {
  createPainter,
  GIF_FRAMES,
  GIF_GOAL_BYTES,
  GifError,
  gifMoment,
  makeGif,
  MAX_GIF_BYTES,
  tableOf,
} from "./gif";
import { createGifRunner } from "./runner";

const content = sampleContent("wedding");
const fonts = { garamond: "serif", italiana: "serif" };
const PIXELS = 360 * 450;

type Fake = {
  draws: number[];
  disposed: number;
  fallback: () => void;
  noWebgl: boolean;
  onDraw: (n: number) => void;
  load: () => Promise<{ length: number; readable: number; poster: number } | null>;
};
const scene = vi.hoisted(() => ({ fake: null as unknown }) as { fake: Fake });
vi.mock("../scene/stage", () => ({
  createStage: (_: unknown, options: { onFallback: () => void }) => {
    if (scene.fake.noWebgl) throw new Error("no WebGL");
    scene.fake.fallback = options.onFallback;
    return {
      load: () => scene.fake.load(),
      draw: (t: number) => {
        scene.fake.draws.push(t);
        scene.fake.onDraw(scene.fake.draws.length);
      },
      dispose: () => scene.fake.disposed++,
    };
  },
}));

/** What the canvas gives back after each drawing. */
let picture: (t: number, data: Uint8ClampedArray) => void;
const flat = (t: number, data: Uint8ClampedArray) => data.fill(t < 1 ? 200 : 60);
let seed = 1;
/** Noise in 256 colours does not compress: the share of the picture it takes gives the weight of the file. */
const noise = (share: number) => (_: number, data: Uint8ClampedArray) => {
  for (let i = 0; i < data.length * share; i += 4) {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    data[i] = (seed >> 16) & 0xf0;
    data[i + 1] = (seed >> 12) & 0xf0;
  }
};

/** Reads the blocks of a GIF: enough to see what a mail program is told. */
function parse(data: Uint8Array) {
  const word = (at: number) => data[at]! | (data[at + 1]! << 8);
  const frames: { delay: number; dispose: number; clear: boolean; colors: number }[] = [];
  const names: string[] = [];
  let at = 13 + 3 * 2 ** ((data[10]! & 7) + 1);
  const skip = () => {
    while (data[at]! > 0) at += data[at]! + 1;
    at++;
  };
  let control = { delay: 0, dispose: 0, clear: false };
  while (data[at] !== 0x3b) {
    if (data[at] === 0x21 && data[at + 1] === 0xf9) {
      const flags = data[at + 3]!;
      control = { delay: word(at + 4), dispose: (flags >> 2) & 7, clear: (flags & 1) === 1 };
      at += 8;
    } else if (data[at] === 0x21) {
      names.push(new TextDecoder().decode(data.slice(at + 3, at + 14)));
      at += 2;
      skip();
    } else if (data[at] === 0x2c) {
      const flags = data[at + 9]!;
      const local = flags & 0x80 ? 2 ** ((flags & 7) + 1) : 0;
      frames.push({ ...control, colors: local });
      at += 11 + 3 * local;
      skip();
    } else throw new Error(`byte ${data[at]} at ${at}`);
  }
  return { width: word(6), height: word(8), names, frames, end: at === data.length - 1 };
}

const make = (extra: Partial<Parameters<typeof makeGif>[1]> = {}) =>
  makeGif(content, { fonts, signal: new AbortController().signal, ...extra });

beforeEach(() => {
  scene.fake = {
    draws: [],
    disposed: 0,
    fallback: () => {},
    noWebgl: false,
    onDraw: () => {},
    load: async () => ({ length: 9.5, readable: 5.5, poster: 8.6 }),
  };
  picture = flat;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: () => {},
    getImageData: () => {
      const data = new Uint8ClampedArray(PIXELS * 4);
      picture(scene.fake.draws.at(-1)!, data);
      return { data };
    },
  } as never);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("gifMoment", () => {
  it("starts closed, never goes back, and slows down to a stop in about 8 seconds", () => {
    const times = Array.from({ length: GIF_FRAMES }, (_, i) => gifMoment(i));
    expect(GIF_FRAMES).toBe(84);
    expect(times[0]).toBe(-0.5);
    times.slice(1).forEach((t, i) => expect(t).toBeGreaterThanOrEqual(times[i]!));
    expect(times.at(-1)).toBeCloseTo(7.3); // the latest `readable` of the six scenes
    expect(times.at(-1)! - times.at(-2)!).toBeLessThan(0.01);
  });
});

describe("makeGif", () => {
  it("makes a 360x450 GIF that plays once, and gives everything back", async () => {
    const progress: number[] = [];
    const file = await make({ onProgress: (done) => progress.push(done) });
    expect([file.name, file.type]).toEqual(["invito.gif", "image/gif"]);
    const data = new Uint8Array(await file.arrayBuffer());
    expect(new TextDecoder().decode(data.slice(0, 6))).toBe("GIF89a");
    const gif = parse(data);
    expect(gif).toMatchObject({ width: 360, height: 450, end: true });
    expect(gif.names).toEqual([]); // no NETSCAPE block: no repetition
    expect(gif.frames).toHaveLength(GIF_FRAMES);
    expect(gif.frames.every((f) => f.delay === 10 && f.dispose === 1)).toBe(true);
    expect(gif.frames.map((f) => f.clear)).toEqual(gif.frames.map((_, i) => i > 0));
    // five instants for the palette, then every frame once
    expect(scene.fake.draws).toHaveLength(5 + GIF_FRAMES);
    expect(scene.fake.draws.slice(5)).toEqual(gif.frames.map((_, i) => gifMoment(i)));
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(1);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(scene.fake.disposed).toBe(1);
  });

  it("over 1.5 MB uses fewer colours in between, and keeps a file up to 3 MB", async () => {
    picture = noise(0.2);
    const starts: number[] = [];
    const file = await make({ onProgress: (done) => done === 0 && starts.push(done) });
    expect(starts).toHaveLength(4); // the beginning, then three tries
    expect(file.size).toBeGreaterThan(GIF_GOAL_BYTES);
    expect(file.size).toBeLessThanOrEqual(MAX_GIF_BYTES);
    const { frames } = parse(new Uint8Array(await file.arrayBuffer()));
    expect(new Set(frames.slice(1, -1).map((f) => f.colors))).toEqual(new Set([64]));
    expect(frames.at(-1)!.colors).toBeGreaterThan(64);
  }, 20_000);

  it("over 3 MB says too big, without going on", async () => {
    picture = noise(1);
    await expect(make()).rejects.toMatchObject({ name: "GifError", reason: "too-big" });
    expect(scene.fake.draws.length).toBeLessThan(3 * GIF_FRAMES);
    expect(scene.fake.disposed).toBe(1);
  }, 20_000);

  it("stops at any time with the reason of the signal", async () => {
    const stop = new AbortController();
    scene.fake.onDraw = (n) => n === 10 && stop.abort(new DOMException("x", "AbortError"));
    await expect(make({ signal: stop.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(scene.fake.draws).toHaveLength(10);
    expect(scene.fake.disposed).toBe(1);
  });

  it("stops also while the scene never finishes loading", async () => {
    const stop = new AbortController();
    scene.fake.load = () => {
      setTimeout(() => stop.abort(new DOMException("x", "AbortError")), 5);
      return new Promise(() => {});
    };
    await expect(make({ signal: stop.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(scene.fake.disposed).toBe(1);
  });

  it("holds before a frame and goes on from the same one", async () => {
    let release = () => {};
    let asked = 0;
    const hold = () => {
      if (++asked !== 8) return undefined;
      return new Promise<void>((resolve) => (release = resolve));
    };
    const file = make({ hold });
    await vi.waitFor(() => expect(asked).toBe(8));
    const drawn = scene.fake.draws.length;
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(scene.fake.draws).toHaveLength(drawn);
    release();
    await file;
    expect(scene.fake.draws).toHaveLength(5 + GIF_FRAMES);
  });

  it("is lost, so it can start again, when the drawing context goes away", async () => {
    scene.fake.onDraw = (n) => {
      if (n !== 8) return;
      scene.fake.fallback();
      throw new Error("three.js without a context");
    };
    const error = await make().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GifError);
    expect(error).toMatchObject({ reason: "lost" });
    expect(scene.fake.disposed).toBe(1);
  });

  it("says unsupported without WebGL", async () => {
    scene.fake.noWebgl = true;
    await expect(make()).rejects.toMatchObject({ reason: "unsupported" });
  });
});

describe("createPainter", () => {
  const rgba = (...grays: number[]) => new Uint8ClampedArray(grays.flatMap((v) => [v, v, v, 255]));
  const table = tableOf([
    [0, 0, 0],
    [100, 100, 100],
    [108, 108, 108],
    [250, 250, 250],
  ]);
  const SAME = 4;

  it("paints the nearest colour, then only what changed", () => {
    const paint = createPainter(3);
    expect([...paint(rgba(2, 101, 251), table)]).toEqual([0, 1, 3]);
    expect([...paint(rgba(2, 251, 251), table)]).toEqual([SAME, 3, SAME]);
  });

  it("compares with what is on screen, also after a frame with another palette", () => {
    const paint = createPainter(2);
    paint(rgba(100, 100), tableOf([[104, 104, 104]]));
    // 104 is as near as 100 and 108; 109 has a better colour, but the step is not seen
    expect([...paint(rgba(104, 100), table)]).toEqual([SAME, 1]);
  });

  it("with `exact` leaves nothing that the palette can do better", () => {
    const start = tableOf([[106, 106, 106]]);
    const loose = createPainter(1);
    loose(rgba(106), start);
    expect([...loose(rgba(107), table)]).toEqual([SAME]);
    const exact = createPainter(1);
    exact(rgba(106), start);
    expect([...exact(rgba(108), table, true)]).toEqual([2]);
  });
});

describe("createGifRunner", () => {
  it("makes the GIF with the states of the video, without asking for a video encoder", async () => {
    const file = new File(["x"], "invito.gif");
    const make = vi.fn<typeof makeGif>(async () => file);
    const runner = createGifRunner({ fonts, make });
    runner.open(content);
    expect(runner.state()).toEqual({ phase: "preparing", percent: 0 });
    await vi.waitFor(() => expect(runner.state()).toEqual({ phase: "ready", file }));
    expect(make.mock.calls[0]![1]).toMatchObject({ fonts, hold: expect.any(Function) });
    runner.dispose();
  });

  it("tells why there is no GIF, and tries again after a loss", async () => {
    const make = vi
      .fn<typeof makeGif>()
      .mockRejectedValueOnce(new GifError("lost"))
      .mockRejectedValueOnce(new GifError("too-big"));
    const runner = createGifRunner({ fonts, make });
    runner.open(content);
    await vi.waitFor(() => expect(runner.state()).toEqual({ phase: "failed", reason: "too-big" }));
    expect(make).toHaveBeenCalledTimes(2);
    runner.dispose();
  });
});
