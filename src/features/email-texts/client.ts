import {
  DEFAULT_TEXTS,
  EMAIL_FIELDS,
  cleanText,
  isEditable,
  normalizeText,
  type EmailField,
  type EmailKind,
  type ResolvedTexts,
} from "@/domain/email-texts";
import type { Draft, InvalidField } from "./types";

/**
 * Client-side helpers of "Testi delle email" (no React, no server code: usable in components and unit tests).
 */

export type ActionCall<T> = { ok: true; result: T } | { ok: false; reason: "session" | "network" | "error" };

const NETWORK_ERROR = /failed to fetch|fetch failed|networkerror|network request failed|load failed|timed? ?out/i;

/**
 * The message Next's client reducer throws when the action's reply is not an RSC payload: what the browser
 * gets when the proxy redirects the POST to `/accesso` (an HTML page). Read from
 * `next/dist/client/components/router-reducer/reducers/server-action-reducer.js`; a test reads the installed
 * Next so an upgrade that changes it turns red. A 4xx/5xx with `text/plain` throws the server's own text instead.
 */
export const NEXT_UNEXPECTED_RESPONSE = "An unexpected response was received from the server.";

/** The ONE place that matches Next's message: true when the error is the redirect-to-login signature. */
export function isLostSessionError(error: unknown): boolean {
  return error instanceof Error && error.message === NEXT_UNEXPECTED_RESPONSE;
}

/**
 * Calls a server action and never throws. A lost session usually does not come back as an answer: the proxy
 * redirects the action's POST to `/accesso` and the browser fails to read an HTML page as the action's reply
 * (guards.ts). The draft lives in the component state, so it is kept either way. Reasons: `session` only for that
 * signature, `network` when offline or a fetch-level error, `error` for anything else (a 500, a timeout).
 */
export async function callEmailTextAction<T>(call: () => Promise<T>): Promise<ActionCall<T>> {
  try {
    return { ok: true, result: await call() };
  } catch (error) {
    if (isLostSessionError(error)) return { ok: false, reason: "session" };
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    const network = error instanceof TypeError && NETWORK_ERROR.test(error.message);
    return { ok: false, reason: offline || network ? "network" : "error" };
  }
}

/** Characters as the server counts them: Unicode code points of the normalised value. */
export function countChars(value: string): number {
  return [...(normalizeText(value) ?? "")].length;
}

/**
 * What a draft becomes once saved, and what is wrong with it (the same `cleanText` the server runs):
 * `texts` = every field filled (empty or wrong -> the default), `invalid` = the first reason per field.
 * Two drafts that give the same `texts` save the same: "nothing to save" is `texts` equal to the saved ones.
 */
export function settleDraft(kind: EmailKind, draft: Draft): { texts: ResolvedTexts; invalid: InvalidField[] } {
  const out: Record<EmailField, string | null> = { subject: null, greeting: null, body: null };
  const invalid: InvalidField[] = [];
  for (const field of EMAIL_FIELDS) {
    const fallback = DEFAULT_TEXTS[kind][field];
    out[field] = fallback;
    const raw = draft[field];
    if (raw === null || raw === undefined || !isEditable(kind, field)) continue;
    const cleaned = cleanText(kind, field, raw);
    if (!cleaned.ok) {
      invalid.push({ field, reason: cleaned.reason, ...(cleaned.token !== undefined ? { token: cleaned.token } : {}) });
    } else if (cleaned.value !== null) {
      out[field] = cleaned.value;
    }
  }
  return { texts: { subject: out.subject, greeting: out.greeting!, body: out.body! }, invalid };
}

export function sameTexts(a: ResolvedTexts, b: ResolvedTexts): boolean {
  return EMAIL_FIELDS.every((field) => a[field] === b[field]);
}
