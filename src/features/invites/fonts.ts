/**
 * Fonts of the invitation (still card and scenes). No preload: a page downloads only the faces its texts use.
 * All the Google subsets are in the CSS, so a name like "Łukasz" finds its letters. The calls must stay literal
 * objects (next/font reads them at build time).
 */
import { Cormorant_Garamond, Italiana } from "next/font/google";

const garamond = Cormorant_Garamond({
  subsets: ["latin"],
  display: "swap",
  preload: false,
  weight: ["300", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-invite-garamond",
});
const italiana = Italiana({
  subsets: ["latin"],
  display: "swap",
  preload: false,
  weight: ["400"],
  variable: "--font-invite-italiana",
});

/** `font-family` values, for `createStage({ fonts })` and for the still card. */
export const inviteFonts = {
  garamond: garamond.style.fontFamily,
  italiana: italiana.style.fontFamily,
} as const;

/** Defines `--font-invite-garamond` and `--font-invite-italiana` on the element that has it. */
export const inviteFontClassName = `${garamond.variable} ${italiana.variable}`;
