import { isAfterMidnight, orderMoments, type Audience } from "@/domain/programme";
import { telHref, whatsappNumber } from "@/domain/suppliers";
import { MONTHS_LONG, plural } from "@/components/format";
import {
  addDays,
  diffDays,
  parsePlainDate,
  ROME_TIME_ZONE,
  todayInRome,
  type PlainDate,
} from "@/lib/dates/plain-date";

/**
 * The page of the wedding day (FEAT-2026-039), pure. The server computes every instant in Rome time and writes
 * all the texts "Adesso" will ever show: the page only picks the one for the time on the phone, so a copy kept
 * without network stays right.
 */

/** The wedding day ends here, the morning after. */
export const DAY_ENDS = "06:00";

/**
 * The hours that are "the day": from midnight to `DAY_ENDS` of the morning after, Rome. The page and the service
 * worker (which receives them in a header) both go by these.
 */
export const theDay = (date: PlainDate) => ({
  from: romeInstant(date, "00:00"),
  until: romeInstant(addDays(date, 1), DAY_ENDS),
});

/** The copy on a phone is kept up to this many days after the wedding (`DAYS_AFTER` in `public/sw.js`). */
const COPY_DAYS_AFTER = 3;

export const copyIsOver = (date: PlainDate | null, now: Date): boolean =>
  date !== null && diffDays(addDays(date, COPY_DAYS_AFTER), todayInRome(now)) > 0;

/** A copy is wiped after 14 days: countdown texts are written a little further than that. */
const COUNTDOWN_FRAMES = 20;

/** The instant of a Rome date and time (`HH:MM`), summer time included. */
export function romeInstant(date: PlainDate, time: string): number {
  const { year, month, day } = parsePlainDate(date);
  const [hours, minutes] = time.split(":").map(Number) as [number, number];
  const wall = Date.UTC(year, month - 1, day, hours, minutes);
  const offset = (at: number) => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: ROME_TIME_ZONE,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    }).formatToParts(at);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute")) - at;
  };
  // read the offset twice: the first guess can be on the other side of a clock change
  return wall - offset(wall - offset(wall));
}

/** "18.30" */
export const clockText = (time: string) => time.replace(":", ".");

export interface DayMoment {
  readonly starts: string;
  readonly title: string;
  readonly audience: Audience;
  readonly place: string | null;
  readonly note: string | null;
}

export interface TimedMoment extends DayMoment {
  readonly afterMidnight: boolean;
  /** When it starts; `null` without a chosen date. */
  readonly at: number | null;
  /** From this instant the moment is over; `null` without a chosen date. */
  readonly pastFrom: number | null;
}

/** What "Adesso" says from `from` on. */
export interface Frame {
  readonly from: number;
  readonly kicker: string | null;
  readonly title: string;
  readonly detail: string | null;
  /** What comes after, with its instant for "Fra 25 minuti". */
  readonly next: { readonly at: number; readonly text: string } | null;
  /** For `detail` "Mancano ..." style frames nothing counts down. */
  readonly countdownTo: number | null;
}

export type DateState = "none" | "provisional" | "chosen";

/** One start time: moments at the same hour are said together. */
interface Slot {
  readonly at: number;
  readonly time: string;
  readonly titles: string;
  readonly place: string | null;
}

function slotsOf(date: PlainDate, moments: readonly DayMoment[]): Slot[] {
  const slots: Slot[] = [];
  for (const moment of orderMoments(moments)) {
    const day = isAfterMidnight(moment.starts) ? addDays(date, 1) : date;
    const at = romeInstant(day, moment.starts);
    const last = slots.at(-1);
    if (last && last.at === at) {
      slots[slots.length - 1] = {
        ...last,
        titles: `${last.titles} · ${moment.title}`,
        place: last.place === moment.place ? last.place : null,
      };
    } else {
      slots.push({ at, time: moment.starts, titles: moment.title, place: moment.place });
    }
  }
  return slots;
}

const still = (from: number, title: string, detail: string | null = null): Frame => ({
  from,
  kicker: null,
  title,
  detail,
  next: null,
  countdownTo: null,
});

const countdownTitle = (days: number) =>
  days === 1 ? "Manca un giorno" : `Mancano ${plural(days, "giorno", "giorni")}`;

/** Every text of "Adesso", oldest first. The first also covers the time before it. */
export function frames(
  state: DateState,
  date: PlainDate | null,
  moments: readonly DayMoment[],
  now: Date,
): Frame[] {
  if (!date || state === "none") return [];
  const today = todayInRome(now);
  const result: Frame[] = [];
  const left = diffDays(today, date);
  // countdown of the coming days, from midnight to midnight
  for (let k = left; k > Math.max(0, left - COUNTDOWN_FRAMES); k -= 1) {
    result.push(still(romeInstant(addDays(date, -k), "00:00"), countdownTitle(k)));
  }
  if (state === "provisional") {
    // a date of today or before that nobody chose is not a wedding day
    result.push(still(romeInstant(date, "00:00"), "La data provvisoria è oggi"));
    result.push(still(romeInstant(addDays(date, 1), "00:00"), "Scegliete una nuova data"));
    return result;
  }
  const slots = slotsOf(date, moments);
  const first = slots[0];
  const nextOf = (slot: Slot | undefined) =>
    slot
      ? {
          at: slot.at,
          text: [slot.titles, clockText(slot.time), slot.place].filter(Boolean).join(", "),
        }
      : null;
  const midnight = romeInstant(date, "00:00");
  if (!first) result.push(still(midnight, "Oggi sposi"));
  else if (first.at > midnight) {
    result.push({
      from: midnight,
      kicker: `Si comincia alle ${clockText(first.time)}`,
      title: first.titles,
      detail: first.place,
      next: null,
      countdownTo: first.at,
    });
  }
  slots.forEach((slot, i) => {
    result.push({
      from: slot.at,
      kicker: "Adesso",
      title: slot.titles,
      detail: [`dalle ${clockText(slot.time)}`, slot.place].filter(Boolean).join(", "),
      next: nextOf(slots[i + 1]),
      countdownTo: null,
    });
  });
  result.push(still(theDay(date).until, "Il giorno è passato"));
  return result;
}

/** The frame on show at `now`. */
export function frameAt(all: readonly Frame[], now: number): number {
  let shown = 0;
  all.forEach((frame, i) => {
    if (frame.from <= now) shown = i;
  });
  return shown;
}

export function timedMoments(
  state: DateState,
  date: PlainDate | null,
  moments: readonly DayMoment[],
): TimedMoment[] {
  const chosen = state === "chosen" && date ? date : null;
  const slots = chosen ? slotsOf(chosen, moments) : [];
  const end = chosen ? romeInstant(addDays(chosen, 1), DAY_ENDS) : null;
  return orderMoments(moments).map((moment) => {
    const at = chosen
      ? romeInstant(isAfterMidnight(moment.starts) ? addDays(chosen, 1) : chosen, moment.starts)
      : null;
    const next = at === null ? undefined : slots.find((s) => s.at > at);
    return {
      ...moment,
      at,
      afterMidnight: isAfterMidnight(moment.starts),
      pastFrom: at === null ? null : (next?.at ?? end),
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Numbers
// ---------------------------------------------------------------------------------------------

/** Only these fields leave the database for this page: no email, note or money. */
export interface DaySupplier {
  readonly id: string;
  readonly category: string;
  readonly name: string;
  readonly contactName: string | null;
  readonly phone: string | null;
}

export interface Contact {
  readonly id: string;
  readonly category: string;
  readonly name: string;
  readonly person: string | null;
  readonly phone: string | null;
  readonly tel: string | null;
  readonly chat: string | null;
}

/** By category, then name; whoever cannot be called goes apart. */
export function contacts(suppliers: readonly DaySupplier[]): {
  call: Contact[];
  missing: Contact[];
} {
  const all = suppliers
    .map((s): Contact => ({
      id: s.id,
      category: s.category,
      name: s.name,
      person: s.contactName,
      phone: s.phone,
      tel: s.phone ? telHref(s.phone) : null,
      chat: s.phone ? whatsappNumber(s.phone) : null,
    }))
    .sort(
      (a, b) =>
        Number(!a.category) - Number(!b.category) ||
        a.category.localeCompare(b.category, "it") ||
        a.name.localeCompare(b.name, "it"),
    );
  return { call: all.filter((c) => c.tel), missing: all.filter((c) => !c.tel) };
}

// ---------------------------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------------------------

export interface DayPerson {
  readonly name: string;
  readonly tableId: string | null;
  readonly seat: number | null;
  readonly spouse: boolean;
  readonly partyOnly: boolean;
  readonly answer: "yes" | "no" | "pending";
}

export interface DayTable {
  readonly id: string;
  readonly name: string;
  readonly spouses: boolean;
}

export interface Seated {
  readonly name: string;
  readonly seat: number | null;
  readonly pending: boolean;
}

export interface Seating {
  readonly tables: { readonly name: string; readonly people: Seated[] }[];
  /** Coming (or not heard of) and without a table. */
  readonly unplaced: Seated[];
  /** Party only: never at a table. */
  readonly party: Seated[];
}

/** Who said no is nowhere; the couple never wait for an answer. */
export function seating(tables: readonly DayTable[], people: readonly DayPerson[]): Seating {
  const coming = people.filter((p) => p.answer !== "no" || p.spouse);
  const seated = (p: DayPerson): Seated => ({
    name: p.name,
    seat: p.seat,
    pending: p.answer === "pending" && !p.spouse,
  });
  const inOrder = (a: Seated, b: Seated) =>
    (a.seat ?? Infinity) - (b.seat ?? Infinity) || a.name.localeCompare(b.name, "it");
  const ids = new Set(tables.map((t) => t.id));
  const at = (id: string) => coming.filter((p) => !p.partyOnly && p.tableId === id);
  return {
    tables: [...tables]
      .sort(
        (a, b) =>
          Number(b.spouses) - Number(a.spouses) ||
          a.name.localeCompare(b.name, "it", { numeric: true }),
      )
      .map((t) => ({ name: t.name, people: at(t.id).map(seated).sort(inOrder) }))
      .filter((t) => t.people.length > 0),
    unplaced: coming
      .filter((p) => !p.partyOnly && !(p.tableId && ids.has(p.tableId)))
      .map(seated)
      .sort((a, b) => a.name.localeCompare(b.name, "it")),
    party: coming
      .filter((p) => p.partyOnly)
      .map(seated)
      .sort((a, b) => a.name.localeCompare(b.name, "it")),
  };
}

/** "3 settembre alle 14.32", Rome time. */
export function stampText(now: Date): { time: string; day: string } {
  const time = new Intl.DateTimeFormat("it-IT", {
    timeZone: ROME_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(now)
    .replace(":", ".");
  const { month, day } = parsePlainDate(todayInRome(now));
  return { time, day: `${day} ${MONTHS_LONG[month - 1]}` };
}
