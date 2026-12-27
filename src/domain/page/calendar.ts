import { addDays, type PlainDate } from "@/lib/dates/plain-date";

/**
 * The `.ics` of one event of the wedding page (FEAT-2026-039, rule 12), RFC 5545. Pure: the caller gives the
 * words, the day, the time and the instant. Timed events are written as UTC instants, so no VTIMEZONE is
 * needed and daylight saving is settled here, on the day of the event.
 */
export type CalendarEvent = "wedding" | "party";

export type CalendarInput = {
  event: CalendarEvent;
  /** First names, in the order of the invitation; zero, one or two. */
  couple: readonly string[];
  date: PlainDate;
  /** "HH:MM" in Italy; null = an all-day event. */
  time: string | null;
  /** Venue name and address: whatever is there. */
  location: readonly (string | null | undefined)[];
  /** The guest's personal link. */
  url: string;
  /** Stable for the same link and event; never the token. */
  uid: string;
  now: Date;
};

const HOURS: Record<CalendarEvent, number> = { wedding: 6, party: 4 };
const LABEL: Record<CalendarEvent, string> = { wedding: "Matrimonio", party: "Party" };
const ZONE = "Europe/Rome";

const PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Minutes Italy is ahead of UTC at that instant. */
function offset(at: number): number {
  const p = Object.fromEntries(PARTS.formatToParts(at).map((x) => [x.type, Number(x.value)]));
  const wall = Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((wall - at) / 60_000);
}

/** The instant of a wall clock time in Italy (the second pass settles the days the clocks change). */
function instant(date: PlainDate, time: string): number {
  const wall = Date.parse(`${date}T${time}:00Z`);
  const first = wall - offset(wall) * 60_000;
  return wall - offset(first) * 60_000;
}

/** 20270903T143000Z */
const utc = (at: number) => `${new Date(at).toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;

const day = (date: PlainDate) => date.replaceAll("-", "");

/** TEXT values (§3.3.11): backslash, semicolon, comma and newline are escaped, other controls dropped. */
const escape = (text: string) =>
  text
    .replace(/\\/g, "\\\\")
    .replace(/[;,]/g, "\\$&")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/[\u0000-\u001f\u007f]/g, " ");

const encoder = new TextEncoder();

/** Lines of at most 75 octets, continued with a space, never cutting a character in two (§3.1). */
function fold(line: string): string {
  const out: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      out.push(current);
      current = " ";
      size = 1;
    }
    current += char;
    size += bytes;
  }
  return [...out, current].join("\r\n");
}

export function calendarTitle(event: CalendarEvent, couple: readonly string[]): string {
  const names = couple.map((n) => n.trim()).filter(Boolean);
  return names.length > 0 ? `${LABEL[event]} di ${names.join(" e ")}` : LABEL[event];
}

export function calendarFile(input: CalendarInput): string {
  const { date, time } = input;
  const when = time
    ? [
        `DTSTART:${utc(instant(date, time))}`,
        `DTEND:${utc(instant(date, time) + HOURS[input.event] * 3_600_000)}`,
      ]
    : [`DTSTART;VALUE=DATE:${day(date)}`, `DTEND;VALUE=DATE:${day(addDays(date, 1))}`];
  const location = input.location
    .map((part) => part?.trim() ?? "")
    .filter(Boolean)
    .join(", ");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//roadmap2yes//pagina//IT",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${input.uid}`,
    `DTSTAMP:${utc(input.now.getTime())}`,
    ...when,
    `SUMMARY:${escape(calendarTitle(input.event, input.couple))}`,
    ...(location ? [`LOCATION:${escape(location)}`] : []),
    `DESCRIPTION:${escape(`La vostra pagina: ${input.url}`)}`,
    `URL:${input.url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}
