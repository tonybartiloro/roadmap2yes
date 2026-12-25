import { formatLongDate, formatShortDate, MONTHS_LONG, plural } from "@/components/format";
import type { NextStep, OpenDecision, PendingPayment, StepTask } from "@/domain/home";
import { nextSteps, TASK_WINDOW_DAYS } from "@/domain/home";
import type { TimelineTask } from "@/domain/timeline";
import {
  comparePlainDates,
  diffDays,
  parsePlainDate,
  type PlainDate,
} from "@/lib/dates/plain-date";
import { formatEuroNb } from "@/lib/money";
import type { ReferenceData, Slot, StepsData, TaskProgress, VisitState } from "./types";

/** Task with who it belongs to (the Home keeps the viewer's and the shared ones by default). */
export interface HomeTask extends StepTask {
  readonly assignee: "both" | Slot;
  /** Done because the app knows it (FEAT-2026-036), as `rowToTask` says. */
  readonly autoDone?: boolean;
}

// ---------------------------------------------------------------------------------------------
// Visit registration ("Novità dall'ultimo accesso", plan §9)
// ---------------------------------------------------------------------------------------------

/**
 * `record_seen()` moves `last_seen_at` into `previous_seen_at` on EVERY call. Calling it on each
 * render would make a reload erase the news before they were read, so it is called once per
 * "session": only when the last registered visit is older than this gap (or there is none).
 */
export const SESSION_GAP_MS = 30 * 60 * 1000;

/** `user_wedding_state` as the database returns it (snake_case, `record_seen()` shape). */
export interface StateRow {
  readonly last_seen_at: string | null;
  readonly previous_seen_at: string | null;
  readonly welcome_dismissed_at: string | null;
}

export function needsRegister(before: StateRow | null, nowMs: number): boolean {
  if (!before?.last_seen_at) return true;
  const last = Date.parse(before.last_seen_at);
  return !Number.isFinite(last) || nowMs - last >= SESSION_GAP_MS;
}

const sameInstant = (a: string | null, b: string | null): boolean =>
  a === null || b === null ? a === b : Date.parse(a) === Date.parse(b);

/**
 * The state to use after `record_seen()` answered. If another request registered a visit in
 * between (two tabs, a prefetch), the database moved the OTHER request's "now" into
 * `previous_seen_at`; the real "previous session" is the `last_seen_at` that was there before.
 */
export function reconcileVisit(before: StateRow | null, after: StateRow): VisitState {
  const expected = before?.last_seen_at ?? null;
  const previousSeenAt = sameInstant(after.previous_seen_at, expected)
    ? after.previous_seen_at
    : expected;
  return {
    previousSeenAt,
    welcomeDismissedAt: after.welcome_dismissed_at,
  };
}

export function visitFromRow(row: StateRow | null): VisitState {
  return {
    previousSeenAt: row?.previous_seen_at ?? null,
    welcomeDismissedAt: row?.welcome_dismissed_at ?? null,
  };
}

/** The welcome card is for the second partner, on a first visit, until they close it. */
export function showWelcome(visit: VisitState, mySlot: Slot | null): boolean {
  return mySlot === "B" && visit.previousSeenAt === null && visit.welcomeDismissedAt === null;
}

// ---------------------------------------------------------------------------------------------
// Prossimo passo
// ---------------------------------------------------------------------------------------------

/** The first open task beyond the window of "Da fare adesso", if any. */
function laterTask(tasks: readonly TimelineTask[], today: PlainDate): TimelineTask | undefined {
  return tasks
    .filter((t) => !t.deleted && t.status === "todo" && t.dueDate !== null)
    .filter((t) => diffDays(today, t.dueDate!) > TASK_WINDOW_DAYS)
    .sort((a, b) => comparePlainDates(a.dueDate!, b.dueDate!) || (a.id < b.id ? -1 : 1))[0];
}

/** "Il prossimo passo è «…», tra 6 settimane: entro il 12 mar 2027." */
export function quietMessage(tasks: readonly TimelineTask[], today: PlainDate): string {
  const later = laterTask(tasks, today);
  if (!later) return "";
  const days = diffDays(today, later.dueDate!);
  const when =
    days < 14
      ? `tra ${plural(days, "giorno", "giorni")}`
      : `tra ${plural(Math.floor(days / 7), "settimana", "settimane")}`;
  return `Il prossimo passo è «${later.title}», ${when}: entro il ${formatShortDate(later.dueDate!)}.`;
}

export function taskProgress(tasks: readonly TimelineTask[], today: PlainDate): TaskProgress {
  const live = tasks.filter((t) => !t.deleted);
  return {
    total: live.length,
    done: live.filter((t) => t.status === "done").length,
    overdue: live.filter(
      (t) => t.status === "todo" && t.dueDate !== null && comparePlainDates(t.dueDate, today) < 0,
    ).length,
  };
}

export function buildSteps(input: {
  openDecisions: readonly OpenDecision[];
  tasks: readonly HomeTask[];
  payments: readonly PendingPayment[];
  mySlot: Slot | null;
  today: PlainDate;
}): StepsData {
  const { openDecisions, tasks, payments, mySlot, today } = input;
  const live = tasks.filter((t) => !t.deleted);
  const mineTasks = live.filter((t) => t.assignee === "both" || t.assignee === mySlot);
  return {
    openDecisions,
    mine: nextSteps({ openDecisions, tasks: mineTasks, payments, today }),
    all: nextSteps({ openDecisions, tasks: live, payments, today }),
    hasPartnerTasks: live.some(
      (t) => t.status === "todo" && t.assignee !== "both" && t.assignee !== mySlot,
    ),
    quiet: quietMessage(mineTasks, today),
    progress: taskProgress(live, today),
    closedByApp: live.filter((t) => t.autoDone).map((t) => t.id),
  };
}

export interface StepView {
  readonly key: string;
  readonly title: string;
  readonly detail: string;
  /** Where "Apri" leads. */
  readonly href: string;
  /** Past its date: said in wine, with an icon. */
  readonly late: boolean;
  /** Only a task can be marked done from the Home. */
  readonly task: { readonly id: string; readonly version: number } | null;
}

/** "3 settembre", with the year only when it is not this one. */
function dayText(date: PlainDate, today: PlainDate): string {
  const sameYear = parsePlainDate(date).year === parsePlainDate(today).year;
  if (!sameYear) return formatLongDate(date);
  const { day, month } = parsePlainDate(date);
  return `${day} ${MONTHS_LONG[month - 1]}`;
}

/** Texts and link of one step (design §6). Pure. */
export function stepView(step: NextStep, today: PlainDate): StepView {
  const base = { key: `${step.kind}:${step.id}`, title: step.title, late: false, task: null };
  switch (step.kind) {
    case "decision":
      return step.decisionKind === "date"
        ? {
            ...base,
            detail: "Da qui partono tutte le scadenze del Percorso.",
            href: "/scelte/date",
          }
        : {
            ...base,
            detail: "Confronta le location che avete in mente.",
            href: "/scelte/location",
          };
    case "payment": {
      const amount = step.amountCents === undefined ? "" : `${formatEuroNb(step.amountCents)} `;
      return {
        ...base,
        href: "/budget",
        late: step.overdue,
        detail: step.overdue
          ? `${amount}${amount ? "scaduto" : "Scaduto"} il ${dayText(step.dueDate, today)}`
          : `${amount}${amount ? "da pagare" : "Da pagare"} entro il ${dayText(step.dueDate, today)}`,
      };
    }
    case "overdue-task":
    case "upcoming-task": {
      const task = step.version === undefined ? null : { id: step.id, version: step.version };
      const href = `/percorso?compito=${step.id}`;
      if (step.kind === "overdue-task") {
        const detail = `In ritardo dal ${dayText(step.dueDate, today)}`;
        return { ...base, href, task, late: true, detail };
      }
      const days = diffDays(today, step.dueDate);
      const when =
        days === 0 ? "oggi" : days === 1 ? "domani" : `tra ${plural(days, "giorno", "giorni")}`;
      return { ...base, href, task, detail: `Entro il ${dayText(step.dueDate, today)} (${when})` };
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Testata
// ---------------------------------------------------------------------------------------------

const WEEKDAYS = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

/** "venerdì 3 settembre 2027". */
export function weekdayDate(date: PlainDate): string {
  const { year, month, day } = parsePlainDate(date);
  return `${WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]} ${formatLongDate(date)}`;
}

/** "Tra maggio e giugno 2028", "Tra dicembre 2027 e gennaio 2028", "A giugno 2028". */
export function periodText(from: PlainDate, to: PlainDate): string {
  const a = parsePlainDate(from);
  const b = parsePlainDate(to);
  const first = MONTHS_LONG[a.month - 1]!;
  const last = MONTHS_LONG[b.month - 1]!;
  if (a.year !== b.year) return `Tra ${first} ${a.year} e ${last} ${b.year}`;
  return a.month === b.month ? `A ${first} ${a.year}` : `Tra ${first} e ${last} ${a.year}`;
}

/** The states of the header (design §6). */
export type HeroState = "countdown" | "none" | "period" | "expired" | "today" | "after";

export function heroState(
  value: ReferenceData["value"],
  period?: ReferenceData["period"],
): HeroState {
  if (value.kind === "none") return "none";
  // Inside the period the couple had in mind (first and last day included): not past, not "today".
  if (value.kind === "provisional" && period && value.days <= 0) {
    return -value.days <= diffDays(period.from, period.to) ? "period" : "expired";
  }
  // Only a chosen date is a wedding day: a provisional one of today is still "if it were".
  if (value.phase === "today") return value.kind === "definitive" ? "today" : "countdown";
  if (value.phase === "upcoming") return "countdown";
  return value.kind === "definitive" ? "after" : "expired";
}

export interface HeroView {
  readonly state: HeroState;
  /** The big line: a number of days, or a sentence. */
  readonly headline: string;
  /** The italic line under a number. */
  readonly unit: string | null;
  readonly line: string;
  /** "Data provvisoria" and what goes with it, on gold. */
  readonly tag: string | null;
  /** The whole thing read in one go. */
  readonly label: string;
}

const days = (n: number) => (n === 1 ? "giorno" : "giorni");

export function heroView(reference: ReferenceData): HeroView {
  const { value, locationName, setBy, period } = reference;
  const state = heroState(value, period);
  if (value.kind === "none") {
    const headline = "Quando vi sposate?";
    const line = "Da qui partono tutte le scadenze.";
    return { state, headline, unit: null, line, tag: null, label: `${headline} ${line}` };
  }
  const date = formatLongDate(value.date);
  const provisional = value.kind === "provisional";
  if (state === "today") {
    return {
      state,
      headline: "Oggi sposi",
      unit: null,
      line: weekdayDate(value.date),
      tag: null,
      label: `Oggi sposi, ${weekdayDate(value.date)}`,
    };
  }
  if (state === "period") {
    const headline = "Siete nel periodo che avevate in mente";
    const line = "Scegliete il giorno, così le scadenze si calcolano su quello.";
    return { state, headline, unit: null, line, tag: null, label: `${headline}. ${line}` };
  }
  if (state === "expired") {
    const headline = "Scegliete una nuova data";
    const line = period ? "Il periodo che avevate in mente è passato." : `Il ${date} è passato.`;
    return { state, headline, unit: null, line, tag: null, label: `${headline}. ${line}` };
  }
  if (state === "after") {
    const elapsed = -value.days;
    const unit = `${days(elapsed)} da sposi`;
    const line = weekdayDate(value.date);
    return {
      state,
      headline: String(elapsed),
      unit,
      line,
      tag: null,
      label: `${elapsed} ${unit}, dal ${line}`,
    };
  }
  const tag = ["Data provvisoria", locationName, setBy ? `scelta da ${setBy}` : null]
    .filter(Boolean)
    .join(" · ");
  if (value.phase === "today") {
    const headline = "Sarebbe oggi";
    const line = `Se fosse il ${date}`;
    return { state, headline, unit: null, line, tag, label: `${line}: sarebbe oggi. ${tag}` };
  }
  const count = value.days;
  const missing = `Manca${count === 1 ? "" : "no"} ${count} ${days(count)}`;
  if (!provisional) {
    const line = weekdayDate(value.date);
    return {
      state,
      headline: String(count),
      unit: `${days(count)} al sì`,
      line,
      tag: null,
      label: `${missing} al sì, ${line}`,
    };
  }
  const line = period ? periodText(period.from, period.to) : `il ${date}`;
  return {
    state,
    headline: String(count),
    unit: `${days(count)}, se fosse`,
    line,
    tag,
    label: `${missing}, se fosse ${period ? line.toLowerCase() : line}. ${tag}`,
  };
}
