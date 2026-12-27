// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageMotion } from "./PageMotion";

let path = "/budget/abc";
let wide = false;
vi.mock("next/navigation", () => ({ usePathname: () => path }));
vi.mock("@/components/SideColumn", () => ({ isWideNow: () => wide }));

const animate = vi.fn(() => ({}));

beforeEach(() => {
  path = "/budget/abc";
  wide = false;
  animate.mockClear();
  Element.prototype.animate = animate as unknown as Element["animate"];
});
afterEach(cleanup);

/** The browser's own back (button or swipe), as the page hears it, and the address that follows. */
function goBack(visual: boolean | undefined, to = "/budget") {
  const view = render(<PageMotion>x</PageMotion>);
  window.history.pushState(null, "", to);
  const event = new PopStateEvent("popstate");
  if (visual !== undefined)
    Object.defineProperty(event, "hasUAVisualTransition", { value: visual });
  window.dispatchEvent(event);
  path = to;
  view.rerender(<PageMotion>x</PageMotion>);
  return view;
}

describe("PageMotion after the browser's back", () => {
  it("does not fade what the browser already showed moving", () => {
    goBack(true);
    expect(animate).not.toHaveBeenCalled();
  });

  it("does not fade on a phone when the browser cannot say", () => {
    goBack(undefined);
    expect(animate).not.toHaveBeenCalled();
  });

  it("fades when the browser says it showed nothing", () => {
    goBack(false);
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it("fades on a computer when the browser cannot say", () => {
    wide = true;
    // another section: inside Soldi only the column would move
    goBack(undefined, "/percorso");
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it("fades the next page reached by a tap", () => {
    const view = goBack(true);
    path = "/percorso";
    view.rerender(<PageMotion>x</PageMotion>);
    expect(animate).toHaveBeenCalledTimes(1);
  });
});
