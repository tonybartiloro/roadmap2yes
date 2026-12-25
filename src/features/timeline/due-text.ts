import { MONTHS_LONG } from "@/components/format";
import { diffDays, parsePlainDate, type PlainDate } from "@/lib/dates/plain-date";

/** "15 gennaio"; the year only for a date of another year that is months away. */
export function dayMonthLong(date: PlainDate, today: PlainDate): string {
  const { year, month, day } = parsePlainDate(date);
  const text = `${day} ${MONTHS_LONG[month - 1]}`;
  const far = year !== parsePlainDate(today).year && Math.abs(diffDays(today, date)) > 90;
  return far ? `${text} ${year}` : text;
}

/** Italian elides the article before "otto" and "undici": "l'8 febbraio", "dall'11 marzo". */
const elides = (date: PlainDate) => [8, 11].includes(parsePlainDate(date).day);

/** "il 15 gennaio", "l'8 febbraio". */
export const theDay = (date: PlainDate, today: PlainDate): string =>
  `${elides(date) ? "l'" : "il "}${dayMonthLong(date, today)}`;

/** "dal 3 dicembre", "dall'8 febbraio". */
export const sinceDay = (date: PlainDate, today: PlainDate): string =>
  `${elides(date) ? "dall'" : "dal "}${dayMonthLong(date, today)}`;

/** Open and past its date. */
export function isLate(
  task: { status: string; dueDate: PlainDate | null },
  today: PlainDate,
): task is { status: string; dueDate: PlainDate } {
  return task.status !== "done" && task.dueDate !== null && diffDays(today, task.dueDate) < 0;
}
