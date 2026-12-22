import { FIELD_LIMITS, PLACEHOLDERS, isEditable, type EmailField, type EmailKind } from "./definitions";

/**
 * Text rules (brief B10, plan section 2). The database trigger `private.email_text_clean`
 * (migration 20261221100000) does the same: keep the two in step, the shared case table proves it.
 */

export type TextReason =
  | "not_editable"
  | "too_long"
  | "control_char"
  | "multi_line"
  | "web_address"
  | "unknown_placeholder";

export type TextProblem = Readonly<{ reason: TextReason; token?: string }>;

/**
 * Trim set, explicit (JS `trim()` and Postgres `\s` differ): SPACE, LF, U+00A0, U+1680, U+2000..U+200B,
 * U+202F, U+205F, U+2060, U+3000, U+FEFF. Anything else (U+180E, U+200C, U+200D...) stays.
 */
const TRIM_CHARS = new Set<string>(
  [
    0x20, 0x0a, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008,
    0x2009, 0x200a, 0x200b, 0x202f, 0x205f, 0x2060, 0x3000, 0xfeff,
  ].map((code) => String.fromCharCode(code)),
);

function trimEdges(value: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && TRIM_CHARS.has(value[start]!)) start += 1;
  while (end > start && TRIM_CHARS.has(value[end - 1]!)) end -= 1;
  return value.slice(start, end);
}

/**
 * CRLF, CR, U+2028, U+2029, U+0085 become LF; TAB becomes a space; the edges are trimmed; empty = null.
 */
export function normalizeText(raw: string): string | null {
  const unified = raw.replace(/\r\n|[\r\u2028\u2029\u0085]/g, "\n").replace(/\t/g, " ");
  const trimmed = trimEdges(unified);
  return trimmed === "" ? null : trimmed;
}

// NUL and lone surrogates cannot reach Postgres (PostgREST refuses them): here they are control characters.
const CONTROL =
  /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const WEB_ADDRESS = /:\/\/|www\./i;
const PLACEHOLDER = /\{[^{}\n]*\}/g;

/**
 * Checks an ALREADY normalised, non-null value. First reason wins, in this order: not_editable, too_long,
 * control_char, multi_line, web_address, unknown_placeholder. Code points are counted, not UTF-16 units.
 */
export function checkText(
  kind: EmailKind,
  field: EmailField,
  value: string,
): TextProblem | null {
  if (!isEditable(kind, field)) return { reason: "not_editable" };
  if ([...value].length > FIELD_LIMITS[field]) return { reason: "too_long" };
  if (CONTROL.test(value)) return { reason: "control_char" };
  if (field !== "body" && value.includes("\n")) return { reason: "multi_line" };
  if (WEB_ADDRESS.test(value)) return { reason: "web_address" };
  const allowed: readonly string[] = PLACEHOLDERS[kind];
  for (const token of value.match(PLACEHOLDER) ?? []) {
    if (!allowed.includes(token)) return { reason: "unknown_placeholder", token };
  }
  return null;
}

export type CleanResult =
  | { ok: true; value: string | null }
  | { ok: false; reason: TextReason; token?: string };

/** Normalise then check: the whole path a raw field takes. `value: null` = empty = the default. */
export function cleanText(kind: EmailKind, field: EmailField, raw: string): CleanResult {
  const value = normalizeText(raw);
  if (value === null) return { ok: true, value: null };
  const problem = checkText(kind, field, value);
  return problem ? { ok: false, ...problem } : { ok: true, value };
}
