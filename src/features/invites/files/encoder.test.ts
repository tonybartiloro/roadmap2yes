// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** What each codec does: gives frames, stays silent (Safari with Main), or throws. */
let behaviour: Record<string, "works" | "silent" | "throws" | "no-header">;
let tried: string[];
let open: number;
let frames: number;

class FakeFrame {
  constructor() {
    frames++;
  }
  close() {
    frames--;
  }
}
class FakeEncoder {
  static isConfigSupported = async () => ({ supported: true });
  state = "unconfigured";
  codec = "";
  constructor(private init: VideoEncoderInit) {
    open++;
  }
  configure({ codec }: VideoEncoderConfig) {
    this.codec = codec;
    this.state = "configured";
    tried.push(codec);
    if (behaviour[codec] === "throws") throw new Error("no");
  }
  encode() {
    if (behaviour[this.codec] === "silent") return;
    const description = behaviour[this.codec] === "no-header" ? undefined : new Uint8Array(4);
    this.init.output(
      { byteLength: 10 } as EncodedVideoChunk,
      { decoderConfig: { codec: this.codec, description } } as EncodedVideoChunkMetadata,
    );
  }
  flush() {
    return behaviour[this.codec] === "silent" ? new Promise(() => {}) : Promise.resolve();
  }
  close() {
    this.state = "closed";
    open--;
  }
}

const load = async () => (await import("./encoder")).videoFormat;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  behaviour = {};
  tried = [];
  open = 0;
  frames = 0;
  vi.stubGlobal("VideoEncoder", FakeEncoder);
  vi.stubGlobal("VideoFrame", FakeFrame);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: () => {},
  } as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("videoFormat", () => {
  it("takes baseline when its frames come out, and asks only once per page", async () => {
    const videoFormat = await load();
    behaviour["avc1.42e01f"] = "works";
    const [a, b] = await Promise.all([videoFormat(), videoFormat()]);
    expect(a).toEqual({ codec: "avc1.42e01f" });
    expect(b).toBe(a);
    expect(await videoFormat()).toBe(a);
    expect(tried).toEqual(["avc1.42e01f"]);
    expect([open, frames]).toEqual([0, 0]);
  });

  it("does not trust a codec that says yes and gives no frame: next one after 1.5 s", async () => {
    const videoFormat = await load();
    behaviour = { "avc1.42e01f": "silent", "avc1.42001f": "works" };
    const found = videoFormat();
    await vi.advanceTimersByTimeAsync(1499);
    expect(tried).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await found).toEqual({ codec: "avc1.42001f" });
    expect([open, frames]).toEqual([0, 0]);
  });

  it("says null when none works, and remembers it", async () => {
    const videoFormat = await load();
    behaviour = { "avc1.42e01f": "throws", "avc1.42001f": "no-header", "avc1.4d0028": "silent" };
    const found = videoFormat();
    await vi.advanceTimersByTimeAsync(1500);
    expect(await found).toBeNull();
    expect(await videoFormat()).toBeNull();
    expect(tried).toHaveLength(3);
    expect([open, frames]).toEqual([0, 0]);
  });

  it("says null at once without WebCodecs", async () => {
    vi.stubGlobal("VideoEncoder", undefined);
    expect(await (await load())()).toBeNull();
  });

  it("does not keep a no found while the page was hidden", async () => {
    const videoFormat = await load();
    behaviour = { "avc1.42e01f": "silent", "avc1.42001f": "silent", "avc1.4d0028": "silent" };
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const found = videoFormat();
    await vi.advanceTimersByTimeAsync(4500);
    expect(await found).toBeNull();
    hidden.mockReturnValue(false);
    behaviour = { "avc1.42e01f": "works" };
    expect(await videoFormat()).toEqual({ codec: "avc1.42e01f" });
  });
});
