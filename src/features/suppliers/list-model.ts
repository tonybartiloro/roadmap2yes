import { formatShortDate, MONTHS_LONG } from "@/components/format";
import type { PaymentLine } from "@/domain/budget";
import { orderSuppliers, supplierFigures, type SupplierFigures } from "@/domain/suppliers";
import { dueText, KIND_LABELS } from "@/features/budget/model";
import type { BudgetSnapshot, ItemView } from "@/features/budget/types";
import { diffDays, parsePlainDate, type PlainDate } from "@/lib/dates/plain-date";
import { formatEuroNb } from "@/lib/money";
import type { SupplierView } from "./types";

/** Words and order of the Fornitori pages. Pure: the list and the supplier's card share it. */

export interface SupplierRow {
  readonly supplier: SupplierView;
  readonly figures: SupplierFigures;
  /** "" without items. */
  readonly category: string;
}

export function supplierRows(
  suppliers: readonly SupplierView[],
  snapshot: BudgetSnapshot,
  today: PlainDate,
): SupplierRow[] {
  return orderSuppliers(
    suppliers.map((supplier) => {
      const figures = supplierFigures(supplier.id, snapshot.items, snapshot.payments, today);
      return {
        supplier,
        figures,
        category: snapshot.categories.find((c) => c.id === figures.categoryId)?.name ?? "",
      };
    }),
  );
}

/** "21 dicembre", with the year only when it is not this one. */
export function dayText(date: PlainDate, today: PlainDate): string {
  const { year, month, day } = parsePlainDate(date);
  const words = `${day} ${MONTHS_LONG[month - 1]}`;
  return year === parsePlainDate(today).year ? words : `${words} ${year}`;
}

export interface NextText {
  readonly text: string;
  /** After the category on a phone: "Location · entro il 15 gen 2027". */
  readonly phone: string;
  readonly tone: "late" | "gap" | "plain";
}

/** "Prossimo pagamento": a late one first, then what no payment covers, then the date. */
export function nextText(figures: SupplierFigures, today: PlainDate): NextText {
  const { next, late, uncovered, agreed } = figures;
  if (late > 0 && next?.dueDate) {
    const text = dueText(diffDays(today, next.dueDate));
    return { text, phone: text, tone: "late" };
  }
  const gap = uncovered.reduce((sum, row) => sum + row.cents, 0);
  if (gap > 0) {
    const text = `${formatEuroNb(gap)} senza un pagamento`;
    return { text, phone: text, tone: "gap" };
  }
  if (next?.dueDate) {
    const text = formatShortDate(next.dueDate);
    return { text, phone: `entro il ${text}`, tone: "plain" };
  }
  const text = next ? "Senza data" : agreed > 0 ? "Niente da pagare" : "Nessun prezzo ancora";
  return { text, phone: text.toLowerCase(), tone: "plain" };
}

/** "Fiori Prova · acconto di € 600, da 4 giorni". */
export function lateSentence(line: PaymentLine): string {
  const days = -(line.daysUntil ?? 0);
  const since = days === 1 ? "da ieri" : `da ${days} giorni`;
  const who = line.supplierName ?? line.itemDescription;
  return `${who} · ${KIND_LABELS[line.kind].toLowerCase()} di ${formatEuroNb(line.amountCents)}, ${since}`;
}

/** What an item is worth in a list: the price once agreed, else the previsto. */
export function itemAmount(item: ItemView): number {
  return item.status === "agreed" ? (item.agreedCents ?? 0) : item.plannedCents;
}

/** Items in Soldi that nobody is paid for. */
export function orphanItems(snapshot: BudgetSnapshot): ItemView[] {
  return snapshot.items.filter((item) => item.status !== "cancelled" && !item.supplierId);
}
