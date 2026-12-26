// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sampleContent } from "@/domain/invites";
import {
  GIF_BANDS,
  GIF_FRAMES,
  GIF_HEIGHT,
  GIF_WIDTH,
  GifError,
  gifMoment,
  makeGif,
  MAX_GIF_BYTES,
} from "./gif";
import { isInviteGif } from "../email/gif-check";
import { createGifRunner } from "./runner";

const content = sampleContent("wedding");
const fonts = { garamond: "serif", italiana: "serif" };
const PIXELS = GIF_WIDTH * GIF_HEIGHT;
/** Drawings the palettes are made from. */
const SAMPLES = 11;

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
    expect(GIF_FRAMES).toBe(70);
    expect(times[0]).toBe(-0.5);
    times.slice(1).forEach((t, i) => expect(t).toBeGreaterThanOrEqual(times[i]!));
    expect(times.at(-1)).toBeCloseTo(7.3); // the latest `readable` of the six scenes
    expect(times.at(-1)! - times.at(-2)!).toBeLessThan(0.01);
  });
});

describe("makeGif", () => {
  it("makes a 600x750 GIF that plays once, its end in bands, and gives everything back", async () => {
    const progress: number[] = [];
    const file = await make({ onProgress: (done) => progress.push(done) });
    expect([file.name, file.type]).toEqual(["invito.gif", "image/gif"]);
    const data = new Uint8Array(await file.arrayBuffer());
    expect(new TextDecoder().decode(data.slice(0, 6))).toBe("GIF89a");
    const gif = parse(data);
    expect(gif).toMatchObject({ width: 600, height: 750, end: true });
    expect(isInviteGif(data)).toBe(true); // what the server asks
    expect(gif.names).toEqual([]); // no NETSCAPE block: no repetition
    const moving = gif.frames.slice(0, GIF_FRAMES - 1);
    const bands = gif.frames.slice(GIF_FRAMES - 1);
    expect(bands).toHaveLength(GIF_BANDS);
    expect(moving.every((f) => f.delay === 12 && f.dispose === 1)).toBe(true);
    expect(moving.map((f) => f.clear)).toEqual(moving.map((_, i) => i > 0));
    expect(bands.every((f) => f.delay === 2 && f.dispose === 1 && !f.clear)).toBe(true);
    // the instants for the palettes, then every frame once
    expect(scene.fake.draws).toHaveLength(SAMPLES + GIF_FRAMES);
    expect(scene.fake.draws.slice(SAMPLES)).toEqual(
      Array.from({ length: GIF_FRAMES }, (_, i) => gifMoment(i)),
    );
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(1);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(scene.fake.disposed).toBe(1);
  });

  it("too heavy: tries again lighter, from the same samples, and keeps a file up to 4 MB", async () => {
    picture = noise(0.1);
    const starts: number[] = [];
    const file = await make({ onProgress: (done) => done === 0 && starts.push(done) });
    expect(starts.length).toBeGreaterThan(2); // the beginning, then more than one try
    expect(file.size).toBeLessThanOrEqual(MAX_GIF_BYTES);
    const { frames } = parse(new Uint8Array(await file.arrayBuffer()));
    expect(frames).toHaveLength(GIF_FRAMES - 1 + GIF_BANDS);
    // the end keeps all its colours: the noise is in its first band
    expect(frames.at(-GIF_BANDS)!.colors).toBe(256);
    expect(scene.fake.draws.filter((t) => t === gifMoment(7)).length).toBe(starts.length);
  }, 60_000);

  it("over 4 MB says too big, without going on", async () => {
    picture = noise(1);
    await expect(make()).rejects.toMatchObject({ name: "GifError", reason: "too-big" });
    expect(scene.fake.draws.length).toBeLessThan(4 * GIF_FRAMES);
    expect(scene.fake.disposed).toBe(1);
  }, 60_000);

  it("stops at any time with the reason of the signal", async () => {
    const stop = new AbortController();
    scene.fake.onDraw = (n) => n === SAMPLES + 5 && stop.abort(new DOMException("x", "AbortError"));
    await expect(make({ signal: stop.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(scene.fake.draws).toHaveLength(SAMPLES + 5);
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
    const at = 30; // while it writes: after the samples and their palettes
    const hold = () => {
      if (++asked !== at) return undefined;
      return new Promise<void>((resolve) => (release = resolve));
    };
    const file = make({ hold });
    await vi.waitFor(() => expect(asked).toBe(at));
    const drawn = scene.fake.draws.length;
    expect(drawn).toBeGreaterThan(SAMPLES);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(scene.fake.draws).toHaveLength(drawn);
    release();
    await file;
    expect(scene.fake.draws).toHaveLength(SAMPLES + GIF_FRAMES);
  });

  it("is lost, so it can start again, when the drawing context goes away", async () => {
    scene.fake.onDraw = (n) => {
      if (n !== SAMPLES + 5) return;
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
