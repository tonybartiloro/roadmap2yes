import {
  NO_LOCATION_TEXT,
  NUMBER_UNAVAILABLE_TEXT,
  type CandidateTotal,
} from "@/domain/other-costs";
import { formatEuroBig } from "@/lib/money";

/** The figure side of one row, in text (never colour alone). */
function figure(c: CandidateTotal): string {
  if (c.group === "complete") return formatEuroBig(c.total ?? 0n);
  if (c.group === "incomplete") return "Incompleta";
  if (c.group === "no_number") return NUMBER_UNAVAILABLE_TEXT;
  return "Costi da inserire";
}

/** The second line: where the figure comes from; only when both parts are known. */
function detail(c: CandidateTotal): string | null {
  if (c.group === "complete" && c.locationCents !== null && c.othersCents !== null) {
    return `location ${formatEuroBig(c.locationCents)} + altri costi ${formatEuroBig(c.othersCents)}`;
  }
  if (c.group === "costs_only" && c.othersCents !== null) {
    return `altri costi ${formatEuroBig(c.othersCents)}`;
  }
  return null;
}

/**
 * "Totale con ciascuna location" (AC8), for when none is chosen: complete ones cheapest first, then
 * "Incompleta", then "Costi da inserire" (the order comes from `perCandidate`). Two lines per row so
 * nothing is cut at 320 px. No candidate: the costs alone count.
 */
export function CandidateTotals({ candidates }: { candidates: readonly CandidateTotal[] }) {
  if (candidates.length === 0) {
    return <p className="text-muted-foreground">{NO_LOCATION_TEXT}</p>;
  }
  return (
    <section
      aria-labelledby="candidates-heading"
      className="bg-card shadow-card flex flex-col gap-1 rounded-lg p-5 lg:rounded-xl"
    >
      <h2 id="candidates-heading" className="font-sans text-base leading-6 font-semibold">
        Totale con ciascuna location
      </h2>
      <ul className="flex flex-col" data-testid="candidate-totals">
        {candidates.map((c) => {
          const line = detail(c);
          const extras =
            c.withExtras !== null ? `con gli extra ${formatEuroBig(c.withExtras)}` : null;
          return (
            <li
              key={c.id}
              className="border-border flex min-w-0 flex-col gap-0.5 border-t py-2 break-words first:border-t-0"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="min-w-0 font-semibold">{c.name}</span>
                <span className="ml-auto font-semibold whitespace-nowrap lining-nums tabular-nums">
                  {figure(c)}
                </span>
              </div>
              {line || extras ? (
                <span className="text-muted-foreground text-sm tabular-nums">
                  {[line, extras].filter(Boolean).join(" · ")}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
