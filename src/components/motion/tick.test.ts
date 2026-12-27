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

  it("a tick in the middle of the closing ends it before measuring", async () => {
    vi.useFakeTimers();
    const cancelled: number[] = [];
    Element.prototype.animate = vi.fn((_frames: Keyframe[], options: KeyframeAnimationOptions) => ({
      cancel: () => cancelled.push(options.duration as number),
    })) as unknown as Element["animate"];
    const line = `<li data-testid="task-row"><input type="checkbox"></li>`;
    document.body.innerHTML = `<ul>${line}${line}${line}</ul>`;
    const list = document.querySelector("ul")!;
    // each line sits under the one before
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect");
    rect.mockImplementation(function (this: Element) {
      return new DOMRect(0, [...list.children].indexOf(this) * 50, 300, 50);
    });
    const [first, second, third] = [...list.children] as [Element, Element, Element];
    tickTask(first.querySelector("input")!);
    first.remove();
    await Promise.resolve();
    // held where they were while the ticked line is shown, then in their new place
    const before = new Map([
      [second, 50],
      [third, 100],
    ]);
    let released = false;
    rect.mockImplementation(function (this: Element) {
      const settled = [...list.children].indexOf(this) * 50;
      return new DOMRect(0, released ? settled : (before.get(this) ?? settled), 300, 50);
    });
    const clear = vi.spyOn(globalThis, "clearTimeout").mockImplementation(() => {
      released = true;
    });
    vi.advanceTimersByTime(400);
    clear.mockRestore();
    cancelled.length = 0;
    tickTask(second.querySelector("input")!);
    expect(cancelled).toEqual([220, 220]);
    rect.mockRestore();
  });
});
