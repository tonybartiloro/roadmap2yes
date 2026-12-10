import Link from "next/link";
import {
  fixedPartText,
  grandBreakdownText,
  grandReasonText,
  grandTotalText,
  grandWithExtrasText,
  type GrandTotal as GrandTotalValue,
  type LocationInput,
} from "@/domain/other-costs";
import { formatEuroBig } from "@/lib/money";

/**
 * The total of the page (AC4, AC7, AC10), first in the fixed order. Only the figure and its state
 * are in the polite status; without a figure (incomplete, no number, no `decisions/read`) there is
 * never a big number and never "€ 0" (D8): the reason and the known parts, labelled.
 */
export function GrandTotal({
  gt,
  location,
  optionalOnly = null,
}: {
  gt: GrandTotalValue;
  location: LocationInput;
  /** Optional costs alone (nothing counted yet): the extras line shows even without a total. */
  optionalOnly?: bigint | null;
}) {
  const estimate = location.kind === "chosen" ? location.estimate : null;
  const total = grandTotalText(gt);
  // "No people" is said once, under the box with "Cambia" (the page's people line): not here too.
  const reason = gt.state === "no_people" ? null : grandReasonText(gt, estimate);
  const breakdown = location.kind === "chosen" ? grandBreakdownText(gt, location.name) : null;
  const extras =
    grandWithExtrasText(gt) ??
    (gt.state === "to_enter" && optionalOnly !== null && optionalOnly > 0n
      ? `Con gli extra a scelta: ${formatEuroBig(optionalOnly)}`
      : null);
  const empty = gt.state === "to_enter";
  const heading =
    gt.state === "no_location_access"
      ? "Totale senza la location"
      : empty
        ? "Totale stimato"
        : (total ?? "Totale stimato");
  const fixed = gt.knownParts.fixedCents > 0n ? fixedPartText(gt) : null;
  return (
    <section
      aria-label="Totale stimato"
      className="border-border bg-card flex min-w-0 flex-col gap-1 rounded-lg border p-4 break-words"
      data-testid="grand-total"
      data-state={gt.state}
    >
      <div role="status" aria-live="polite" className="flex flex-col gap-1">
        <p className="text-2xl font-semibold tabular-nums">{heading}</p>
        {empty ? <p className="font-semibold">Da inserire</p> : null}
        {reason ? <p className="font-semibold">{reason}</p> : null}
      </div>
      {breakdown ? <p className="tabular-nums">{breakdown}</p> : null}
      {total === null && fixed ? <p className="tabular-nums">{fixed}</p> : null}
      {extras ? <p className="tabular-nums">{extras}</p> : null}
      {location.kind === "chosen" ? (
        <Link
          href="/scelte/location"
          className="text-primary inline-flex min-h-11 items-center self-start underline underline-offset-4"
        >
          Vedi la location
        </Link>
      ) : null}
    </section>
  );
}
