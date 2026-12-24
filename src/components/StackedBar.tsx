import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { TONE_FILL, type Tone } from "./tone";

export interface BarSegment {
  value: number;
  tone: Tone;
  /** Legend text, with the number: "23 sì". */
  label: string;
}

/**
 * 14 px bar in separate segments, the legend always written (design §3). The bar is decorative:
 * the legend says everything. A segment at 0 is in the legend but not drawn; `total` above the sum
 * leaves the rest empty.
 */
export function StackedBar({
  segments,
  total,
  className,
  legend,
}: {
  segments: readonly BarSegment[];
  total?: number;
  className?: string;
  /** Takes the place of the written legend (e.g. filter chips); it has to say all the numbers. */
  legend?: ReactNode;
}) {
  const sum = segments.reduce((acc, s) => acc + Math.max(s.value, 0), 0);
  const rest = Math.max((total ?? sum) - sum, 0);
  return (
    <div data-slot="stacked-bar" className={className}>
      <div aria-hidden className="flex h-3.5 gap-[3px]">
        {segments
          .filter((s) => s.value > 0)
          .map((s) => (
            <span
              key={s.label}
              data-segment={s.tone}
              className={cn("min-w-[7px] rounded-full", TONE_FILL[s.tone])}
              style={{ flex: `${s.value} 1 0%` }}
            />
          ))}
        {rest > 0 || sum === 0 ? (
          <span
            data-segment="rest"
            className="bg-muted rounded-full"
            style={{ flex: `${rest || 1} 1 0%` }}
          />
        ) : null}
      </div>
      {legend !== undefined ? (
        <div className="mt-3">{legend}</div>
      ) : (
        <ul className="mt-3 flex flex-wrap gap-x-3.5 gap-y-0.5 text-sm">
          {segments.map((s) => (
            <li key={s.label} className="inline-flex items-center gap-1.5">
              <span aria-hidden className={cn("size-[9px] rounded-full", TONE_FILL[s.tone])} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
