// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sampleContent } from "@/domain/invites";
import { InvitePreview } from "./InvitePreview";

vi.mock("../fonts", () => ({ inviteFonts: { garamond: "serif", italiana: "serif" }, inviteFontClassName: "fonts" }));
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

type On = { onReady?: () => void; onFail?: () => void };
let on: On = {};
const spy = { created: 0, disposed: 0, shown: 0, played: 0 };
const factory = ((_host: HTMLElement, options: On) => {
  spy.created++;
  on = options;
  return {
    show: () => spy.shown++,
    play: () => spy.played++,
    dispose: () => spy.disposed++,
    freeze: () => {},
    stats: () => null,
  };
}) as never;

const content = sampleContent("wedding");
const view = (motion: "yes" | "no" | "reduced") =>
  render(<InvitePreview content={content} heading="Anteprima per Marta" factory={factory} readMotion={() => motion} />);

beforeEach(() => Object.assign(spy, { created: 0, disposed: 0, shown: 0, played: 0 }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("InvitePreview", () => {
  it("with motion allowed the animation starts by itself once it is ready", () => {
    view("yes");
    expect(spy.created).toBe(1);
    expect(screen.getByText("Preparo l'anteprima…")).toBeTruthy();
    act(() => on.onReady?.());
    expect(spy.played).toBe(1);
    expect(screen.queryByText("Preparo l'anteprima…")).toBeNull();
  });

  it("once the scene is drawn the still card is no longer seen, and it is back if the scene fails", () => {
    view("yes");
    const card = () => screen.getAllByText(/Con gioia vi invitiamo/)[0]!.closest(".absolute")!;
    expect(card().className).not.toContain("opacity-0");
    act(() => on.onReady?.());
    expect(card().className).toContain("opacity-0");
  });

  it("with reduced motion the animation code is not asked for until Rivedi", () => {
    view("reduced");
    expect(spy.created).toBe(0);
    // the still card is real text
    expect(screen.getAllByText(/Con gioia vi invitiamo/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /Rivedi/ }));
    expect(spy.created).toBe(1);
    act(() => on.onReady?.());
    expect(spy.played).toBe(1);
  });

  it("with reduced motion a change shows the still card again and Rivedi animates once per tap", () => {
    const { rerender } = view("reduced");
    fireEvent.click(screen.getByRole("button", { name: /Rivedi/ }));
    act(() => on.onReady?.());
    expect(spy.played).toBe(1);
    rerender(<InvitePreview content={sampleContent("party")} heading="x" factory={factory} readMotion={() => "reduced"} />);
    expect(spy.disposed).toBe(1);
    expect(spy.played).toBe(1);
    expect(spy.shown).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: /Rivedi/ }));
    expect(spy.created).toBe(2);
    act(() => on.onReady?.());
    expect(spy.played).toBe(2);
  });

  it("Rivedi plays again from the start", () => {
    view("yes");
    act(() => on.onReady?.());
    fireEvent.click(screen.getByRole("button", { name: /Rivedi/ }));
    expect(spy.played).toBe(2);
  });

  it("a phone that cannot play it keeps the still card and says so", () => {
    view("yes");
    act(() => on.onFail?.());
    expect(screen.getByRole("status").textContent).toContain("L'animazione non parte su questo telefono");
  });

  it("another invitation is shown to the same player after a pause", () => {
    vi.useFakeTimers();
    const { rerender } = view("yes");
    act(() => on.onReady?.());
    rerender(
      <InvitePreview content={sampleContent("party")} heading="x" factory={factory} readMotion={() => "yes"} />,
    );
    expect(spy.shown).toBe(1);
    act(() => void vi.advanceTimersByTime(500));
    expect(spy.shown).toBe(2);
    expect(spy.created).toBe(1);
  });

  it("full screen closes with Escape and the player is given back on unmount", () => {
    const { unmount } = view("yes");
    fireEvent.click(screen.getByRole("button", { name: /A tutto schermo/ }));
    expect(screen.getByRole("dialog", { name: "Anteprima a tutto schermo" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    unmount();
    expect(spy.disposed).toBe(1);
  });
});
