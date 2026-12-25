"use client";

import type { ReactNode } from "react";
import { useMediaQuery } from "@/features/timeline/use-media-query";
import { cn } from "@/lib/utils";
import { Skeleton } from "./Skeleton";

/** "Computer": from 1024 px a row shows its detail on the right, below it opens sheets and pages. */
export const WIDE = "(min-width: 1024px)";

/** For drawing: false on the server and during hydration. */
export function useWide(): boolean {
  return useMediaQuery(WIDE);
}

/** For click handlers: the window as it is now. */
export const isWideNow = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia(WIDE).matches;

/**
 * The right column: CSS reserves its place from 1024 px, the content is mounted only there, so a
 * phone never has it in the document and the page does not jump. `labelledBy` is the id of the
 * heading inside `children`; without it (content with its own name, as an index) it is no region.
 * Width and card look are the caller's (`className`).
 */
export function SideColumn({
  labelledBy,
  className,
  children,
}: {
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}) {
  const wide = useWide();
  return (
    <section
      data-slot="side-column"
      aria-labelledby={wide ? labelledBy : undefined}
      className={cn(
        "hidden min-w-0 lg:sticky lg:top-4 lg:block lg:max-h-[calc(100dvh-2rem)] lg:self-start lg:overflow-y-auto print:hidden",
        className,
      )}
    >
      {wide ? children : <Skeleton className="h-96 w-full" />}
    </section>
  );
}
