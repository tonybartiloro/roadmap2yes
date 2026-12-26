// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { attempt, isOldPage, lostMessage, readAgain } from "./lost-write";

const { notice } = vi.hoisted(() => ({ notice: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: notice } }));

const answer = vi.fn<typeof fetch>();
beforeEach(() => {
  answer.mockReset().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", answer);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("lost writes", () => {
  const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
  const refused = () => Promise.reject(new TypeError("Failed to fetch"));

  it("reads again only after the app has answered", async () => {
    const refresh = vi.fn();
    readAgain(refresh);
    expect(refresh).not.toHaveBeenCalled();
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(answer).toHaveBeenCalledWith(
      "/brand/mark.svg",
      expect.objectContaining({ method: "HEAD", cache: "no-store" }),
    );
  });

  it("online but out of reach: no reload, it tries again later", async () => {
    answer
      .mockImplementationOnce(refused)
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    const refresh = vi.fn();
    readAgain(refresh);
    await settle(2000);
    expect(refresh).not.toHaveBeenCalled();
    await settle(5000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("stops trying after a while; a new connection starts again", async () => {
    answer.mockImplementation(refused);
    const refresh = vi.fn();
    readAgain(refresh);
    await settle(10 * 60_000);
    expect(answer).toHaveBeenCalledTimes(6);
    answer.mockResolvedValue(new Response(null, { status: 200 }));
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("offline: asks nothing until the connection is back", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const refresh = vi.fn();
    readAgain(refresh);
    await settle(60_000);
    expect(answer).not.toHaveBeenCalled();
    online.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("turns a rejection into 'lost' and passes an answer through", async () => {
    await expect(attempt(async () => ({ ok: false }))).resolves.toEqual({ ok: false });
    await expect(attempt(() => Promise.reject(new TypeError("Failed to fetch")))).resolves.toBe(
      "lost",
    );
    expect(isOldPage()).toBe(false);
    expect(notice).not.toHaveBeenCalled();
  });

  it("lets a redirect of the action through", async () => {
    const redirect = Object.assign(new Error("redirect"), {
      digest: "NEXT_REDIRECT;replace;/accesso",
    });
    await expect(attempt(() => Promise.reject(redirect))).rejects.toBe(redirect);
  });

  it("names what may not be saved", () => {
    expect(lostMessage("la nota su Villa Aurora")).toBe(
      "Non so se la nota su Villa Aurora è stata salvata. Controlla.",
    );
  });

  // last: a page stays old until it is loaded again
  it("a page older than the app: says to reload, unless the caller says it itself", async () => {
    const old = () => Promise.reject(new UnrecognizedActionError("not found"));
    await expect(attempt(old, { quiet: true })).resolves.toBe("lost");
    expect(isOldPage()).toBe(true);
    expect(notice).not.toHaveBeenCalled();
    await expect(attempt(old)).resolves.toBe("lost");
    expect(notice).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("Ricarica la pagina"),
      expect.objectContaining({ id: "old-page", duration: Infinity }),
    );
    // a refresh would load the whole page anew: the notice and what was typed would go
    const refresh = vi.fn();
    readAgain(refresh);
    await settle(60_000);
    expect(refresh).not.toHaveBeenCalled();
    expect(lostMessage("la nota su Villa Aurora")).toBe(
      "La nota su Villa Aurora non è stata salvata: questa pagina è vecchia.",
    );
  });
});
