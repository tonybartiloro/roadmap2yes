"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { attempt, lostMessage, readAgain } from "@/components/lost-write";
import type { Milestone } from "@/content/milestones/types";
import {
  acceptSuggestedTaskAction,
  acknowledgeReviewAction,
  createTaskAction,
  deleteTaskAction,
  dismissSuggestionAction,
  restoreTaskAction,
  setTaskStatusAction,
  updateTaskAction,
} from "./actions";
import type { ActionResult, ConflictInfo, TaskSaved } from "./action-types";
import { COPY, UNDO_TOAST_MS } from "./copy";
import { taskToFields, type TaskFields } from "./field-labels";
import type { TaskView } from "./model";

export type OptimisticAction =
  | { type: "status"; id: string; done: boolean; at: string }
  | { type: "delete"; id: string; at: string }
  | { type: "restore"; id: string };

export function reduceTasks(
  tasks: readonly TaskView[],
  action: OptimisticAction,
): readonly TaskView[] {
  return tasks.map((task) => {
    if (task.id !== action.id) return task;
    switch (action.type) {
      case "status":
        // Either way the person has decided: it is no longer the app's doing.
        return action.done
          ? {
              ...task,
              status: "done" as const,
              completedAt: action.at,
              needsReview: false,
              autoDone: false,
            }
          : { ...task, status: "todo" as const, completedAt: null, autoDone: false };
      case "delete":
        return { ...task, deleted: true, deletedAt: action.at };
      case "restore":
        return { ...task, deleted: false, deletedAt: null };
    }
  });
}

export interface Conflict {
  readonly task: TaskView;
  readonly info: ConflictInfo;
  readonly mine: TaskFields;
  /** Retries the same write with the version the other partner left ("Salva comunque"). */
  readonly retry: (version: number) => Promise<ActionResult<TaskSaved>>;
}

/**
 * The writes of the Percorso. Held by the screen, which is always mounted: looking at another task
 * never loses an outcome. Every message names its task, one per task; conflicts are asked one after
 * the other; a write that gets no answer is said and the screen is read again.
 */
export function useTaskWrites({
  tasks,
  applyOptimistic,
  onRestored,
  onCreated,
  onForceSaved,
}: {
  tasks: readonly TaskView[];
  applyOptimistic: (action: OptimisticAction) => void;
  /** A deleted task is being put back ("Annulla", "Ripristina"). */
  onRestored: (id: string) => void;
  onCreated: (id: string) => void;
  /** "Salva comunque" or "Annulla" answered the conflict about this task. */
  onForceSaved: (id: string) => void;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [conflicts, setConflicts] = useState<readonly Conflict[]>([]);
  const [conflictSaving, setConflictSaving] = useState(false);
  /** Tasks and suggestions with a write on the way: their buttons wait. */
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [announcement, setAnnouncement] = useState("");

  const mark = (key: string, on: boolean) =>
    setBusy((all) => {
      const next = new Set(all);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  /**
   * Versions written by this session. Two quick edits of the same task (tick, then untick) must
   * not use the stale version the screen still holds while the server refresh is on its way.
   */
  const known = useRef(new Map<string, number>());
  const chain = useRef(new Map<string, Promise<unknown>>());
  function serial<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const next = (chain.current.get(id) ?? Promise.resolve()).then(fn, fn);
    chain.current.set(
      id,
      next.catch(() => undefined),
    );
    return next;
  }
  const versionOf = (task: TaskView) => Math.max(task.version, known.current.get(task.id) ?? 0);
  const latest = (id: string, fallback: number) => Math.max(fallback, known.current.get(id) ?? 0);

  /** `name` goes under the message: it can be read while another task is on screen. */
  const error = (key: string, message: string, name?: string) =>
    toast.error(message, {
      id: `percorso-${key}`,
      ...(name === undefined ? {} : { description: `«${name}»` }),
    });
  /** No answer: said, then the screen is read again (now, or when the connection is back). */
  function lost(key: string, what: string): string {
    const message = lostMessage(what);
    error(key, message);
    readAgain(() => router.refresh());
    return message;
  }

  /** A versioned write; a conflict joins the queue. `null` when not saved, with what to say. */
  async function write(
    task: TaskView,
    what: string,
    mine: TaskFields,
    run: (version: number) => Promise<ActionResult<TaskSaved>>,
  ): Promise<{ saved: TaskSaved | null; message?: string }> {
    // Writes of the same task go one after the other: the version is read when its turn comes.
    const result = await serial(task.id, () => attempt(() => run(versionOf(task))));
    if (result === "lost") return { saved: null, message: lost(task.id, what) };
    if (result.ok) {
      known.current.set(result.data.id, result.data.version);
      return { saved: result.data };
    }
    const conflict = result.conflict;
    if (conflict) {
      setConflicts((all) => [...all, { task, info: conflict, mine, retry: run }]);
      return { saved: null };
    }
    error(task.id, result.message, task.title);
    return { saved: null, message: result.message };
  }

  /** Runs an "Annulla": a failure is shown and the real state is reloaded (AC31). */
  function undoWrite(
    key: string,
    what: string,
    run: () => Promise<ActionResult<unknown>>,
    name?: string,
  ) {
    startTransition(async () => {
      const result = await serial(key, () => attempt(run));
      if (result === "lost") {
        lost(key, what);
        return;
      }
      if (result.ok) {
        const saved = result.data as Partial<TaskSaved> | null;
        if (saved?.id && saved.version) known.current.set(saved.id, saved.version);
      } else {
        error(
          key,
          result.conflict
            ? "Nel frattempo qualcosa è cambiato: ho ricaricato la versione attuale."
            : result.message,
          name,
        );
        router.refresh();
      }
    });
  }

  function undoToast(message: string, onUndo: () => void) {
    toast(message, { duration: UNDO_TOAST_MS, action: { label: COPY.undo, onClick: onUndo } });
  }

  function toggle(taskId: string, done: boolean) {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    // Urgent update (outside the transition) so the announcement is never deferred behind the write.
    setAnnouncement(done ? `«${task.title}» spostato in Fatti.` : `«${task.title}» riaperto.`);
    mark(taskId, true);
    startTransition(async () => {
      applyOptimistic({ type: "status", id: taskId, done, at: new Date().toISOString() });
      const mine = { ...taskToFields(task), status: done ? ("done" as const) : ("todo" as const) };
      const what = `la spunta di «${task.title}»`;
      const { saved } = await write(task, what, mine, (version) =>
        setTaskStatusAction({ id: taskId, expectedVersion: version, done }),
      );
      mark(taskId, false);
      if (saved && done) {
        undoToast("Compito completato.", () =>
          undoWrite(
            taskId,
            what,
            () =>
              setTaskStatusAction({
                id: taskId,
                expectedVersion: latest(taskId, saved.version),
                done: false,
                // taking back a slip, not a reopening: the app may still close it
                undo: true,
              }),
            task.title,
          ),
        );
      }
    });
  }

  /** Delete with "Annulla"; also how a suggested removal is accepted. */
  function remove(task: TaskView, said = `«${task.title}» eliminato.`, key = task.id) {
    mark(key, true);
    startTransition(async () => {
      applyOptimistic({ type: "delete", id: task.id, at: new Date().toISOString() });
      const what = `la cancellazione di «${task.title}»`;
      const { saved } = await write(task, what, taskToFields(task), (version) =>
        deleteTaskAction({ id: task.id, expectedVersion: version }),
      );
      mark(key, false);
      if (saved) {
        undoToast(said, () => {
          onRestored(task.id);
          undoWrite(
            task.id,
            `la richiesta di ripristinare «${task.title}»`,
            async () => {
              applyOptimistic({ type: "restore", id: task.id });
              return restoreTaskAction({
                id: task.id,
                expectedVersion: latest(task.id, saved.version),
              });
            },
            task.title,
          );
        });
      }
    });
  }

  function restore(task: TaskView) {
    mark(task.id, true);
    onRestored(task.id);
    startTransition(async () => {
      applyOptimistic({ type: "restore", id: task.id });
      await write(
        task,
        `la richiesta di ripristinare «${task.title}»`,
        taskToFields(task),
        (version) => restoreTaskAction({ id: task.id, expectedVersion: version }),
      );
      mark(task.id, false);
    });
  }

  /** The form: creates (`task` null) or updates. The message is for the form when not saved. */
  async function save(
    task: TaskView | null,
    fields: TaskFields,
  ): Promise<{ ok: boolean; message?: string }> {
    if (!task) {
      const what = `la nuova attività «${fields.title}»`;
      const result = await attempt(() => createTaskAction(fields));
      if (result === "lost") return { ok: false, message: lost("new", what) };
      if (!result.ok) {
        error("new", result.message, fields.title);
        return { ok: false, message: result.message };
      }
      toast("Compito aggiunto.");
      onCreated(result.data.id);
      return { ok: true };
    }
    const { saved, message } = await write(
      task,
      `la modifica di «${task.title}»`,
      { ...fields, status: taskToFields(task).status },
      (version) => updateTaskAction({ id: task.id, expectedVersion: version, fields }),
    );
    if (saved) toast("Modifiche salvate.");
    return { ok: saved !== null, ...(message ? { message } : {}) };
  }

  /** A write with no version: its outcome is only said when it fails. */
  function simple(
    key: string,
    what: string,
    run: () => Promise<ActionResult<unknown>>,
    { name, done }: { name?: string | undefined; done?: () => void } = {},
  ) {
    mark(key, true);
    startTransition(async () => {
      const result = await attempt(run);
      if (result === "lost") lost(key, what);
      else if (!result.ok) error(key, result.message, name);
      else done?.();
      mark(key, false);
    });
  }

  const acknowledge = (taskId: string | null) => {
    const title = tasks.find((t) => t.id === taskId)?.title;
    simple(
      taskId ?? "all",
      title ? `la conferma su «${title}»` : "la conferma per tutti i compiti",
      () => acknowledgeReviewAction({ taskId }),
      { name: title },
    );
  };

  const acceptAddition = (milestone: Milestone) =>
    simple(
      milestone.key,
      `la tappa «${milestone.title}»`,
      () => acceptSuggestedTaskAction({ templateKey: milestone.key }),
      { name: milestone.title, done: () => toast(`«${milestone.title}» aggiunta al Percorso.`) },
    );

  const acceptRemoval = (task: TaskView) =>
    remove(task, `«${task.title}» tolta dal Percorso.`, task.templateKey ?? task.id);

  const dismiss = (templateKey: string, kind: "add" | "remove", title: string) =>
    simple(
      templateKey,
      `la scelta sul suggerimento «${title}»`,
      () => dismissSuggestionAction({ templateKey, kind }),
      { name: title },
    );

  const conflict = conflicts[0] ?? null;
  const shift = () => setConflicts((all) => all.slice(1));

  async function forceSave() {
    if (!conflict) return;
    const { task, info, retry } = conflict;
    setConflictSaving(true);
    // never older than what this session saved: my own write must not come back as a conflict
    const result = await serial(task.id, () =>
      attempt(() => retry(latest(task.id, info.currentVersion))),
    );
    setConflictSaving(false);
    if (result === "lost") {
      shift();
      lost(task.id, `la modifica di «${task.title}»`);
    } else if (result.ok) {
      known.current.set(result.data.id, result.data.version);
      shift();
      onForceSaved(task.id);
      toast("Modifiche salvate.");
    } else if (result.conflict) {
      const next = result.conflict;
      setConflicts((all) => [{ ...conflict, info: next }, ...all.slice(1)]);
    } else {
      shift();
      error(task.id, result.message, task.title);
    }
  }

  function cancelConflict() {
    if (conflict) onForceSaved(conflict.task.id);
    shift();
    router.refresh();
  }

  return {
    busy,
    announcement,
    conflict,
    conflictSaving,
    forceSave,
    cancelConflict,
    toggle,
    remove,
    restore,
    save,
    acknowledge,
    acceptAddition,
    acceptRemoval,
    dismiss,
    /** For "Imposta come riferimento", which has its own sheet. */
    undoWrite,
    undoToast,
  };
}
