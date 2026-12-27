// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { DAY_SCRIPT } from "./script";

/** The reload nobody asked for happens only when the network really answers (REV-8). */

const NOW = new Date("2027-09-03T19:35:00+02:00").getTime();
const reload = vi.fn();
let answer: () => Promise<unknown>;
const fetched = vi.fn((...args: unknown[]) => (void args, answer()));

const good =
  (headers: Record<string, string>, extra: Record<string, unknown> = {}) =>
  async () => ({
    status: 200,
    redirected: false,
    headers: new Headers(headers),
    ...extra,
  });

async function comeBack() {
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(10_000);
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  reload.mockClear();
  fetched.mockClear();
  document.body.innerHTML = `<p id="eta" data-made="${NOW - 11 * 60_000}" data-time="19.24" data-day="3 settembre"></p>`;
  const view = {
    navigator: { onLine: true },
    location: { reload },
    fetch: fetched,
    AbortController,
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
    clearTimeout: (timer: number) => clearTimeout(timer),
    setInterval: () => 0,
    addEventListener: () => undefined,
  };
  // the listeners of one run must not stay for the next
  attached = vi.spyOn(document, "addEventListener");
  new Function("window", DAY_SCRIPT)(view);
});
let attached: MockInstance<typeof document.addEventListener>;
afterEach(() => {
  for (const [type, listener] of attached.mock.calls) document.removeEventListener(type, listener);
  attached.mockRestore();
  vi.useRealTimers();
});

describe("coming back after ten minutes", () => {
  it("keeps the page when the network does not answer", async () => {
    answer = () => Promise.reject(new TypeError("no network"));
    await comeBack();
    expect(fetched).toHaveBeenCalledWith(
      "/giorno",
      expect.objectContaining({ method: "HEAD", cache: "no-store" }),
    );
    expect(reload).not.toHaveBeenCalled();
  });

  it("keeps it on an error or on the pause page", async () => {
    for (const bad of [good({}), good({}, { status: 503 })]) {
      answer = bad;
      await comeBack();
    }
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads on the page, on a refusal and on the sign in", async () => {
    for (const fine of [
      good({ "X-R2Y-Giorno": "ok" }),
      good({ "X-R2Y-Giorno": "no" }, { status: 403 }),
      good({}, { redirected: true }),
    ]) {
      reload.mockClear();
      answer = fine;
      await comeBack();
      expect(reload).toHaveBeenCalledTimes(1);
    }
  });
});
