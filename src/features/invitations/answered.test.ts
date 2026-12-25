import { describe, expect, it, vi } from "vitest";
import { answered, lostForm } from "./answered";

describe("answered (REV-43)", () => {
  it("a lost answer says what is not known and reads the page again", async () => {
    const onLost = vi.fn();
    const lost = lostForm("la revoca dell'invito");
    const action = answered<unknown, null>(
      () => Promise.reject(new TypeError("Failed to fetch")),
      lost,
      onLost,
    );
    await expect(action(null, null)).resolves.toBe(lost);
    expect(onLost).toHaveBeenCalledTimes(1);
  });

  it("an answer passes through and reads nothing", async () => {
    const onLost = vi.fn();
    const action = answered<string, null>(async () => "ok", "lost", onLost);
    await expect(action("", null)).resolves.toBe("ok");
    expect(onLost).not.toHaveBeenCalled();
  });
});
