/** After the wedding (FEAT-2026-039). The link lives a year: from the next day the page stops inviting. */
import { todayInRome } from "@/lib/dates/plain-date";

/**
 * True from the day after the wedding, Europe/Rome: no invitation on arrival, no calendar, no "vi aspettiamo".
 * `date` is `YYYY-MM-DD` (more characters are ignored); no date = never.
 */
export function weddingPassed(date: string | null | undefined, now: Date): boolean {
  return Boolean(date) && todayInRome(now) > date!.slice(0, 10);
}
