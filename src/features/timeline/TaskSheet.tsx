"use client";

import { Sheet, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { PlainDate } from "@/lib/dates/plain-date";
import { cn } from "@/lib/utils";
import type { TaskFields } from "./field-labels";
import { taskToFields } from "./field-labels";
import type { PartnerView } from "./model";
import { PanelContent } from "./PanelContent";
import { dueHeadline, TaskDetail, type TaskDetailProps } from "./TaskDetail";
import { EMPTY_TASK_FIELDS, TaskForm } from "./TaskForm";
import type { TaskRowView } from "./view";

/** What the sheet is showing: nothing, the form, or the detail of a task. */
export type SheetTarget =
  { kind: "none" } | { kind: "new" } | { kind: "task" | "edit"; row: TaskRowView };

/**
 * Detail and form of a task, in one sheet. Below 1024 px a row opens the detail; from 1024 px the
 * detail is the right column and the sheet only holds the form ("Modifica", "Aggiungi").
 */
export function TaskSheet({
  target,
  today,
  partners,
  emailEnabled,
  draftScope,
  saving,
  error,
  onClose,
  onSave,
  onCloseAutoFocus,
  ...detail
}: Omit<TaskDetailProps, "task"> & {
  target: SheetTarget;
  today: PlainDate;
  partners: readonly PartnerView[];
  emailEnabled: boolean;
  draftScope: string;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  /** The caller closes the sheet once saved: only it knows what is open by then. */
  onSave: (fields: TaskFields) => Promise<boolean>;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const open = target.kind !== "none";
  const row = target.kind === "task" || target.kind === "edit" ? target.row : null;
  const task = row?.task ?? null;
  const creating = target.kind === "new";
  const showForm = creating || target.kind === "edit";
  const due = row && !showForm ? dueHeadline(row, today) : null;

  return (
    <Sheet open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <PanelContent
        data-testid="task-sheet"
        aria-describedby={undefined}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {open ? (
          <>
            <SheetHeader className="gap-1">
              {due ? (
                <SheetDescription className={cn("text-sm font-semibold", due.className)}>
                  {due.text}
                </SheetDescription>
              ) : null}
              <SheetTitle className="[overflow-wrap:anywhere]">
                {creating ? "Nuovo compito" : showForm ? "Modifica compito" : task?.title}
              </SheetTitle>
            </SheetHeader>

            {showForm ? (
              <TaskForm
                // A new key per target resets the form when another task is opened.
                key={task?.id ?? "new"}
                initial={task ? taskToFields(task) : EMPTY_TASK_FIELDS}
                partners={partners}
                emailEnabled={emailEnabled}
                draftKey={task ? `task-${task.id}` : "task-new"}
                draftScope={draftScope}
                submitLabel={creating ? "Aggiungi compito" : "Salva"}
                saving={saving}
                error={error}
                onSubmit={onSave}
                onCancel={onClose}
              />
            ) : row ? (
              <>
                {error ? (
                  <p role="alert" className="text-destructive text-base">
                    {error}
                  </p>
                ) : null}
                <TaskDetail key={row.task.id} task={row} partners={partners} {...detail} />
              </>
            ) : null}
          </>
        ) : null}
      </PanelContent>
    </Sheet>
  );
}
