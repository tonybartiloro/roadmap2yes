import { itemMoney, type BudgetItem, type Payment } from "@/domain/budget";
import { comparePlainDates, type PlainDate } from "@/lib/dates/plain-date";
import type { Cents } from "@/lib/money";

export interface ItemAmount {
  readonly itemId: string;
  readonly cents: Cents;
}

export interface SupplierFigures {
  readonly agreed: Cents;
  readonly paid: Cents;
  /** Sum of what each item has left: without an agreed price, its unpaid payments. */
  readonly left: Cents;
  /** Earliest unpaid payment (a late one leads); an undated one only when none has a date. */
  readonly next: Payment | null;
  /** How many unpaid payments are past their date. */
  readonly late: number;
  /** Something is agreed, nothing is without a price, all of it paid, and no payment is waiting. */
  readonly settled: boolean;
  readonly uncovered: readonly ItemAmount[];
  readonly excess: readonly ItemAmount[];
  /** "Previsto" items, still without a price. */
  readonly unpriced: readonly BudgetItem[];
  /** The category with most agreed money, else most planned; `null` without items. */
  readonly categoryId: string | null;
}

function mainCategory(items: readonly BudgetItem[]): string | null {
  const sums = new Map<string, { agreed: Cents; planned: Cents }>();
  for (const item of items) {
    if (item.status === "cancelled") continue;
    const sum = sums.get(item.categoryId) ?? { agreed: 0, planned: 0 };
    sums.set(item.categoryId, {
      agreed: sum.agreed + (item.status === "agreed" ? (item.agreedCents ?? 0) : 0),
      planned: sum.planned + (item.status === "planned" ? item.plannedCents : 0),
    });
  }
  // The sort is stable: on a tie the category met first wins.
  const [first] = [...sums].sort(([, a], [, b]) => b.agreed - a.agreed || b.planned - a.planned);
  // A cancelled item still tells what the supplier is for.
  return first?.[0] ?? items[0]?.categoryId ?? null;
}

/** The figures of one supplier; `items` are those of the live categories (BR1). */
export function supplierFigures(
  supplierId: string,
  items: readonly BudgetItem[],
  payments: readonly Payment[],
  today: PlainDate,
): SupplierFigures {
  const own = items.filter((i) => !i.deleted && i.supplierId === supplierId);
  const uncovered: ItemAmount[] = [];
  const excess: ItemAmount[] = [];
  const waiting: Payment[] = [];
  let agreed = 0;
  let paid = 0;
  let left = 0;
  let planned = 0;

  for (const item of own) {
    if (item.status === "cancelled") continue;
    const money = itemMoney(item, payments);
    agreed += money.agreed;
    paid += money.paid;
    left += money.left;
    planned += money.planned;
    if (money.uncovered > 0) uncovered.push({ itemId: item.id, cents: money.uncovered });
    if (money.excess > 0) excess.push({ itemId: item.id, cents: money.excess });
    waiting.push(...payments.filter((p) => p.itemId === item.id && !p.paid && !p.deleted));
  }

  waiting.sort((a, b) => {
    if (a.dueDate !== null && b.dueDate !== null) {
      return comparePlainDates(a.dueDate, b.dueDate) || (a.id < b.id ? -1 : 1);
    }
    if (a.dueDate === b.dueDate) return a.id < b.id ? -1 : 1;
    return a.dueDate === null ? 1 : -1;
  });

  const unpriced = own.filter((i) => i.status === "planned");
  return {
    agreed,
    paid,
    left,
    next: waiting[0] ?? null,
    late: waiting.filter((p) => p.dueDate !== null && comparePlainDates(p.dueDate, today) < 0)
      .length,
    settled: agreed > 0 && left === 0 && planned === 0 && unpriced.length === 0,
    uncovered,
    excess,
    unpriced,
    categoryId: mainCategory(own),
  };
}

type Listed = { readonly figures: Pick<SupplierFigures, "agreed" | "settled"> };

/** The list: highest agreed first, the settled ones at the bottom; ties keep their order. */
export function orderSuppliers<T extends Listed>(rows: readonly T[]): T[] {
  return rows.toSorted(
    (a, b) =>
      Number(a.figures.settled) - Number(b.figures.settled) || b.figures.agreed - a.figures.agreed,
  );
}

/** The supplier open on a computer: the first with a late payment, else the first. */
export function firstToShow<T extends { readonly figures: Pick<SupplierFigures, "late"> }>(
  ordered: readonly T[],
): T | null {
  return ordered.find((row) => row.figures.late > 0) ?? ordered[0] ?? null;
}
