/**
 * Weights per family loaded by the interface (FEAT-2026-029 design §2: headings in one upright
 * weight plus one italic, body 400 and 600). Mirrors the literal `next/font/google` calls in
 * `fonts.ts` (a unit test keeps them aligned).
 */
export const FONT_WEIGHTS: Readonly<Record<string, readonly string[]>> = {
  "Cormorant Garamond": ["600"],
  Figtree: ["400", "600"],
};

/** Italic faces, each in a call of its own (one call for both makes Google serve variable files). */
export const FONT_ITALIC_WEIGHTS: Readonly<Record<string, readonly string[]>> = {
  "Cormorant Garamond": ["500"],
};
