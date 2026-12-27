import { comparePlainDates, diffDays, type PlainDate } from "@/lib/dates/plain-date";
import type { Cents } from "@/lib/money";
import {
  budgetTotals,
  itemAgreedCents,
  itemPaidCents,
  itemScheduledCents,
  type BudgetInput,
  type BudgetTotals,
} from "./totals";
import type { BudgetItem, Payment, PaymentKind } from "./types";

/** The money of one item; all zeros when it is cancelled. */
export interface ItemMoney {
  readonly agreed: Cents;
  readonly paid: Cents;
  /** Agreed - paid, never negative; without an agreed price, the unpaid payments. */
  readonly left: Cents;
  /** Unpaid payments. */
  readonly planned: Cents;
  /** Part of the agreed price that no payment covers. */
  readonly uncovered: Cents;
  /** Payments beyond the agreed price. */
  readonly excess: Cents;
}

export function itemMoney(item: BudgetItem, payments: readonly Payment[]): ItemMoney {
  if (item.deleted || item.status === "cancelled") {
    return { agreed: 0, paid: 0, left: 0, planned: 0, uncovered: 0, excess: 0 };
  }
  if (item.status === "planned") {
    // Nothing to compare the payments with yet: no part uncovered, no excess.
    const paid = itemPaidCents(item, payments);
    const planned = itemScheduledCents(item, payments);
    return { agreed: 0, paid, left: planned, planned, uncovered: 0, excess: 0 };
  }
  const agreed = itemAgreedCents(item);
  const paid = itemPaidCents(item, payments);
  let planned = 0;
  for (const p of payments) {
    if (p.itemId === item.id && !p.paid && !p.deleted) planned += p.amountCents;
  }
  return {
    agreed,
    paid,
    left: Math.max(0, agreed - paid),
    planned,
    uncovered: Math.max(0, agreed - paid - planned),
    excess: Math.max(0, paid + planned - agreed),
  };
}

export interface ItemRef {
  readonly itemId: string;
  readonly itemDescription: string;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly supplierId: string | null;
  readonly supplierName: string | null;
}

export interface PaymentLine extends ItemRef {
  readonly paymentId: string;
  readonly kind: PaymentKind;
  readonly amountCents: Cents;
  readonly dueDate: PlainDate | null;
  readonly paid: boolean;
  readonly paidOn: PlainDate | null;
  /** `null` without a date; negative when past. */
  readonly daysUntil: number | null;
  /** Unpaid and past its date. */
  readonly overdue: boolean;
}

export interface UncoveredRow extends ItemRef {
  readonly amountCents: Cents;
}

export interface PaymentGroups {
  /** Soldi's figures: the page total is `totals.remaining`. */
  readonly totals: BudgetTotals;
  readonly late: readonly PaymentLine[];
  /** `month` is `YYYY-MM`. */
  readonly months: readonly { readonly month: string; readonly rows: readonly PaymentLine[] }[];
  readonly undated: readonly PaymentLine[];
  readonly uncovered: readonly UncoveredRow[];
  /** Most recently paid first. */
  readonly paid: readonly PaymentLine[];
  /** What the "Previsto" items still expect beyond their payments: not owed yet, not in the total. */
  readonly forecast: Cents;
  /** The payments of cancelled items. */
  readonly notCounted: readonly PaymentLine[];
  /** How much the rows to pay exceed `totals.remaining`, never negative. */
  readonly over: Cents;
  /** The overpaid items behind `over`; empty when it is 0. */
  readonly overItems: readonly ItemRef[];
}

/** Soonest first, undated last. */
function byDue(a: PaymentLine, b: PaymentLine): number {
  if (a.dueDate !== b.dueDate) {
    if (a.dueDate === null) return 1;
    if (b.dueDate === null) return -1;
    return comparePlainDates(a.dueDate, b.dueDate);
  }
  return a.paymentId < b.paymentId ? -1 : 1;
}

/** The "Pagamenti" page: every live payment of the live items of the live categories. */
export function paymentGroups(input: BudgetInput, today: PlainDate): PaymentGroups {
  const totals = budgetTotals(input);
  const categories = new Map(totals.categories.map((c) => [c.categoryId, c]));

  const late: PaymentLine[] = [];
  const dated: PaymentLine[] = [];
  const undated: PaymentLine[] = [];
  const paid: PaymentLine[] = [];
  const notCounted: PaymentLine[] = [];
  const uncovered: UncoveredRow[] = [];
  const agreedItems: { ref: ItemRef; money: ItemMoney }[] = [];
  let rowsToPay = 0;
  let forecast = 0;

  for (const item of input.items) {
    const category = categories.get(item.categoryId);
    if (item.deleted || !category) continue;
    const supplierId = item.supplierId ?? null;
    const ref: ItemRef = {
      itemId: item.id,
      itemDescription: item.description,
      categoryId: category.categoryId,
      categoryName: category.name,
      supplierId,
      supplierName: (supplierId && input.supplierNames?.[supplierId]) || null,
    };
    const lines = input.payments
      .filter((p) => p.itemId === item.id && !p.deleted)
      .map((p): PaymentLine => {
        const daysUntil = p.dueDate === null ? null : diffDays(today, p.dueDate);
        return {
          ...ref,
          paymentId: p.id,
          kind: p.kind,
          amountCents: p.amountCents,
          dueDate: p.dueDate,
          paid: p.paid,
          paidOn: p.paidOn ?? null,
          daysUntil,
          overdue: !p.paid && daysUntil !== null && daysUntil < 0,
        };
      });

    if (item.status === "cancelled") {
      notCounted.push(...lines);
      continue;
    }

    for (const line of lines) {
      if (line.paid) paid.push(line);
      else if (line.dueDate === null) undated.push(line);
      else if (line.overdue) late.push(line);
      else dated.push(line);
    }
    const money = itemMoney(item, input.payments);
    if (item.status === "agreed") agreedItems.push({ ref, money });
    else forecast += Math.max(0, item.plannedCents - money.paid - money.planned);
    rowsToPay += money.planned + money.uncovered;
    if (money.uncovered > 0) uncovered.push({ ...ref, amountCents: money.uncovered });
  }

  const months: { month: string; rows: PaymentLine[] }[] = [];
  for (const line of dated.sort(byDue)) {
    const month = line.dueDate!.slice(0, 7);
    const last = months.at(-1);
    if (last?.month === month) last.rows.push(line);
    else months.push({ month, rows: [line] });
  }

  const over = Math.max(0, rowsToPay - totals.remaining);
  // An item makes the rows exceed the total with more unpaid payments than it has left, or by
  // paying more than agreed while Soldi nets that against another item of the category.
  const overItems =
    over === 0
      ? []
      : agreedItems
          .filter(
            ({ ref, money }) =>
              money.planned > money.left ||
              (money.paid > money.agreed &&
                agreedItems.some((o) => o.ref.categoryId === ref.categoryId && o.money.left > 0)),
          )
          .map(({ ref }) => ref);

  const paidDay = (line: PaymentLine) => line.paidOn ?? line.dueDate ?? "";
  return {
    totals,
    late: late.sort(byDue),
    months,
    undated: undated.sort(byDue),
    uncovered,
    paid: paid.sort((a, b) => paidDay(b).localeCompare(paidDay(a)) || byDue(a, b)),
    forecast,
    notCounted: notCounted.sort(byDue),
    over,
    overItems,
  };
}
