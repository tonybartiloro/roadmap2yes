"use client";

import Link from "next/link";
import { ChevronRight, CircleCheck, Clock, TriangleAlert } from "lucide-react";
import { categoryIcon } from "@/components/category-icon";
import { StackedBar } from "@/components/StackedBar";
import { Button } from "@/components/ui/button";
import type { PaymentGroups } from "@/domain/budget";
import { STATUS_LABELS } from "@/features/budget/model";
import { AMOUNT, CARD_BOX, CARD_TITLE } from "@/features/budget/parts";
import type { BudgetSnapshot, ItemView } from "@/features/budget/types";
import type { PlainDate } from "@/lib/dates/plain-date";
import { formatEuroNb } from "@/lib/money";
import { cn } from "@/lib/utils";
import { itemAmount, lateSentence, nextText, type SupplierRow } from "./list-model";

const PAYMENTS = "/budget/pagamenti";

const LINK =
  "text-primary focus-visible:ring-ring flex min-h-11 items-center gap-1 rounded-md font-semibold focus-visible:ring-2 focus-visible:outline-none";

/** "Ancora da pagare": Soldi's own figure, with what is paid of what is agreed. */
export function SummaryCard({ totals }: { totals: PaymentGroups["totals"] }) {
  const { remaining, paid, agreed } = totals;
  return (
    <section
      aria-label="Riepilogo dei pagamenti"
      className={cn(
        CARD_BOX,
        "flex flex-col gap-3 p-4 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-7 lg:p-5",
      )}
    >
      <p className="flex flex-col">
        <span className="text-muted-foreground text-sm font-semibold">Ancora da pagare</span>
        <span
          data-testid="suppliers-left"
          className="font-heading text-[3.25rem] leading-[3.5rem] [overflow-wrap:anywhere] lining-nums tabular-nums"
        >
          {formatEuroNb(remaining)}
        </span>
      </p>
      <StackedBar
        className="[&_[data-segment=primary]]:bg-success/50 [&>div:first-child]:fill-in min-w-0 lg:min-w-48 lg:flex-1"
        segments={[
          { value: paid, tone: "yes", label: "Pagato" },
          { value: Math.max(0, agreed - paid), tone: "primary", label: "Da pagare" },
        ]}
        legend={
          <p className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm tabular-nums">
            <span className="flex items-center gap-1.5">
              <span aria-hidden className="bg-success size-[9px] rounded-full" />
              Pagato {formatEuroNb(paid)}
            </span>
            <span>Concordato {formatEuroNb(agreed)}</span>
          </p>
        }
      />
      {/* On a phone this link is the last card of the page. */}
      <Link href={PAYMENTS} className={cn(LINK, "hidden lg:flex")}>
        Tutti i pagamenti
        <ChevronRight aria-hidden className="size-5" />
      </Link>
    </section>
  );
}

export function PaymentsLink() {
  return (
    <Link href={PAYMENTS} className={cn(LINK, CARD_BOX, "justify-between p-4 lg:hidden")}>
      <span className="text-foreground">Tutti i pagamenti</span>
      <ChevronRight aria-hidden className="text-muted-foreground size-5" />
    </Link>
  );
}

/** One late payment, several, or nothing left to pay. */
export function Notice({
  allPaid,
  late,
  onPaid,
}: {
  /** Nothing left to any supplier and no item without a payment: Soldi's netted total is not enough. */
  allPaid: boolean;
  late: PaymentGroups["late"];
  /** Absent: read only. */
  onPaid?: ((paymentId: string) => void) | undefined;
}) {
  const [first] = late;
  if (!first) {
    if (!allPaid) return null;
    return (
      <p className="bg-card shadow-card flex items-center gap-3 rounded-[20px] px-4 py-3 font-semibold lg:px-5">
        <CircleCheck aria-hidden className="text-success size-5 shrink-0" />
        Tutto pagato
      </p>
    );
  }
  const one = late.length === 1;
  return (
    <section
      aria-label="Pagamenti scaduti"
      className="bg-wine-soft flex items-start gap-3 rounded-[20px] px-4 py-3 lg:items-center lg:px-5"
    >
      <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 lg:mt-0" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {one ? "Un pagamento è scaduto" : `${late.length} pagamenti sono scaduti`}
        </p>
        {one ? (
          <p className="text-sm [overflow-wrap:anywhere]">{lateSentence(first)}</p>
        ) : (
          <Link href={PAYMENTS} className={cn(LINK, "w-fit")}>
            Vedi i pagamenti
          </Link>
        )}
      </div>
      {one && onPaid ? (
        <Button
          type="button"
          variant="outline"
          className="hidden shrink-0 lg:inline-flex"
          aria-label={`Segna pagato, ${lateSentence(first)}`}
          onClick={() => onPaid(first.paymentId)}
        >
          Segna pagato
        </Button>
      ) : null}
    </section>
  );
}

/*
 * One row for every width of the list card: two lines on a narrow one, columns from 24rem, with
 * "Concordato" (and the icon) from 36rem. Widths are fixed so the header stays over them.
 */
const ROW =
  "grid grid-cols-[2.5rem_minmax(0,1fr)_auto] content-center items-center gap-x-3 px-4 lg:@min-[24rem]:grid-cols-[minmax(0,1fr)_8.5rem_5.5rem] lg:@min-[36rem]:grid-cols-[2.5rem_minmax(0,1fr)_10.5rem_6rem_6rem] lg:@min-[36rem]:gap-x-3.5 lg:px-5";
const WIDE_ONLY = "hidden lg:@min-[36rem]:block";

const TONES = {
  late: "text-destructive font-semibold",
  gap: "text-gold-text font-semibold",
  plain: "text-muted-foreground",
} as const;

export const rowId = (supplierId: string) => `supplier-row-${supplierId}`;

export function SupplierList({
  rows,
  today,
  selectedId,
}: {
  rows: readonly SupplierRow[];
  today: PlainDate;
  /** The supplier open beside the list. */
  selectedId: string | null;
}) {
  return (
    <div className={cn(CARD_BOX, "@container overflow-hidden")}>
      <div
        aria-hidden
        className={cn(
          ROW,
          "text-muted-foreground hidden py-2 text-[0.8125rem] font-semibold lg:@min-[24rem]:grid",
        )}
      >
        <span className={WIDE_ONLY} />
        <span>Fornitore</span>
        <span>Prossimo pagamento</span>
        <span className={cn(WIDE_ONLY, "text-right")}>Concordato</span>
        <span className="text-right">Da pagare</span>
      </div>
      <ul aria-label="Fornitori">
        {rows.map(({ supplier, figures, category }) => {
          const Icon = categoryIcon(category);
          const next = nextText(figures, today);
          const selected = supplier.id === selectedId;
          return (
            <li
              key={supplier.id}
              className="border-border border-t first:border-t-0 lg:@min-[24rem]:first:border-t"
            >
              <Link
                id={rowId(supplier.id)}
                href={`/budget/fornitori/${supplier.id}`}
                scroll={false}
                data-opens=""
                aria-current={selected ? "true" : undefined}
                className={cn(
                  ROW,
                  "focus-visible:ring-ring min-h-[4.25rem] py-2.5 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
                  selected && "lg:bg-muted lg:shadow-[inset_3px_0_0_var(--primary)]",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "bg-muted text-primary row-span-2 grid size-10 place-items-center rounded-full lg:@min-[24rem]:hidden lg:@min-[36rem]:grid",
                    selected && "lg:bg-surface",
                  )}
                >
                  <Icon className="size-5" />
                </span>
                <span
                  className={cn(
                    "col-start-2 row-start-1 min-w-0 self-baseline lg:@min-[24rem]:col-start-1 lg:@min-[36rem]:col-start-2",
                    // a span resets the start line: it is said again
                    !category &&
                      "lg:@min-[24rem]:row-span-2 lg:@min-[24rem]:row-start-1 lg:@min-[24rem]:self-center",
                  )}
                >
                  {/* A long name takes two lines, then "…"; the title says it whole. */}
                  <span
                    title={supplier.name}
                    className="line-clamp-2 font-semibold [overflow-wrap:anywhere]"
                  >
                    {supplier.name}
                  </span>
                </span>
                <span className="text-muted-foreground col-start-1 row-start-2 hidden self-start text-sm lg:@min-[24rem]:block lg:@min-[36rem]:col-start-2">
                  {category}
                </span>
                <span
                  className={cn(
                    "col-span-2 col-start-2 row-start-2 min-w-0 self-start text-sm lg:@min-[24rem]:col-span-1 lg:@min-[24rem]:col-start-2 lg:@min-[24rem]:row-span-2 lg:@min-[24rem]:row-start-1 lg:@min-[24rem]:self-center lg:@min-[36rem]:col-start-3",
                    TONES[next.tone],
                  )}
                >
                  {next.tone === "late" ? (
                    <Clock aria-hidden className="mr-1.5 inline size-4 align-[-3px]" />
                  ) : null}
                  <span className="lg:@min-[24rem]:hidden">
                    {category && next.tone !== "late" ? `${category} · ` : ""}
                    {next.phone}
                  </span>
                  <span className="hidden lg:@min-[24rem]:inline">{next.text}</span>
                </span>
                <span
                  className={cn(
                    AMOUNT,
                    "text-muted-foreground col-start-4 row-span-2 row-start-1 hidden justify-self-end lg:@min-[36rem]:block",
                  )}
                >
                  <span className="sr-only">concordato </span>
                  {figures.agreed > 0 ? formatEuroNb(figures.agreed) : "—"}
                </span>
                <span
                  className={cn(
                    AMOUNT,
                    "col-start-3 row-start-1 self-baseline justify-self-end font-semibold lg:@min-[24rem]:row-span-2 lg:@min-[24rem]:row-start-1 lg:@min-[24rem]:self-center lg:@min-[36rem]:col-start-5",
                    figures.settled && "text-success",
                  )}
                >
                  {figures.settled ? (
                    "Saldato"
                  ) : (
                    <>
                      <span className="sr-only">da pagare </span>
                      {figures.agreed > 0 ? formatEuroNb(figures.left) : "—"}
                    </>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export const orphanButtonId = (itemId: string) => `orphan-${itemId}`;
export const ORPHANS_HEADING = "orphans-heading";

/** "Voci senza fornitore": in Soldi, but nobody to pay them to. */
export function OrphanItems({
  items,
  categories,
  onAssign,
}: {
  items: readonly ItemView[];
  categories: BudgetSnapshot["categories"];
  /** Absent: read only. */
  onAssign?: ((itemId: string) => void) | undefined;
}) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={ORPHANS_HEADING} className={cn(CARD_BOX, "overflow-hidden")}>
      <div className="px-4 pt-4 pb-2 lg:px-5">
        <h2 id={ORPHANS_HEADING} tabIndex={-1} className={CARD_TITLE}>
          Voci senza fornitore
        </h2>
        <p className="text-muted-foreground text-sm">Sono in Soldi ma non sappiamo da chi.</p>
      </div>
      <ul>
        {items.map((item) => (
          <li
            key={item.id}
            className="border-border grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t px-4 py-3 lg:grid-cols-[minmax(0,1fr)_auto_auto] lg:px-5"
          >
            <span className="min-w-0">
              <span className="block font-semibold [overflow-wrap:anywhere]">
                {item.description}
              </span>
              <span className="text-muted-foreground block text-sm">
                {categories.find((c) => c.id === item.categoryId)?.name} ·{" "}
                {STATUS_LABELS[item.status].toLowerCase()}
              </span>
            </span>
            <span className={cn(AMOUNT, "justify-self-end font-semibold")}>
              {formatEuroNb(itemAmount(item))}
            </span>
            {onAssign ? (
              <Button
                type="button"
                variant="outline"
                id={orphanButtonId(item.id)}
                className="col-span-2 lg:col-span-1 lg:w-44"
                aria-label={`Dai un fornitore a ${item.description}`}
                onClick={() => onAssign(item.id)}
              >
                Dai un fornitore
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
