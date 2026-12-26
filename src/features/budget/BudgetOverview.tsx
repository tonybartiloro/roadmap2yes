"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { AddButton } from "@/components/AddButton";
import { PageHeader } from "@/components/PageHeader";
import {
  budgetTotals,
  budgetWarnings,
  moneyEstimate,
  moneyLedger,
  moneyOutlook,
  upcomingPayments,
  type MoneyOutlook,
} from "@/domain/budget";
import type { CostsSummary } from "@/features/other-costs/types";
import type { SupplierNames, SupplierRead } from "@/features/suppliers/types";
import type { PlainDate } from "@/lib/dates/plain-date";
import { formatEuroNb } from "@/lib/money";
import { cn } from "@/lib/utils";
import { itemAgreedChange } from "./agreed-changes";
import { CategoriesCard, categoryLines } from "./CategoriesCard";
import { CategorySheet } from "./CategorySheet";
import { CostsLink } from "./CostsLink";
import { HistorySheet } from "./HistorySheet";
import { budgetInput } from "./model";
import { WarningList } from "./parts";
import { SuppliersLink } from "./SuppliersLink";
import { TotalCard } from "./TotalCard";
import { TotalSheet } from "./TotalSheet";
import type { BudgetSnapshot } from "./types";
import { UpcomingCard } from "./UpcomingCard";
import { usePaymentActions } from "./use-payment-actions";

type Sheet = "total" | "history" | "category" | null;

const ALERT_ACTION =
  "focus-visible:ring-ring inline-flex min-h-11 items-center rounded-md font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none";

/**
 * Soldi without the chosen category (FEAT-2026-031): header, the over or near notice, the total,
 * the payments and the categories. The wrapper is `contents`: the parts are cells of the page grid
 * (`MoneyShell`), and in a plain column they simply stack.
 */
export function BudgetOverview({
  snapshot,
  today,
  costs,
  suppliers,
  canWrite,
  selectedId = null,
  foldOpen = false,
}: {
  snapshot: BudgetSnapshot;
  today: PlainDate;
  /** The "Costi stimati" card (FEAT-2026-013); absent = no card. */
  costs?: CostsSummary;
  /** The "Fornitori" row; absent = no row. */
  suppliers?: SupplierRead<SupplierNames>;
  canWrite: boolean;
  /** The category shown on the right (computer only). */
  selectedId?: string | null;
  /** "Ancora da stimare" starts open: a phone coming back to where it was. */
  foldOpen?: boolean;
}) {
  const router = useRouter();
  const categoriesRef = useRef<HTMLHeadingElement>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  // The sheets have no trigger of their own: the focus goes back to what opened them.
  const opener = useRef<HTMLElement | null>(null);
  const openSheet = (next: Sheet) => {
    opener.current = document.activeElement as HTMLElement | null;
    setSheet(next);
  };
  const close = (next: boolean) => {
    if (next) return;
    setSheet(null);
    setTimeout(() => opener.current?.focus(), 0);
  };
  const payments = usePaymentActions({ partnerName: snapshot.partnerName, today });

  const input = budgetInput(snapshot);
  const totals = budgetTotals(input);
  const estimate =
    costs?.status === "ready"
      ? moneyEstimate({
          state: costs.state,
          totalCents: costs.totalCents === null ? null : Number(costs.totalCents),
          sources: costs.sources,
        })
      : ({ state: "none" } as const);
  const outlook = moneyOutlook(totals.total, moneyLedger(input), estimate);
  // The notice above the total already says it.
  const warnings = budgetWarnings(input, totals).filter(
    (w) => !(outlook.state === "over" && w.kind === "total-over"),
  );
  const lines = categoryLines(snapshot, totals);
  const agreedChanged = snapshot.items.filter((i) => itemAgreedChange(snapshot, i) !== null);

  return (
    <div className="contents" data-testid="budget-overview">
      <PageHeader
        title="Soldi"
        help="/budget"
        className="col-span-full mb-0 md:mb-0"
        {...(canWrite
          ? {
              action: (
                <AddButton
                  label="Aggiungi una categoria"
                  testId="category-add"
                  onClick={() => openSheet("category")}
                />
              ),
            }
          : {})}
      />

      <MoneyNotice
        outlook={outlook}
        agreedCents={totals.agreed}
        canWrite={canWrite}
        onBudget={() => openSheet("total")}
        onCategories={() => categoriesRef.current?.focus()}
      />

      <div className="col-span-full flex min-w-0 flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_284px] xl:grid-cols-[minmax(0,1fr)_340px] min-[105rem]:col-span-1 min-[105rem]:flex">
        <TotalCard
          outlook={outlook}
          totals={totals}
          estimate={estimate}
          costsReadable={costs?.status === "ready"}
          canWrite={canWrite}
          onEdit={() => openSheet("total")}
          onHistory={() => openSheet("history")}
        />
        {/* Under the total on a phone; on a computer it heads the left column, below. */}
        {suppliers ? (
          <SuppliersLink suppliers={suppliers} remaining={totals.remaining} className="lg:hidden" />
        ) : null}
        <WarningList
          warnings={warnings}
          agreedChanged={agreedChanged}
          className="lg:order-last lg:col-span-2 min-[105rem]:order-none"
        />
        <UpcomingCard
          upcoming={upcomingPayments(input, today)}
          payments={snapshot.payments}
          canWrite={canWrite}
          onPaid={(row) => void payments.markPaid(row)}
        />
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        {suppliers ? (
          <SuppliersLink
            suppliers={suppliers}
            remaining={totals.remaining}
            className="max-lg:hidden"
          />
        ) : null}
        <CategoriesCard
          snapshot={snapshot}
          lines={lines}
          selectedId={selectedId}
          canWrite={canWrite}
          onAdd={() => openSheet("category")}
          headingRef={categoriesRef}
          foldOpen={foldOpen}
        />
        {costs ? <CostsLink summary={costs} /> : null}
      </div>

      {sheet === "total" ? (
        <TotalSheet open onOpenChange={close} currentTotal={totals.total} agreed={totals.agreed} />
      ) : null}
      {sheet === "history" ? (
        <HistorySheet open onOpenChange={close} versions={snapshot.versions} />
      ) : null}
      {sheet === "category" ? (
        <CategorySheet
          open
          onOpenChange={close}
          category={null}
          partnerName={snapshot.partnerName}
          onStale={() => router.refresh()}
        />
      ) : null}
      {payments.dialog}
    </div>
  );
}

/** Over the budget, or close to it: the first thing of the page. */
function MoneyNotice({
  outlook,
  agreedCents,
  canWrite,
  onBudget,
  onCategories,
}: {
  outlook: MoneyOutlook;
  agreedCents: number;
  canWrite: boolean;
  onBudget: () => void;
  onCategories: () => void;
}) {
  const { state, over, free, paid, toPay, estimated } = outlook;
  if (state !== "over" && state !== "near") return null;
  const isOver = state === "over";
  // Where the highest figures are: among the estimated costs, or already agreed in the categories.
  const mostlyEstimated = estimated > paid + toPay;
  const above = `il budget di ${formatEuroNb(over)}.`;
  // Who has paid beyond what was agreed is told of both, not of the agreed alone.
  const committed =
    paid + toPay > agreedCents
      ? `Tra pagato e da pagare superate ${above}`
      : `Il concordato supera ${above}`;
  return (
    <div
      data-testid="money-notice"
      className={cn(
        "col-span-full flex items-start gap-3 rounded-lg px-4 py-3 lg:items-center lg:rounded-xl lg:px-5",
        isOver ? "bg-wine-soft" : "bg-gold-soft",
      )}
    >
      <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 lg:mt-0" />
      <div className="min-w-0 lg:flex lg:flex-1 lg:items-center lg:justify-between lg:gap-4">
        <p className="font-semibold">
          {isOver
            ? estimated > 0
              ? `La spesa stimata supera ${above}`
              : committed
            : `Siete vicini al budget: restano ${formatEuroNb(free)}.`}
        </p>
        {isOver ? (
          <div className="-mb-2 flex flex-wrap gap-x-5 lg:-my-1 lg:shrink-0">
            {mostlyEstimated ? (
              <Link href="/budget/costi" className={ALERT_ACTION}>
                Vedi le voci più alte
              </Link>
            ) : (
              <button type="button" onClick={onCategories} className={ALERT_ACTION}>
                Vedi le voci più alte
              </button>
            )}
            {canWrite ? (
              <button type="button" onClick={onBudget} className={ALERT_ACTION}>
                Cambia il budget
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
