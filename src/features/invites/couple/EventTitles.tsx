"use client";

import { useId } from "react";
import { RadioGroup as RadioPrimitive } from "radix-ui";
import type { InviteEvent } from "@/domain/invites";
import { cn } from "@/lib/utils";

const EVENTS = [
  { event: "wedding", name: "Matrimonio" },
  { event: "party", name: "Party" },
] as const;

/** Matrimonio | Party as the titles of everything below, with the line about saving beside them. */
export function EventTitles({
  event,
  onChange,
  unsaved,
  note,
}: {
  event: InviteEvent;
  onChange: (event: InviteEvent) => void;
  /** The events that have a text not saved yet. */
  unsaved: ReadonlySet<InviteEvent>;
  note: string | null;
}) {
  const id = useId();
  return (
    <div className="relative mt-1 min-w-0">
      <RadioPrimitive.Root
        aria-label="Invito per"
        orientation="horizontal"
        value={event}
        onValueChange={(next) => (next === "wedding" || next === "party") && onChange(next)}
        className="border-border flex items-end gap-6 border-b md:gap-8"
      >
        {EVENTS.map((item) => (
          <RadioPrimitive.Item
            key={item.event}
            value={item.event}
            aria-describedby={unsaved.has(item.event) ? `${id}-unsaved` : undefined}
            className={cn(
              "font-heading text-muted-foreground -mb-px flex min-h-11 cursor-pointer items-center gap-2 border-b-[3px] border-transparent px-0.5 pt-1 pb-2",
              "data-[state=checked]:border-primary data-[state=checked]:text-foreground text-[28px] leading-8 font-semibold lg:text-[32px] lg:leading-9",
            )}
          >
            {item.name}
            {unsaved.has(item.event) ? <span aria-hidden className="bg-gold size-2 rounded-full" data-testid="unsaved-dot" /> : null}
          </RadioPrimitive.Item>
        ))}
      </RadioPrimitive.Root>
      {/* only the description of a title with a draft: `hidden`, or reading down the page would always meet it */}
      <span id={`${id}-unsaved`} hidden>
        testo non salvato
      </span>
      {note ? (
        <p className="text-muted-foreground mt-1 text-sm min-[73.75rem]:absolute min-[73.75rem]:right-0 min-[73.75rem]:bottom-3 min-[73.75rem]:mt-0">
          {note}
        </p>
      ) : null}
    </div>
  );
}
