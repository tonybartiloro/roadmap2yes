import { APP_NAME } from "@/components/app-name";
import { readSiteUrl } from "@/lib/app-config";
import { DEFAULT_THEME_ID, currentThemeId, getTheme } from "@/themes/approved";
import type { ThemeTokens } from "@/themes/types";
import { escapeHtml, safeUrl } from "../escape";
import { buttonStyle, pageStyle, sheetStyle, type MailLights } from "./glass";

/** Colours used by an email: the light ones of the wedding theme (Giardino without one). */
export type EmailPalette = Pick<
  ThemeTokens,
  | "background"
  | "foreground"
  | "card"
  | "mutedForeground"
  | "primary"
  | "primaryForeground"
  | "accent"
  | "border"
  | "soft"
  | "paper"
>;

export const DEFAULT_PALETTE: EmailPalette = getTheme(DEFAULT_THEME_ID).light;

/** `getTheme` translates a removed name; an unknown one gives Giardino. */
const paletteOf = (themeId: string | undefined): EmailPalette =>
  themeId === undefined ? DEFAULT_PALETTE : getTheme(themeId).light;

/** The lights behind the glass: those of the app in the same theme. */
export function mailLights(themeId: string | undefined, base: string): MailLights {
  const [left, right] = getTheme(themeId ?? DEFAULT_THEME_ID).glow.light;
  return { base, left, right };
}

export interface LayoutInput {
  /** Default: the colours of `themeId`. */
  palette?: EmailPalette;
  /** One-line preview shown by mail clients. */
  preheader: string;
  title: string;
  /** Already-safe HTML (built with `escapeHtml`). */
  bodyHtml: string;
  button?: { label: string; url: string };
  /** Already-safe HTML; `link` is the style of an `<a>` on the dark band of the footer. */
  footerHtml: (link: string) => string;
  /** Saved theme name, translated: roses, logo and colours follow it. Unknown -> Giardino. */
  themeId?: string;
}

const BODY_FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const HEADING_FONT = "Georgia, 'Times New Roman', serif";
const WIDTH = 560;
/** The roses are set in the glass, with this much of it around. */
const INSET = 10;

/** A picture of `public/brand/email` for the shown theme; the name is translated first. */
function pictureUrl(
  kind: "header" | "logo",
  extension: "jpg" | "png",
  themeId: string | undefined,
): string {
  const id = currentThemeId(themeId) ?? DEFAULT_THEME_ID;
  return escapeHtml(`${readSiteUrl()}/brand/email/${kind}-${id}.${extension}`);
}

/** Roses of the theme (source 1120x380, shown at half size): decorative, so no alternative text. */
function rosesHtml(themeId: string | undefined): string {
  return `<img src="${pictureUrl("header", "jpg", themeId)}" width="${WIDTH - 2 * INSET}" alt="" style="display:block;border:0;width:100%;max-width:${WIDTH - 2 * INSET}px;height:auto;border-radius:20px">`;
}

/** Logo (source 280x66, shown at half size) of the shown theme. */
function logoHtml(p: EmailPalette, themeId: string | undefined): string {
  const altStyle = `color:${p.primary};font:700 15px/33px ${HEADING_FONT}`;
  return `<img src="${pictureUrl("logo", "png", themeId)}" width="140" height="33" alt="${escapeHtml(APP_NAME)}" style="display:block;border:0;margin:0 auto;width:140px;height:33px;${altStyle}">`;
}

/** A thin gold line, centred. */
function rule(color: string, margin: string): string {
  return `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:${margin}"><tr><td width="48" height="2" style="width:48px;height:2px;font-size:0;line-height:0;background:${color}">&nbsp;</td></tr></table>`;
}

/**
 * Responsive-safe single column (max 560 px), tables and inline styles only. Header: roses and logo of the theme.
 * Outlook for Windows ignores `max-width`: the `mso` table gives it the same 560 px.
 * Footer: a dark band with the name of the app. With the pictures off every word is still there.
 */
export function renderLayout(input: LayoutInput): string {
  const p = input.palette ?? paletteOf(input.themeId);
  const button = input.button
    ? `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:28px auto 0"><tr><td align="center" bgcolor="${p.primary}" style="${buttonStyle(p.primary)}">` +
      `<a href="${escapeHtml(safeUrl(input.button.url))}" style="display:inline-block;min-height:48px;padding:0 32px;font:600 16px/48px ${BODY_FONT};color:${p.primaryForeground};text-decoration:none">${escapeHtml(input.button.label)}</a>` +
      `</td></tr></table>` +
      `<p style="margin:12px 0 0;font:13px/1.5 ${BODY_FONT};color:${p.mutedForeground};text-align:center;word-break:break-all">${escapeHtml(safeUrl(input.button.url))}</p>`
    : "";
  const link = `color:${p.paper};text-decoration:underline`;
  return `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(input.title)}</title></head>
<body style="margin:0;padding:0;background:${p.background}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(input.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${p.background}" style="${pageStyle(mailLights(input.themeId, p.background))}"><tr><td align="center" style="padding:32px 14px">
<!--[if mso]><table role="presentation" align="center" width="${WIDTH}" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:${WIDTH}px;${sheetStyle(p.card)}">
<tr><td align="center" style="padding:${INSET}px ${INSET}px 0;font-size:0;line-height:0">${rosesHtml(input.themeId)}</td></tr>
<tr><td align="center" style="padding:28px 24px 0;text-align:center">
${logoHtml(p, input.themeId)}
${rule(p.accent, "20px auto")}
<h1 style="margin:0;font:700 26px/1.3 ${HEADING_FONT};color:${p.primary};text-align:center">${escapeHtml(input.title)}</h1>
</td></tr>
<tr><td style="padding:24px 28px 32px;font:16px/1.6 ${BODY_FONT};color:${p.foreground}">
${input.bodyHtml}
${button}
</td></tr>
<tr><td align="center" bgcolor="${p.foreground}" style="padding:28px 28px 30px;background:${p.foreground};border-radius:0 0 29px 29px;font:13px/1.6 ${BODY_FONT};color:${p.paper};text-align:center">
<p style="margin:0;font:700 20px/1.3 ${HEADING_FONT};color:${p.paper}">${escapeHtml(APP_NAME)}</p>
<p style="margin:4px 0 0;font:italic 15px/1.5 ${HEADING_FONT};color:${p.paper}">Il vostro matrimonio, un passo alla volta</p>
${rule(p.accent, "16px auto")}
<p style="margin:0;color:${p.paper}">${input.footerHtml(link)}</p>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}

export function paragraph(html: string): string {
  return `<p style="margin:0 0 16px">${html}</p>`;
}
