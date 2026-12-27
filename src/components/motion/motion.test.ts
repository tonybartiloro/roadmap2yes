// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { boxTransform, framesOf, pageMotion, play } from "./motion";

describe("pageMotion", () => {
  it("does nothing without a change of address", () => {
    expect(pageMotion("/budget", "/budget", false)).toBeNull();
  });

  it("only fades between the sections of a phone", () => {
    for (const [from, to] of [
      ["/", "/percorso"],
      ["/percorso", "/budget"],
      ["/altro", "/scelte"],
      ["/scelte/date", "/scelte/location"],
    ] as const)
      expect(pageMotion(from, to, false)).toEqual({ target: "page", move: "fade" });
  });

  it("gives a direction to a detail and back, on a phone", () => {
    expect(pageMotion("/budget", "/budget/abc", false)?.move).toBe("forward");
    expect(pageMotion("/budget/abc", "/budget", false)?.move).toBe("back");
    expect(pageMotion("/invitati", "/invitati/programma", false)?.move).toBe("forward");
  });

  it("on a computer moves only the column beside a list that stays", () => {
    for (const [from, to] of [
      ["/scelte", "/scelte/date"],
      ["/budget", "/budget/abc"],
      ["/budget/fornitori/a", "/budget/fornitori/b"],
      ["/altro/account", "/altro/aspetto"],
      ["/guida", "/guida/inviti"],
    ] as const)
      expect(pageMotion(from, to, true)).toEqual({ target: "column", move: "fade" });
  });

  it("on a computer raises the whole page elsewhere", () => {
    for (const [from, to] of [
      ["/", "/percorso"],
      ["/budget", "/budget/fornitori"],
      ["/budget", "/budget/costi"],
      ["/altro", "/altro/account"],
    ] as const)
      expect(pageMotion(from, to, true)).toEqual({ target: "page", move: "rise" });
  });
});

describe("play", () => {
  afterEach(() => vi.unstubAllGlobals());

  const element = () => {
    const box = document.createElement("div");
    box.animate = vi.fn();
    return box;
  };
  const reduced = (matches: boolean) => vi.stubGlobal("matchMedia", () => ({ matches }));

  it("animates, and ends where the page is", () => {
    reduced(false);
    const box = element();
    play(box, framesOf("forward"), { duration: 200 });
    expect(box.animate).toHaveBeenCalledOnce();
    expect(framesOf("forward").at(-1)).toEqual({ opacity: 1, transform: "none" });
  });

  it("does not move with reduced motion", () => {
    reduced(true);
    const box = element();
    play(box, framesOf("rise"), { duration: 200 });
    expect(box.animate).not.toHaveBeenCalled();
  });

  it("does nothing in a browser without animate", () => {
    reduced(false);
    const box = document.createElement("div");
    Object.defineProperty(box, "animate", { value: undefined });
    expect(play(box, framesOf("fade"), { duration: 200 })).toBeNull();
  });
});

describe("boxTransform", () => {
  it("draws one box over another", () => {
    expect(
      boxTransform(
        { left: 10, top: 100, width: 200, height: 400 },
        { left: 20, top: 50, width: 100, height: 100 },
      ),
    ).toBe("translate(10px, -50px) scale(0.5, 0.25)");
  });
});
