/**
 * The two families of the app, no preload, `display: swap`. `check:fonts` enforces the budget.
 * Each call must stay a literal object (next/font reads it at build time).
 *
 * Cormorant Garamond is served from `files/` (Google's static faces, SIL OFL: `files/OFL.txt`) and
 * not through `next/font/google`: the invitations (`features/invites/fonts.ts`) declare the same
 * family name with the variable files, which then replace ours on every page that loads their CSS
 * (38 and 39 KB instead of 23). A local font gets a name of its own.
 * `latin-ext` (Łukasz, Žofia) is a call of its own, because a call takes one `unicode-range`; it
 * comes first in the stack (css.ts) and has no fallback face.
 */
import { Figtree } from "next/font/google";
import localFont from "next/font/local";

const cormorant = localFont({
  src: "./files/cormorant-garamond-600-latin.woff2",
  weight: "600",
  style: "normal",
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
    },
  ],
  variable: "--font-cormorant-garamond",
});
const cormorantExt = localFont({
  src: "./files/cormorant-garamond-600-latin-ext.woff2",
  weight: "600",
  style: "normal",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF",
    },
  ],
  variable: "--font-cormorant-garamond-ext",
});
const cormorantItalic = localFont({
  src: "./files/cormorant-garamond-500-italic-latin.woff2",
  weight: "500",
  style: "italic",
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
    },
  ],
  variable: "--font-cormorant-garamond-italic",
});
const cormorantItalicExt = localFont({
  src: "./files/cormorant-garamond-500-italic-latin-ext.woff2",
  weight: "500",
  style: "italic",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF",
    },
  ],
  variable: "--font-cormorant-garamond-italic-ext",
});
const figtree = Figtree({
  subsets: ["latin"],
  display: "swap",
  preload: false,
  weight: ["400", "600"],
  variable: "--font-figtree",
});

/** Class names that define every `--font-<family>` variable; put them on `<html>`. */
export const fontVariableClassName = [
  cormorant.variable,
  cormorantExt.variable,
  cormorantItalic.variable,
  cormorantItalicExt.variable,
  figtree.variable,
].join(" ");
