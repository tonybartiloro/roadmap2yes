"use client";

import { Eye, Users } from "lucide-react";
import { tickTask } from "@/components/motion/tick";
import { formatDayMonth } from "@/components/format";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { CATEGORY_LABELS } from "@/content/milestones/categories";
import type { MilestoneCategory } from "@/content/milestones/types";
import { autoDoneReason } from "@/domain/timeline";
import type { PlainDate } from "@/lib/dates/plain-date";
import { cn } from "@/lib/utils";
import { COPY, dueExactText } from "./copy";
import { isLate, sinceDay, theDay } from "./due-text";
import { assigneeName, initialsOf, type Assignee, type PartnerView } from "./model";
import type { TaskRowView } from "./view";

/** The initials at the right of a row: two for "Entrambi". The name is read aloud, not only drawn. */
function Who({
  assignee,
  partners,
  onSelected,
}: {
  assignee: Assignee;
  partners: readonly PartnerView[];
  /** On the chosen row, whose background is the circle's own, or too close to it. */
  onSelected: boolean;
}) {
  const name = assigneeName(partners, assignee);
  const shown = assignee === "both" ? partners : partners.filter((p) => p.slot === assignee);
  const named = shown.length === (assignee === "both" ? 2 : 1);
  const initials = shown.map((p) => initialsOf(p.name).charAt(0)).join("");
  return (
    <span data-testid="task-assignee" className="shrink-0">
      <span
        aria-hidden
        className={cn(
          "text-foreground grid size-8 place-items-center rounded-full text-xs font-semibold",
          onSelected ? "bg-surface" : assignee === "both" ? "bg-wine-soft" : "bg-muted",
        )}
      >
        {named ? initials : <Users className="size-4" />}
      </span>
      <span className="sr-only">Se ne occupa: {name}</span>
    </span>
  );
}

/** "Entro il 15 gennaio", "Dal 3 dicembre" when late, old → new date in preview. */
function Due({ row, today, preview }: { row: TaskRowView; today: PlainDate; preview: boolean }) {
  const { task, previousDue } = row;
  if (!task.dueDate) return <span data-testid="task-due">{COPY.noDeadline}</span>;
  if (preview && previousDue !== null) {
    return (
      <span data-testid="task-due">
        <span className="font-semibold">Anteprima: </span>
        <s>
          <span className="sr-only">Scadenza di ora: </span>
          {formatDayMonth(previousDue)}
        </s>{" "}
        <span aria-hidden>→</span>{" "}
        <span className="text-foreground font-semibold">
          <span className="sr-only">nuova scadenza: </span>
          {formatDayMonth(task.dueDate)}
        </span>
      </span>
    );
  }
  const late = isLate(task, today);
  const since = sinceDay(task.dueDate, today);
  return (
    <span data-testid="task-due" className={cn(late && "text-destructive font-semibold")}>
      {late ? (
        <>
          <span aria-hidden className="lg:hidden">
            {since.charAt(0).toUpperCase() + since.slice(1)}
          </span>
          <span aria-hidden className="hidden lg:inline">
            In ritardo {since}
          </span>
          <span className="sr-only">In ritardo: </span>
        </>
      ) : (
        <span aria-hidden>Entro {theDay(task.dueDate, today)}</span>
      )}
      <span className="sr-only">{dueExactText(task.dueDate, today)}</span>
    </span>
  );
}

/**
 * One task of the line. The checkbox has a 44 px hit area, the title opens the detail (the whole row
 * is the tap target through a stretched link-like button). The row shown in the right column is
 * `aria-current`. In preview the row has a dashed left border and the old date struck through.
 */
export function TaskRow({
  row,
  today,
  partners,
  preview,
  current,
  onToggle,
  onOpen,
  onSkipToDetail,
}: {
  row: TaskRowView;
  today: PlainDate;
  partners: readonly PartnerView[];
  preview: boolean;
  /** Shown in the right column (computer only). */
  current: boolean;
  onToggle: (taskId: string, done: boolean) => void;
  onOpen: (taskId: string) => void;
  onSkipToDetail: () => void;
}) {
  const { task, previousDue } = row;
  const done = task.status === "done";
  const categoryLabel = task.category
    ? (CATEGORY_LABELS[task.category as MilestoneCategory] ?? task.category)
    : null;
  const changed = preview && previousDue !== null;
  const auto = task.autoDone ? autoDoneReason(task.templateKey) : null;

  return (
    <li
      data-testid="task-row"
      data-task-id={task.id}
      data-status={task.status}
      className={cn(
        "relative flex items-center gap-1 py-2.5 pr-4 pl-1.5",
        // drawn over the edge, so the checkbox stays on the same x as in unchanged rows
        changed &&
          "before:border-primary before:absolute before:inset-y-0 before:left-0 before:border-l-4 before:border-dashed",
        current && "bg-muted shadow-[inset_3px_0_0_var(--primary)]",
      )}
    >
      <div className="relative z-10 flex size-11 shrink-0 items-center justify-center">
        <Checkbox
          checked={done}
          aria-label={done ? `Riapri: ${task.title}` : `Segna come fatto: ${task.title}`}
          data-testid="task-checkbox"
          className="relative after:absolute after:-inset-2.5"
          disabled={preview}
          onClick={(event) => {
            // before the list changes: where the box and the lines are now
            if (!done) tickTask(event.currentTarget);
          }}
          onCheckedChange={(next) => onToggle(task.id, next === true)}
        />
      </div>
      <div className="mr-2 flex min-w-0 flex-1 flex-col gap-0.5">
        <button
          type="button"
          data-testid="task-title"
          aria-current={current ? "true" : undefined}
          onClick={() => onOpen(task.id)}
          className={cn(
            "focus-visible:ring-ring rounded-sm text-left text-base font-semibold [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-[''] focus-visible:ring-2 focus-visible:outline-none",
            done && "text-muted-foreground line-through",
          )}
        >
          {task.title}
        </button>
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {auto ? (
            // one sentence alone: nothing beside it that could leave a word by itself underneath
            <span data-testid="task-auto-reason" className="text-pretty [overflow-wrap:anywhere]">
              Fatto: {auto.reason}
            </span>
          ) : (
            <>
              <Due row={row} today={today} preview={preview} />
              {categoryLabel ? <span>{categoryLabel}</span> : null}
              {task.needsReview && !done ? (
                <Badge variant="provisional" data-testid="task-review-badge" className="gap-1">
                  <Eye aria-hidden className="size-4" />
                  {COPY.reviewBadge}
                </Badge>
              ) : null}
            </>
          )}
        </div>
      </div>
      {current ? (
        <button
          type="button"
          onClick={onSkipToDetail}
          className="text-primary bg-surface focus-visible:ring-ring sr-only z-10 shrink-0 rounded-md px-2 text-sm font-semibold focus-visible:not-sr-only focus-visible:min-h-11 focus-visible:ring-2"
        >
          Vai al compito
        </button>
      ) : null}
      <Who assignee={task.assignee} partners={partners} onSelected={current} />
    </li>
  );
}
