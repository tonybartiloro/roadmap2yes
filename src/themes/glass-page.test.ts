import { expect, it } from "vitest";
import { DEFAULT_THEME_ID, getTheme } from "./approved";
import { contrastRatio, TEXT_MIN } from "./contrast";
import { GLASS, paintOver } from "./glass";
import { GLASS_PAGE_DARK, GLASS_PAGE_LIGHT } from "./glass-page";

it.each([
  ["light", GLASS_PAGE_LIGHT],
  ["dark", GLASS_PAGE_DARK],
] as const)("has the lights and the glass of Giardino in the %s, and the text on it is readable", (mode, css) => {
  const theme = getTheme(DEFAULT_THEME_ID);
  const { card, foreground, mutedForeground, background } = theme[mode];
  const alpha = GLASS[mode].card;
  theme.glow[mode].forEach((light, i) => expect(css).toContain(`--g${i + 1}:${light.toLowerCase()}`));
  const rgb = [1, 3, 5].map((i) => parseInt(card.slice(i, i + 2), 16)).join(",");
  expect(css).toContain(`--glass:rgba(${rgb},${String(alpha).slice(1)})`);
  for (const light of [background, ...theme.glow[mode]]) {
    for (const text of [foreground, mutedForeground]) {
      expect(contrastRatio(text, paintOver(card, alpha, light))).toBeGreaterThanOrEqual(TEXT_MIN);
    }
  }
});
