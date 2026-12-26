import type { Hex, ThemeMode } from "./types";

/**
 * How dense the glass is: the share of `card` over what lies behind. The lowest that keeps every text readable
 * (`glass.test.ts`). `card` lies on the soft lights of the page; `float` (menu, bars) over scrolling content;
 * `sheet` over a whole page, dimmed.
 */
export const GLASS: Readonly<Record<ThemeMode, { card: number; float: number; sheet: number }>> = {
  light: { card: 0.58, float: 0.76, sheet: 0.86 },
  dark: { card: 0.62, float: 0.74, sheet: 0.86 },
};

/** `tint` in globals.css: the tray of the tabs and the chosen entry of the menu, a share of `primary`. */
export const TINT = 0.11;
/** The chosen tab in the dark: white, over the tray. */
export const PILL_DARK = 0.14;

/** `top` at `alpha` over `under`, as the browser paints it. */
export function paintOver(top: Hex, alpha: number, under: Hex): Hex {
  const at = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const mixed = [0, 1, 2].map((i) =>
    Math.round(at(top, i) * alpha + at(under, i) * (1 - alpha))
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${mixed.join("")}`;
}
