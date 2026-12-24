import { describe, expect, it } from "vitest";
import { contrastRatio, UI_MIN } from "@/themes/contrast";
import { DEFAULT_THEME_ID, getTheme } from "@/themes/approved";
import type { Hex } from "@/themes/types";
import { blockedHtml } from "./blocked-html";

function cssVar(html: string, scope: "light" | "dark", name: string): Hex {
  const css = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? "";
  const [lightPart = "", darkPart = ""] = css.split("@media(prefers-color-scheme:dark)");
  const m = (scope === "light" ? lightPart : darkPart).match(new RegExp(`--${name}:(#[0-9a-f]{6})`));
  if (!m?.[1]) throw new Error(`missing --${name} (${scope})`);
  return m[1] as Hex;
}

describe("blockedHtml", () => {
  const html = blockedHtml();

  it("contains the inline logo exactly once, named, with no external resources", () => {
    expect(html.match(/<svg\b/g)).toHaveLength(1);
    expect(html.match(/role="img" aria-label="roadmap2yes"/g)).toHaveLength(1);
    expect(html).not.toMatch(/<img\b|<script\b/);
    expect(html.replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toMatch(/https?:\/\//);
  });

  it("shows the logo at 28 px", () => {
    expect(html).toContain("header svg{display:block;height:28px");
  });

  it("puts the logo above the heading", () => {
    expect(html.indexOf("<svg")).toBeLessThan(html.indexOf("<h1>"));
  });

  it.each(["light", "dark"] as const)("logo colour reaches 3:1 on the %s background", (mode) => {
    const primary = cssVar(html, mode, "primary");
    expect(contrastRatio(primary, cssVar(html, mode, "bg"))).toBeGreaterThanOrEqual(UI_MIN);
  });

  it.each(["light", "dark"] as const)("uses the Giardino tokens in %s", (mode) => {
    const tokens = getTheme(DEFAULT_THEME_ID)[mode];
    for (const [name, token] of [
      ["bg", "background"],
      ["fg", "foreground"],
      ["primary", "primary"],
      ["muted", "mutedForeground"],
    ] as const) {
      expect(cssVar(html, mode, name), name).toBe(tokens[token].toLowerCase());
    }
  });
});
