import type { TextField } from "@/domain/invites";

/**
 * What an email says and is not in the hash of the card: subject, text, day of the answers, address (REV4-6). The
 * browser sends back the mark of the ones it had on screen; the route compares it with the ones of now, before anything
 * is reserved. It finds a change made by the partner, it is not a protection: who can send could as well say any mark.
 */
export type SeenWords = Readonly<{
  /** As the couple saved them; null or empty = the default one. */
  subject: string | null | undefined;
  email: string | null | undefined;
  /** `YYYY-MM-DD`, null = none. */
  responsesUntil: string | null | undefined;
}>;
export type ChangedPart = Extract<TextField, "subject" | "email"> | "deadline" | "address";
const PARTS: readonly ChangedPart[] = ["subject", "email", "deadline", "address"];

/** 53 bits (cyrb53): enough to tell two texts apart, the same in the browser and on the server, and never the text. */
function mark(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

export const SEEN_SHAPE = /^[0-9a-z]{1,11}(\.[0-9a-z]{1,11}){3}$/;

export const seenMark = (words: SeenWords, address: string | null): string =>
  [words.subject, words.email, words.responsesUntil, address?.trim().toLowerCase()].map((v) => mark(v ?? "")).join(".");

/** The first thing that is not as it was on screen; null = all as it was. */
export function changedPart(seen: string, now: string): ChangedPart | null {
  const [before, after] = [seen.split("."), now.split(".")];
  return PARTS.find((_, i) => before[i] !== after[i]) ?? null;
}
