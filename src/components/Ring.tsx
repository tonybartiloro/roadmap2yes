import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { TONE_STROKE, type Tone } from "./tone";

export interface RingSegment {
  value: number;
  tone: Tone;
}

/** Arcs in hundredths of the circle: `[start, length]`, with a small gap between segments. */
export function ringArcs(segments: readonly RingSegment[], total: number) {
  const shown = segments.filter((s) => s.value > 0);
  const whole = Math.max(
    total,
    shown.reduce((sum, s) => sum + s.value, 0),
  );
  if (whole <= 0) return [];
  const gap = shown.length > 1 ? 1.4 : 0;
  let start = 0;
  return shown.map(({ value, tone }) => {
    const share = (value / whole) * 100;
    const arc = { tone, start, length: Math.max(share - gap, 0.5) };
    start += share;
    return arc;
  });
}

/**
 * A card that is one link: a 68 px ring, its centre, a name and a unit (design §3).
 * Without `value` the centre shows `icon` (nothing yet: an invitation, never "0").
 * Read as `label` only, e.g. "Risposte: 23 sì, 5 no, 53 in attesa, su 81".
 */
export function Ring({
  href,
  name,
  unit,
  value,
  icon,
  segments = [],
  total = 0,
  label,
  className,
}: {
  href: string;
  name: string;
  unit?: ReactNode;
  value?: ReactNode;
  icon?: ReactNode;
  segments?: readonly RingSegment[];
  total?: number;
  label: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      data-slot="ring"
      className={cn(
        "bg-card shadow-card block min-w-0 rounded-lg px-1.5 pt-3.5 pb-3 text-center transition-shadow hover:shadow-[0_2px_4px_rgb(0_0_0/0.06),0_12px_30px_rgb(0_0_0/0.1)] motion-reduce:transition-none lg:rounded-xl",
        className,
      )}
    >
      <span className="sr-only">{label}</span>
      <span aria-hidden className="block">
        <span className="relative mx-auto mb-2 block size-[68px]">
          <svg width="68" height="68" viewBox="0 0 68 68" fill="none" className="-rotate-90">
            <circle cx="34" cy="34" r="28" strokeWidth="7" className="stroke-muted" />
            {ringArcs(segments, total).map((arc, i) => (
              <circle
                key={i}
                cx="34"
                cy="34"
                r="28"
                pathLength={100}
                strokeWidth="7"
                strokeDashoffset={-arc.start}
                style={{ "--arc": `${arc.length} 100` } as CSSProperties}
                className={cn(
                  TONE_STROKE[arc.tone],
                  "transition-[stroke-dasharray] duration-[600ms] ease-out [stroke-dasharray:var(--arc)] motion-reduce:transition-none starting:[stroke-dasharray:0_100]",
                )}
              />
            ))}
          </svg>
          <span className="absolute inset-0 grid place-items-center text-[17px] font-semibold">
            {value ?? icon}
          </span>
        </span>
        <span className="block font-semibold [overflow-wrap:anywhere]">{name}</span>
        {unit ? <span className="text-muted-foreground block text-sm">{unit}</span> : null}
      </span>
    </Link>
  );
}
