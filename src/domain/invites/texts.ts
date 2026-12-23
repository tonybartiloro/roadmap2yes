import { normalizeText } from "@/domain/email-texts";
import type { InviteEvent } from "./styles";

/**
 * Phrases of an invitation (BR5): placeholders, limits, validation, default texts and the fallback when a
 * value is missing. The database trigger of M2 applies the same rules (shared case table).
 */

export const PLACEHOLDERS = ["{nomi}", "{vi}", "{sposi}", "{data}", "{ora}", "{luogo}"] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];

/** Buttons of the editor (design 3.2) and the token each inserts. */
export const PLACEHOLDER_BUTTONS: readonly { label: string; token: Placeholder }[] = [
  { label: "Nomi", token: "{nomi}" },
  { label: "Data", token: "{data}" },
  { label: "Luogo", token: "{luogo}" },
  { label: "Ora", token: "{ora}" },
  { label: "Voi", token: "{vi}" },
  { label: "Sposi", token: "{sposi}" },
];

export const TEXT_FIELDS = ["phrase", "subject", "email", "chat"] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

export const TEXT_LIMITS: Readonly<Record<TextField, number>> = { phrase: 90, subject: 100, email: 500, chat: 500 };

/** Phrase and subject are one line (the subject is an email header); email and chat may have several. */
const SINGLE_LINE: Readonly<Record<TextField, boolean>> = { phrase: true, subject: true, email: false, chat: false };

export const DEFAULT_TEXTS: Readonly<Record<InviteEvent, Readonly<Record<TextField, string>>>> = {
  wedding: {
    phrase: "Con gioia {vi} invitiamo al nostro matrimonio",
    subject: "{sposi} si sposano: l'invito per {nomi}",
    email: "Ciao {nomi}, questo è il nostro invito. Per vederlo a tutto schermo e rispondere, tocca il pulsante.",
    chat: "Ciao {nomi}, questo è il nostro invito! Per aprirlo e rispondere:",
  },
  party: {
    phrase: "{vi} aspettiamo per brindare e ballare fino a tardi",
    subject: "Party di {sposi}: l'invito per {nomi}",
    email: "Ciao {nomi}, si festeggia! Per vedere l'invito a tutto schermo e rispondere, tocca il pulsante.",
    chat: "Ciao {nomi}, si festeggia! Per aprire l'invito e rispondere:",
  },
};

/** The default for an event and field; with one name the wedding subject says "si sposa". */
export function defaultText(event: InviteEvent, field: TextField, coupleCount = 2): string {
  const text = DEFAULT_TEXTS[event][field];
  return event === "wedding" && field === "subject" && coupleCount < 2 ? text.replace("si sposano", "si sposa") : text;
}

export type TextReason = "too_long" | "control_char" | "multi_line" | "unknown_placeholder";
export type TextProblem = Readonly<{ reason: TextReason; token?: string }>;
export type CleanResult = { ok: true; value: string | null } | ({ ok: false } & TextProblem);

// Same control characters as the email texts: NUL, bidi marks and lone surrogates never reach the database.
const CONTROL =
  /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const TOKEN = /\{[^{}\n]*\}/g;

/** Checks an ALREADY normalised value. First reason wins: too_long, control_char, multi_line, unknown_placeholder. */
export function checkInviteText(field: TextField, value: string): TextProblem | null {
  if ([...value].length > TEXT_LIMITS[field]) return { reason: "too_long" };
  if (CONTROL.test(value)) return { reason: "control_char" };
  if (SINGLE_LINE[field] && value.includes("\n")) return { reason: "multi_line" };
  for (const token of value.match(TOKEN) ?? []) {
    if (!(PLACEHOLDERS as readonly string[]).includes(token)) return { reason: "unknown_placeholder", token };
  }
  return null;
}

/** Normalise then check: the whole path of a raw field. `value: null` = empty = the default. */
export function cleanInviteText(field: TextField, raw: string): CleanResult {
  const value = normalizeText(raw);
  if (value === null) return { ok: true, value: null };
  const problem = checkInviteText(field, value);
  return problem ? { ok: false, ...problem } : { ok: true, value };
}

/** Values behind the placeholders; `null` = the value is missing. */
export type TextValues = Readonly<{
  nomi: string;
  vi: "ti" | "vi";
  sposi: string | null;
  data: string | null;
  ora: string | null;
  luogo: string | null;
}>;

const SENTENCE_START = /(^|[.!?…]["»”]?\s+|\n\s*)$/;

export type Rendered = Readonly<{ text: string; missing: Placeholder[] }>;

/** Replaces the placeholders; a missing value leaves nothing and is listed. `{vi}` takes a capital at the start of a sentence. */
export function renderTemplate(template: string, values: TextValues): Rendered {
  const missing: Placeholder[] = [];
  let out = "";
  let last = 0;
  for (const match of template.matchAll(TOKEN)) {
    out += template.slice(last, match.index);
    last = match.index + match[0].length;
    const token = match[0] as Placeholder;
    let value: string | null;
    switch (token) {
      case "{nomi}": value = values.nomi || null; break;
      case "{vi}": value = values.vi; break;
      case "{sposi}": value = values.sposi || null; break;
      case "{data}": value = values.data; break;
      case "{ora}": value = values.ora; break;
      case "{luogo}": value = values.luogo; break;
      default: value = ""; // unknown tokens never get here (validated); kept as nothing
    }
    if (value === null) {
      if (!missing.includes(token)) missing.push(token);
      continue;
    }
    out += token === "{vi}" && SENTENCE_START.test(out) ? value.charAt(0).toUpperCase() + value.slice(1) : value;
  }
  return { text: out + template.slice(last), missing };
}

export type ResolvedText =
  | { ok: true; text: string; usedDefault: boolean }
  | { ok: false; missing: Placeholder[] };

/**
 * Text for sending (video, email, chat): the custom text, or the default when empty. A phrase that uses a
 * value that is missing now BLOCKS the send and says which (BR5).
 */
export function resolveText(
  event: InviteEvent,
  field: TextField,
  custom: string | null | undefined,
  values: TextValues,
  coupleCount = 2,
): ResolvedText {
  const useCustom = typeof custom === "string" && custom !== "";
  const { text, missing } = renderTemplate(useCustom ? custom : defaultText(event, field, coupleCount), values);
  return missing.length > 0 ? { ok: false, missing } : { ok: true, text, usedDefault: !useCustom };
}

/** Text for the page (P4): if the custom text needs a value that is missing, the default is shown instead. */
export function resolveTextForPage(
  event: InviteEvent,
  field: TextField,
  custom: string | null | undefined,
  values: TextValues,
  coupleCount = 2,
): string {
  const resolved = resolveText(event, field, custom, values, coupleCount);
  if (resolved.ok) return resolved.text;
  return renderTemplate(defaultText(event, field, coupleCount), values).text;
}
