"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, History, Pencil, Wallet } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { StackedBar, type BarSegment } from "@/components/StackedBar";
import { Button } from "@/components/ui/button";
import type { BudgetTotals, MoneyEstimate, MoneyOutlook } from "@/domain/budget";
import { formatEuroNb } from "@/lib/money";
import { cn } from "@/lib/utils";
import { AMOUNT, CARD_BOX, Figures, euroList } from "./parts";

/** Why there is no "Vi restano" yet, and the one thing to do about it (the words of the Home). */
const MISSING = {
  none: { text: "Ancora nessun costo stimato.", action: "Stima i costi", href: "/budget/costi" },
  partial: {
    text: "Stima parziale: manca ancora qualche dato.",
    action: "Completa la stima",
    href: "/budget/costi",
  },
  no_location: {
    text: "Stima senza la location: manca la voce più grossa.",
    action: "Scegli la location",
    href: "/scelte/location",
  },
} as const;

const LINK =
  "text-primary focus-visible:ring-ring inline-flex min-h-11 items-center self-start rounded-md font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none";

/** The bar segments carry the tone of the meaning; "to pay" is the paid colour, lighter. */
const DOTS = ["bg-success", "bg-success/50", "bg-gold", "bg-muted"] as const;

/**
 * The total: what is left (or how much over), the bar with its written legend, the five amounts of
 * Soldi and what is not assigned yet. On a phone the five amounts open on demand.
 */
export function TotalCard({
  outlook,
  totals,
  estimate,
  costsReadable,
  canWrite,
  onEdit,
  onHistory,
}: {
  outlook: MoneyOutlook;
  totals: BudgetTotals;
  estimate: MoneyEstimate;
  /** Without the costs there is no sentence about the estimate: it would not be true. */
  costsReadable: boolean;
  canWrite: boolean;
  onEdit: () => void;
  onHistory: () => void;
}) {
  const [allOpen, setAllOpen] = useState(false);
  const { budget, spent, over, free, paid, toPay, estimated, committedWins } = outlook;

  if (budget === null) {
    return (
      <EmptyState
        className="justify-center"
        icon={<Wallet className="size-8" />}
        title="Budget da definire"
        description="Parti da una cifra indicativa: potrai cambiarla."
        action={
          canWrite ? (
            <Button type="button" onClick={onEdit} data-testid="total-set">
              Imposta il budget
            </Button>
          ) : null
        }
      />
    );
  }

  const money = euroList([budget, spent ?? 0, paid, toPay, estimated, free, over]);
  const known = over > 0 || spent !== null;
  const label = over > 0 ? "Oltre il budget" : spent !== null ? "Vi restano" : "Budget";
  const headline = over > 0 ? over : spent !== null ? free : budget;
  const missing = estimate.state === "ready" || !costsReadable ? null : MISSING[estimate.state];
  const total = <span data-testid="budget-total">{money(budget)}</span>;

  const legend = [
    { name: "Pagato", value: paid },
    { name: "Concordato da pagare", value: toPay },
    spent === null
      ? { name: "Non ancora concordato", value: free }
      : { name: "Stimato", value: estimated },
    ...(spent === null ? [] : [{ name: "Libero", value: free }]),
  ];
  const tones = ["yes", "primary", "wait"] as const;
  const segments: BarSegment[] = legend.slice(0, spent === null ? 2 : 3).map((row, i) => ({
    value: row.value,
    tone: tones[i]!,
    label: row.name,
  }));
  const dots = spent === null ? [DOTS[0], DOTS[1], DOTS[3]] : DOTS;

  const list = euroList([
    totals.assigned,
    totals.planned,
    totals.agreed,
    totals.paid,
    totals.remaining,
  ]);
  const unassigned = totals.unassigned ?? 0;

  return (
    <section
      aria-labelledby="total-heading"
      className={cn(
        CARD_BOX,
        "@container flex flex-col p-5 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:content-between lg:items-start lg:gap-x-3",
      )}
    >
      <div className="min-w-0 lg:col-span-2 lg:col-start-1 lg:row-start-1 lg:@min-[520px]:col-span-1">
        <h2 id="total-heading" className="text-muted-foreground font-sans text-sm font-semibold">
          {label}
        </h2>
        {known ? (
          <p
            className={cn(
              "font-heading text-[3.5rem] leading-[3.5rem] [overflow-wrap:anywhere]",
              over > 0 && "text-destructive",
            )}
            data-testid="money-headline"
          >
            {money(headline)}
          </p>
        ) : (
          <p className="font-heading text-[3.5rem] leading-[3.5rem] [overflow-wrap:anywhere]">
            {total}
          </p>
        )}
        {known ? (
          <p className="text-muted-foreground">
            di {total}
            {spent !== null ? (
              <>
                {" · "}spesa stimata <span className={AMOUNT}>{money(spent)}</span>
              </>
            ) : null}
          </p>
        ) : null}
        {committedWins && estimate.state === "ready" ? (
          <p className="mt-1 text-sm text-pretty">
            {paid + toPay > totals.agreed ? "Tra pagato e da pagare sono" : "Avete concordato"}{" "}
            {money(paid + toPay)}, più dei Costi stimati ({money(estimate.cents)}): contiamo la
            cifra più alta.
          </p>
        ) : null}
        {missing ? (
          <p className="text-muted-foreground mt-1 flex flex-col">
            {missing.text}
            <Link href={missing.href} className={LINK}>
              {missing.action}
            </Link>
          </p>
        ) : null}
      </div>

      <StackedBar
        className="[&_[data-segment=primary]]:bg-success/50 mt-4 lg:col-span-2 lg:row-start-2"
        segments={segments}
        total={budget}
        legend={
          <ul className="flex flex-col gap-0.5 text-sm md:flex-row md:flex-wrap md:gap-x-4">
            {legend.map((row, i) => (
              <li key={row.name} className="flex items-center gap-1.5">
                <span aria-hidden className={cn("size-[9px] shrink-0 rounded-full", dots[i])} />
                <span className="min-w-0">{row.name}</span>
                <span className={cn(AMOUNT, "ml-auto md:ml-0")}>{money(row.value)}</span>
              </li>
            ))}
          </ul>
        }
      />

      <div className="border-border mt-4 flex items-baseline justify-between gap-3 border-t pt-3 lg:order-1 lg:col-span-2 lg:row-start-5 lg:text-sm lg:@min-[520px]:row-start-4">
        <span className="text-muted-foreground">
          Non assegnato<span className="hidden lg:inline"> a nessuna categoria</span>
        </span>
        <span className={cn(AMOUNT, "font-semibold")} data-testid="budget-unassigned">
          {formatEuroNb(unassigned)}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-1 gap-y-2 lg:col-span-2 lg:row-start-4 lg:gap-x-2 lg:@min-[520px]:col-span-1 lg:@min-[520px]:col-start-2 lg:@min-[520px]:row-start-1 lg:@min-[520px]:mt-0 lg:@min-[520px]:flex-nowrap">
        {canWrite ? (
          <Button type="button" variant="outline" className="px-4 sm:px-5" onClick={onEdit}>
            <Pencil aria-hidden className="size-4" />
            Modifica
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          className="px-4 sm:px-5 lg:@min-[520px]:-mr-5"
          onClick={onHistory}
        >
          <History aria-hidden className="size-4" />
          Storico
        </Button>
      </div>

      <div
        className={cn(
          "border-border mt-3 border-t pt-1 md:border-t-0 md:pt-0 lg:col-span-2 lg:row-start-3 lg:mt-3",
          !allOpen && "max-md:-mb-2.5",
        )}
      >
        <button
          type="button"
          aria-expanded={allOpen}
          onClick={() => setAllOpen((v) => !v)}
          className="text-primary focus-visible:ring-ring flex min-h-11 w-full items-center justify-between gap-2 rounded-md font-semibold focus-visible:ring-2 focus-visible:outline-none md:hidden"
        >
          Tutti gli importi
          <ChevronDown aria-hidden className={cn("size-5", allOpen && "rotate-180")} />
        </button>
        <Figures
          className={cn(
            "grid-cols-2 gap-x-1 pt-2 md:grid md:grid-cols-3 md:pt-0 @min-[640px]:grid-cols-5 lg:[&>div]:pl-2",
            !allOpen && "hidden",
          )}
          rows={[
            { label: "Assegnato", value: list(totals.assigned), testId: "sum-assigned" },
            { label: "Previsto", value: list(totals.planned), testId: "sum-planned" },
            { label: "Concordato", value: list(totals.agreed), testId: "sum-agreed" },
            { label: "Pagato", value: list(totals.paid), testId: "sum-paid" },
            { label: "Ancora da pagare", value: list(totals.remaining), testId: "sum-remaining" },
          ]}
        />
      </div>
    </section>
  );
}
