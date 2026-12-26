import { APP_NAME } from "@/components/app-name";
import {
  DEFAULT_TEXTS,
  fillWithFallback,
  resolveTexts,
  type StoredTexts,
} from "@/domain/email-texts";
import { escapeHtml, singleLine } from "../escape";
import type { RenderedEmail } from "../types";
import { multilineHtml } from "./invite";
import { paragraph, renderLayout, type EmailPalette } from "./layout";

export interface RecoveryEmailInput {
  /** Name of the member; `null` when unknown or not a member (B3). */
  recipientName: string | null;
  /** One-time link to `/auth/conferma?token_hash=...&type=recovery`. */
  url: string;
  /** Stored couple texts (`null` or no row = defaults). Invalid fields fall back by themselves. */
  texts?: StoredTexts | null;
  palette?: EmailPalette;
  /** Wedding theme id: roses, logo and colours. Unknown or missing: Giardino. */
  themeId?: string;
}

const FIXED =
  "Il link vale un'ora. Se non l'hai chiesto tu, ignora questa email: senza il link nessuno può entrare.";
const FOOTER = "Questa email di accesso non si può disattivare.";

/** Password-recovery email composed by the app (not unsubscribable: no unsubscribe link or header). */
export function renderRecoveryEmail(input: RecoveryEmailInput): RenderedEmail {
  const defaults = DEFAULT_TEXTS.recovery;
  const resolved = resolveTexts("recovery", input.texts);
  const values = { nome: input.recipientName ? singleLine(input.recipientName) : null };
  const greeting = fillWithFallback(resolved.greeting, defaults.greeting, values);
  const body = fillWithFallback(resolved.body, defaults.body, values);
  const subject = singleLine(fillWithFallback(resolved.subject ?? "", defaults.subject!, values));
  const html = renderLayout({
    ...(input.palette ? { palette: input.palette } : {}),
    ...(input.themeId ? { themeId: input.themeId } : {}),
    preheader: "Il link vale un'ora.",
    title: subject,
    bodyHtml: [
      paragraph(multilineHtml(greeting)),
      paragraph(multilineHtml(body)),
      paragraph(escapeHtml(FIXED)),
    ].join("\n"),
    button: { label: "Entra", url: input.url },
    footerHtml: () => escapeHtml(FOOTER),
  });
  const text = [
    greeting,
    "",
    body,
    "",
    FIXED,
    "",
    `Entra: ${input.url}`,
    "",
    FOOTER,
    APP_NAME,
  ].join("\n");
  return { subject, html, text };
}
