import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * The custom sizes and shadows of `globals.css`: unknown to tailwind-merge, `text-page` and
 * `shadow-card` would be taken for colours and dropped next to `text-foreground`.
 */
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ["page", "section"], shadow: ["card", "bar"] } },
});

/** Merge class names (shadcn/ui convention). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
