import { APP_NAME } from "@/components/app-name";
import { escapeHtml, singleLine } from "../escape";
import type { RenderedEmail } from "../types";
import { formatInstantDay } from "./format";
import { paragraph, renderLayout, type EmailPalette } from "./layout";
import {
  fillWithFallback,
  DEFAULT_TEXTS,
  resolveTexts,
  type StoredTexts,
} from "@/domain/email-texts";

/** Couple text as safe HTML: escaped after composition, then each `\n` becomes `<br>` (AC7). */
export function multilineHtml(composed: string): string {
  return escapeHtml(composed).replace(/\n/g, "<br>");
}

export interface InviteEmailInput {
  /** Name of the invited partner; `null` when unknown. */
  inviteeName: string | null;
  inviterName: string;
  /** One-time link to `/invito/[token]`. */
  url: string;
  expiresAt: Date;
  palette?: EmailPalette;
  /** Wedding theme id: roses, logo and colours. */
  themeId?: string;
  /** Stored couple texts (`null` fields or no row = defaults). Invalid fields fall back by themselves. */
  texts?: StoredTexts | null;
}

/** Partner invitation (AC52: not unsubscribable, so no unsubscribe link or header). */
export function renderInviteEmail(input: InviteEmailInput): RenderedEmail {
  const inviter = singleLine(input.inviterName);
  const values = {
    nome: input.inviteeName ? singleLine(input.inviteeName) : null,
    partner: inviter,
  };
  const resolved = resolveTexts("invite", input.texts);
  const greeting = fillWithFallback(resolved.greeting, DEFAULT_TEXTS.invite.greeting, values);
  const body = fillWithFallback(resolved.body, DEFAULT_TEXTS.invite.body, values);
  const until = formatInstantDay(input.expiresAt);
  const lines = [
    `Il link vale 7 giorni (fino al ${until}) ed è solo per questo indirizzo: lì scegli il tuo codice d'accesso.`,
    "Se non te l'aspettavi, ignora questa email: non succede niente.",
  ];
  const footer = "Questa email non si può disattivare perché è un invito.";
  const subject = singleLine(
    fillWithFallback(resolved.subject ?? "", DEFAULT_TEXTS.invite.subject!, values),
  );
  const html = renderLayout({
    ...(input.palette ? { palette: input.palette } : {}),
    ...(input.themeId ? { themeId: input.themeId } : {}),
    preheader: `${inviter} vuole organizzare il matrimonio insieme a te.`,
    title: subject,
    bodyHtml: [
      paragraph(multilineHtml(greeting)),
      paragraph(multilineHtml(body)),
      ...lines.map((l) => paragraph(escapeHtml(l))),
    ].join("\n"),
    button: { label: "Entra nello spazio", url: input.url },
    footerHtml: () => escapeHtml(footer),
  });
  const text = [
    greeting,
    "",
    body,
    "",
    ...lines.flatMap((l) => [l, ""]),
    `Entra nello spazio: ${input.url}`,
    "",
    footer,
    APP_NAME,
  ].join("\n");
  return { subject, html, text };
}
