import { addDays, comparePlainDates, diffDays, type PlainDate } from "@/lib/dates/plain-date";
import type {
  PlanPayment,
  PlanRecipient,
  PlanTask,
  PlannedPayment,
  PlannedTask,
  Slot,
} from "./types";

/** Number of days ahead in the "tra 7 giorni" block. */
export const REMINDER_WINDOW_DAYS = 7;
/** The ledger accepts at most 200 item keys per batch. */
export const MAX_ITEM_KEYS = 200;

export const sevenDayKey = (taskId: string, due: PlainDate): string => `task_7d:${taskId}:${due}`;
export const dueTodayKey = (taskId: string, due: PlainDate): string => `task_due:${taskId}:${due}`;

export const paymentSevenDayKey = (paymentId: string, due: PlainDate): string =>
  `payment_7d:${paymentId}:${due}`;
export const paymentDueTodayKey = (paymentId: string, due: PlainDate): string =>
  `payment_due:${paymentId}:${due}`;

/** "Entrambi" goes to both partners, "A"/"B" only to that partner (AC50). */
export function audienceIncludes(assignee: PlanTask["assignee"], slot: Slot): boolean {
  return assignee === "both" || assignee === slot;
}

export interface PlanRemindersInput {
  /** Calendar date in Europe/Rome. */
  readonly today: PlainDate;
  /** Recipients of ONE wedding: only members (D44). */
  readonly recipients: readonly PlanRecipient[];
  readonly tasks: readonly PlanTask[];
  readonly payments: readonly PlanPayment[];
  /** Per user: item keys already delivered (or claimed) by OTHER batches. */
  readonly doneKeys?: ReadonlyMap<string, ReadonlySet<string>>;
  /** Per task or payment id: Rome date on which `due_date` was last set or changed (from the audit log). */
  readonly dueChangedOn?: ReadonlyMap<string, PlainDate>;
  /** The reference date is not decided yet: emails carry the "data provvisoria" note. */
  readonly provisional: boolean;
}

export interface UserReminderPlan {
  readonly userId: string;
  /** Block "tra 7 giorni" (due in 1..7 days). */
  readonly sevenDays: readonly PlannedTask[];
  /** Block "oggi". */
  readonly today: readonly PlannedTask[];
  /** Payments due in 1..7 days. */
  readonly sevenDayPayments: readonly PlannedPayment[];
  /** Payments due today. */
  readonly todayPayments: readonly PlannedPayment[];
  /** Ledger item keys of everything in the four lists, nothing more and nothing less. */
  readonly itemKeys: readonly string[];
}

function byDueThenTitle(a: PlannedTask, b: PlannedTask): number {
  return (
    comparePlainDates(a.dueDate, b.dueDate) ||
    a.title.localeCompare(b.title, "it") ||
    (a.id < b.id ? -1 : 1)
  );
}

function byDueThenName(a: PlannedPayment, b: PlannedPayment): number {
  return (
    comparePlainDates(a.dueDate, b.dueDate) ||
    a.name.localeCompare(b.name, "it") ||
    (a.id < b.id ? -1 : 1)
  );
}

type Moment = "seven_days" | "today";

/**
 * Which reminder a due date calls for today, if any. The same rule for tasks and payments: "today" is the
 * exact day; the 1..7 days window is skipped for a date set inside it (D38) or opened before the user
 * joined (D44).
 */
function momentFor(
  input: PlanRemindersInput,
  recipient: PlanRecipient,
  id: string,
  due: PlainDate,
): Moment | null {
  const distance = diffDays(input.today, due);
  if (distance === 0) return "today";
  if (distance < 1 || distance > REMINDER_WINDOW_DAYS) return null;
  const windowOpened = addDays(due, -REMINDER_WINDOW_DAYS);
  const changedOn = input.dueChangedOn?.get(id);
  if (changedOn !== undefined && comparePlainDates(changedOn, windowOpened) >= 0) return null;
  // D44: a window that opened before the user joined is not made up at entry.
  if (recipient.joinedOn !== undefined && comparePlainDates(windowOpened, recipient.joinedOn) < 0) {
    return null;
  }
  return "seven_days";
}

/**
 * Which reminders each user gets today (plan §7, AC50). Pure.
 *
 * - Only active tasks (not done, not deleted) with a due date and the per-task switch on (AC61).
 * - Payments (FEAT-2026-034, AC13): unpaid, live, dated, of a live and agreed item, as in the Monday
 *   digest. Both partners get them, with the same switch and the same windows as tasks.
 * - "Tra 7 giorni": the due date is 1..7 days away. The window (not the exact day) makes a skipped
 *   cron run recoverable the next day. Not for dates set or changed inside the window (D38), and
 *   never twice (item keys in `doneKeys`).
 * - "Oggi": the due date is today. A missed day is NOT recovered (the Monday digest lists it as
 *   "da recuperare").
 * - Audience by assignee; users with the reminder switch off are skipped (AC52). A partner only
 *   gets "tra 7 giorni" reminders whose window opened on or after the day they joined (D44).
 * - Users without anything to remind are left out.
 * - Tasks and payments share `MAX_ITEM_KEYS`; what does not fit is neither listed nor marked. Today's
 *   come first, because only the 7 days reminders can be recovered by a later run.
 */
export function planReminders(input: PlanRemindersInput): UserReminderPlan[] {
  const { provisional } = input;
  const plans: UserReminderPlan[] = [];
  const active = input.tasks.filter(
    (t) => t.status === "todo" && t.deletedAt === null && t.dueDate !== null && t.remindersEnabled,
  );

  const owed = input.payments.filter(
    (p) =>
      !p.paid &&
      p.deletedAt === null &&
      !p.itemDeleted &&
      p.itemStatus !== "cancelled" &&
      p.dueDate !== null,
  );

  for (const recipient of input.recipients) {
    if (!recipient.remindersEnabled) continue;
    const done = input.doneKeys?.get(recipient.userId);
    const sevenDays: PlannedTask[] = [];
    const dueToday: PlannedTask[] = [];
    const sevenDayPayments: PlannedPayment[] = [];
    const todayPayments: PlannedPayment[] = [];

    for (const task of active) {
      if (!audienceIncludes(task.assignee, recipient.slot)) continue;
      const due = task.dueDate!;
      const planned: PlannedTask = { id: task.id, title: task.title, dueDate: due, provisional };
      const moment = momentFor(input, recipient, task.id, due);
      if (moment === "today" && !done?.has(dueTodayKey(task.id, due))) dueToday.push(planned);
      if (moment === "seven_days" && !done?.has(sevenDayKey(task.id, due))) sevenDays.push(planned);
    }

    for (const payment of owed) {
      const due = payment.dueDate!;
      const planned: PlannedPayment = {
        id: payment.id,
        name: payment.supplierName ?? payment.description,
        kind: payment.kind,
        amountCents: payment.amountCents,
        dueDate: due,
      };
      const moment = momentFor(input, recipient, payment.id, due);
      if (moment === "today" && !done?.has(paymentDueTodayKey(payment.id, due))) {
        todayPayments.push(planned);
      }
      if (moment === "seven_days" && !done?.has(paymentSevenDayKey(payment.id, due))) {
        sevenDayPayments.push(planned);
      }
    }

    sevenDays.sort(byDueThenTitle);
    dueToday.sort(byDueThenTitle);
    sevenDayPayments.sort(byDueThenName);
    todayPayments.sort(byDueThenName);

    let room = MAX_ITEM_KEYS;
    const take = <T>(rows: readonly T[]): T[] => {
      const kept = rows.slice(0, room);
      room -= kept.length;
      return kept;
    };
    const keptToday = take(dueToday);
    const keptTodayPayments = take(todayPayments);
    const keptSevenDays = take(sevenDays);
    const keptSevenDayPayments = take(sevenDayPayments);

    const itemKeys = [
      ...keptSevenDays.map((t) => sevenDayKey(t.id, t.dueDate)),
      ...keptToday.map((t) => dueTodayKey(t.id, t.dueDate)),
      ...keptSevenDayPayments.map((p) => paymentSevenDayKey(p.id, p.dueDate)),
      ...keptTodayPayments.map((p) => paymentDueTodayKey(p.id, p.dueDate)),
    ];
    if (itemKeys.length === 0) continue;
    plans.push({
      userId: recipient.userId,
      sevenDays: keptSevenDays,
      today: keptToday,
      sevenDayPayments: keptSevenDayPayments,
      todayPayments: keptTodayPayments,
      itemKeys,
    });
  }
  return plans;
}
