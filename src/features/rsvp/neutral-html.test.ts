import { describe, expect, it } from "vitest";
import { DEFAULT_THEME_ID, getTheme } from "@/themes/approved";
import { NEUTRAL_HEADING, NEUTRAL_TEXT, neutralHtml } from "./neutral-html";

describe("neutralHtml", () => {
  it("is script-free, accessible, brand-free and identical on every call", () => {
    const html = neutralHtml();
    expect(html).toBe(neutralHtml());
    expect(html).toContain('<html lang="it">');
    expect(html).toContain("width=device-width");
    expect(html).toContain("prefers-color-scheme:dark");
    expect(html).toContain("font:18px");
    expect(html).toContain(`<h1>${NEUTRAL_HEADING}</h1>`);
    expect(html).toContain(NEUTRAL_TEXT);
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).not.toMatch(/<script|<a |<button|roadmap2yes|__next_error__/i);
  });

  it("uses the Giardino tokens, light and dark", () => {
    const { light, dark } = getTheme(DEFAULT_THEME_ID);
    const [before = "", after = ""] = neutralHtml().split("@media(prefers-color-scheme:dark)");
    for (const [css, tokens] of [
      [before, light],
      [after, dark],
    ] as const) {
      expect(css).toContain(`--bg:${tokens.background.toLowerCase()};`);
      expect(css).toContain(`--fg:${tokens.foreground.toLowerCase()}}`);
    }
  });
});
