// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sampleContent } from "@/domain/invites";
import type { StageOptions } from "../scene/stage";
import { createInvitePlayer, motionChoice } from "./player";

const fonts = { garamond: "serif", italiana: "serif" };
const wedding = sampleContent("wedding");
const party = sampleContent("party");

type Loaded = { length: number; readable: number; poster: number };
type Load = { resolve: (value: Loaded | null) => void; reject: (e: Error) => void };
let loads: Load[];
let drawn: number[];
let times: number[];
let disposed: number;
let options: StageOptions;
const stage = {
  load: () => new Promise<Loaded | null>((resolve, reject) => loads.push({ resolve, reject })),
  draw: (t: number, time: number) => void (drawn.push(t), times.push(time)),
  resize: () => {},
  stats: () => ({ textures: 0, geometries: 0, drawCalls: 0, quality: { density: 1, bloom: false } }),
  dispose: () => void disposed++,
};
const engine = async () => ({
  createStage: (_canvas: HTMLCanvasElement, given: StageOptions) => {
    options = given;
    return stage;
  },
});

/** Time moves only by hand: 50 ms per frame. */
let frames: Map<number, FrameRequestCallback>;
let now: number;
let nextId: number;
const step = (count: number) => {
  for (let i = 0; i < count; i++) {
    now += 50;
    const due = [...frames.values()];
    frames.clear();
    for (const frame of due) frame(now);
  }
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  loads = [];
  drawn = [];
  times = [];
  disposed = 0;
  frames = new Map();
  now = 0;
  nextId = 0;
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => (frames.set(++nextId, f), nextId));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.spyOn(performance, "now").mockImplementation(() => now);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup(over: Partial<Parameters<typeof createInvitePlayer>[1]> = {}) {
  const calls = { onReady: vi.fn(), onReadable: vi.fn(), onEnd: vi.fn(), onFail: vi.fn() };
  const host = document.createElement("div");
  return { ...calls, host, player: createInvitePlayer(host, { fonts, engine, ...calls, ...over }) };
}

describe("player", () => {
  it("shows it closed, plays it once and stands on the last frame", async () => {
    const { player, host, onReady, onEnd } = setup();
    player.show(wedding);
    await settle();
    expect(host.querySelectorAll("canvas")).toHaveLength(1);
    loads[0]!.resolve({ length: 1, readable: 0.6, poster: 0.9 });
    await settle();
    expect(onReady).toHaveBeenCalledOnce();
    player.idle();
    step(3);
    expect(new Set(drawn)).toEqual(new Set([-1]));
    player.play();
    step(40);
    expect(drawn.at(-1)).toBe(1);
    expect(onEnd).toHaveBeenCalledOnce();
  });
  it("draws nothing between ready and shown, and starts from the first instant", async () => {
    const { player } = setup();
    player.show(wedding);
    player.idle();
    await settle();
    loads[0]!.resolve({ length: 10, readable: 6, poster: 9 });
    await settle();
    step(20);
    expect(drawn).toEqual([]);
    expect(frames.size).toBe(0);
    now += 60_000;
    player.idle();
    step(1);
    expect(drawn).toEqual([-1]);
    expect(times.at(-1)).toBeCloseTo(0.05);
    // the next invitation is loaded behind the loading too
    player.show(party);
    await settle();
    loads[1]!.resolve({ length: 10, readable: 6, poster: 9 });
    await settle();
    step(5);
    expect(drawn).toEqual([-1]);
  });
  it("says when it can be read, once per play, and goes on to the end", async () => {
    const { player, onReadable, onEnd } = setup();
    player.show(wedding);
    await settle();
    loads[0]!.resolve({ length: 1, readable: 0.6, poster: 0.9 });
    await settle();
    player.play();
    step(11);
    expect(onReadable).not.toHaveBeenCalled();
    step(3);
    expect(onReadable).toHaveBeenCalledOnce();
    expect(onEnd).not.toHaveBeenCalled();
    step(20);
    expect(drawn.at(-1)).toBe(1);
    expect(onReadable).toHaveBeenCalledOnce();
    expect(onEnd).toHaveBeenCalledOnce();
    player.play();
    step(40);
    expect(onReadable).toHaveBeenCalledTimes(2);
  });
  it("does not jump ahead after a pause", async () => {
    const { player } = setup();
    player.show(wedding);
    await settle();
    loads[0]!.resolve({ length: 10, readable: 6, poster: 9 });
    await settle();
    player.play();
    now += 60_000;
    step(1);
    expect(drawn.at(-1)).toBeCloseTo(0.1);
  });
  it("ignores an invitation that arrives after another was asked for", async () => {
    const { player, onReady } = setup();
    player.show(wedding);
    await settle();
    player.show(party);
    await settle();
    loads[0]!.resolve({ length: 1, readable: 1, poster: 1 });
    await settle();
    expect(onReady).not.toHaveBeenCalled();
    loads[1]!.resolve({ length: 1, readable: 1, poster: 1 });
    await settle();
    expect(onReady).toHaveBeenCalledOnce();
  });
  it.each([
    ["no WebGL", { engine: async () => ({ createStage: () => { throw new Error("no WebGL"); } }) }],
    ["engine not downloaded", { engine: () => Promise.reject(new Error("network")) }],
  ])("fails once and leaves nothing: %s", async (_name, over) => {
    const { player, host, onFail } = setup(over);
    player.show(wedding);
    await settle();
    expect(onFail).toHaveBeenCalledOnce();
    expect(host.childElementCount).toBe(0);
    player.play();
    expect(frames.size).toBe(0);
  });
  it("fails when the context is lost or a scene breaks; a disposed player says nothing", async () => {
    const lost = setup();
    lost.player.show(wedding);
    await settle();
    options.onFallback?.("lost");
    expect(lost.onFail).toHaveBeenCalledOnce();
    expect(disposed).toBe(1);
    const broken = setup();
    broken.player.show(wedding);
    await settle();
    loads[1]!.reject(new Error("scene"));
    await settle();
    expect(broken.onFail).toHaveBeenCalledOnce();
    const gone = setup();
    gone.player.show(wedding);
    gone.player.dispose();
    await settle();
    expect(gone.onFail).not.toHaveBeenCalled();
    expect(gone.host.childElementCount).toBe(0);
  });
  it("freezes on an instant for the tests", async () => {
    const { player } = setup();
    player.show(wedding);
    await settle();
    loads[0]!.resolve({ length: 10, readable: 6, poster: 9 });
    await settle();
    player.freeze(4.4);
    expect(drawn.at(-1)).toBe(4.4);
    expect(frames.size).toBe(0);
  });
  it("while it plays, a freeze past the end counts as played to the end; before the opening it does not", async () => {
    const { player, onReadable, onEnd } = setup();
    player.show(wedding);
    await settle();
    loads[0]!.resolve({ length: 10, readable: 6, poster: 9 });
    await settle();
    player.freeze(40);
    expect(onReadable).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
    player.play();
    player.freeze(40);
    expect(onReadable).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});

describe("motionChoice", () => {
  it("respects reduced motion first, then Save-Data", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(motionChoice()).toBe("yes");
    Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
    expect(motionChoice()).toBe("no");
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(motionChoice()).toBe("reduced");
    Reflect.deleteProperty(navigator, "connection");
  });
});
