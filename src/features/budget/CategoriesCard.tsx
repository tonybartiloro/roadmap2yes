"use client";

import { useState, type Ref } from "react";
import Link, { useLinkStatus } from "next/link";
import { ChevronDown, Plus, TriangleAlert } from "lucide-react";
import { categoryIcon } from "@/components/category-icon";
import { useWide } from "@/components/SideColumn";
import { Button } from "@/components/ui/button";
import { categoryAmount, type BudgetTotals, type CategoryTotals } from "@/domain/budget";
import type { Cents } from "@/lib/money";
import { cn } from "@/lib/utils";
import { AMOUNT, CARD_BOX, CARD_TITLE, ThinBar, euroList, shareOf } from "./parts";
import type { BudgetSnapshot } from "./types";

export interface CategoryLine extends CategoryTotals {
  /** What it weighs: agreed where agreed, planned elsewhere. */
  readonly amount: Cents;
}

/** Biggest first; equal amounts keep today's order. */
export function categoryLines(snapshot: BudgetSnapshot, totals: BudgetTotals): CategoryLine[] {
  return totals.categories
    .map((c) => ({ ...c, amount: categoryAmount(snapshot.items, c.categoryId) }))
    .toSorted((a, b) => b.amount - a.amount);
}

/** A phone waits for the category page: the tapped row says so (the column needs no sign). */
function RowPending() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span
      role="status"
      className="bg-primary/10 pointer-events-none absolute inset-0 animate-pulse motion-reduce:animate-none lg:hidden"
    >
      <span className="sr-only">Apro la categoria…</span>
    </span>
  );
}

export function CategoriesCard({
  snapshot,
  lines,
  selectedId,
  canWrite,
  onAdd,
  headingRef,
  foldOpen = false,
}: {
  snapshot: BudgetSnapshot;
  lines: readonly CategoryLine[];
  /** The category shown on the right (computer only). */
  selectedId: string | null;
  canWrite: boolean;
  onAdd: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
  foldOpen?: boolean;
}) {
  // Below 1024 px a row opens a page, which starts at its top.
  const wide = useWide();
  // All still at zero: nothing to fold away.
  const someWeigh = lines.some((c) => c.amount > 0);
  const shown = someWeigh ? lines.filter((c) => c.amount > 0) : lines;
  const zero = someWeigh ? lines.filter((c) => c.amount === 0) : [];

  // Open by itself when it holds the chosen one or one just added.
  const [initial] = useState(() => new Set(lines.map((c) => c.categoryId)));
  const [picked, setPicked] = useState<boolean | null>(foldOpen ? true : null);
  const open =
    picked ?? zero.some((c) => c.categoryId === selectedId || !initial.has(c.categoryId));

  const money = euroList(lines.flatMap((c) => [c.amount, c.assigned ?? 0, c.paid]));

  const row = (line: CategoryLine) => {
    const view = snapshot.categories.find((c) => c.id === line.categoryId);
    const items = snapshot.items.filter(
      (i) => i.categoryId === line.categoryId && i.status !== "cancelled",
    );
    const agreed = items.filter((i) => i.status === "agreed").length;
    const kind =
      items.length === 0
        ? null
        : agreed === items.length
          ? "concordato"
          : agreed === 0
            ? "stimato"
            : "in parte concordato";
    const rest = line.paid > 0 ? `${money(line.paid)} pagati` : kind;
    const share = line.assigned === null ? null : shareOf(line.amount, line.assigned);
    const over = line.assigned === null ? 0 : Math.max(0, line.amount - line.assigned);
    const first =
      line.assigned === null
        ? "senza importo assegnato"
        : share === null
          ? `di ${money(line.assigned)}`
          : `${share}% di ${money(line.assigned)}`;
    const Icon = categoryIcon(line.name);
    const current = selectedId === line.categoryId;
    return (
      <li key={line.categoryId}>
        <Link
          href={`/budget/${line.categoryId}`}
          scroll={!wide}
          aria-current={current ? "true" : undefined}
          data-testid={`category-${view?.defaultKey ?? line.categoryId}`}
          data-opens=""
          className={cn(
            "focus-visible:ring-ring hover:bg-muted/60 relative flex min-h-11 items-center gap-3 py-3 pr-5 pl-5 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset",
            // A mark of its own, short of the ends: the card's corner never bends it. A border, so
            // forced colors keep it.
            current &&
              "bg-muted before:border-primary before:absolute before:inset-y-2 before:left-0 before:rounded-full before:border-l-[3px] forced-colors:before:border-[Highlight]",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-full",
              current ? "bg-surface" : "bg-muted",
            )}
          >
            <Icon className="size-5" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex flex-wrap items-baseline justify-between gap-x-3 font-semibold">
              <span className="min-w-0 [overflow-wrap:anywhere]">{line.name}</span>
              <span className={cn(AMOUNT, "ml-auto")} data-testid="category-key-number">
                {money(line.amount)}
              </span>
            </span>
            {line.assigned === null ? null : (
              <ThinBar className="my-1" percent={over > 0 ? 100 : (share ?? 0)} />
            )}
            <span
              className="text-muted-foreground text-sm lining-nums tabular-nums"
              data-testid="bar-text"
            >
              {first}
              {over > 0 ? (
                <span className="text-destructive font-semibold">
                  {" · "}
                  <TriangleAlert aria-hidden className="mr-1 inline size-4 align-[-3px]" />
                  oltre di {money(over)}
                </span>
              ) : null}
              {rest ? ` · ${rest}` : ""}
            </span>
          </span>
          <RowPending />
        </Link>
      </li>
    );
  };

  return (
    <section aria-labelledby="categories-heading" className={cn(CARD_BOX, "overflow-hidden py-4")}>
      <div className="flex min-h-11 items-center justify-between gap-3 px-5">
        <h2
          id="categories-heading"
          ref={headingRef}
          tabIndex={-1}
          className={cn(CARD_TITLE, "scroll-mt-4 rounded-sm")}
        >
          Categorie
        </h2>
        {canWrite ? (
          <Button
            type="button"
            variant="ghost"
            aria-label="Aggiungi categoria"
            onClick={onAdd}
            className="-mr-5 hidden lg:inline-flex"
          >
            <Plus aria-hidden className="size-4" />
            Aggiungi
          </Button>
        ) : null}
      </div>
      {lines.length === 0 ? (
        <p className="text-muted-foreground px-5 py-2">Nessuna categoria: aggiungi la prima.</p>
      ) : (
        <ul>{shown.map(row)}</ul>
      )}
      {zero.length > 0 ? (
        <div className="border-border border-t">
          <button
            type="button"
            data-fold
            aria-expanded={open}
            onClick={() => setPicked(!open)}
            className="focus-visible:ring-ring flex min-h-11 w-full flex-col px-5 py-2 text-left focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
          >
            <span className="text-primary flex w-full items-center justify-between gap-2 font-semibold">
              {zero.length} ancora da stimare
              <ChevronDown aria-hidden className={cn("size-5 shrink-0", open && "rotate-180")} />
            </span>
            {open ? null : (
              <span className="text-muted-foreground text-sm [overflow-wrap:anywhere]">
                {zero.map((c) => c.name).join(", ")}
              </span>
            )}
          </button>
          {open ? <ul>{zero.map(row)}</ul> : null}
        </div>
      ) : null}
    </section>
  );
}
