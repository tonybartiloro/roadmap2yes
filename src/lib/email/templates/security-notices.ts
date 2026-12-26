import { APP_NAME } from "@/components/app-name";
import { escapeHtml, singleLine } from "../escape";
import type { RenderedEmail } from "../types";
import { paragraph, renderLayout, type EmailPalette } from "./layout";

function render(
  subject: string,
  preheader: string,
  greeting: string,
  lines: string[],
  button: { label: string; url: string },
  palette: EmailPalette | undefined,
  themeId: string | undefined,
): RenderedEmail {
  const footer = "Questa è una notifica di sicurezza e non si può disattivare.";
  const html = renderLayout({
    ...(palette ? { palette } : {}),
    ...(themeId ? { themeId } : {}),
    preheader,
    title: subject,
    bodyHtml: [greeting, ...lines].map((l) => paragraph(escapeHtml(l))).join("\n"),
    button,
    footerHtml: () => escapeHtml(footer),
  });
  const text = [
    greeting,
    "",
    ...lines.flatMap((l) => [l, ""]),
    `${button.label}: ${button.url}`,
    "",
    footer,
    APP_NAME,
  ].join("\n");
  return { subject, html, text };
}

export interface TempCodeNoticeInput {
  recipientName: string;
  /** Who set the temporary code (display name of the other partner). */
  actorName: string;
  loginUrl: string;
  palette?: EmailPalette;
  /** Wedding theme id: roses, logo and colours. */
  themeId?: string;
}

/** "Temporary code set by {name}" security notice (plan §4.5.4a). */
export function renderTempCodeNotice(input: TempCodeNoticeInput): RenderedEmail {
  const actor = singleLine(input.actorName);
  return render(
    "Hanno impostato un codice temporaneo per te",
    `${actor} ha impostato un codice temporaneo per il tuo accesso.`,
    `Ciao ${singleLine(input.recipientName)},`,
    [
      `${actor} ha impostato un codice temporaneo per il tuo accesso. Al prossimo ingresso ti chiederemo di scegliere un nuovo codice tutto tuo.`,
      "Se non te l'aspettavi, parlane subito con lui o con lei e cambia il codice appena entri.",
    ],
    { label: "Vai all'accesso", url: input.loginUrl },
    input.palette,
    input.themeId,
  );
}

export interface EmailChangedNoticeInput {
  recipientName: string;
  loginUrl: string;
  palette?: EmailPalette;
  /** Wedding theme id: roses, logo and colours. */
  themeId?: string;
}

/** Sent to the OLD address when the login email was changed (plan §4.6). */
export function renderEmailChangedNotice(input: EmailChangedNoticeInput): RenderedEmail {
  return render(
    "La tua email di accesso è cambiata",
    "Da ora si entra con un altro indirizzo.",
    `Ciao ${singleLine(input.recipientName)},`,
    [
      `L'email con cui entri in ${APP_NAME} è stata cambiata: da ora l'accesso si fa con il nuovo indirizzo.`,
      "Se non sei stato tu, avvisa subito il tuo partner e cambia il codice dall'app.",
    ],
    { label: "Vai all'accesso", url: input.loginUrl },
    input.palette,
    input.themeId,
  );
}

export type EmailServiceChange = "credentials" | "on" | "off" | "cleared";

export interface EmailServiceNoticeInput {
  recipientName: string;
  /** Display name of the partner who made the change. */
  actorName: string;
  change: EmailServiceChange;
  /** "Gmail" or "Resend": the name of the service, never an address or a secret. */
  serviceLabel: string;
  /** Link to the page "Servizio email". */
  pageUrl: string;
  palette?: EmailPalette;
  themeId?: string;
}

/** Sent to both partners when the email service changes (ADR-0010). Says what changed, never the values. */
export function renderEmailServiceNotice(input: EmailServiceNoticeInput): RenderedEmail {
  const actor = singleLine(input.actorName);
  const service = singleLine(input.serviceLabel);
  const what: Record<EmailServiceChange, { subject: string; line: string }> = {
    credentials: {
      subject: "Sono cambiati i dati del servizio email",
      line: `${actor} ha cambiato la password, la chiave o gli indirizzi del servizio email (${service}).`,
    },
    on: {
      subject: "Hanno acceso le email dell'app",
      line: `${actor} ha acceso le email dell'app: da ora partono da ${service}.`,
    },
    off: {
      subject: "Hanno spento le email dell'app",
      line: `${actor} ha spento le email dell'app (partivano da ${service}): finché non si riaccendono non partono promemoria né link per il codice.`,
    },
    cleared: {
      subject: "Hanno tolto la password del servizio email",
      line: `${actor} ha tolto la password o la chiave di ${service} dall'app.`,
    },
  };
  const { subject, line } = what[input.change];
  return render(
    subject,
    line,
    `Ciao ${singleLine(input.recipientName)},`,
    [line, "Se non siete stati voi, cambia subito il codice dall'app e guarda il servizio email."],
    { label: "Apri Servizio email", url: input.pageUrl },
    input.palette,
    input.themeId,
  );
}
