// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { audio, useFakeAudio } from "./fake-audio";
import { createSound, type Sound, type SoundState } from "./sound";

let states: SoundState[];
let sound: Sound;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const hide = (hidden: boolean) => {
  vi.spyOn(document, "hidden", "get").mockReturnValue(hidden);
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  useFakeAudio();
  states = [];
  sound = createSound((state) => states.push(state));
  sound.load("canone");
});
afterEach(() => {
  sound.dispose();
  vi.restoreAllMocks();
});

describe("createSound", () => {
  it("the tap unlocks the element without a sound; the music starts with the opening", async () => {
    sound.arm();
    await settle();
    expect([audio.log, states]).toEqual([[], []]);
    sound.play();
    await settle();
    expect([audio.log, states]).toEqual([["/musica/canone.m4a"], ["playing"]]);
    audio.made[0]!.end();
    expect(states).toEqual(["playing", "silent"]);
  });

  it("no track, no sound", async () => {
    sound.load(null);
    sound.arm();
    sound.play();
    await settle();
    expect([audio.log, states]).toEqual([[], []]);
  });

  it("a slow line: it starts from where the opening is", async () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    sound.play();
    now.mockReturnValue(3000);
    await settle();
    expect(audio.made[0]!.currentTime).toBe(2);
  });

  it("refused by the browser: it says so, and the next tap makes it start", async () => {
    audio.refuse = "NotAllowedError";
    sound.play();
    await settle();
    expect(states).toEqual(["blocked"]);
    audio.refuse = null;
    sound.resume();
    await settle();
    expect(states).toEqual(["blocked", "playing"]);
  });

  it("a file that is not there is silence, not an error", async () => {
    audio.refuse = "NotSupportedError";
    sound.play();
    await settle();
    expect(states).toEqual(["silent"]);
  });

  it("one at a time in the page", async () => {
    const other: SoundState[] = [];
    const second = createSound((state) => other.push(state));
    second.load("wagner");
    sound.play();
    await settle();
    second.play();
    await settle();
    expect(states).toEqual(["playing", "silent"]);
    expect(other).toEqual(["playing"]);
    second.dispose();
    expect(other).toEqual(["playing", "silent"]);
  });

  it("waits while the page is hidden, and never starts by itself when nothing was playing", async () => {
    hide(true);
    hide(false);
    await settle();
    expect(audio.log).toEqual([]);
    sound.play();
    await settle();
    hide(true);
    expect(audio.made[0]!.paused).toBe(true);
    hide(false);
    await settle();
    expect(audio.made[0]!.paused).toBe(false);
  });

  it("ready while the phone is away: silence, then from the beginning when the page is back", async () => {
    hide(true);
    sound.play();
    await settle();
    expect(audio.log).toEqual([]);
    hide(false);
    await settle();
    expect([audio.log.length, audio.made[0]!.currentTime]).toEqual([1, 0]);
  });
});
