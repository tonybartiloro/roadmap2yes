import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { APPROVED_THEME_IDS, DEFAULT_THEME_ID, getTheme, resolveThemeId } from "./approved";
import { THEMES } from "./catalog";
import { generateThemesCss } from "./css";
import { fontVariableName } from "./font-names";
import { FONT_ITALIC_WEIGHTS, FONT_WEIGHTS } from "./font-specs";

describe("generateThemesCss", () => {
  const css = generateThemesCss(THEMES);

  it("is up to date with the committed src/app/themes.css", () => {
    expect(readFileSync(join(process.cwd(), "src/app/themes.css"), "utf8")).toBe(css);
  });

  it("never scopes to :root and defines one light and one dark block per theme", () => {
    expect(css).not.toContain(":root");
    for (const id of APPROVED_THEME_IDS) {
      expect(css).toContain(`[data-theme="${id}"] {`);
      expect(css).toContain(`[data-theme="${id}"][data-mode="dark"] {`);
    }
  });

  it("exposes every token the ui components use, in light and dark", () => {
    const required = [
      "background",
      "foreground",
      "card",
      "muted",
      "muted-foreground",
      "primary",
      "primary-foreground",
      "border",
      "input",
      "ring",
      "destructive",
      "destructive-foreground",
      "success",
      "warning",
      "soft",
      "paper",
    ];
    for (const block of css.split("\n\n").filter((b) => b.includes("[data-theme"))) {
      for (const token of required) expect(block, token).toContain(`--${token}:`);
    }
  });

  it("exposes the semantic colours in every block", () => {
    for (const block of css.split("\n\n").filter((b) => b.includes("[data-theme"))) {
      for (const token of ["wine-soft", "gold", "gold-text", "gold-soft"]) {
        expect(block, token).toContain(`--${token}:`);
      }
    }
  });

  it("maps fonts to variables of declared families", () => {
    for (const theme of THEMES) {
      expect(css).toContain(`var(${fontVariableName(`${theme.fonts.heading} italic`)})`);
      expect(css).toContain(`var(${fontVariableName(theme.fonts.heading)})`);
      expect(FONT_WEIGHTS[theme.fonts.heading], theme.id).toBeDefined();
      expect(FONT_WEIGHTS[theme.fonts.body], theme.id).toBeDefined();
    }
  });
});

describe("theme resolution (DB, cookie, default)", () => {
  it("prefers the DB, then the cookie, then giardino", () => {
    expect(resolveThemeId("provenza", "mediterraneo")).toBe("provenza");
    expect(resolveThemeId(null, "mediterraneo")).toBe("mediterraneo");
    expect(resolveThemeId("sera", "provenza")).toBe("velluto");
    expect(resolveThemeId(null, "boho")).toBe("velluto");
    expect(resolveThemeId(undefined, undefined)).toBe(DEFAULT_THEME_ID);
  });

  it("falls through on ids that are not approved (never trusts raw input)", () => {
    expect(resolveThemeId("nope", "boho")).toBe("velluto");
    expect(resolveThemeId("nope", "<script>")).toBe("giardino");
    expect(resolveThemeId("", "")).toBe("giardino");
  });

  it("getTheme falls back to the default", () => {
    expect(getTheme("zzz").id).toBe("giardino");
  });
});

describe("font declarations", () => {
  const source = readFileSync(join(process.cwd(), "src/themes/fonts.ts"), "utf8");

  it("fonts.ts declares Figtree with the weights of font-specs.ts", () => {
    const weights = FONT_WEIGHTS["Figtree"]!.map((w) => `"${w}"`).join(", ");
    expect(source).toMatch(
      new RegExp(`Figtree\\(\\{[^}]*weight: \\[${weights}\\][^}]*variable: "--font-figtree"`),
    );
  });

  // Local files with their own family names, so the invitations' Cormorant cannot replace ours.
  it.each([
    ["Cormorant Garamond", "600", "normal", ""],
    ["Cormorant Garamond", "500", "italic", " italic"],
  ])(
    "fonts.ts serves %s %s %s from its own files, latin and latin-ext",
    (family, weight, style, suffix) => {
      const specs = style === "italic" ? FONT_ITALIC_WEIGHTS : FONT_WEIGHTS;
      expect(specs[family]).toEqual([weight]);
      for (const subset of ["", " ext"]) {
        const variable = fontVariableName(`${family}${suffix}${subset}`);
        const call = source
          .split("localFont(")
          .find((part) => part.includes(`variable: "${variable}"`));
        expect(call, variable).toContain(`weight: "${weight}"`);
        expect(call, variable).toContain(`style: "${style}"`);
        expect(call, variable).toContain('prop: "unicode-range"');
        const file = /src: "\.\/(files\/[^"]+\.woff2)"/.exec(call ?? "")?.[1] ?? "";
        expect(existsSync(join(process.cwd(), "src/themes", file)), file).toBe(true);
      }
    },
  );

  it("uses swap and no preload everywhere, latin only from Google", () => {
    expect(source.match(/subsets: \["latin"\]/g)).toHaveLength(1);
    expect(source.match(/display: "swap"/g)).toHaveLength(5);
    expect(source.match(/preload: false/g)).toHaveLength(5);
  });

  it("every theme stays within 4 faces (static upper bound)", () => {
    for (const theme of THEMES) {
      const faces =
        (FONT_WEIGHTS[theme.fonts.heading]?.length ?? 99) +
        (FONT_ITALIC_WEIGHTS[theme.fonts.heading]?.length ?? 0) +
        (FONT_WEIGHTS[theme.fonts.body]?.length ?? 99);
      expect(faces, theme.id).toBeLessThanOrEqual(4);
    }
  });
});
