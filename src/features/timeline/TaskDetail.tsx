"use client";

import Link from "next/link";
import { Check, Eye, Info, Pencil, Trash2, Undo2 } from "lucide-react";
import { formatDayMonth, formatShortDate } from "@/components/format";
import { Button } from "@/components/ui/button";
import { BUREAUCRATIC_DISCLAIMER, getMilestone } from "@/content/milestones";
import { CATEGORY_LABELS } from "@/content/milestones/categories";
import type { MilestoneCategory } from "@/content/milestones/types";
import { autoDoneReason } from "@/domain/timeline";
import type { PlainDate } from "@/lib/dates/plain-date";
import { cn } from "@/lib/utils";
import { COPY, relativeDue } from "./copy";
import { dayMonthLong, isLate, sinceDay, theDay } from "./due-text";
import {
  DATE_DECISION_HREF,
  GUESTS_HREF,
  GUESTS_TASK_KEYS,
  PROGRAMME_TASK_HREF,
  PROGRAMME_TASK_KEY,
  SAVE_THE_DATE_HREF,
  SAVE_THE_DATE_TASK_KEY,
} from "./links";
import { assigneeName, type PartnerView } from "./model";
import type { TaskRowView } from "./view";

/** The line above the title, in the sheet and in the column: "Tra 3 settimane · 15 gennaio". */
export function dueHeadline(
  row: TaskRowView,
  today: PlainDate,
): { text: string; className: string } {
  const { task, previousDue } = row;
  if (!task.dueDate) return { text: COPY.noDeadline, className: "text-muted-foreground" };
  if (previousDue) {
    return {
      text: `Anteprima: ${formatDayMonth(previousDue)} → ${formatDayMonth(task.dueDate)}`,
      className: "text-gold-text",
    };
  }
  const date = dayMonthLong(task.dueDate, today);
  if (task.status === "done") {
    return { text: `Entro ${theDay(task.dueDate, today)}`, className: "text-muted-foreground" };
  }
  if (isLate(task, today)) {
    return { text: `In ritardo · ${sinceDay(task.dueDate, today)}`, className: "text-destructive" };
  }
  const relative = relativeDue(task.dueDate, today);
  return {
    text: `${relative.charAt(0).toUpperCase()}${relative.slice(1)} · ${date}`,
    className: "text-gold-text",
  };
}

export interface TaskDetailProps {
  task: TaskRowView;
  /** Preview: nothing can be written (AC32), so no control that writes is drawn. */
  readOnly: boolean;
  busy: boolean;
  onToggle?: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onReviewed: () => void;
}

/** A label and its value: the values of every row start at the same x. */
function Row({ label, children }: { label: string; children: string }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="[overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/**
 * The body of a task, the same in the sheet (phone) and in the right column (computer): facts,
 * advice, links, save the date, notes, "Va bene così", then "Fatto", "Modifica" and "Elimina".
 */
export function TaskDetail({
  task: row,
  readOnly,
  busy,
  onToggle,
  onEdit,
  onDelete,
  onReviewed,
  partners,
}: TaskDetailProps & { partners: readonly PartnerView[] }) {
  const { task } = row;
  const done = task.status === "done";
  const milestone = task.templateKey ? getMilestone(task.templateKey) : undefined;
  const categoryLabel = task.category
    ? (CATEGORY_LABELS[task.category as MilestoneCategory] ?? task.category)
    : null;

  const auto = task.autoDone ? autoDoneReason(task.templateKey) : null;

  return (
    <div className="flex flex-col gap-4">
      {auto ? (
        <>
          <div className="bg-muted rounded-md p-3 text-base" data-testid="task-auto-done">
            <p>Fatto: {auto.reason}.</p>
            <p className="text-muted-foreground text-sm">{COPY.autoDoneHint}</p>
          </div>
          {/* null where the sheet already has that link further down: never twice */}
          {auto.link ? (
            <Button asChild variant="outline" className="self-start">
              <Link href={auto.link.href}>{auto.link.label}</Link>
            </Button>
          ) : null}
        </>
      ) : null}

      <dl className="flex flex-col gap-2 text-base">
        <Row label="Chi">{assigneeName(partners, task.assignee)}</Row>
        {categoryLabel ? <Row label="Categoria">{categoryLabel}</Row> : null}
        <Row label="Promemoria">
          {task.remindersEnabled ? "Per email, 7 giorni prima e il giorno stesso" : "Spento"}
        </Row>
        {done && task.completedAt ? (
          <Row label="Fatto il">{formatShortDate(task.completedAt.slice(0, 10))}</Row>
        ) : null}
      </dl>

      {task.advice ? (
        <p className="bg-muted rounded-md p-3 text-base" data-testid="task-advice">
          {task.advice}
        </p>
      ) : null}
      {milestone?.bureaucratic ? (
        <p className="flex items-start gap-2 text-sm" data-testid="task-bureaucratic-note">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{BUREAUCRATIC_DISCLAIMER}</span>
        </p>
      ) : null}
      {task.templateKey && GUESTS_TASK_KEYS.has(task.templateKey) ? (
        <Button asChild variant="outline" className="self-start">
          <Link href={GUESTS_HREF}>Vai a Invitati</Link>
        </Button>
      ) : null}
      {task.templateKey === PROGRAMME_TASK_KEY ? (
        <Button asChild variant="outline" className="self-start">
          <Link href={PROGRAMME_TASK_HREF}>Scrivi il programma</Link>
        </Button>
      ) : null}
      {task.templateKey === SAVE_THE_DATE_TASK_KEY ? (
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href={SAVE_THE_DATE_HREF}>Prepara il save the date</Link>
          </Button>
          {/* Optional (AC13): the same delete, with its undo, as "Elimina". */}
          {!readOnly && !done ? (
            <Button type="button" variant="ghost" disabled={busy} onClick={onDelete}>
              Non lo mandiamo
            </Button>
          ) : null}
        </div>
      ) : null}
      {task.notes ? (
        <div>
          <h3 className="text-base font-semibold">Note</h3>
          <p className="text-base [overflow-wrap:anywhere] whitespace-pre-wrap">{task.notes}</p>
        </div>
      ) : null}

      {!readOnly && task.needsReview && !done ? (
        <div className="bg-gold-soft flex flex-col gap-2 rounded-md p-3">
          <p className="flex items-start gap-2 text-base">
            <Eye aria-hidden className="mt-0.5 size-5 shrink-0" />
            <span>La data è stata riaperta: controlla che questa scadenza vada ancora bene.</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onReviewed}>
              {COPY.reviewOk}
            </Button>
            <Button asChild variant="ghost">
              <Link href={DATE_DECISION_HREF}>Vai alla scelta della data</Link>
            </Button>
          </div>
        </div>
      ) : null}

      {readOnly ? null : (
        <div className="flex flex-col gap-3">
          {onToggle ? (
            <Button
              type="button"
              variant={done ? "outline" : "default"}
              // not `disabled`: the focused button would drop the focus to the page (REV-22)
              className="w-full aria-disabled:opacity-50"
              aria-disabled={busy || undefined}
              onClick={busy ? undefined : onToggle}
              data-testid="task-done"
            >
              {done ? <Undo2 aria-hidden /> : <Check aria-hidden />}
              {done ? "Riapri" : "Fatto"}
            </Button>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="outline" onClick={onEdit} data-testid="task-edit">
              <Pencil aria-hidden /> Modifica
            </Button>
            <Button
              type="button"
              variant="ghost"
              // the words end on the edge of the content, not the button's padding (A7)
              className={cn("text-destructive -mr-3 px-3")}
              disabled={busy}
              onClick={onDelete}
              data-testid="task-delete"
            >
              <Trash2 aria-hidden /> Elimina
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
