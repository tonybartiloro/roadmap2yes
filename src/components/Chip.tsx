import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** A filter as a pill: 44 px high; chosen it is filled and ticked. */
export function Chip({
  pressed,
  onPressedChange,
  children,
}: {
  pressed: boolean;
  onPressedChange: (next: boolean) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => onPressedChange(!pressed)}
      className={cn(
        "focus-visible:ring-ring inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-base whitespace-nowrap focus-visible:ring-2 focus-visible:outline-none",
        pressed
          ? "gel bg-primary text-primary-foreground border-primary [--gel-glow:transparent]"
          : "border-input bg-card text-foreground",
      )}
    >
      {pressed ? <Check aria-hidden className="size-4 shrink-0" /> : null}
      {children}
    </button>
  );
}
