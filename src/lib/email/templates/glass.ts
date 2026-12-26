import { paintOver } from "@/themes/glass";
import type { Hex } from "@/themes/types";

/**
 * The glass look in an email. No client blurs what is behind, so it is drawn: soft lights on the page, a milky sheet
 * with a bright rim, buttons that catch the light. Every value has a plain colour before it (`bgcolor`,
 * `background-color`): a client that ignores gradients or transparency (Outlook for Windows) shows a flat, whole email.
 */

/** `top` at `alpha` over `under`, for the colours of the invitations, that are plain strings. */
export const over = (top: string, alpha: number, under: string): string => paintOver(top as Hex, alpha, under as Hex);

/** How much of the sheet is its own colour. */
export const MAIL_SHEET = 0.74;

export type MailLights = Readonly<{ base: string; left: string; right: string }>;

/** Style of the page: the plain colour, then the lights. */
export const pageStyle = ({ base, left, right }: MailLights): string =>
  `background-color:${base};background-image:radial-gradient(60% 420px at 0% 60px,${left},transparent 75%),` +
  `radial-gradient(60% 460px at 100% 320px,${right},transparent 75%),radial-gradient(80% 380px at 40% 100%,${left},transparent 75%)`;

const veil = (hex: string, alpha: number) =>
  `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${alpha})`;

export const sheetStyle = (color: string): string =>
  `background-color:${color};background-color:${veil(color, MAIL_SHEET)};border:1px solid #ffffff;border-radius:30px;` +
  `border-collapse:separate;box-shadow:0 18px 48px -18px rgba(30,40,35,.36)`;

/** The light stays on the upper edge: the label is on the plain colour. */
export const buttonStyle = (color: string): string =>
  `background-color:${color};background-image:linear-gradient(180deg,rgba(255,255,255,.24),rgba(255,255,255,0) 30%);` +
  `border-radius:999px;box-shadow:inset 0 1px 0 rgba(255,255,255,.45)`;

/** The colours a text of the sheet can have behind it: for the tests of contrast. */
export const underText = (color: string, { base, left, right }: MailLights): string[] => [
  color,
  ...[base, left, right].map((light) => over(color, MAIL_SHEET, light)),
];
