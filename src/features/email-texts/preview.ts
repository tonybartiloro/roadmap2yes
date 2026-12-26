import { EMAIL_FIELDS, cleanText, isEditable, type EmailKind, type StoredTexts } from "@/domain/email-texts";
import {
  renderDigestEmail,
  renderEmailChangedNotice,
  renderInviteEmail,
  renderRecoveryEmail,
  renderReminderEmail,
  renderTempCodeNotice,
} from "@/lib/email/templates";
import { addDays, todayInRome } from "@/lib/dates/plain-date";
import type { Database } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Draft, InvalidField, PreviewKind, PreviewResult } from "./types";

/**
 * The preview of an email (AC4, B11): the REAL renderers with sample data, so subject and HTML are what a send
 * would produce. It reads and writes no texts (only the wedding's theme, for its roses, logo and colours) and refuses without a session.
 * Every `href` is stripped from the composed HTML: the text stays, no link goes anywhere. The renderers produce no script.
 */
export const PREVIEW_SAMPLE = {
  recipient: "Anna",
  partner: "Luca",
  /** Every link of the sample points nowhere real. */
  url: "https://example.test/anteprima",
  task: "Scegliere la location",
  taskToday: "Confermare il fiorista",
  payment: { description: "Acconto fotografo", amountCents: 30000 },
  /** The reminder says deposit or balance by itself: here only who is paid. */
  paymentDue: { name: "Fotografo", kind: "deposit", amountCents: 30000 },
  news: "Luca ha aggiunto un'idea per la torta",
} as const;

type Db = SupabaseClient<Database>;

/** Removes the `href` attribute from every tag (couple text is escaped, so a `<` in the HTML is always a real tag). */
export function stripHrefs(html: string): string {
  return html.replace(/<[a-zA-Z][^>]*>/g, (tag) => tag.replace(/\s+href\s*=\s*(?:"[^"]*"|'[^']*')/gi, ""));
}

/** The draft as stored texts: an invalid or empty field is null (so the renderer uses the default), invalid ones are listed. */
export function draftToStored(kind: EmailKind, draft: Draft): { texts: StoredTexts; invalid: InvalidField[] } {
  const fields: Record<(typeof EMAIL_FIELDS)[number], string | null> = { subject: null, greeting: null, body: null };
  const invalid: InvalidField[] = [];
  for (const field of EMAIL_FIELDS) {
    const raw = draft[field];
    if (raw === null || raw === undefined || !isEditable(kind, field)) continue;
    const cleaned = cleanText(kind, field, raw);
    if (cleaned.ok) fields[field] = cleaned.value;
    else invalid.push({ field, reason: cleaned.reason, ...(cleaned.token !== undefined ? { token: cleaned.token } : {}) });
  }
  return { texts: fields, invalid };
}

/** Pure: composes the sample email. `now` only places the sample dates. */
export function composeSample(
  kind: PreviewKind,
  draft: Draft | undefined,
  options: { now: Date; themeId?: string },
): { subject: string; html: string; text: string; invalid: InvalidField[] } | null {
  const { recipient, partner, url } = PREVIEW_SAMPLE;
  const theme = options.themeId ? { themeId: options.themeId } : {};
  const editable = kind !== "temp_code" && kind !== "email_changed";
  const { texts, invalid } = editable && draft ? draftToStored(kind, draft) : { texts: null, invalid: [] };
  const today = todayInRome(options.now);
  const inSevenDays = addDays(today, 7);

  let rendered;
  switch (kind) {
    case "invite":
      rendered = renderInviteEmail({
        inviteeName: recipient,
        inviterName: partner,
        url,
        expiresAt: new Date(options.now.getTime() + 7 * 24 * 60 * 60 * 1000),
        texts,
        ...theme,
      });
      break;
    case "reminder":
      rendered = renderReminderEmail({
        recipientName: recipient,
        sevenDays: [{ title: PREVIEW_SAMPLE.task, dueDate: inSevenDays }],
        today: [{ title: PREVIEW_SAMPLE.taskToday, dueDate: today }],
        payments: {
          sevenDays: [{ ...PREVIEW_SAMPLE.paymentDue, dueDate: inSevenDays }],
          today: [],
          url,
          homeUrl: url,
        },
        appUrl: url,
        unsubscribeUrl: url,
        texts,
        ...theme,
      });
      break;
    case "digest":
      rendered = renderDigestEmail({
        recipientName: recipient,
        partnerName: partner,
        todo: [{ title: PREVIEW_SAMPLE.task, dueDate: inSevenDays }],
        payments: [{ ...PREVIEW_SAMPLE.payment, dueDate: inSevenDays }],
        news: [PREVIEW_SAMPLE.news],
        appUrl: url,
        preferencesUrl: url,
        unsubscribeUrl: url,
        texts,
        ...theme,
      });
      break;
    case "recovery":
      rendered = renderRecoveryEmail({ recipientName: recipient, url, texts, ...theme });
      break;
    case "temp_code":
      rendered = renderTempCodeNotice({ recipientName: recipient, actorName: partner, loginUrl: url, ...theme });
      break;
    case "email_changed":
      rendered = renderEmailChangedNotice({ recipientName: recipient, loginUrl: url, ...theme });
      break;
  }
  if (!rendered) return null;
  return { subject: rendered.subject, html: stripHrefs(rendered.html), text: rendered.text, invalid };
}

export function renderPreview(
  kind: PreviewKind,
  draft: Draft | undefined,
  options: { now: Date; themeId?: string },
): PreviewResult {
  const sample = composeSample(kind, draft, options);
  if (!sample) return { ok: false, reason: "error" };
  return { ok: true, subject: sample.subject, html: sample.html, invalid: sample.invalid };
}

/**
 * The action's body: session first (no session, no preview), then the wedding's theme (a failed read only costs the
 * theme of the email), then the sample email. Never throws.
 */
export async function previewEmailText(
  db: Db,
  kind: PreviewKind,
  draft: Draft | undefined,
  now: Date,
): Promise<PreviewResult> {
  try {
    const { data } = await db.auth.getClaims();
    if (!data?.claims?.sub) return { ok: false, reason: "session" };
    const wedding = await db.from("weddings").select("theme_id").limit(1).maybeSingle();
    const themeId = wedding.error ? undefined : (wedding.data?.theme_id ?? undefined);
    return renderPreview(kind, draft, { now, ...(themeId ? { themeId } : {}) });
  } catch {
    return { ok: false, reason: "error" };
  }
}
