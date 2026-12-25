"use client";

import { useTheme } from "@/components/ThemeProvider";
import { cn } from "@/lib/utils";
import { THEMES } from "@/themes/catalog";

/** The colours of the four themes on the row "Aspetto", the saved one circled. Decoration only. */
export function ThemeDots() {
  const { savedThemeId, mode } = useTheme();
  return (
    <span aria-hidden className="flex gap-2 py-0.5">
      {THEMES.map((theme) => (
        <span
          key={theme.id}
          data-theme={theme.id}
          data-mode={mode}
          className={cn(
            "bg-primary block size-3.5 rounded-full",
            theme.id === savedThemeId && "ring-primary ring-offset-card ring-2 ring-offset-2",
          )}
        />
      ))}
    </span>
  );
}
