// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INTENT_DELAY_MS, useIntentPrefetch } from "./use-intent-prefetch";

const prefetch = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ prefetch }) }));

function Menu() {
  const on = useIntentPrefetch();
  return (
    <>
      <a {...on("/invitati")}>Invitati</a>
      <a {...on("/")}>Home</a>
    </>
  );
}

const hover = (name: string) =>
  fireEvent.pointerEnter(screen.getByText(name), { pointerType: "mouse" });
const full = { kind: "full" };

beforeEach(() => {
  vi.useFakeTimers();
  prefetch.mockReset();
  render(<Menu />);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useIntentPrefetch", () => {
  it("asks for nothing on its own", () => {
    vi.advanceTimersByTime(1000);
    expect(prefetch).not.toHaveBeenCalled();
  });

  it("reads the whole page at once when pressed, Home too", () => {
    fireEvent.pointerDown(screen.getByText("Invitati"));
    fireEvent.pointerDown(screen.getByText("Home"));
    expect(prefetch.mock.calls).toEqual([
      ["/invitati", full],
      ["/", full],
    ]);
  });

  it("waits for a pointer that rests, and drops one that only passes", () => {
    hover("Invitati");
    vi.advanceTimersByTime(INTENT_DELAY_MS - 1);
    fireEvent.pointerLeave(screen.getByText("Invitati"));
    vi.advanceTimersByTime(1000);
    expect(prefetch).not.toHaveBeenCalled();
    hover("Invitati");
    vi.advanceTimersByTime(INTENT_DELAY_MS);
    expect(prefetch).toHaveBeenCalledExactlyOnceWith("/invitati", full);
  });

  it("follows the keyboard focus", () => {
    fireEvent.focus(screen.getByText("Invitati"));
    vi.advanceTimersByTime(INTENT_DELAY_MS);
    expect(prefetch).toHaveBeenCalledExactlyOnceWith("/invitati", full);
  });

  it("never reads Home for a pointer or a focus passing by (it would mark the news as seen)", () => {
    hover("Home");
    fireEvent.focus(screen.getByText("Home"));
    vi.advanceTimersByTime(1000);
    expect(prefetch).not.toHaveBeenCalled();
  });
});

describe("the pages Next cannot reuse", () => {
  it.each(["/budget", "/scelte"])("are not asked in advance: %s would be read twice", (href) => {
    cleanup();
    render(<Entry href={href} />);
    const entry = screen.getByText(href);
    fireEvent.pointerDown(entry);
    fireEvent.pointerEnter(entry, { pointerType: "mouse" });
    fireEvent.focus(entry);
    vi.advanceTimersByTime(1000);
    expect(prefetch).not.toHaveBeenCalled();
  });
});

function Entry({ href }: { href: string }) {
  return <a {...useIntentPrefetch()(href)}>{href}</a>;
}
