// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AppHeader } from "./AppHeader";

afterEach(() => cleanup());

describe("AppHeader", () => {
  it("is a banner with one link to Home named once, and no heading", () => {
    render(<AppHeader />);
    const banner = screen.getByRole("banner");
    const link = screen.getByRole("link", { name: "roadmap2yes, home" });
    expect(banner.contains(link)).toBe(true);
    expect(link.getAttribute("href")).toBe("/");
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(screen.queryAllByRole("heading")).toHaveLength(0);
  });

  it("uses the primary colour, a 44 px row, is not sticky and is hidden in print", () => {
    render(<AppHeader />);
    const banner = screen.getByRole("banner");
    const link = screen.getByRole("link");
    expect(link.getAttribute("class")).toContain("text-primary");
    expect(link.getAttribute("class")).toContain("h-11");
    expect(banner.getAttribute("class")).toContain("print:hidden");
    expect(banner.getAttribute("class")).toContain("pt-[env(safe-area-inset-top)]");
    expect(banner.getAttribute("class")).not.toMatch(/sticky|fixed/);
  });
});
