import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import type { BudgetWarning } from "@/domain/budget";
import { formatCents, formatEuroNb, NBSP, type Cents } from "@/lib/money";
import { cn } from "@/lib/utils";

export const CARD_BOX = "bg-card shadow-card rounded-lg lg:rounded-xl";

/** Small card title: under 20 px the titles are in Figtree. */
export const CARD_TITLE = "font-sans text-base leading-6 font-semibold";

export const AMOUNT = "lining-nums tabular-nums whitespace-nowrap";

/** One format for a list of amounts (A5): no decimals, or two for all if any has cents. */
export function euroList(values: readonly Cents[]): (cents: Cents) => string {
  if (values.every((v) => v % 100 === 0)) return formatEuroNb;
  return (cents) => `€${NBSP}${formatCents(cents)}`;
}

/** A plain bar, decorative: the words next to it say everything. */
export function ThinBar({ percent, className }: { percent: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("bg-muted block h-[7px] overflow-hidden rounded-full", className)}
    >
      <span
        className="fill-in bg-primary block h-full rounded-full"
        style={{ width: `${Math.max(0, Math.min(100, percent))}%` }}
      />
    </span>
  );
}

/** Share of the assigned amount; never 100 or less when over, `null` without a whole to compare. */
export function shareOf(amount: Cents, assigned: Cents): number | null {
  if (assigned <= 0) return null;
  const rounded = Math.round((amount / assigned) * 100);
  return amount > assigned ? Math.max(101, rounded) : Math.min(100, rounded);
}

export interface Figure {
  readonly label: string;
  readonly value: string;
  readonly testId: string;
  /** Written under the value ("previsto € 500"). */
  readonly note?: { readonly text: string; readonly testId: string };
}

/**
 * Cells of amounts: one width, labels on one line and values on one line even when a label wraps
 * (A6, subgrid). The columns are the caller's.
 */
export function Figures({ rows, className }: { rows: readonly Figure[]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-4 gap-y-3", className)}>
      {rows.map((row) => (
        <div
          key={row.label}
          className="lg:border-border row-span-2 grid min-w-0 grid-rows-subgrid content-start gap-0 lg:border-l-2 lg:pl-3.5"
        >
          <dt className="text-muted-foreground text-sm">{row.label}</dt>
          <dd className="min-w-0">
            <span className="block font-semibold lining-nums tabular-nums" data-testid={row.testId}>
              {row.value}
            </span>
            {row.note ? (
              <span
                className="text-muted-foreground block text-sm lining-nums tabular-nums"
                data-testid={row.note.testId}
              >
                {row.note.text}
              </span>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Warm, non-blocking notices: icon + text, amber border, never a red fill (AC37, PO-7). */
export function WarningList({
  warnings,
  agreedChanged = [],
  className,
}: {
  warnings: readonly BudgetWarning[];
  /** Agreed prices left behind by their estimate: each one leads to its category. */
  agreedChanged?: readonly { id: string; categoryId: string; description: string }[];
  className?: string;
}) {
  if (warnings.length === 0 && agreedChanged.length === 0) return null;
  return (
    <ul
      aria-label="Avvisi sul budget"
      data-testid="budget-warnings"
      className={cn("flex flex-col gap-2", className)}
    >
      {warnings.map((warning) => (
        <li
          key={`${warning.kind}:${"categoryId" in warning ? warning.categoryId : "itemId" in warning ? warning.itemId : ""}`}
          className="border-border bg-card border-l-warning flex items-start gap-3 rounded-md border border-l-4 p-3"
        >
          <TriangleAlert aria-hidden className="text-warning mt-0.5 size-5 shrink-0" />
          <span className="tabular-nums">{warning.message}</span>
        </li>
      ))}
      {agreedChanged.map((item) => (
        <li
          key={`agreed:${item.id}`}
          className="border-border bg-card border-l-warning flex items-start gap-3 rounded-md border border-l-4 p-3"
        >
          <TriangleAlert aria-hidden className="text-warning mt-0.5 size-5 shrink-0" />
          <div className="min-w-0 lg:flex lg:flex-1 lg:items-center lg:justify-between lg:gap-4">
            <p className="[overflow-wrap:anywhere]">
              «{item.description}»: la stima è cambiata dopo l&apos;accordo. Controllate il prezzo
              concordato.
            </p>
            <Link
              href={`/budget/${item.categoryId}`}
              className="text-primary focus-visible:ring-ring -mb-2 inline-flex min-h-11 shrink-0 items-center rounded-md underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none lg:-my-2.5"
            >
              Vedi la voce
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}
