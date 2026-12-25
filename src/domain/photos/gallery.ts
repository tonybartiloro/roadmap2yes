/**
 * The gallery of the guests, in days and words (FEAT-2026-035, AC10, BR2, design "Uscita 2"). Pure. Days are Rome
 * days, "YYYY-MM-DD". The server decides who sees what; here only what the pages write.
 */
import { dayText, untilDay } from "./page";

const romeDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" });
const romeTime = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  minute: "2-digit",
});
const weekday = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", weekday: "long" });

/** The Rome day of an ISO instant. */
export const dayOf = (at: string): string => romeDay.format(new Date(at));

/** "Sabato 12 giugno", the heading of a day. */
export function dayTitle(day: string): string {
  const text = `${weekday.format(new Date(`${day}T00:00:00Z`))} ${dayText(day)}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "sabato 12 giugno, 21:42", under a photo. */
export function whenText(at: string): string {
  const day = dayOf(at);
  return `${weekday.format(new Date(`${day}T00:00:00Z`))} ${dayText(day)}, ${romeTime.format(new Date(at))}`;
}

/** The files under their day, in the order given (newest first from the server). */
export function byDay<T extends { at: string }>(
  files: readonly T[],
): { day: string; title: string; files: T[] }[] {
  const days: { day: string; title: string; files: T[] }[] = [];
  for (const file of files) {
    const day = dayOf(file.at);
    const last = days.at(-1);
    if (last?.day === day) last.files.push(file);
    else days.push({ day, title: dayTitle(day), files: [file] });
  }
  return days;
}

/** "248 foto e 12 video", "1 video"; empty without files. */
export function countText(photos: number, videos: number): string {
  return [photos > 0 ? `${photos} foto` : "", videos > 0 ? `${videos} video` : ""]
    .filter(Boolean)
    .join(" e ");
}

/** "0:18", "12:05". */
export function durationText(milliseconds: number): string {
  const seconds = Math.round(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Months later, at the end of the month when that day is not there (as the database does). */
function addMonths(day: string, months: number): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const lastDate = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(date, lastDate)))
    .toISOString()
    .slice(0, 10);
}

/** The choices of "Fino a quando": 30 days (the end of the uploads), 3 months, 6 months, 1 year. */
export function untilChoices(
  wedding: string,
): { key: "30d" | "3m" | "6m" | "1y"; label: string; day: string }[] {
  const thirty = new Date(Date.parse(`${wedding}T00:00:00Z`) + 30 * 86_400_000);
  return [
    { key: "30d", label: "30 giorni", day: thirty.toISOString().slice(0, 10) },
    { key: "3m", label: "3 mesi", day: addMonths(wedding, 3) },
    { key: "6m", label: "6 mesi", day: addMonths(wedding, 6) },
    { key: "1y", label: "1 anno", day: addMonths(wedding, 12) },
  ];
}

/** BR2: the end of the uploads, or `guestsUntil` if later, never beyond one year after the wedding. */
export function lastGalleryDay(options: {
  wedding: string;
  closesOn: string;
  guestsUntil: string | null;
}): string {
  const { wedding, closesOn, guestsUntil } = options;
  const wanted = guestsUntil && guestsUntil > closesOn ? guestsUntil : closesOn;
  const limit = addMonths(wedding, 12);
  return wanted < limit ? wanted : limit;
}

/** BR9, first line of the information. */
export function seenByText(lastDay: string): string {
  return `Le vedranno gli altri invitati, con il tuo nome, ${untilDay(lastDay)}. Gli sposi possono prolungare, al massimo fino a un anno dal matrimonio.`;
}

/** The states of design.md, "Stati e testi", as the guest reads them. */
export const GALLERY_TEXT = {
  empty: "Ancora nessuna foto. La prima può essere tua.",
  emptyClosed: "Qui non è arrivata nessuna foto.",
  emptyMine: "Non hai ancora caricato niente.",
  offline: "Non riesco a caricare le altre foto.",
  pausedTitle: "Per ora le foto non si vedono",
  paused: "Puoi continuare a mandare le tue.",
  closedTitle: "La raccolta è chiusa",
  reviewPill: "In attesa",
  review: "Gli altri la vedranno dopo il sì degli sposi.",
  youPill: "Solo tu",
  you: "Gli altri non la vedono.",
  noTraffic: "Per ora non si vede. Riprova domani.",
  noVideo: "Questo video per ora non si può guardare qui.",
  unreadable: "Non si vede su questo dispositivo.",
  reportTitle: "Chiedere di toglierla?",
  report: "La nascondiamo subito e avvisiamo gli sposi. Non serve dire chi sei né perché.",
  reported: "Fatto: non la vede più nessuno.",
  reportedToCouple: "Gli sposi lo sanno e decideranno loro.",
} as const;

/** Under "La raccolta è chiusa", while the photos can still be looked at. */
export const closedGalleryText = (lastDay: string): string =>
  `Puoi guardare le foto ${untilDay(lastDay)}.`;
