import type { FundProgress as Progress } from "@/domain/gifts";

/**
 * Bar of a Quota with a goal (AC5). Never color alone: "40%" sits next to it. The domain percent
 * is not capped (340 for 3.400 of 1.000): the bar is, the text keeps the real number. No animation.
 */
export function FundProgress({ progress }: { progress: Progress }) {
  if (progress.goalCents === null || progress.percent === null) return null;
  const width = Math.min(100, Math.max(0, progress.percent));
  return (
    <div className="flex items-center gap-2">
      <div
        role="progressbar"
        aria-label="Raccolto rispetto all'obiettivo"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={width}
        aria-valuetext={`${progress.percent} per cento`}
        className="bg-muted h-2 flex-1 overflow-hidden rounded-full"
      >
        <div className="bg-primary h-full rounded-full" style={{ width: `${width}%` }} />
      </div>
      <span className="text-sm tabular-nums">{progress.percent}%</span>
    </div>
  );
}
