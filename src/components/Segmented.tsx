"use client";

import { tabsListClass, tabsTriggerClass } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/**
 * A choice of two or three values, with the look of the tabs. Pressed buttons, not tabs nor radios:
 * an arrow key must not write anything. As wide as its words unless `className` says otherwise.
 */
export function Segmented<V extends string>({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: V;
  onChange: (value: V) => void;
  options: readonly { value: V; label: string; testId?: string }[];
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="segmented"
      // long words wrap on a narrow phone instead of scrolling the page sideways
      className={cn(tabsListClass, "h-auto min-h-[52px] w-fit max-w-full items-stretch", className)}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          data-testid={option.testId}
          onClick={() => {
            if (option.value !== value) onChange(option.value);
          }}
          className={cn(
            tabsTriggerClass,
            "h-auto min-h-11 min-w-0 flex-auto leading-5 whitespace-normal",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
