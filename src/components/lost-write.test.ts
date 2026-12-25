// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { attempt, lostMessage, readAgain } from "./lost-write";

afterEach(() => vi.restoreAllMocks());

describe("lost writes", () => {
  it("reads again at once, or once the connection is back", () => {
    const refresh = vi.fn();
    readAgain(refresh);
    expect(refresh).toHaveBeenCalledTimes(1);

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    readAgain(refresh);
    expect(refresh).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("online"));
    window.dispatchEvent(new Event("online"));
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("turns a rejection into 'lost' and passes an answer through", async () => {
    await expect(attempt(async () => ({ ok: false }))).resolves.toEqual({ ok: false });
    await expect(attempt(() => Promise.reject(new TypeError("Failed to fetch")))).resolves.toBe(
      "lost",
    );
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
});
