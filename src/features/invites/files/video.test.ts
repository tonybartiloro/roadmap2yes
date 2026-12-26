// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { Muxer } from "mp4-muxer";
import { sampleContent } from "@/domain/invites";
import { VIDEO_LEAD } from "./encoder";
import { forVideo, readMusic } from "./music";
import { frameCount, makeVideo, MAX_VIDEO_BYTES, moment, VideoError } from "./video";

const LENGTH = 1;
const COUNT = frameCount(LENGTH);
const content = sampleContent("wedding");
const fonts = { garamond: "serif", italiana: "serif" };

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

let chunkBytes: number;
let bitrates: number[];
let live: { encoders: number; frames: number };
let mute: boolean;
let encoders: FakeEncoder[];

class FakeFrame {
  timestamp: number;
  constructor(_: unknown, init: VideoFrameInit) {
    expect(init.alpha).toBeUndefined(); // "discard" crashes WebKit
    this.timestamp = init.timestamp!;
    live.frames++;
  }
  close() {
    live.frames--;
  }
}
class FakeChunk {}
class FakeEncoder {
  state = "unconfigured";
  encodeQueueSize = 0;
  first = true;
  constructor(readonly init: VideoEncoderInit) {
    live.encoders++;
    encoders.push(this);
  }
  configure(config: VideoEncoderConfig) {
    this.state = "configured";
    bitrates.push(config.bitrate!);
  }
  encode(frame: FakeFrame, { keyFrame }: { keyFrame: boolean }) {
    if (this.state !== "configured") throw new DOMException("closed", "InvalidStateError");
    if (mute) {
      this.encodeQueueSize++;
      return;
    }
    const chunk = Object.assign(new FakeChunk(), {
      type: keyFrame ? "key" : "delta",
      timestamp: frame.timestamp,
      duration: 33_333,
      byteLength: chunkBytes,
      copyTo: () => {},
    });
    const decoderConfig = { codec: "avc1.42e01f", description: new Uint8Array([1, 66, 224, 31]) };
    this.init.output(chunk as never, (this.first ? { decoderConfig } : {}) as never);
    this.first = false;
  }
  flush = async () => {};
  close() {
    this.state = "closed";
    live.encoders--;
  }
}

const FULL = { codec: "avc1.640028", width: 1080, height: 1350 };
const LIGHT = { codec: "avc1.42e01f", width: 720, height: 900 };
const make = (extra: Partial<Parameters<typeof makeVideo>[1]> = {}) =>
  makeVideo(content, {
    format: FULL,
    fonts,
    signal: new AbortController().signal,
    ...extra,
  });
const nothingLeft = () => {
  expect(live).toEqual({ encoders: 0, frames: 0 });
  expect(scene.fake.disposed).toBe(1);
};

beforeEach(() => {
  scene.fake = {
    draws: [],
    disposed: 0,
    fallback: () => {},
    noWebgl: false,
    onDraw: () => {},
    load: async () => ({ length: LENGTH, readable: 0.5, poster: 0.5 }),
  };
  chunkBytes = 100;
  bitrates = [];
  live = { encoders: 0, frames: 0 };
  mute = false;
  encoders = [];
  vi.stubGlobal("VideoEncoder", FakeEncoder);
  vi.stubGlobal("VideoFrame", FakeFrame);
  vi.stubGlobal("EncodedVideoChunk", FakeChunk);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("moment", () => {
  it("starts closed, never goes back, and the last two seconds are still", () => {
    const times = Array.from({ length: frameCount(9.5) }, (_, i) => moment(i, 9.5));
    expect(times).toHaveLength(369); // 12.3 s
    expect(times[0]).toBe(-0.8);
    times.slice(1).forEach((t, i) => expect(t).toBeGreaterThanOrEqual(times[i]!));
    // every scene has its poster, settled and readable, at 8.6
    expect(new Set(times.slice(-60))).toEqual(new Set([9]));
  });
});

describe("makeVideo", () => {
  it("makes one MP4 with the index first, draws every frame once and gives everything back", async () => {
    const progress: number[] = [];
    const file = await make({ onProgress: (done) => progress.push(done) });
    expect([file.name, file.type]).toEqual(["invito.mp4", "video/mp4"]);
    const text = new TextDecoder("latin1").decode(await file.arrayBuffer());
    expect(text.slice(4, 8)).toBe("ftyp");
    expect(text.indexOf("moov")).toBeLessThan(text.indexOf("mdat"));
    expect(text).not.toContain("soun"); // no sound track
    expect(scene.fake.draws).toEqual(Array.from({ length: COUNT }, (_, i) => moment(i, LENGTH)));
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(1);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    nothingLeft();
  });

  it("with music there is a sound track, that ends with the pictures", async () => {
    const bytes = new Uint8Array(readFileSync("public/musica/canone.m4a")).buffer;
    const music = forVideo(readMusic(bytes), VIDEO_LEAD);
    const add = vi.spyOn(Muxer.prototype, "addAudioChunkRaw");
    const file = await make({ music });
    const text = new TextDecoder("latin1").decode(await file.arrayBuffer());
    expect([text.includes("soun"), text.includes("mp4a"), text.includes("avc1")]).toEqual([
      true,
      true,
      true,
    ]);
    expect(text.indexOf("moov")).toBeLessThan(text.indexOf("mdat"));
    const times = add.mock.calls.map((call) => call[2] / 1e6);
    expect(times[0]).toBe(0);
    expect(times.at(-1)).toBeLessThan(COUNT / 30);
    expect(times.at(-1)).toBeGreaterThan(COUNT / 30 - 0.1);
    expect(scene.fake.draws).toHaveLength(COUNT);
    nothingLeft();
    add.mockRestore();
  });

  it("over 15 MB it starts again once at 5 Mbit/s, then says too big", async () => {
    chunkBytes = MAX_VIDEO_BYTES / 10;
    await expect(make()).rejects.toMatchObject({ name: "VideoError", reason: "too-big" });
    expect(bitrates).toEqual([8e6, 5e6]);
    bitrates = [];
    await expect(make({ format: LIGHT })).rejects.toMatchObject({ reason: "too-big" });
    expect(bitrates).toEqual([4e6, 3e6]);
    scene.fake.disposed = 1;
    // it does not go on once the limit is passed
    expect(scene.fake.draws.length).toBeLessThan(COUNT);
    nothingLeft();
  });

  it("stops at any time with the reason of the signal", async () => {
    const stop = new AbortController();
    scene.fake.onDraw = (n) => n === 10 && stop.abort(new DOMException("x", "AbortError"));
    await expect(make({ signal: stop.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(scene.fake.draws).toHaveLength(10);
    nothingLeft();
  });

  it("stops also while the scene never finishes loading", async () => {
    const stop = new AbortController();
    scene.fake.load = () => {
      setTimeout(() => stop.abort(new DOMException("x", "AbortError")), 5);
      return new Promise(() => {});
    };
    await expect(make({ signal: stop.signal })).rejects.toMatchObject({ name: "AbortError" });
    nothingLeft();
  });

  it("holds before a frame and goes on from the same one", async () => {
    let release = () => {};
    let asked = 0;
    const hold = () => {
      if (++asked !== 5) return undefined;
      return new Promise<void>((resolve) => (release = resolve));
    };
    const file = make({ hold });
    await vi.waitFor(() => expect(asked).toBe(5));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(scene.fake.draws).toHaveLength(4);
    release();
    await file;
    expect(scene.fake.draws).toHaveLength(COUNT);
  });

  it.each([
    [
      "the encoder is closed by the system",
      () => encoders[0]!.init.error(new DOMException("reclaimed")),
    ],
    ["the drawing context goes away", () => scene.fake.fallback()],
    ["the encoder closes without a word", () => encoders[0]!.close()],
  ])("is lost, so it can start again, when %s", async (_, breakIt) => {
    scene.fake.onDraw = (n) => n === 8 && breakIt();
    const error = await make().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(VideoError);
    expect(error).toMatchObject({ reason: "lost" });
    nothingLeft();
  });

  it("is lost when the encoder is silent for 5 s", async () => {
    mute = true;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const result = make().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(5100);
    expect(await result).toMatchObject({ reason: "lost" });
    nothingLeft();
  });

  it("leaves the full size to faster phones: over 40 s for the whole video it stops early, the light one goes on", async () => {
    const now = vi.spyOn(performance, "now");
    let clock = 0;
    now.mockImplementation(() => clock);
    scene.fake.onDraw = () => (clock += 40_000 / COUNT + 5);
    await expect(make()).rejects.toMatchObject({ reason: "heavy" });
    expect(scene.fake.draws).toHaveLength(90);
    nothingLeft();
    scene.fake.disposed = 0;
    expect((await make({ format: LIGHT })).name).toBe("invito.mp4");
    // the time with the page hidden does not count
    scene.fake.onDraw = () => {};
    let asked = 0;
    const file = await make({
      hold: () =>
        ++asked === 5 ? Promise.resolve().then(() => void (clock += 100_000)) : undefined,
    });
    expect(file.name).toBe("invito.mp4");
    now.mockRestore();
  });

  it("says unsupported without WebGL", async () => {
    scene.fake.noWebgl = true;
    await expect(make()).rejects.toMatchObject({ reason: "unsupported" });
    expect(live.encoders).toBe(0);
  });
});
