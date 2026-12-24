import { cn } from "@/lib/utils";

/**
 * Initials in a circle, decoration only: written by CSS so they are not part of the text nor of the
 * name of the row they are in.
 */
export function Avatar({ text, className }: { text: string; className?: string }) {
  return (
    <span
      aria-hidden
      data-initials={text}
      className={cn(
        "bg-wine-soft text-foreground grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold before:content-[attr(data-initials)]",
        className,
      )}
    />
  );
}
