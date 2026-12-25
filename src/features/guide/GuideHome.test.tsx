// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GuideHome } from "./GuideHome";
import { GuideSideIndex } from "./GuideSideIndex";
import { stripTitle } from "./markdown";

let mockPathname = "/guida";
vi.mock("next/navigation", () => ({ usePathname: () => mockPathname }));

function screenWidth(wide: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: wide,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
}

afterEach(cleanup);

const home = () => render(<GuideHome index={<h1>Guida</h1>} overview={<h1>Panoramica</h1>} />);
const titles = () => screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent);

describe("/guida", () => {
  it("has the index on a phone and no overview", () => {
    screenWidth(false);
    home();
    expect(titles()).toEqual(["Guida"]);
  });

  it("has the overview on a computer and no index", () => {
    screenWidth(true);
    home();
    expect(titles()).toEqual(["Panoramica"]);
  });
});

describe("index at the side", () => {
  const entries = [
    { slug: "panoramica", label: "Panoramica", description: "d" },
    { slug: "budget", label: "Soldi", description: "d" },
  ];
  const current = () =>
    screen.getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "page");

  it.each([
    ["/guida", "Panoramica"],
    ["/guida/budget", "Soldi"],
  ])("on %s marks %s as current", (path, label) => {
    mockPathname = path;
    render(<GuideSideIndex entries={entries} />);
    expect(current().map((a) => a.textContent?.trim())).toEqual([label]);
  });
});

describe("stripTitle", () => {
  it("drops only the level-1 heading", () => {
    expect(stripTitle("# Titolo\n\nTesto\n\n## Parte\n")).toBe("\nTesto\n\n## Parte\n");
  });
});
