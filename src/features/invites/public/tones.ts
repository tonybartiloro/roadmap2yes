import { cardCssVariables, luminance, type CardColors, type StyleId } from "@/domain/invites";

/**
 * Shades of the still card, all derived from the five colours of the chosen palette. Computed here (not with
 * `color-mix`) so a test can check the contrast on every shade that lies under a text.
 */

/** `t` = 0 gives `a`, 1 gives `b`. */
export function mix(a: string, b: string, t: number): string {
  const at = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * t).toString(16).padStart(2, "0")).join("")}`;
}

/** Styles that show a card lying on a table; the others write straight on the scene. */
export const ON_TABLE: readonly StyleId[] = ["ceralacca", "nero-oro"];

export type Tones = Readonly<{
  /** Around the card. Never under a text. */
  ground: string;
  /** Highlight of the background, under the texts. */
  lift: string;
  /** Warm light in the background, under the texts. */
  glow: string;
  /** Decorative only: pattern, light and dark. */
  soft: string;
  pale: string;
  deep: string;
  leaf: string;
  silver: string;
}>;

const WHITE = "#ffffff";
const BLACK = "#000000";

export function cardTones(style: StyleId, { bg, accent, edge, seal }: CardColors): Tones {
  const dark = luminance(bg) < 0.2;
  const table = style === "nero-oro" ? mix(bg, accent, 0.1) : mix(edge, bg, 0.42);
  return {
    ground: ON_TABLE.includes(style) ? table : dark ? mix(bg, BLACK, 0.45) : mix(bg, edge, 0.3),
    lift: mix(bg, WHITE, dark ? 0.09 : 0.45),
    glow: mix(bg, accent, dark ? 0.16 : 0),
    soft: mix(edge, WHITE, 0.55),
    pale: mix(edge, WHITE, 0.84),
    deep: mix(seal, edge, 0.35),
    leaf: mix("#5f7350", bg, 0.18),
    silver: mix("#c9c7c4", bg, 0.15),
  };
}

export function toneCssVariables(style: StyleId, colors: CardColors): Record<`--inv-${string}`, string> {
  const tones = Object.entries(cardTones(style, colors)).map(([name, value]) => [`--inv-${name}`, value]);
  return { ...cardCssVariables(colors), ...Object.fromEntries(tones) };
}
