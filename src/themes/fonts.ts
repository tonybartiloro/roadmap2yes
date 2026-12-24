/**
 * The two families of the app, one `next/font/google` call per face group: `latin` subset,
 * `display: swap` with automatic fallback metrics, no preload. `check:fonts` enforces the budget.
 * Cormorant Garamond takes two calls (600, and 500 italic): in a single one Google serves the
 * variable files, much heavier. Each call must stay a literal object (next/font reads it at build
 * time).
 */
import { Cormorant_Garamond, Figtree } from "next/font/google";

const fontCormorantGaramond = Cormorant_Garamond({
  subsets: ["latin"],
  display: "swap",
  preload: false,
  weight: ["600"],
  variable: "--font-cormorant-garamond",
});
const fontCormorantGaramondItalic = Cormorant_Garamond({
  subsets: ["latin"],
  display: "swap",
  preload: false,
  weight: ["500"],
  style: ["italic"],
  variable: "--font-cormorant-garamond-italic",
});
const fontFigtree = Figtree({
  subsets: ["latin"],
  display: "swap",
  preload: false,
  weight: ["400", "600"],
  variable: "--font-figtree",
});

/** Class names that define every `--font-<family>` variable; put them on `<html>`. */
export const fontVariableClassName = [
  fontCormorantGaramond.variable,
  fontCormorantGaramondItalic.variable,
  fontFigtree.variable,
].join(" ");
