import { APP_NAME } from "@/components/app-name";
import { formatEuro } from "@/lib/money";
import type { PlainDate } from "@/lib/dates/plain-date";
import { escapeHtml, safeUrl, singleLine } from "../escape";
import type { RenderedEmail } from "../types";
import { formatLongDate, limitRows } from "./format";
import { multilineHtml } from "./invite";
import { paragraph, renderLayout, type EmailPalette } from "./layout";
import {
  DEFAULT_TEXTS,
  fillWithFallback,
  resolveTexts,
  type StoredTexts,
} from "@/domain/email-texts";

export interface ReminderTask {
  title: string;
  dueDate: PlainDate;
  /** The reference date is provisional (plan §7: "data provvisoria" note). */
  provisional?: boolean;
}

export interface ReminderPayment {
  /** The supplier's name when there is one, else the item's description. */
  name: string;
  kind: "deposit" | "balance" | "other";
  amountCents: number;
  dueDate: PlainDate;
}

/** Payments of the same reminder (FEAT-2026-034, AC13). */
export interface ReminderPayments {
  sevenDays: readonly ReminderPayment[];
  today: readonly ReminderPayment[];
  /** Link to Soldi > Pagamenti: the button when there is no task. */
  url: string;
  /** The button when there are both tasks and payments. */
  homeUrl: string;
}

export interface Unsubscribe {
  url: string;
}

const ONE_CLICK = "List-Unsubscribe=One-Click";

function unsubscribeHeaders(url: string): Record<string, string> | undefined {
  // Only a validated http(s) URL that cannot break the `<...>` syntax goes in the header.
  if (safeUrl(url) === "#" || /[<>\s]/.test(url)) return undefined;
  return { "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": ONE_CLICK };
}

function taskLine(task: ReminderTask): string {
  const note = task.provisional ? " (data provvisoria)" : "";
  return `${singleLine(task.title)}${note}`;
}

function listHtml(rows: string[], more: number): string {
  const items = rows.map(
    (r) => `<li style="margin:0 0 6px"><strong>${escapeHtml(r)}</strong></li>`,
  );
  if (more > 0) items.push(`<li style="margin:0 0 6px">e altri ${more}</li>`);
  return `<ul style="margin:0 0 16px;padding-left:20px">${items.join("")}</ul>`;
}

function listText(rows: string[], more: number): string[] {
  return [...rows.map((r) => `- ${r}`), ...(more > 0 ? [`- e altri ${more}`] : [])];
}

export interface ReminderEmailInput {
  recipientName: string;
  /** Tasks due in 7 days / today. At least one task or payment is needed. */
  sevenDays: readonly ReminderTask[];
  today: readonly ReminderTask[];
  /** Link to the Percorso. */
  appUrl: string;
  payments?: ReminderPayments;
  unsubscribeUrl: string;
  palette?: EmailPalette;
  /** Wedding theme id: roses, logo and colours. */
  themeId?: string;
  /** Stored couple texts (greeting, body); the subject is always written by the app. */
  texts?: StoredTexts | null;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function reminderSubject(
  sevenDays: readonly ReminderTask[],
  today: readonly ReminderTask[],
  sevenDayPayments: readonly ReminderPayment[],
  todayPayments: readonly ReminderPayment[],
): string {
  const tasks = sevenDays.length + today.length;
  const payments = sevenDayPayments.length + todayPayments.length;
  const prefix =
    today.length + todayPayments.length === 0
      ? "Tra 7 giorni"
      : sevenDays.length + sevenDayPayments.length === 0
        ? "Oggi"
        : "Promemoria di oggi";
  if (payments === 0) {
    if (tasks === 1) return `${prefix}: ${taskLine((today[0] ?? sevenDays[0])!)}`;
    return `${prefix}: ${tasks} cose da fare`;
  }
  if (tasks === 0) {
    if (payments === 1) {
      const only = (todayPayments[0] ?? sevenDayPayments[0])!;
      return `${prefix} da pagare: ${singleLine(only.name)}`;
    }
    return `${prefix}: ${payments} pagamenti`;
  }
  return `${prefix}: ${count(tasks, "cosa da fare", "cose da fare")} e ${count(payments, "pagamento", "pagamenti")}`;
}

const PAYMENT_WORDS: Record<ReminderPayment["kind"], string> = {
  deposit: "acconto",
  balance: "saldo",
  other: "pagamento",
};

function paymentLine(payment: ReminderPayment, isToday: boolean): string {
  const day = `${isToday ? "oggi, " : ""}${formatLongDate(payment.dueDate)}`;
  return `${singleLine(payment.name)}: ${PAYMENT_WORDS[payment.kind]} di ${formatEuro(payment.amountCents)}, ${day}`;
}

/** One reminder email per user per day (DES-26): blocks "tra 7 giorni", "oggi" and "pagamenti", max 5 rows each. */
export function renderReminderEmail(input: ReminderEmailInput): RenderedEmail {
  const todayPayments = input.payments?.today ?? [];
  const sevenDayPayments = input.payments?.sevenDays ?? [];
  const hasTasks = input.sevenDays.length + input.today.length > 0;
  const hasPayments = todayPayments.length + sevenDayPayments.length > 0;
  if (!hasTasks && !hasPayments) {
    throw new Error("renderReminderEmail needs at least one task or payment");
  }
  const subject = singleLine(
    reminderSubject(input.sevenDays, input.today, sevenDayPayments, todayPayments),
  );
  let button = { label: "Apri il Percorso", url: input.appUrl };
  if (input.payments && hasPayments) {
    button = hasTasks
      ? { label: `Apri ${APP_NAME}`, url: input.payments.homeUrl }
      : { label: "Apri i pagamenti", url: input.payments.url };
  }
  const name = singleLine(input.recipientName);
  const blocks: { heading: string; rows: string[]; more: number }[] = [];
  if (input.sevenDays.length > 0) {
    const { shown, more } = limitRows(input.sevenDays);
    blocks.push({
      heading: "Tra 7 giorni",
      rows: shown.map((t) => `${taskLine(t)}, ${formatLongDate(t.dueDate)}`),
      more,
    });
  }
  if (input.today.length > 0) {
    const { shown, more } = limitRows(input.today);
    blocks.push({ heading: "Oggi", rows: shown.map(taskLine), more });
  }
  if (hasPayments) {
    // Today's first: they are the ones that cannot wait, and must not fall under "e altri".
    const { shown, more } = limitRows([
      ...todayPayments.map((p) => paymentLine(p, true)),
      ...sevenDayPayments.map((p) => paymentLine(p, false)),
    ]);
    blocks.push({ heading: "Pagamenti", rows: shown, more });
  }
  const defaults = DEFAULT_TEXTS.reminder;
  const resolved = resolveTexts("reminder", input.texts);
  const values = { nome: name };
  const greeting = fillWithFallback(resolved.greeting, defaults.greeting, values);
  const intro = fillWithFallback(resolved.body, defaults.body, values);
  const footer = "Non vuoi più questi promemoria? Disattivali con un tocco:";
  const bodyHtml = [
    paragraph(multilineHtml(greeting)),
    paragraph(multilineHtml(intro)),
    ...blocks.map(
      (b) =>
        `<h2 style="margin:0 0 8px;font-size:17px">${escapeHtml(b.heading)}</h2>${listHtml(b.rows, b.more)}`,
    ),
  ].join("\n");
  const html = renderLayout({
    ...(input.palette ? { palette: input.palette } : {}),
    ...(input.themeId ? { themeId: input.themeId } : {}),
    preheader: subject,
    title: subject,
    bodyHtml,
    button,
    footerHtml: (link) =>
      `${escapeHtml(footer)} <a href="${escapeHtml(safeUrl(input.unsubscribeUrl))}" style="${link}">disattiva i promemoria</a>`,
  });
  const text = [
    greeting,
    "",
    intro,
    "",
    ...blocks.flatMap((b) => [`${b.heading}:`, ...listText(b.rows, b.more), ""]),
    `${button.label}: ${button.url}`,
    "",
    `${footer} ${input.unsubscribeUrl}`,
    APP_NAME,
  ].join("\n");
  const headers = unsubscribeHeaders(input.unsubscribeUrl);
  return headers ? { subject, html, text, headers } : { subject, html, text };
}

export interface DigestTodo extends ReminderTask {
  /** Past due: shown as "da recuperare", neutral tone. */
  overdue?: boolean;
}

export interface DigestPayment {
  description: string;
  amountCents: number;
  dueDate: PlainDate;
}

export interface DigestEmailInput {
  recipientName: string;
  /** Display name of the other partner (for "Novità di {nome}"). */
  partnerName: string;
  todo: readonly DigestTodo[];
  payments: readonly DigestPayment[];
  /** Max 3 are shown. */
  news: readonly string[];
  appUrl: string;
  /** Link to Opzioni > Promemoria. */
  preferencesUrl: string;
  unsubscribeUrl: string;
  palette?: EmailPalette;
  /** Wedding theme id: roses, logo and colours. */
  themeId?: string;
  /** Stored couple texts (subject, greeting, body). */
  texts?: StoredTexts | null;
}

const MAX_NEWS = 3;

/** Monday digest. Returns `null` when there is nothing to report: we do not write (AC51). */
export function renderDigestEmail(input: DigestEmailInput): RenderedEmail | null {
  if (input.todo.length + input.payments.length + input.news.length === 0) return null;
  const name = singleLine(input.recipientName);
  const partner = singleLine(input.partnerName);
  const sections: { heading: string; rows: string[]; more: number }[] = [];
  if (input.todo.length > 0) {
    const { shown, more } = limitRows(input.todo);
    sections.push({
      heading: "Da fare",
      rows: shown.map(
        (t) => `${taskLine(t)}, ${t.overdue ? "da recuperare" : formatLongDate(t.dueDate)}`,
      ),
      more,
    });
  }
  if (input.payments.length > 0) {
    const { shown, more } = limitRows(input.payments);
    sections.push({
      heading: "Pagamenti in arrivo",
      rows: shown.map(
        (p) =>
          `${singleLine(p.description)}, ${formatEuro(p.amountCents)}, ${formatLongDate(p.dueDate)}`,
      ),
      more,
    });
  }
  if (input.news.length > 0) {
    const { shown, more } = limitRows(input.news, MAX_NEWS);
    sections.push({ heading: `Novità di ${partner}`, rows: shown.map(singleLine), more });
  }
  const defaults = DEFAULT_TEXTS.digest;
  const resolved = resolveTexts("digest", input.texts);
  const values = { nome: name, partner };
  const greeting = fillWithFallback(resolved.greeting, defaults.greeting, values);
  const intro = fillWithFallback(resolved.body, defaults.body, values);
  const subject = singleLine(fillWithFallback(resolved.subject ?? "", defaults.subject!, values));
  const footer = "Non vuoi più il riepilogo del lunedì? Disattivalo con un tocco:";
  const change = "Cambi idea? Puoi riattivarlo da Opzioni > Promemoria:";
  const bodyHtml = [
    paragraph(multilineHtml(greeting)),
    paragraph(multilineHtml(intro)),
    ...sections.map(
      (s) =>
        `<h2 style="margin:0 0 8px;font-size:17px">${escapeHtml(s.heading)}</h2>${listHtml(s.rows, s.more)}`,
    ),
  ].join("\n");
  const html = renderLayout({
    ...(input.palette ? { palette: input.palette } : {}),
    ...(input.themeId ? { themeId: input.themeId } : {}),
    preheader: "Scadenze, pagamenti e novità della settimana.",
    title: subject,
    bodyHtml,
    button: { label: `Apri ${APP_NAME}`, url: input.appUrl },
    footerHtml: (link) =>
      `${escapeHtml(footer)} <a href="${escapeHtml(safeUrl(input.unsubscribeUrl))}" style="${link}">disattiva il riepilogo</a><br>${escapeHtml(change)} <a href="${escapeHtml(safeUrl(input.preferencesUrl))}" style="${link}">Promemoria</a>`,
  });
  const text = [
    greeting,
    "",
    intro,
    "",
    ...sections.flatMap((s) => [`${s.heading}:`, ...listText(s.rows, s.more), ""]),
    `Apri ${APP_NAME}: ${input.appUrl}`,
    "",
    `${footer} ${input.unsubscribeUrl}`,
    `${change} ${input.preferencesUrl}`,
    APP_NAME,
  ].join("\n");
  const headers = unsubscribeHeaders(input.unsubscribeUrl);
  return headers ? { subject, html, text, headers } : { subject, html, text };
}
