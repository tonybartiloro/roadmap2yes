import {
  compositionText,
  lineText,
  totalText,
  type Estimate,
  type EstimateSource,
  type Headcount,
  type People,
} from "@/domain/location-costs";

/**
 * "Mostra il calcolo" (AC5, AC6): who is counted and where from, one row per cost with its
 * arithmetic (the rows add up to the total), then the optional extras ("Solo se lo vuoi") that stay
 * outside it. Pure text: "A persona" and "una volta sola" are never only an icon or a colour.
 */
export function CostBreakdown({
  estimate,
  people,
  source,
}: {
  estimate: Estimate;
  /** `null` = old schema: the rows are shown without the composition. */
  people: Headcount | People | null;
  source: EstimateSource;
}) {
  if (estimate.lines.length === 0 && estimate.excluded.length === 0) return null;
  return (
    <details className="group" data-testid="cost-breakdown">
      <summary className="text-primary min-h-11 cursor-pointer py-2 underline underline-offset-4">
        Mostra il calcolo
      </summary>
      <div className="flex flex-col gap-2 pb-2">
        {people ? <p className="text-muted-foreground">{compositionText(people, source)}</p> : null}
        {estimate.lines.length > 0 ? (
          <ul className="flex flex-col gap-1 tabular-nums">
            {estimate.lines.map((line) => (
              <li key={line.id} className="break-words">
                {lineText(line)}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="font-semibold tabular-nums">{totalText(estimate)}</p>
        {estimate.excluded.length > 0 ? (
          <ul className="text-muted-foreground flex flex-col gap-1 tabular-nums">
            {estimate.excluded.map((line) => (
              <li key={line.id} className="break-words">
                {lineText(line)}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </details>
  );
}
