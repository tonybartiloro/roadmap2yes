import { isPlainDate, type PlainDate } from "@/lib/dates/plain-date";
import { parseEuroToCents, type Cents, type MoneyParseResult } from "@/lib/money";

export const MAX_ITEMS = 200;
export const MAX_RECEIVED = 1000;
export const MAX_NAME = 80;
export const MAX_URL = 2000;
export const MAX_NOTES = 500;
export const MAX_PERSON = 120; // "Da chi", "promesso da"
export const MAX_WHAT = 80;

/** Same expression as the DB check (P9): case-insensitive, no whitespace. */
export const HTTP_URL_RE = /^https?:\/\/\S+$/i;

export function isHttpUrl(value: string): boolean {
  return value.length <= MAX_URL && HTTP_URL_RE.test(value);
}

/** Item price/goal: 0 is a valid value (BR1). */
export function parseItemAmount(input: string): MoneyParseResult {
  return parseEuroToCents(input);
}

/** Received amount: must be > 0 (BR1). */
export function parseReceivedAmount(input: string): MoneyParseResult {
  const r = parseEuroToCents(input);
  if (r.ok && r.cents <= 0) {
    return { ok: false, reason: "invalid", message: "Scrivi un importo valido, come 95,50." };
  }
  return r;
}

export function isValidItemCents(cents: Cents): boolean {
  return Number.isSafeInteger(cents) && cents >= 0 && cents <= 100_000_000_000;
}

/** Not after today. `today` comes from `todayInRome(getNow())` (BR2). */
export function notInFuture(date: PlainDate, today: PlainDate): boolean {
  return isPlainDate(date) && isPlainDate(today) && date <= today;
}

/** Thanked date: valid, not before the gift date, not in the future (AC8). */
export function thankedValid(thanked: PlainDate, received: PlainDate, today: PlainDate): boolean {
  return notInFuture(thanked, today) && isPlainDate(received) && thanked >= received;
}
