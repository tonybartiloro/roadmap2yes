import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { THEMES } from "./catalog";
import { contrastRatio, TEXT_MIN, UI_MIN } from "./contrast";
import { SEMANTIC } from "./css";
import { GLASS, paintOver, PILL_DARK, TINT } from "./glass";
import type { Hex } from "./types";

/** The glass is never the same colour twice: every text is checked where the light behind is strongest. */
describe("glass: readable on every light, in every theme", () => {
  for (const theme of THEMES) {
    for (const mode of ["light", "dark"] as const) {
      const tokens = { ...theme[mode], ...SEMANTIC[mode] };
      const texts = {
        foreground: tokens.foreground,
        mutedForeground: tokens.mutedForeground,
        primary: tokens.primary,
        success: tokens.success,
        warning: tokens.warning,
        destructive: tokens.destructive,
        goldText: tokens.goldText,
      };
      const graphics = { input: tokens.input, accent: tokens.accent, gold: tokens.gold };
      const weak = (surface: string, bg: Hex) =>
        [
          ...Object.entries(texts).map(([n, c]) => [n, contrastRatio(c, bg), TEXT_MIN] as const),
          ...Object.entries(graphics).map(([n, c]) => [n, contrastRatio(c, bg), UI_MIN] as const),
        ]
          .filter(([, ratio, min]) => ratio < min)
          .map(([n, ratio]) => `${n} on ${surface}: ${ratio.toFixed(2)}`);

      it(`${theme.id} ${mode}: on the page and on a card`, () => {
        for (const light of [...theme.glow[mode], tokens.background]) {
          expect(weak(`light ${light}`, light)).toEqual([]);
          expect(
            weak(`card over ${light}`, paintOver(tokens.card, GLASS[mode].card, light)),
          ).toEqual([]);
        }
      });

      it(`${theme.id} ${mode}: tabs, the chosen one, the entry of the menu`, () => {
        const failures: string[] = [];
        const check = (what: string, fg: Hex, bg: Hex) => {
          const ratio = contrastRatio(fg, bg);
          if (ratio < TEXT_MIN) failures.push(`${what}: ${ratio.toFixed(2)}`);
        };
        for (const light of [...theme.glow[mode], tokens.background]) {
          for (const [where, under] of [
            ["page", light],
            ["card", paintOver(tokens.card, GLASS[mode].card, light)],
          ] as const) {
            const tray = paintOver(tokens.primary, TINT, under);
            const pill = mode === "light" ? tokens.card : paintOver("#ffffff", PILL_DARK, tray);
            check(`other tab on ${where} ${light}`, tokens.foreground, tray);
            // the words of "Presenza" keep their colour in the light only
            const words = ["foreground", "success", "destructive", "goldText"] as const;
            for (const name of mode === "light" ? words : (["foreground"] as const)) {
              check(`${name}, chosen on ${where} ${light}`, tokens[name], pill);
            }
          }
          const menu = paintOver(tokens.card, GLASS[mode].float, light);
          check(`menu entry ${light}`, tokens.primary, paintOver(tokens.primary, TINT, menu));
        }
        expect(failures).toEqual([]);
      });

      it(`${theme.id} ${mode}: the menu over a filled button, a sheet over text`, () => {
        // the worst that can pass under it: a button as wide as the menu, not even blurred
        const menu = paintOver(tokens.card, GLASS[mode].float, tokens.primary);
        const entry = paintOver(tokens.primary, TINT, menu);
        for (const [fg, bg] of [
          [tokens.foreground, menu],
          [tokens.mutedForeground, menu],
          [tokens.destructive, menu],
          [tokens.primary, entry],
        ] as const) {
          expect(contrastRatio(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(TEXT_MIN);
        }
        const sheet = paintOver(tokens.card, GLASS[mode].sheet, tokens.background);
        expect(weak("sheet", sheet)).toEqual([]);
      });
    }
  }
});

it("globals.css paints with the same shares", () => {
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
  expect(css).toContain(`var(--primary) ${TINT * 100}%, transparent`);
  expect(css).toContain(`--pill: rgb(255 255 255 / ${PILL_DARK});`);
});

it("less transparency, more contrast and paper win over every theme", () => {
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
  const block = css.slice(css.indexOf("@media (prefers-reduced-transparency"));
  for (const query of ["prefers-contrast: more", "forced-colors: active", "print"]) {
    expect(block.slice(0, block.indexOf("{"))).toContain(query);
  }
  // three attributes: one more than the dark block of a theme
  expect(block).toContain("[data-theme][data-theme][data-theme] {");
  for (const name of ["glass", "glass-float", "glass-sheet"]) {
    expect(block).toContain(`--${name}: var(--card);`);
  }
  expect(css.slice(css.indexOf("@layer base"), css.indexOf(block))).not.toContain(
    "prefers-reduced-transparency",
  );
});
