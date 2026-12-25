// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isWideNow, SideColumn, WIDE } from "./SideColumn";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

/** A `matchMedia` whose answer for `WIDE` can change while mounted. */
function fakeScreen(initial: boolean) {
  let wide = initial;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query === WIDE && wide;
    },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  }));
  return (next: boolean) => {
    wide = next;
    act(() => listeners.forEach((l) => l()));
  };
}

const column = (
  <SideColumn labelledBy="who">
    <h2 id="who">Mario Rossi</h2>
  </SideColumn>
);

afterEach(() => cleanup());

describe("SideColumn", () => {
  it("keeps the content out of a narrow screen and follows the window", () => {
    const resize = fakeScreen(false);
    render(column);
    expect(screen.queryByText("Mario Rossi")).toBeNull();
    expect(isWideNow()).toBe(false);

    resize(true);
    expect(screen.getByRole("region", { name: "Mario Rossi" })).toBeTruthy();
    expect(isWideNow()).toBe(true);

    resize(false);
    expect(screen.queryByText("Mario Rossi")).toBeNull();
  });

  it("is no region without a heading to be named by", () => {
    fakeScreen(true);
    render(
      <SideColumn>
        <nav aria-label="Indice">voci</nav>
      </SideColumn>,
    );
    expect(screen.getByRole("navigation", { name: "Indice" })).toBeTruthy();
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("renders only the placeholder on the server, even for a wide screen", () => {
    fakeScreen(true);
    const html = renderToString(column);
    expect(html).not.toContain("Mario Rossi");
    expect(html).not.toContain("aria-labelledby");
  });
});
