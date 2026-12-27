import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MUSIC, musicUrl } from "@/domain/invites/music";
import { forVideo, loadMusic, readMusic } from "./music";

const PACKET = 1024;

const bytes = (id: (typeof MUSIC)[number]["id"]) =>
  new Uint8Array(readFileSync(`public${musicUrl(id)}`)).buffer;

describe("the files of the music", () => {
  it.each(MUSIC.map((m) => m.id))(
    "%s: one track, packets one after the other to the end of the file, 11.5 s",
    (id) => {
      const file = bytes(id);
      const { rate, channels, packets } = readMusic(file);
      expect([rate, channels]).toEqual([44_100, 2]);
      const seconds = (packets.length * PACKET) / rate;
      expect(seconds).toBeGreaterThan(11.5);
      expect(seconds).toBeLessThan(11.6);
      // the packets are all there is after the index: reading them in a row is right
      const last = packets.at(-1)!;
      expect(last.byteOffset + last.byteLength).toBe(file.byteLength);
      expect(file.byteLength).toBeLessThan(260_000);
    },
  );

  it("what is not one of them is refused", () => {
    expect(() => readMusic(new ArrayBuffer(64))).toThrow("Music");
  });

  it("waits with silence for the opening", () => {
    const music = readMusic(bytes("canone"));
    const led = forVideo(music, 0.8);
    const first = led.packets.find((p) => p.data === music.packets[0])!;
    // the packets of silence and what the encoder put before the first sample
    expect(Math.abs(first.at / 1e6 + 2112 / 44_100 - 0.8)).toBeLessThan(0.02);
    expect(led.packets[0]!.at).toBe(0);
    expect(led.packets.at(-1)!.data).toBe(music.packets.at(-1));
    expect(forVideo(music, 0).packets).toHaveLength(music.packets.length);
  });
});

describe("loadMusic", () => {
  afterEach(() => vi.unstubAllGlobals());
  const signal = new AbortController().signal;

  it("asks once more when the line drops", async () => {
    const get = vi.fn(async () => new Response(bytes("canone")));
    get.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", get);
    expect((await loadMusic("canone", signal)).packets.length).toBeGreaterThan(498);
    expect(get).toHaveBeenCalledWith("/musica/canone.m4a", { signal });
  });

  it("then says it did not work; not when the person has stopped it", async () => {
    const get = vi.fn(async () => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", get);
    await expect(loadMusic("canone", signal)).rejects.toMatchObject({
      name: "MusicError",
      cause: { message: "Music: 503" },
    });
    expect(get).toHaveBeenCalledTimes(2);
    await expect(
      loadMusic("canone", AbortSignal.abort(new DOMException("x", "AbortError"))),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(get).toHaveBeenCalledTimes(3);
  });
});
