import { MIN_TEXT_CONTRAST, cardCssVariables, contrastRatio, luminance, type CardColors, type StyleId } from "@/domain/invites";
import { mix } from "../mix";

export { mix };

/**
 * Shades of the still card, all derived from the five colours of the chosen palette. Computed here (not with
 * `color-mix`) so a test can check the contrast on every shade that lies under a text.
 */

/** Styles that show a card lying on a table; the others write straight on the scene. */
export const ON_TABLE: readonly StyleId[] = ["ceralacca", "nero-oro"];

export type Tones = Readonly<{
  /** Around the card. Never under a text. */
  ground: string;
  /** Highlight of the sheet, under the texts. */
  lift: string;
  /** The sheet of glass at its lower end, under the texts. */
  sheet: string;
  /** The soft lights behind the glass: seen through it, so under the texts too. */
  dawn: string;
  dusk: string;
  /** Decorative only: pattern, light and dark. */
  soft: string;
  pale: string;
  deep: string;
  leaf: string;
  silver: string;
}>;

/** How much of the glass is its own colour (`lift` at the top, `sheet` at the bottom); the rest is what lies behind. */
export const sheetOf = (style: StyleId) =>
  // the card on the table was white paper: its glass is clearer
  style === "ceralacca" ? { top: 0.84, low: 0.78 } : { top: 0.74, low: 0.68 };
/** The glass under the buttons, that has the animation behind it. */
export const PANEL = 0.84;
const veil = (hex: string, alpha: number) => `${hex}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;

const WHITE = "#ffffff";
const BLACK = "#000000";

export function cardTones(style: StyleId, { bg, accent, edge, seal }: CardColors): Tones {
  const dark = luminance(bg) < 0.2;
  const table = style === "nero-oro" ? mix(bg, accent, 0.1) : mix(edge, bg, 0.42);
  const ground = ON_TABLE.includes(style) ? table : dark ? mix(bg, BLACK, 0.45) : mix(bg, edge, 0.3);
  return {
    ground,
    dawn: style === "ceralacca" ? mix(ground, bg, 0.5) : mix(ground, dark ? accent : edge, dark ? 0.3 : 0.5),
    dusk: mix(ground, accent, dark ? 0.2 : 0.22),
    lift: mix(bg, WHITE, dark ? 0.09 : 0.45),
    sheet: mix(bg, WHITE, dark ? 0 : 0.24),
    soft: mix(edge, WHITE, 0.55),
    pale: mix(edge, WHITE, 0.84),
    deep: mix(seal, edge, 0.35),
    leaf: mix("#5f7350", bg, 0.18),
    silver: mix("#c9c7c4", bg, 0.15),
  };
}

/**
 * The colour of the loading's line, that stands on the background itself with no sheet under it: the ink of the
 * palette, deepened only where the background is too near to it for the text to be read.
 */
export function loadingInk(style: StyleId, colors: CardColors): string {
  const { ground, dawn, dusk } = cardTones(style, colors);
  const toward = luminance(ground) < 0.2 ? WHITE : BLACK;
  for (let step = 0; step < 10; step++) {
    const ink = mix(colors.ink, toward, step / 10);
    if ([ground, dawn, dusk].every((under) => contrastRatio(ink, under) >= MIN_TEXT_CONTRAST)) return ink;
  }
  return toward;
}

export function toneCssVariables(style: StyleId, colors: CardColors): Record<`--inv-${string}`, string> {
  const tones = Object.entries(cardTones(style, colors)).map(([name, value]) => [`--inv-${name}`, value]);
  const { lift, sheet } = cardTones(style, colors);
  const { top, low } = sheetOf(style);
  return {
    ...cardCssVariables(colors),
    ...Object.fromEntries(tones),
    "--inv-sheet-top": veil(lift, top),
    "--inv-sheet-low": veil(sheet, low),
    "--inv-panel": veil(colors.bg, PANEL),
  };
}
