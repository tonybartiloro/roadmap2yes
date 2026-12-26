import { comparePlainDates, diffDays, type PlainDate } from "@/lib/dates/plain-date";
import type { Cents } from "@/lib/money";
import type { BudgetCategory, BudgetItem, BudgetVersion, Payment, PaymentKind } from "./types";

/** Amounts of one scope (a category or the whole budget). All integer cents. */
export interface Amounts {
  /** Planned (Previsto): every item that is not cancelled. */
  readonly planned: Cents;
  /** Agreed (Concordato): agreed items, at their agreed amount (0 while it is not set). */
  readonly agreed: Cents;
  /** Paid (Pagato): paid payments of every item that is not cancelled, a deposit before the price too. */
  readonly paid: Cents;
  /**
   * Still to pay (Ancora da pagare): what the agreed items have left, never negative, and the
   * payments already written on items without an agreed price.
   */
  readonly remaining: Cents;
}

export interface CategoryTotals extends Amounts {
  readonly categoryId: string;
  readonly name: string;
  /** Assigned (Assegnato); `null` = not assigned yet. */
  readonly assigned: Cents | null;
}

export interface BudgetTotals extends Amounts {
  /** Current total (latest version), `null` when none was ever set. */
  readonly total: Cents | null;
  /** Sum of the assigned amounts of the categories. */
  readonly assigned: Cents;
  /** Total - assigned, never negative; `null` without a total. */
  readonly unassigned: Cents | null;
  /** Assigned beyond the total, 0 when within (PO-7: shown warmly, never as a negative number). */
  readonly overAssigned: Cents;
  readonly categories: readonly CategoryTotals[];
}

/** Current total = the latest version (AC33); `null` when there is none. */
export function currentTotal(versions: readonly BudgetVersion[]): Cents | null {
  let latest: BudgetVersion | null = null;
  for (const v of versions) {
    if (
      !latest ||
      v.createdAt > latest.createdAt ||
      (v.createdAt === latest.createdAt && v.id > latest.id)
    ) {
      latest = v;
    }
  }
  return latest ? latest.totalCents : null;
}

const sum = (values: Iterable<number>): number => {
  let total = 0;
  for (const v of values) total += v;
  return total;
};

export function itemAgreedCents(item: BudgetItem): Cents {
  return item.status === "agreed" ? (item.agreedCents ?? 0) : 0;
}

const paymentsSum = (item: BudgetItem, payments: readonly Payment[], paid: boolean): Cents =>
  sum(
    payments
      .filter((p) => p.itemId === item.id && p.paid === paid && !p.deleted)
      .map((p) => p.amountCents),
  );

/** Paid amount of one item (paid, not deleted payments); a deposit counts before the price is agreed. */
export function itemPaidCents(item: BudgetItem, payments: readonly Payment[]): Cents {
  return item.status === "cancelled" ? 0 : paymentsSum(item, payments, true);
}

/** Payments to make on an item without an agreed price: owed, although the price is still open. */
export function itemScheduledCents(item: BudgetItem, payments: readonly Payment[]): Cents {
  return item.status === "planned" ? paymentsSum(item, payments, false) : 0;
}

function amountsOf(items: readonly BudgetItem[], payments: readonly Payment[]): Amounts {
  const live = items.filter((i) => !i.deleted);
  const planned = sum(live.filter((i) => i.status !== "cancelled").map((i) => i.plannedCents));
  const agreed = sum(live.map(itemAgreedCents));
  const paidOf = (items: readonly BudgetItem[]) =>
    sum(items.map((i) => itemPaidCents(i, payments)));
  const left = Math.max(0, agreed - paidOf(live.filter((i) => i.status === "agreed")));
  const scheduled = sum(live.map((i) => itemScheduledCents(i, payments)));
  return { planned, agreed, paid: paidOf(live), remaining: left + scheduled };
}

export function categoryTotals(
  category: BudgetCategory,
  items: readonly BudgetItem[],
  payments: readonly Payment[],
): CategoryTotals {
  return {
    categoryId: category.id,
    name: category.name,
    assigned: category.assignedCents,
    ...amountsOf(
      items.filter((i) => i.categoryId === category.id),
      payments,
    ),
  };
}

export interface BudgetInput {
  readonly versions: readonly BudgetVersion[];
  readonly categories: readonly BudgetCategory[];
  readonly items: readonly BudgetItem[];
  readonly payments: readonly Payment[];
  /** Supplier id to name; missing when they cannot be read (BR8). */
  readonly supplierNames?: Readonly<Record<string, string>>;
}

export function budgetTotals({ versions, categories, items, payments }: BudgetInput): BudgetTotals {
  const live = categories
    .filter((c) => !c.deleted)
    .toSorted((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const perCategory = live.map((c) => categoryTotals(c, items, payments));
  const total = currentTotal(versions);
  const assigned = sum(perCategory.map((c) => c.assigned ?? 0));
  return {
    total,
    assigned,
    unassigned: total === null ? null : Math.max(0, total - assigned),
    overAssigned: total === null ? 0 : Math.max(0, assigned - total),
    categories: perCategory,
    planned: sum(perCategory.map((c) => c.planned)),
    agreed: sum(perCategory.map((c) => c.agreed)),
    paid: sum(perCategory.map((c) => c.paid)),
    remaining: sum(perCategory.map((c) => c.remaining)),
  };
}

export interface UpcomingPayment {
  readonly paymentId: string;
  readonly itemId: string;
  readonly itemDescription: string;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly kind?: PaymentKind;
  readonly supplierName?: string | null;
  readonly amountCents: Cents;
  readonly dueDate: PlainDate;
  /** Negative when overdue. */
  readonly daysUntil: number;
  readonly overdue: boolean;
}

export interface UpcomingOptions {
  /** Only payments due within this many days from `today` (overdue ones are always kept). */
  readonly withinDays?: number;
  readonly limit?: number;
}

/**
 * "Prossimi pagamenti" (AC36): unpaid payments of items not cancelled that have a due date, soonest
 * first (overdue ones lead). Payments without a due date are not listed.
 */
export function upcomingPayments(
  {
    categories,
    items,
    payments,
    supplierNames,
  }: Pick<BudgetInput, "categories" | "items" | "payments" | "supplierNames">,
  today: PlainDate,
  options: UpcomingOptions = {},
): UpcomingPayment[] {
  const liveCategories = new Map(categories.filter((c) => !c.deleted).map((c) => [c.id, c]));
  const liveItems = new Map(
    items.filter((i) => !i.deleted && i.status !== "cancelled").map((i) => [i.id, i]),
  );
  const rows: UpcomingPayment[] = [];
  for (const p of payments) {
    if (p.paid || p.deleted || p.dueDate === null) continue;
    const item = liveItems.get(p.itemId);
    const category = item && liveCategories.get(item.categoryId);
    if (!item || !category) continue;
    const daysUntil = diffDays(today, p.dueDate);
    if (options.withinDays !== undefined && daysUntil > options.withinDays) continue;
    rows.push({
      paymentId: p.id,
      itemId: item.id,
      itemDescription: item.description,
      categoryId: category.id,
      categoryName: category.name,
      kind: p.kind,
      supplierName: (item.supplierId && supplierNames?.[item.supplierId]) || null,
      amountCents: p.amountCents,
      dueDate: p.dueDate,
      daysUntil,
      overdue: daysUntil < 0,
    });
  }
  rows.sort(
    (a, b) => comparePlainDates(a.dueDate, b.dueDate) || (a.paymentId < b.paymentId ? -1 : 1),
  );
  return options.limit === undefined ? rows : rows.slice(0, options.limit);
}
