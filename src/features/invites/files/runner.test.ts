// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sampleContent } from "@/domain/invites";
import { VIDEO_SLOW_MS, VIDEO_STOP_MS, type VideoRunner, type VideoState } from "./runner";
import type { videoFormat } from "./encoder";
import type { VideoOptions } from "./video";

const invite = (firstName: string) =>
  sampleContent("wedding", { people: [{ firstName, category: "adult" }] });
const anna = invite("Anna");
const luca = invite("Luca");
const marta = invite("Marta");

type Work = {
  who: string;
  options: VideoOptions;
  finish: () => File;
  fail: (reason: string) => void;
  running: boolean;
};
let works: Work[];
let hidden: boolean;
let runner: VideoRunner;
/** Loaded again for every test: it remembers a weak phone until the page goes. */
let createVideoRunner: typeof import("./runner").createVideoRunner;
let seen: VideoState[];

const make = vi.fn((content: typeof anna, options: VideoOptions) => {
  return new Promise<File>((resolve, reject) => {
    const work: Work = {
      who: content.names[0]!,
      options,
      running: true,
      finish: () => {
        const file = new File(["x"], "invito.mp4");
        work.running = false;
        resolve(file);
        return file;
      },
      fail: (reason) => {
        work.running = false;
        reject(Object.assign(new Error(reason), { name: "VideoError", reason }));
      },
    };
    options.signal.addEventListener("abort", () => {
      work.running = false;
      reject(options.signal.reason);
    });
    works.push(work);
    expect(works.filter((w) => w.running)).toHaveLength(1); // one at a time, always
  });
});
const settle = () => vi.advanceTimersByTimeAsync(0);
const show = async (visible: boolean) => {
  hidden = !visible;
  document.dispatchEvent(new Event("visibilitychange"));
  await settle();
};
const FULL = { codec: "avc1.640028", width: 1080, height: 1350 };
const LIGHT = { codec: "avc1.42e01f", width: 720, height: 900 };
const start = (format: typeof videoFormat = async (light) => (light ? LIGHT : FULL)) => {
  runner = createVideoRunner({ fonts: { garamond: "serif", italiana: "serif" }, make, format });
  runner.subscribe(() => seen.push(runner.state()));
};

beforeEach(async () => {
  vi.resetModules();
  ({ createVideoRunner } = await import("./runner"));
  vi.useFakeTimers();
  works = [];
  hidden = false;
  seen = [];
  make.mockClear();
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  start();
});
afterEach(() => {
  runner.dispose();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("createVideoRunner", () => {
  it("goes from idle to ready, with whole percents that never reach 100 before the file", async () => {
    expect(runner.state()).toEqual({ phase: "idle" });
    runner.open(anna);
    await settle();
    works[0]!.options.onProgress!(0.404);
    works[0]!.options.onProgress!(0.405);
    works[0]!.options.onProgress!(1);
    const file = works[0]!.finish();
    await settle();
    expect(seen).toEqual([
      { phase: "preparing", percent: 0 },
      { phase: "preparing", percent: 40 },
      { phase: "preparing", percent: 99 },
      { phase: "ready", file },
    ]);
    runner.open(invite("Anna")); // same invitation: same file
    expect(runner.state()).toEqual({ phase: "ready", file });
    expect(works).toHaveLength(1);
  });

  it("prepares the next one only after the first, and opens it ready", async () => {
    runner.open(anna);
    runner.ahead(luca);
    await settle();
    expect(works.map((w) => w.who)).toEqual(["Anna"]);
    works[0]!.finish();
    await settle();
    expect(works.map((w) => w.who)).toEqual(["Anna", "Luca"]);
    expect(runner.state().phase).toBe("ready");
    const file = works[1]!.finish();
    await settle();
    runner.open(luca);
    expect(runner.state()).toEqual({ phase: "ready", file });
  });

  it("says a video is being made, the one ahead included, until both are done", async () => {
    const heard: boolean[] = [];
    runner.subscribe(() => heard.push(runner.working()));
    expect(runner.working()).toBe(false);
    runner.open(anna);
    await settle();
    works[0]!.finish();
    await settle();
    expect([runner.state().phase, heard.at(-1)]).toEqual(["ready", false]);
    runner.ahead(luca);
    expect(heard.at(-1)).toBe(true);
    await settle();
    works[1]!.finish();
    await settle();
    expect(heard.at(-1)).toBe(false);
    runner.open(luca);
    expect([runner.state().phase, runner.working()]).toEqual(["ready", false]);
  });

  it("adopts the one being prepared, with its progress", async () => {
    runner.open(anna);
    runner.ahead(luca);
    await settle();
    works[0]!.finish();
    await settle();
    works[1]!.options.onProgress!(0.5);
    runner.open(luca);
    expect(runner.state()).toEqual({ phase: "preparing", percent: 50 });
    expect(works).toHaveLength(2);
  });

  it("drops the work of the others when another invitation opens", async () => {
    runner.open(anna);
    runner.ahead(luca);
    await settle();
    runner.open(marta);
    await settle();
    expect(works.map((w) => [w.who, w.running])).toEqual([
      ["Anna", false],
      ["Marta", true],
    ]);
    works[1]!.finish();
    await settle();
    expect(works).toHaveLength(2);
  });

  it("does not start while hidden, and hands the hold to the work", async () => {
    hidden = true;
    runner.open(anna);
    await settle();
    expect(works).toHaveLength(0);
    await show(true);
    expect(works).toHaveLength(1);
    const { hold } = works[0]!.options;
    expect(hold!()).toBeUndefined();
    hidden = true;
    const gone = vi.fn();
    void hold!()!.then(gone);
    await settle();
    expect(gone).not.toHaveBeenCalled();
    await show(true);
    expect(gone).toHaveBeenCalled();
  });

  it("starts again by itself when the phone took the work in the background, every time", async () => {
    runner.open(anna);
    await settle();
    for (let i = 0; i < 5; i++) {
      await show(false);
      works[i]!.fail("lost");
      await settle();
      expect(works).toHaveLength(i + 1); // still hidden
      await show(true);
      expect(works).toHaveLength(i + 2);
    }
    works[5]!.finish();
    await settle();
    expect(runner.state().phase).toBe("ready");
    expect(seen.some((s) => s.phase === "failed")).toBe(false);
  });

  it("gives up after a full one and three light ones lost in view", async () => {
    runner.open(anna);
    for (let i = 0; i < 4; i++) {
      await settle();
      works[i]!.fail("lost");
    }
    await settle();
    expect(runner.state()).toEqual({ phase: "failed", reason: "error" });
    expect(works).toHaveLength(4);
  });

  it.each([
    ["heavy", LIGHT],
    ["lost", LIGHT],
    ["too-big", FULL],
    ["TypeError", FULL],
  ])(
    "after %s of the full size it makes the light one; the next sheet remembers only a weak phone",
    async (reason, after) => {
      runner.open(anna);
      await settle();
      expect(works[0]!.options.format).toEqual(FULL);
      works[0]!.fail(reason);
      await settle();
      expect(works[1]!.options.format).toEqual(LIGHT);
      works[1]!.finish();
      await settle();
      expect(runner.state().phase).toBe("ready");
      runner.dispose();
      start();
      runner.open(luca);
      await settle();
      expect(works[2]!.options.format).toEqual(after);
    },
  );

  it("a music that does not load fails at once, at no smaller size", async () => {
    make.mockRejectedValueOnce(Object.assign(new Error("x"), { name: "MusicError" }));
    runner.open(anna);
    await settle();
    expect(runner.state()).toEqual({ phase: "failed", reason: "error" });
    expect(make).toHaveBeenCalledTimes(1);
  });

  it("with the page away meanwhile, the music is asked for again", async () => {
    make.mockImplementationOnce(async () => {
      await show(false);
      throw Object.assign(new Error("x"), { name: "MusicError" });
    });
    runner.open(anna);
    await settle();
    await show(true);
    expect(works).toHaveLength(1);
    expect(works[0]!.options.format).toEqual(FULL);
  });

  it("the light one starts with the whole time and all its tries", async () => {
    runner.open(anna);
    await vi.advanceTimersByTimeAsync(VIDEO_STOP_MS - 1000);
    expect(runner.state()).toMatchObject({ slow: true });
    works[0]!.fail("lost");
    await settle();
    expect(runner.state()).toEqual({ phase: "preparing", percent: 0 });
    await vi.advanceTimersByTimeAsync(VIDEO_SLOW_MS - 1000);
    works[1]!.fail("lost");
    await settle();
    works[2]!.fail("lost");
    await settle();
    expect(runner.state().phase).toBe("preparing");
    works[3]!.fail("lost");
    await settle();
    expect(runner.state()).toEqual({ phase: "failed", reason: "error" });
  });

  it("without WebGL it does not try the light one", async () => {
    runner.open(anna);
    await settle();
    works[0]!.fail("unsupported");
    await settle();
    expect(runner.state()).toEqual({ phase: "failed", reason: "unsupported" });
    expect(works).toHaveLength(1);
  });

  it("goes back to the full size where there is no light one", async () => {
    start(async (light) => (light ? null : FULL));
    runner.open(anna);
    await settle();
    works[0]!.fail("lost");
    await settle();
    expect(works[1]!.options.format).toEqual(FULL);
    works[1]!.finish();
    await settle();
    expect(runner.state().phase).toBe("ready");
  });

  it("a full size lost in the background stays full", async () => {
    runner.open(anna);
    await settle();
    await show(false);
    works[0]!.fail("lost");
    await settle();
    await show(true);
    expect(works[1]!.options.format).toEqual(FULL);
  });

  it("after 60 s of work, not counting the hidden time, says it is slow and goes on to the file", async () => {
    runner.open(anna);
    await vi.advanceTimersByTimeAsync(VIDEO_SLOW_MS / 2);
    await show(false);
    await vi.advanceTimersByTimeAsync(VIDEO_STOP_MS * 2);
    await show(true);
    await vi.advanceTimersByTimeAsync(VIDEO_SLOW_MS / 2 - 1000);
    expect(runner.state()).toEqual({ phase: "preparing", percent: 0 });
    await vi.advanceTimersByTimeAsync(2000);
    expect(runner.state()).toEqual({ phase: "preparing", percent: 0, slow: true });
    expect(works[0]!.running).toBe(true);
    works[0]!.options.onProgress!(0.7);
    expect(runner.state()).toEqual({ phase: "preparing", percent: 70, slow: true });
    const file = works[0]!.finish();
    await settle();
    expect(runner.state()).toEqual({ phase: "ready", file });
  });

  it("a slow one the phone took away starts again as a new one, not slow", async () => {
    runner.open(anna);
    await vi.advanceTimersByTimeAsync(VIDEO_SLOW_MS + 1000);
    await show(false);
    works[0]!.fail("lost");
    await settle();
    await show(true);
    expect(runner.state()).toEqual({ phase: "preparing", percent: 0 });
  });

  it("stops for good after five minutes of work, and can try again", async () => {
    runner.open(anna);
    await vi.advanceTimersByTimeAsync(VIDEO_STOP_MS - 1000);
    expect(runner.state().phase).toBe("preparing");
    await vi.advanceTimersByTimeAsync(2000);
    expect(runner.state()).toEqual({ phase: "failed", reason: "too-slow" });
    expect(works[0]!.running).toBe(false);
    runner.open(anna);
    expect(runner.state()).toEqual({ phase: "preparing", percent: 0 });
    await settle();
    works[1]!.finish();
    await settle();
    expect(runner.state().phase).toBe("ready");
  });

  it("cancels at once and says nothing about a failure", async () => {
    runner.open(anna);
    runner.ahead(luca);
    await settle();
    runner.cancel();
    expect(runner.state()).toEqual({ phase: "idle" });
    await settle();
    expect(works.map((w) => w.running)).toEqual([false]);
    expect(seen.map((s) => s.phase)).toEqual(["preparing", "idle"]);
  });

  it.each([
    ["unsupported", "unsupported"],
    ["too-big", "too-big"],
    ["anything", "error"],
  ])("tells %s as %s", async (reason, told) => {
    start(async () => LIGHT);
    runner.open(anna);
    await settle();
    works[0]!.fail(reason);
    await settle();
    expect(runner.state()).toEqual({ phase: "failed", reason: told });
  });

  it("says unsupported without a format", async () => {
    start(async () => null);
    runner.open(anna);
    await settle();
    expect(runner.state()).toEqual({ phase: "failed", reason: "unsupported" });
    expect(make).not.toHaveBeenCalled();
  });

  it("asks for the format again when the page was hidden meanwhile", async () => {
    const format = vi.fn<typeof videoFormat>(async () => FULL);
    format.mockImplementationOnce(async () => {
      await show(false);
      return null;
    });
    start(format);
    runner.open(anna);
    await settle();
    await show(true);
    expect(format).toHaveBeenCalledTimes(2);
    expect(works).toHaveLength(1);
  });

  it("keeps the screen on only while it works", async () => {
    const release = vi.fn(async () => {});
    const request = vi.fn(async () => ({ release }));
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
    try {
      runner.open(anna);
      await settle();
      expect(request).toHaveBeenCalledTimes(1);
      await show(false);
      await show(true); // the system took it back
      expect(request).toHaveBeenCalledTimes(2);
      works[0]!.finish();
      await settle();
      expect(release).toHaveBeenCalled();
      await show(true);
      expect(request).toHaveBeenCalledTimes(2);
    } finally {
      Reflect.deleteProperty(navigator, "wakeLock");
    }
  });

  it("dispose stops the work and leaves no timer", async () => {
    runner.open(anna);
    await settle();
    runner.dispose();
    await settle();
    expect(works[0]!.running).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
