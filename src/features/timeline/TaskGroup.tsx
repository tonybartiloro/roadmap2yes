"use client";

import { useId, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { plural } from "@/components/format";
import { Button } from "@/components/ui/button";
import { isWideNow, useWide } from "@/components/SideColumn";
import type { PlainDate } from "@/lib/dates/plain-date";
import { cn } from "@/lib/utils";
import type { PartnerView } from "./model";
import { TaskRow } from "./TaskRow";
import type { TaskRowView } from "./view";

/** "In ritardo" and "Adesso" show this many rows, then "Mostra tutte (N)". */
export const GROUP_VISIBLE_ROWS = 5;

/** The dot on the line: filled for what is late, current or done; hollow for later. */
export type GroupDot = "late" | "now" | "later" | "done";

const DOT: Record<GroupDot, string> = {
  late: "bg-destructive",
  now: "bg-primary",
  later: "border-muted-foreground/70 bg-background border-[3px]",
  done: "bg-success",
};

/**
 * Whether a group is open while the user has not touched it: `"wide"` is open on a computer only
 * (the months), so CSS decides and nothing jumps when the page comes alive.
 */
export type GroupDefault = boolean | "wide";

export interface GroupState {
  readonly open?: boolean;
  readonly all?: boolean;
}

/**
 * A phase of the Percorso on the timeline. Collapsing never drops tasks, it only hides them (D15).
 * A group with `collapsible` false is always open.
 */
export function TaskGroup({
  id,
  title,
  dot,
  rows,
  collapsible,
  defaultOpen,
  state,
  onState,
  limit,
  empty,
  today,
  partners,
  preview,
  currentId,
  onToggle,
  onOpen,
  onSkipToDetail,
}: {
  id: string;
  title: string;
  dot: GroupDot;
  rows: readonly TaskRowView[];
  collapsible: boolean;
  defaultOpen: GroupDefault;
  state: GroupState | undefined;
  onState: (next: GroupState) => void;
  /** Visible rows before "Mostra tutte". */
  limit?: number;
  /** Shown when the group has no rows (only "Adesso" has one). */
  empty?: ReactNode;
  today: PlainDate;
  partners: readonly PartnerView[];
  preview: boolean;
  currentId: string | null;
  onToggle: (taskId: string, done: boolean) => void;
  onOpen: (taskId: string) => void;
  onSkipToDetail: () => void;
}) {
  const wide = useWide();
  const bodyId = useId();
  const byWidth = defaultOpen === "wide" && state?.open === undefined;
  const open = !collapsible || (state?.open ?? (defaultOpen === "wide" ? wide : defaultOpen));
  const showAll = state?.all === true;
  const visible = limit && !showAll ? rows.slice(0, limit) : rows;
  const hidden = rows.length - visible.length;

  const heading = (
    <span className="flex min-w-0 flex-1 items-center gap-1.5">
      <span>{title}</span>
      <span className="text-muted-foreground font-normal" data-testid={`group-count-${id}`}>
        ({rows.length})
      </span>
    </span>
  );
  const marker = (
    <span
      aria-hidden
      data-slot="group-dot"
      className={cn("absolute top-1/2 left-0 size-3.5 -translate-y-1/2 rounded-full", DOT[dot])}
    />
  );

  return (
    <section data-testid={`group-${id}`} aria-labelledby={`${bodyId}-title`}>
      {/* 24 px of box, 44 px of button: the dot stays level with the top of the columns beside. */}
      <h2
        id={`${bodyId}-title`}
        data-group-title={id}
        tabIndex={-1}
        className="flex h-6 items-center font-sans text-lg leading-6 font-semibold"
      >
        {collapsible ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            aria-label={`${open ? "Chiudi" : "Apri"} ${title}, ${plural(rows.length, "compito", "compiti")}`}
            data-testid={`group-toggle-${id}`}
            onClick={() => {
              const now = state?.open ?? (defaultOpen === "wide" ? isWideNow() : defaultOpen);
              onState({ ...state, open: !now });
            }}
            className="group focus-visible:ring-ring relative flex min-h-11 w-full shrink-0 items-center gap-2 rounded-md pl-8 text-left focus-visible:ring-2 focus-visible:outline-none"
          >
            {marker}
            {heading}
            <span
              aria-hidden
              data-slot="group-action"
              className={cn(
                "text-primary inline-flex shrink-0 items-center gap-1 text-sm group-hover:underline",
                // untouched on a computer a month is open: "Chiudi" shows on hover or focus only
                byWidth &&
                  "lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-visible:opacity-100",
              )}
            >
              {byWidth ? (
                <>
                  <span className="inline-flex items-center gap-1 lg:hidden">
                    Apri <ChevronDown className="size-4" />
                  </span>
                  <span className="hidden items-center gap-1 lg:inline-flex">
                    Chiudi <ChevronUp className="size-4" />
                  </span>
                </>
              ) : (
                <>
                  {open ? "Chiudi" : "Apri"}
                  {open ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                </>
              )}
            </span>
          </button>
        ) : (
          <span className="relative flex h-6 w-full items-center pl-8">
            {marker}
            {heading}
          </span>
        )}
      </h2>
      <div
        id={bodyId}
        hidden={!byWidth && !open}
        className={cn("flex flex-col gap-3 pt-1.5 pl-8", byWidth && "hidden lg:flex")}
      >
        {rows.length === 0 ? (
          (empty ?? null)
        ) : (
          <ul className="bg-card shadow-card divide-border flex flex-col divide-y overflow-hidden rounded-lg lg:rounded-xl">
            {visible.map((row) => (
              <TaskRow
                key={row.task.id}
                row={row}
                today={today}
                partners={partners}
                preview={preview}
                current={row.task.id === currentId}
                onToggle={onToggle}
                onOpen={onOpen}
                onSkipToDetail={onSkipToDetail}
              />
            ))}
          </ul>
        )}
        {hidden > 0 ? (
          <Button
            type="button"
            variant="outline"
            data-testid={`${id}-show-all`}
            onClick={() => onState({ ...state, all: true })}
          >
            Mostra tutte ({rows.length})
          </Button>
        ) : null}
        {showAll && limit && rows.length > limit ? (
          <Button type="button" variant="ghost" onClick={() => onState({ ...state, all: false })}>
            Mostra meno
          </Button>
        ) : null}
      </div>
    </section>
  );
}
