"use client";

import { cn } from "@/lib/utils";
import type { PlainDate } from "@/lib/dates/plain-date";
import type { PartnerView } from "./model";
import { dueHeadline, TaskDetail, type TaskDetailProps } from "./TaskDetail";

export const TASK_PANEL_TITLE_ID = "task-panel-title";

/**
 * The right column of the Percorso. `settling`: the task has just taken the place of a deleted one,
 * the same pointer must not act on it.
 */
export function TaskPanel({
  settling,
  today,
  partners,
  onBack,
  ...detail
}: TaskDetailProps & {
  settling: boolean;
  today: PlainDate;
  partners: readonly PartnerView[];
  onBack: () => void;
}) {
  const due = dueHeadline(detail.task, today);
  return (
    <div
      data-testid="task-panel"
      className="bg-card shadow-card flex flex-col gap-4 rounded-xl p-5"
      onClickCapture={(event) => {
        if (!settling) return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <button
        type="button"
        onClick={onBack}
        className="text-primary focus-visible:ring-ring sr-only self-start rounded-md text-sm font-semibold focus-visible:not-sr-only focus-visible:min-h-11 focus-visible:ring-2"
      >
        Torna alla lista
      </button>
      <div className="flex flex-col gap-1">
        <p className={cn("text-sm font-semibold", due.className)} data-testid="task-panel-due">
          {due.text}
        </p>
        <h2
          id={TASK_PANEL_TITLE_ID}
          tabIndex={-1}
          className="text-section font-semibold [overflow-wrap:anywhere] outline-none"
        >
          {detail.task.task.title}
        </h2>
      </div>
      {/* a new task starts from a clean body */}
      <TaskDetail key={detail.task.task.id} partners={partners} {...detail} />
    </div>
  );
}
