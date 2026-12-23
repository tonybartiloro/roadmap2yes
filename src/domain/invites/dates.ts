import { comparePlainDates, diffDays, isPlainDate, parsePlainDate, type PlainDate } from "@/lib/dates/plain-date";

/**
 * Dates and times in Italian, by pure calendar arithmetic on `YYYY-MM-DD` and `HH:MM` strings:
 * never the machine zone, so the result is the same in every `TZ`.
 */

const MONTHS = [
  "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
  "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre",
] as const;

export const DATE_TO_CONFIRM = "Data da confermare";
export const PLACE_TO_CONFIRM = "Luogo da confermare";

/** "12 giugno 2027", or null when the value is not a real date. */
export function formatDateIt(date: string | null | undefined): string | null {
  if (!date || !isPlainDate(date)) return null;
  const { year, month, day } = parsePlainDate(date);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

const WEEKDAYS = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"] as const;

/** "sabato 12 giugno 2027", as printed on the invitation; null when the value is not a real date. */
export function formatDayIt(date: string | null | undefined): string | null {
  const text = formatDateIt(date);
  if (text === null) return null;
  // 1 January 2023 was a Sunday
  const weekday = (((diffDays("2023-01-01", date!) % 7) + 7) % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
  return `${WEEKDAYS[weekday]} ${text}`;
}

/** "12 giugno": the deadline line has no year. */
function formatDayMonth(date: PlainDate): string {
  const { month, day } = parsePlainDate(date);
  return `${day} ${MONTHS[month - 1]}`;
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;

export function isTime(value: unknown): value is string {
  return typeof value === "string" && TIME_RE.test(value);
}

/** "16.30" from "16:30" (a database `time` may carry seconds); null when not a time. */
export function clockIt(time: string | null | undefined): string | null {
  const m = time ? TIME_RE.exec(time) : null;
  return m ? `${Number(m[1])}.${m[2]}` : null;
}

/** Wedding: "ore 16.30"; party: "dalle 21.30". Null when there is no time: the line is not shown. */
export function formatTimeIt(event: "wedding" | "party", time: string | null | undefined): string | null {
  const clock = clockIt(time);
  if (clock === null) return null;
  return event === "wedding" ? `ore ${clock}` : `dalle ${clock}`;
}

/** BR6: "Risposte entro il 12 giugno." while the deadline is not past (the day itself still counts). */
export function deadlineLine(deadline: string | null | undefined, today: PlainDate): string | null {
  if (!deadline || !isPlainDate(deadline)) return null;
  if (comparePlainDates(deadline, today) < 0) return null;
  const { day } = parsePlainDate(deadline);
  return `Risposte entro ${day === 8 || day === 11 ? "l'" : "il "}${formatDayMonth(deadline)}.`;
}
