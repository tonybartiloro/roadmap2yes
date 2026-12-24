// @vitest-environment jsdom
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "./ThemeProvider";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

function device(dark: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: dark,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

/** Every value written to `data-mode` while hydrating the server HTML. */
async function hydratedModes(): Promise<string[]> {
  const tree = (
    <ThemeProvider initialThemeId="giardino">
      <p>contenuto</p>
    </ThemeProvider>
  );
  const container = document.createElement("div");
  container.innerHTML = renderToString(tree);
  // What the inline script left before hydration is not under test: watch from here.
  const spy = vi.spyOn(document.documentElement, "setAttribute");
  const root = await act(async () => hydrateRoot(container, tree));
  const written = spy.mock.calls.filter(([name]) => name === "data-mode").map(([, v]) => v);
  act(() => root.unmount());
  return written;
}

describe("ThemeProvider: data-mode during hydration", () => {
  it.each([
    ["a dark device", true, null, "dark"],
    ["a light device", false, null, "light"],
    ["a dark choice on a light device", false, "dark", "dark"],
    ["a light choice on a dark device", true, "light", "light"],
  ] as const)("never writes the other mode on %s", async (_name, dark, stored, expected) => {
    device(dark);
    if (stored) window.localStorage.setItem("r2y-mode", stored);
    const written = await hydratedModes();
    expect(written.length).toBeGreaterThan(0);
    expect(new Set(written)).toEqual(new Set([expected]));
  });
});
