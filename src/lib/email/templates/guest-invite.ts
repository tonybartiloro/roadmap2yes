import { luminance, type CardColors, type InviteContent } from "@/domain/invites";
import { escapeHtml, safeUrl } from "../escape";
import { headerText } from "../from";
import type { EmailAttachment, EmailMessage, RenderedEmail } from "../types";
import { buttonStyle, over, pageStyle, sheetStyle, type MailLights } from "./glass";

/**
 * The invitation by email to a guest (FEAT-2026-026, design section 5). It is a letter from the couple: no app
 * name, no logo, no `List-Unsubscribe`. Everything the image shows is also written in the message, so with
 * images off nothing is lost. The same HTML, text and GIF go out on every transport.
 */

/** `<img src="cid:invito">`: the preview replaces this exact text with a `data:` address. */
export const GUEST_INVITE_CID = "invito";
export const GUEST_INVITE_IMAGE_SRC = `cid:${GUEST_INVITE_CID}`;

export interface GuestInviteInput {
  /** The data of THIS invitation, as drawn in the GIF. */
  content: InviteContent;
  /** Subject and text of the couple, already resolved (`resolveText`): a missing value blocks the send before. */
  subject: string;
  body: string;
  /** "Risposte entro il 12 giugno." (`deadlineLine`), or null. */
  deadline: string | null;
  /** The personal link. For the party `?invito=party` is added here. */
  url: string;
  /** Sent again because the data changed (BR11). */
  updated: boolean;
}

// All the names are in the message. A subject this long is cut by every mailbox, and Gmail refuses endless headers.
const MAX_SUBJECT = 250;

const UPDATED = "Aggiornato: ";

/** The subject as it leaves: one line, "Aggiornato: " in front (once: the reservation may have put it) if data changed. */
export function guestInviteSubject(subject: string, updated: boolean): string {
  const line = headerText(subject);
  const characters = [...(updated && !line.startsWith(UPDATED) ? UPDATED + line : line)];
  if (characters.length <= MAX_SUBJECT) return characters.join("");
  const cut = characters.slice(0, MAX_SUBJECT - 1).join("");
  return `${cut.replace(/[\s,]+\S*$/, "")}…`;
}

function personalUrl(raw: string, event: InviteContent["event"]): string {
  const safe = safeUrl(raw);
  // Never send an invitation whose button opens nothing. A fixed text: the link is personal.
  if (safe === "#") throw new Error("guest_invite_bad_url");
  const url = new URL(safe);
  if (event === "party") url.searchParams.set("invito", "party");
  return url.href;
}

/** Text of several lines typed by the couple: each line cleaned, empty lines kept. */
function lines(value: string): string[] {
  return value.split(/\r\n|[\n\r\u2028\u2029]/).map(headerText);
}

const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";
const WRAP = "overflow-wrap:anywhere;word-break:break-word";
/** Text on the sheet of glass and, in dark mode, on the dark one: all above 4.5:1. */
export const GUEST_INVITE_TONES = {
  light: { sheet: "#ffffff", ink: "#2b2622", soft: "#5f5750", link: "#1f4f8f" },
  dark: { page: "#141210", sheet: "#262320", ink: "#f5f0ea", soft: "#cfc6bc", link: "#a9c8f5" },
} as const;

/** Lights in the colours of the chosen style; a dark style lights a pale page of its gold. */
export function letterLights({ bg, edge, accent }: CardColors): MailLights {
  const base = luminance(bg) < 0.2 ? over(accent, 0.2, "#ffffff") : bg;
  return { base, left: over(edge, 0.42, base), right: over(accent, 0.2, base) };
}

function styles(): string {
  const { page, sheet, ink, soft, link } = GUEST_INVITE_TONES.dark;
  return (
    `:root{color-scheme:light dark;supported-color-schemes:light dark}` +
    `@media (max-width:480px){.gi-btn{width:100%!important}}` +
    `@media (prefers-color-scheme:dark){` +
    `.gi-page{background:${page}!important}.gi-sheet{background:${sheet}!important;border-color:#4a443e!important}.gi-ink{color:${ink}!important}` +
    `.gi-soft{color:${soft}!important}.gi-link{color:${link}!important}}` +
    `[data-ogsc] .gi-ink{color:${ink}!important}[data-ogsc] .gi-soft{color:${soft}!important}` +
    `[data-ogsc] .gi-link{color:${link}!important}`
  );
}

/** `to` and the image are added by `guestInviteMessage`. */
export function renderGuestInvite(input: GuestInviteInput): RenderedEmail {
  const { content } = input;
  const url = personalUrl(input.url, content.event);
  const subject = guestInviteSubject(input.subject, input.updated);
  const couple = headerText(content.coupleText);
  const names = headerText(content.namesText);
  const phrase = headerText(content.phrase);
  const place = headerText(content.placeText);
  const facts = [content.dayText, content.timeText, place].filter((fact): fact is string => fact !== null);
  const deadline = input.deadline;
  const body = lines(input.body);
  const kind = content.event === "party" ? "party" : "matrimonio";
  const alt = `Invito al ${kind} di ${couple}: ${names}. ${content.dateText}, ${place}.`;
  const instructions = "Per accettare o rifiutare usa il pulsante: non serve rispondere a questa email.";
  const footer = `Ti scriviamo da parte di ${couple}.`;

  const t = GUEST_INVITE_TONES.light;
  const { bg, ink, accent, edge } = content.colors;
  const lights = letterLights(content.colors);
  const p = (cls: "ink" | "soft", style: string, html: string) =>
    `<p class="gi-${cls}" style="margin:0 0 12px;font:${style};color:${t[cls]};${WRAP}">${html}</p>`;
  const link = escapeHtml(url);

  const html = `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${escapeHtml(subject)}</title><style>${styles()}</style></head>
<body class="gi-page" style="margin:0;padding:0;background:${lights.base}">
<table role="presentation" class="gi-page" width="100%" cellpadding="0" cellspacing="0" bgcolor="${lights.base}" style="${pageStyle(lights)}"><tr><td align="center" style="padding:32px 14px">
<table role="presentation" class="gi-sheet" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;table-layout:fixed;${sheetStyle(t.sheet)}"><tr><td style="padding:22px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed">
<tr><td align="center" style="padding:0 0 24px"><img class="gi-ink" src="${GUEST_INVITE_IMAGE_SRC}" width="360" alt="${escapeHtml(alt)}" style="display:block;border:0;width:100%;max-width:360px;height:auto;margin:0 auto;border-radius:22px;font:16px/1.5 ${SERIF};color:${t.ink}"></td></tr>
<tr><td style="padding:0 0 12px">${p("ink", `17px/1.6 ${FONT}`, body.map(escapeHtml).join("<br>"))}</td></tr>
<tr><td align="center" style="padding:0 0 12px;text-align:center">
<h1 class="gi-ink" style="margin:0 0 12px;font:400 22px/1.4 ${SERIF};color:${t.ink};${WRAP}">${escapeHtml(phrase)}</h1>
${p("ink", `700 20px/1.4 ${SERIF}`, escapeHtml(names))}
${p("ink", `18px/1.4 ${SERIF}`, escapeHtml(couple))}
${p("ink", `17px/1.6 ${FONT}`, facts.map(escapeHtml).join("<br>"))}
${deadline ? p("ink", `17px/1.6 ${FONT}`, escapeHtml(deadline)) : ""}
</td></tr>
<tr><td align="center" style="padding:0 0 12px"><table role="presentation" class="gi-btn" cellpadding="0" cellspacing="0" style="margin:0 auto"><tr><td align="center" bgcolor="${accent}" style="${buttonStyle(accent)};border:1px solid ${bg}"><a href="${link}" style="display:block;padding:14px 32px;font:700 17px/22px ${FONT};color:${bg};text-decoration:none">Apri l'invito</a></td></tr></table></td></tr>
<tr><td align="center" style="padding:0 0 12px;text-align:center"><p style="margin:0;font:14px/1.5 ${FONT};${WRAP}"><a class="gi-link" href="${link}" style="color:${t.link};${WRAP}">${link}</a></p></td></tr>
<tr><td align="center" style="padding:12px 0;text-align:center">
${p("soft", `15px/1.5 ${FONT}`, escapeHtml(instructions))}
</td></tr>
<tr><td align="center" bgcolor="${bg}" style="padding:24px 20px;background:${bg};border:1px solid ${edge};border-radius:22px;text-align:center">
<p style="margin:0;font:22px/1.3 ${SERIF};color:${accent};${WRAP}">${escapeHtml(couple)}</p>
<p style="margin:6px 0 0;font:italic 15px/1.5 ${SERIF};color:${ink};${WRAP}">${escapeHtml(content.dateText)}</p>
<p style="margin:12px 0 0;font:14px/1.5 ${FONT};color:${ink};${WRAP}">${escapeHtml(footer)}</p>
</td></tr>
</table></td></tr></table></td></tr></table></body></html>`;

  const text = [
    ...body,
    "",
    phrase,
    names,
    couple,
    "",
    ...facts,
    ...(deadline ? [deadline] : []),
    "",
    `Apri l'invito: ${url}`,
    "",
    instructions,
    "",
    footer,
  ].join("\n");
  return { subject, html, text };
}

/** The whole message, ready for `sender.deliver`: image, sender name, and one key per reservation. */
export function guestInviteMessage(input: {
  /** From the database, never from the request. */
  to: string;
  rendered: RenderedEmail;
  content: InviteContent;
  gif: Uint8Array;
  /** Id of the reservation (`invite_email_claim`): the key of the only new attempt. */
  sendId: string;
}): EmailMessage {
  const image: EmailAttachment = {
    filename: "invito.gif",
    contentType: "image/gif",
    content: input.gif,
    cid: GUEST_INVITE_CID,
  };
  return {
    to: input.to,
    subject: input.rendered.subject,
    html: input.rendered.html,
    text: input.rendered.text,
    fromName: input.content.coupleText,
    idempotencyKey: `r2y-guest/${input.sendId}`,
    attachments: [image],
  };
}
