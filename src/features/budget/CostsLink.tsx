import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { plural } from "@/components/format";
import type { CostsSummary } from "@/features/other-costs/types";
import { formatEuroBig } from "@/lib/money";

/**
 * The "Costi stimati" row under the Budget header (design §1): one link, outside the total's
 * branch. Without a figure it says "Da inserire"; on a failed read it has no figure at all (the
 * Budget stays open); on the old schema (`off`) it is not there.
 */
export function CostsLink({ summary }: { summary: CostsSummary }) {
  if (summary.status === "off") return null;
  const ready = summary.status === "ready" ? summary : null;
  const figure = ready
    ? ready.totalCents === null
      ? "Da inserire"
      : formatEuroBig(BigInt(ready.totalCents))
    : null;
  const stale =
    ready && ready.staleCount > 0
      ? plural(ready.staleCount, "stima cambiata", "stime cambiate")
      : null;
  const hasTotal = ready !== null && ready.totalCents !== null;
  const name = ["Costi stimati", hasTotal ? `totale ${figure}` : figure, stale]
    .filter((part) => part !== null)
    .join(", ");
  return (
    <Link
      href="/budget/costi"
      aria-label={name}
      data-testid="costs-link"
      className="border-border bg-card focus-visible:ring-ring hover:border-primary flex min-h-11 items-center justify-between gap-3 rounded-lg border p-4 focus-visible:ring-2 focus-visible:outline-none"
    >
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold">Costi stimati</span>
        <span className="text-muted-foreground text-sm">Fotografo, musica, fiori e il resto</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className="flex flex-col items-end tabular-nums">
          {figure === null ? null : <span className="font-semibold">{figure}</span>}
          {stale ? <span className="text-sm">{stale}</span> : null}
        </span>
        <ChevronRight aria-hidden className="text-muted-foreground size-5" />
      </span>
    </Link>
  );
}
