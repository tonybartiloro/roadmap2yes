// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => {
  const font = () => ({ style: { fontFamily: "serif" }, variable: "font" });
  return { Cormorant_Garamond: font, Italiana: font };
});

import { sendTestEmail } from "./client";

const input = { ticket: "t", to: "jolanda@example.test", gif: new File(["x"], "invito.gif") };
const answering = (status: number, json: () => Promise<unknown>) =>
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status, json }));

afterEach(() => vi.unstubAllGlobals());

describe("sendTestEmail", () => {
  describe("a request that never answers (REV-7)", () => {
    afterEach(() => vi.useRealTimers());

    /** Settles only when aborted, as `fetch` and the reading of its body do. */
    const hang = (signal: AbortSignal) =>
      new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
    const track = () => {
      const got: { reply?: unknown } = {};
      void sendTestEmail(input).then((reply) => (got.reply = reply));
      return got;
    };

    it.each([
      ["no answer", vi.fn((_: string, init: RequestInit) => hang(init.signal!))],
      ["an answer without its body", vi.fn(async (_: string, init: RequestInit) => ({ status: 200, json: () => hang(init.signal!) }))],
    ])("is given up after 75 seconds: nobody knows if it left (%s)", async (_, fetchMock) => {
      vi.useFakeTimers();
      vi.stubGlobal("fetch", fetchMock);
      const got = track();
      await vi.advanceTimersByTimeAsync(74_000);
      expect(got.reply).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(got.reply).toEqual({ kind: "uncertain" });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("is given up at once when the phone wakes past that time", async () => {
      vi.useFakeTimers();
      vi.stubGlobal("fetch", vi.fn((_: string, init: RequestInit) => hang(init.signal!)));
      const got = track();
      // asleep: the clock runs on, the timers do not
      vi.setSystemTime(Date.now() + 80_000);
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
      expect(got.reply).toEqual({ kind: "uncertain" });
    });
  });

  it("reads the answer at any status", async () => {
    answering(429, async () => ({ kind: "refused", why: "limit" }));
    expect(await sendTestEmail(input)).toEqual({ kind: "refused", why: "limit" });
  });

  it("does not know whether it left without a readable answer", async () => {
    answering(500, async () => Promise.reject(new Error("html")));
    expect(await sendTestEmail(input)).toEqual({ kind: "uncertain" });
  });

  it("takes a bare 401 as the session being over", async () => {
    answering(401, async () => Promise.reject(new Error("no body")));
    expect(await sendTestEmail(input)).toEqual({ kind: "refused", why: "session" });
  });

  it("knows it did not leave when the platform refuses its size", async () => {
    answering(413, async () => Promise.reject(new Error("html")));
    expect(await sendTestEmail(input)).toEqual({ kind: "refused", why: "too_big" });
  });
});
