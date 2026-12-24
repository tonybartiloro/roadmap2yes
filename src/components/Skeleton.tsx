import { cn } from "@/lib/utils";

/** Loading block with the final shape (give it the size). Still with reduced motion. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      data-slot="skeleton"
      className={cn("bg-muted rounded-md motion-safe:animate-pulse", className)}
    />
  );
}
