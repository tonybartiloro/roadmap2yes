import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { plural } from "@/components/format";
import type { GrandState } from "@/domain/other-costs";
import { LOCATION_UNAVAILABLE_TEXT, NUMBER_UNAVAILABLE_TEXT } from "@/domain/other-costs/text";
import type { CostsSummary } from "@/features/other-costs/types";
import { formatEuroBig } from "@/lib/money";

/** Short card text when the total is withheld (D8); "Da inserire" only when nothing is entered. */
const SHORT_REASON: Partial<Record<GrandState, string>> = {
  to_enter: "Da inserire",
  incomplete: "Incompleta",
  no_number: NUMBER_UNAVAILABLE_TEXT,
  no_people: "Persone da indicare",
  no_location_access: LOCATION_UNAVAILABLE_TEXT,
};

/**
 * The "Costi stimati" row under the Budget header (design §1): one link, outside the total's
 * branch. It shows the figure when there is one, else the short reason (never a false "Da
 * inserire"); on a failed read it has no figure at all (the Budget stays open); on the old schema
 * (`off`) it is not there.
 */
export function CostsLink({ summary }: { summary: CostsSummary }) {
  if (summary.status === "off") return null;
  const ready = summary.status === "ready" ? summary : null;
  const total = ready?.totalCents == null ? null : formatEuroBig(BigInt(ready.totalCents));
  const figure = total ?? (ready ? (SHORT_REASON[ready.state] ?? null) : null);
  const stale =
    ready && ready.staleCount > 0
      ? plural(ready.staleCount, "stima cambiata", "stime cambiate")
      : null;
  // Costs only: the figure says it leaves the location out (same words as the page).
  const noLocation = total !== null && ready?.state === "no_location" ? "senza la location" : null;
  // No aria-label: the visible text forms the accessible name, in order (WCAG 2.5.3).
  return (
    <Link
      href="/budget/costi"
      data-testid="costs-link"
      className="border-border bg-card focus-visible:ring-ring hover:border-primary flex min-h-11 flex-col gap-1 rounded-lg border p-4 focus-visible:ring-2 focus-visible:outline-none"
    >
      <span className="flex items-center justify-between gap-2">
        <span className="font-semibold">Costi stimati</span>
        <ChevronRight aria-hidden className="text-muted-foreground size-5 shrink-0" />
      </span>
      <span className="text-muted-foreground text-sm">Fotografo, musica, fiori e il resto</span>
      {figure === null && !stale ? null : (
        <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 tabular-nums">
          {figure === null ? null : (
            <span className="font-semibold">
              {total === null ? null : <span className="sr-only">Totale </span>}
              {figure}
            </span>
          )}
          {noLocation ? <span className="text-sm">{noLocation}</span> : null}
          {stale ? <span className="text-sm">{stale}</span> : null}
        </span>
      )}
    </Link>
  );
}
