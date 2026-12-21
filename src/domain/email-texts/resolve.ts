import {
  DEFAULT_TEXTS,
  EMAIL_FIELDS,
  type EmailField,
  type EmailKind,
  type ResolvedTexts,
} from "./definitions";
import { cleanText, normalizeText } from "./rules";

/** What `resolveTexts` accepts: anything that came back from a read, fields possibly missing. */
export type StoredInput = Readonly<Partial<Record<EmailField, string | null | undefined>>> | null | undefined;

/**
 * The texts to use. A null, empty or INVALID stored field becomes the default (AC11): the check is the same
 * as at write time, so a row written around the trigger cannot break an email. Never throws.
 * The reminder subject is never editable: it stays `null` (the app writes it).
 */
export function resolveTexts(kind: EmailKind, stored: StoredInput): ResolvedTexts {
  const defaults = DEFAULT_TEXTS[kind];
  const pick = (field: EmailField): string | null => {
    const fallback = defaults[field];
    const raw = stored?.[field];
    if (typeof raw !== "string" || fallback === null) return fallback;
    const cleaned = cleanText(kind, field, raw);
    return cleaned.ok && cleaned.value !== null ? cleaned.value : fallback;
  };
  return { subject: pick("subject"), greeting: pick("greeting")!, body: pick("body")! };
}

/** Names of the fields whose stored value is present but not valid (for logs: field and reason only). */
export function invalidFields(
  kind: EmailKind,
  stored: StoredInput,
): { field: EmailField; reason: string }[] {
  const out: { field: EmailField; reason: string }[] = [];
  for (const field of EMAIL_FIELDS) {
    const raw = stored?.[field];
    if (typeof raw !== "string") continue;
    const cleaned = cleanText(kind, field, raw);
    if (!cleaned.ok) out.push({ field, reason: cleaned.reason });
  }
  return out;
}

export type PlaceholderValues = Readonly<{ nome?: string | null; partner?: string | null }>;

/**
 * One pass: a value is never read again (B2: a name that contains `{partner}` stays so). An empty or missing
 * value removes the placeholder and the single space before it (B1: "Ciao {nome}," becomes "Ciao,").
 */
export function fillPlaceholders(template: string, values: PlaceholderValues): string {
  const filled = template.replace(/( ?)\{(nome|partner)\}/g, (_match, space: string, name: "nome" | "partner") => {
    const value = values[name];
    return value ? space + value : "";
  });
  // An emptied placeholder at the very START also takes the space after it (no leading space is left).
  // Punctuation is NOT touched: "{nome}, ciao" without a name stays ", ciao" (the couple's own text).
  const first = /^\{(nome|partner)\}/.exec(template);
  return first && !values[first[1] as "nome" | "partner"] && filled.startsWith(" ") ? filled.slice(1) : filled;
}

/** Fills `template`; if nothing is left (subject `{nome}` without a name) fills `fallback` instead. */
export function fillWithFallback(
  template: string,
  fallback: string,
  values: PlaceholderValues,
): string {
  const filled = fillPlaceholders(template, values);
  return normalizeText(filled) === null ? fillPlaceholders(fallback, values) : filled;
}
