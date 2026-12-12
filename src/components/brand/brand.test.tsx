import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WORDMARK_STROKE } from "./geometry";
import { Logo, Mark } from "./Logo";
import { svgString } from "./svg";

const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
const shapes = (s: string) =>
  (s.match(/\b(?:d|cx|cy|r)="[^"]*"/g) ?? []).join(" ");

describe.each([
  ["Logo", Logo, "logo"],
  ["Mark", Mark, "mark"],
] as const)("%s", (_name, Component, variant) => {
  it("is named roadmap2yes exactly once", () => {
    const html = renderToStaticMarkup(<Component />);
    expect(count(html, /role="img"/g)).toBe(1);
    expect(count(html, /roadmap2yes/g)).toBe(1);
    expect(html).toContain('aria-label="roadmap2yes"');
  });

  it("decorative is hidden and has no name or role", () => {
    const html = renderToStaticMarkup(<Component decorative />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("role=");
    expect(html).not.toContain("roadmap2yes");
  });

  it("uses only currentColor and none, no ids or external resources", () => {
    const html = renderToStaticMarkup(<Component />);
    expect(html).not.toMatch(/\sid=/);
    expect(html).not.toMatch(/<(text|image|title)|href|opacity|#[0-9a-f]{3}/i);
    const paints = [...html.matchAll(/(?:fill|stroke)="([^"]*)"/g)].map(
      (m) => m[1],
    );
    expect(new Set(paints)).toEqual(new Set(["currentColor", "none"]));
  });

  it("applies className and size", () => {
    const html = renderToStaticMarkup(
      <Component className="text-primary" size={24} />,
    );
    expect(html).toContain('class="text-primary"');
    expect(html).toContain('height="24"');
  });

  it("svgString draws the same shapes as the component", () => {
    const html = renderToStaticMarkup(<Component />);
    const svg = svgString({ variant, color: "currentColor" });
    expect(shapes(svg)).toBe(shapes(html));
    expect(shapes(svg).length).toBeGreaterThan(0);
  });
});

describe("svgString", () => {
  it("is a standalone svg with the given colour only", () => {
    const svg = svgString({ color: "#43573f", size: 24 });
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    expect(svg).toContain('viewBox="0 0 206 48"');
    expect(svg).toContain('height="24"');
    expect(svg).not.toContain("currentColor");
    expect(count(svg, /#43573f/g)).toBeGreaterThan(0);
    expect(count(svg, /roadmap2yes/g)).toBe(1);
    expect(svg).not.toMatch(/\sid=|<text|<image|href/);
  });

  it("mark uses a square viewBox and decorative hides it", () => {
    const svg = svgString({ variant: "mark", color: "#fff", decorative: true });
    expect(svg).toContain('viewBox="0 0 64 64"');
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).not.toContain("roadmap2yes");
  });

  it("rejects colours that are not plain hex or currentColor", () => {
    expect(() => svgString({ color: 'red" onload="x' })).toThrow();
  });

  it("keeps the wordmark stroke at 2.2 or more", () => {
    expect(WORDMARK_STROKE).toBeGreaterThanOrEqual(2.2);
    const svg = svgString({ color: "#000" });
    const widths = [...svg.matchAll(/stroke-width="([\d.]+)"/g)].map((m) =>
      Number(m[1]),
    );
    expect(widths).toContain(WORDMARK_STROKE);
  });
});
