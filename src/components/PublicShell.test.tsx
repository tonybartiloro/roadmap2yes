// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicShell } from "./PublicShell";

afterEach(() => cleanup());

describe("PublicShell", () => {
  it("shows the logo once, named roadmap2yes, in the header and without a link", () => {
    render(
      <PublicShell>
        <h1>Titolo</h1>
      </PublicShell>,
    );
    const logos = screen.getAllByRole("img", { name: "roadmap2yes" });
    expect(logos).toHaveLength(1);
    const logo = logos[0]!;
    expect(screen.getByRole("banner").contains(logo)).toBe(true);
    expect(logo.closest("a")).toBeNull();
    expect(logo.getAttribute("class")).toContain("text-primary");
    expect(logo.getAttribute("class")).toContain("block");
  });

  it("has no visible text name next to the logo and keeps the page content", () => {
    render(
      <PublicShell>
        <h1>Titolo</h1>
      </PublicShell>,
    );
    expect(screen.queryByText("roadmap2yes")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Titolo" })).toBeTruthy();
  });
});
