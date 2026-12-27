import type { CSSProperties, Ref } from "react";
import { cn } from "@/lib/utils";

/**
 * A few dots in the wedding colours that open from a point, once (CSS in globals.css). Decoration:
 * hidden from who listens, takes no tap, still with reduced motion and on paper.
 */
export function Burst({
  radius,
  arc = 360,
  className,
  ref,
}: {
  /** How far the dots go, in px. */
  radius: number;
  /** 360: all around; less: a fan upwards. */
  arc?: number;
  className?: string;
  ref?: Ref<HTMLSpanElement>;
}) {
  const dots = 8;
  const step = arc === 360 ? 360 / dots : arc / (dots - 1);
  const first = arc === 360 ? 0 : -arc / 2;
  return (
    <span ref={ref} aria-hidden className={cn("burst", className)}>
      {Array.from({ length: dots }, (_, i) => (
        <i
          key={i}
          style={{ "--a": `${first + i * step}deg`, "--r": `${radius}px` } as CSSProperties}
        />
      ))}
    </span>
  );
}
