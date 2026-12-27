// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { tickTask } from "./tick";

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("tickTask", () => {
  it("lets go of the card when the row comes back (the write failed)", async () => {
    vi.useFakeTimers();
    Element.prototype.animate = vi.fn(() => ({ cancel: vi.fn() })) as unknown as Element["animate"];
    document.body.innerHTML = `<ul><li data-testid="task-row"><input type="checkbox"></li></ul>`;
    const list = document.querySelector("ul")!;
    const row = list.querySelector("li")!;
    tickTask(row.querySelector("input")!);
    row.remove();
    await Promise.resolve();
    expect(list.style.minHeight).not.toBe("");
    list.append(row);
    await Promise.resolve();
    expect(list.style.minHeight).toBe("");
    expect(document.querySelector("[data-motion-tick]")).toBeNull();
  });
});
