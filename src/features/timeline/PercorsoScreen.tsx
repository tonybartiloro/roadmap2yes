"use client";

import { useEffect, useMemo, useOptimistic, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ConflictDialog } from "@/components/ConflictDialog";
import { EmailOffBanner } from "@/components/EmailOffBanner";
import { EmptyState } from "@/components/EmptyState";
import { formatShortDate } from "@/components/format";
import { attempt, lostMessage, readAgain } from "@/components/lost-write";
import { isWideNow, SideColumn, useWide } from "@/components/SideColumn";
import { Button } from "@/components/ui/button";
import { useColumnItem } from "@/components/use-column-item";
import { useHydrated } from "@/components/use-hydrated";
import type { PlainDate } from "@/lib/dates/plain-date";
import { PARTNER_FALLBACK_NAME } from "@/lib/display-name";
import { cn } from "@/lib/utils";
import { setReferenceAction } from "./actions";
import { COPY, relativeDue } from "./copy";
import { DEFAULT_FILTERS, type Filters } from "./filters";
import { taskFieldFormatter, TASK_FIELD_LABELS, type TaskFields } from "./field-labels";
import { PERCORSO_HREF } from "./links";
import type { PercorsoData, TaskView } from "./model";
import { useAutoSeen } from "./auto-seen";
import {
  AutoDoneNotice,
  PreviewClosedNotice,
  RecalculatedStrip,
  RecentlyDeleted,
  ReopenedBanner,
  SuggestionsCard,
} from "./Notices";
import { PercorsoHeader } from "./PercorsoHeader";
import { PercorsoIndex } from "./PercorsoIndex";
import { ReferenceConfirmSheet, ScenarioPreviewBanner } from "./ScenarioPreviewBanner";
import {
  GROUP_VISIBLE_ROWS,
  TaskGroup,
  type GroupDefault,
  type GroupDot,
  type GroupState,
} from "./TaskGroup";
import { TASK_PANEL_TITLE_ID, TaskPanel } from "./TaskPanel";
import { TaskSheet, type SheetTarget } from "./TaskSheet";
import { useMediaQuery } from "./use-media-query";
import { reduceTasks, useTaskWrites } from "./use-task-writes";
import { buildPercorsoView, type TaskRowView } from "./view";

/** From this width the index of the groups stands beside the line. */
const WITH_INDEX = "(min-width: 1280px)";

type SheetState = { kind: "none" } | { kind: "new" } | { kind: "task" | "edit"; id: string };

interface Group {
  readonly id: string;
  readonly title: string;
  readonly dot: GroupDot;
  readonly rows: readonly TaskRowView[];
  readonly collapsible: boolean;
  readonly defaultOpen: GroupDefault;
  readonly limit?: number;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const titleOfRow = (id: string) =>
  document.querySelector<HTMLElement>(`[data-task-id="${id}"] [data-testid="task-title"]`);

/**
 * Client side of the Percorso. The server page loads the data and the clock; everything shown is
 * derived here by the pure `buildPercorsoView`, so the optimistic updates (checkbox, delete,
 * restore) regroup immediately and a failed write rolls back by itself. Writes go through the
 * server actions (user session + RLS); a stale version opens the conflict dialog (AC40). From
 * 1024 px the chosen task is shown in the right column, below it in a sheet.
 */
export function PercorsoScreen({
  data,
  today,
  previewId,
  emailEnabled,
  openTaskId = null,
}: {
  data: PercorsoData;
  today: PlainDate;
  previewId: string | null;
  emailEnabled: boolean;
  /** `?compito=<id>` (Home "Apri"): that task is shown from the start; unknown ids do nothing. */
  openTaskId?: string | null;
}) {
  const router = useRouter();
  const wide = useWide();
  const withIndex = useMediaQuery(WITH_INDEX);
  const hydrated = useHydrated();
  const [tasks, applyOptimistic] = useOptimistic(data.tasks, reduceTasks);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [groupState, setGroupState] = useState<Readonly<Record<string, GroupState>>>({});
  const [sheet, setSheet] = useState<SheetState>({ kind: "none" });
  const [sheetError, setSheetError] = useState<string | null>(null);
  /** The sheet whose form is being saved: another one opened meanwhile is not blocked. */
  const [savingSheet, setSavingSheet] = useState<SheetState | null>(null);
  const sheetNow = useRef<SheetState>(sheet);
  useEffect(() => {
    sheetNow.current = sheet;
  }, [sheet]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmSaving, setConfirmSaving] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  /** A task whose group must open and whose row must come into view. */
  const [revealId, setRevealId] = useState<string | null>(null);
  const [scroll, setScroll] = useState<{ task: string } | { group: string } | null>(null);

  const view = useMemo(
    () => buildPercorsoView({ data: { ...data, tasks }, today, previewId, filters }),
    [data, tasks, today, previewId, filters],
  );
  const previewing = view.preview !== null;
  const { groups } = view;
  // as the server says them: a reopening that fails must not count as a new task afterwards
  const auto = useAutoSeen(
    data.userId,
    data.tasks.filter((t) => t.autoDone && !t.deleted).map((t) => t.id),
  );

  /** The groups as drawn, in order. */
  const drawn: Group[] = [];
  if (groups.inRitardo.length > 0) {
    drawn.push({
      id: "da-recuperare",
      title: "In ritardo",
      dot: "late",
      rows: groups.inRitardo,
      collapsible: false,
      defaultOpen: true,
      limit: GROUP_VISIBLE_ROWS,
    });
  }
  if (groups.adesso.length > 0 || groups.inRitardo.length === 0) {
    drawn.push({
      id: "adesso",
      title: "Adesso",
      dot: "now",
      rows: groups.adesso,
      collapsible: false,
      defaultOpen: true,
      limit: GROUP_VISIBLE_ROWS,
    });
  }
  for (const month of groups.mesi) {
    drawn.push({
      id: month.key,
      title: month.title,
      dot: "later",
      rows: month.rows,
      collapsible: true,
      defaultOpen: "wide",
    });
  }
  const closed = { collapsible: true, defaultOpen: false } as const;
  if (groups.piuAvanti.length > 0) {
    drawn.push({
      id: "piu-avanti",
      title: "Più avanti",
      dot: "later",
      rows: groups.piuAvanti,
      ...closed,
    });
  }
  if (groups.fatti.length > 0) {
    drawn.push({ id: "fatti", title: "Fatti", dot: "done", rows: groups.fatti, ...closed });
  }

  const drawnRows = drawn.flatMap((g) => g.rows);
  const column = useColumnItem({
    live: tasks.filter((t) => !t.deleted),
    order: drawnRows.map((r) => r.task),
    filter: filters,
    releaseHidden: true,
  });
  const current: TaskRowView | null = column.current
    ? (drawnRows.find((r) => r.task.id === column.current?.id) ?? {
        task: column.current,
        previousDue: null,
      })
    : null;

  // `?compito=`: known only here whether it goes to the column or to the sheet.
  const [asked, setAsked] = useState<string | null>(() =>
    // Only a task that is there: a deleted one must not open by itself when it is restored.
    data.tasks.some((t) => t.id === openTaskId && !t.deleted) ? openTaskId : null,
  );
  if (hydrated && asked !== null) {
    setAsked(null);
    if (isWideNow()) {
      column.choose(asked);
      setRevealId(asked);
    } else setSheet({ kind: "task", id: asked });
  }

  if (revealId !== null) {
    const group = drawn.find((g) => g.rows.some((r) => r.task.id === revealId));
    if (group) {
      setGroupState((all) => ({ ...all, [group.id]: { open: true, all: true } }));
      setRevealId(null);
      setScroll({ task: revealId });
    }
  }

  useEffect(() => {
    if (!scroll) return;
    if ("task" in scroll) {
      // beside the column only: on a phone the page stays where the user left it
      if (isWideNow()) titleOfRow(scroll.task)?.scrollIntoView?.({ block: "nearest" });
      return;
    }
    const heading = document.querySelector<HTMLElement>(`[data-group-title="${scroll.group}"]`);
    (heading?.querySelector("button") ?? heading)?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({ block: "start" });
  }, [scroll]);

  // Once that task is dealt with the address is the plain Percorso again: a reload does not reopen it.
  useEffect(() => {
    if (openTaskId && asked === null && sheet.kind === "none") {
      window.history.replaceState(null, "", PERCORSO_HREF);
    }
  }, [openTaskId, asked, sheet.kind]);

  const opener = useRef<{ el: HTMLElement | null; taskId: string | null }>({
    el: null,
    taskId: openTaskId,
  });

  /** Opens the sheet remembering what opened it, to give focus back on close (WCAG 2.4.3). */
  function openSheet(next: SheetState) {
    const active = document.activeElement;
    opener.current = {
      el: active instanceof HTMLElement && active !== document.body ? active : null,
      taskId: next.kind === "task" ? next.id : null,
    };
    setSheet(next);
  }

  function closeSheet() {
    setSheet({ kind: "none" });
    setSheetError(null);
  }

  const focusTitle = () =>
    document.getElementById("percorso-title")?.focus({ preventScroll: true });

  /** Focus returns to the task title (or its opener); if that cannot take it, to the page title. */
  function restoreFocus(event: Event) {
    event.preventDefault();
    const { el, taskId } = opener.current;
    const target = (taskId ? titleOfRow(taskId) : null) ?? (el?.isConnected ? el : null);
    target?.focus();
    if (!target || document.activeElement !== target) focusTitle();
  }

  /** "Torna alla lista": the row, or the title of the group that is closed over it. */
  function backToList(id: string) {
    const row = titleOfRow(id);
    if (row && !row.closest("[hidden]")) row.focus();
    if (row && document.activeElement === row) return;
    const heading = currentGroup
      ? document.querySelector<HTMLElement>(`[data-group-title="${currentGroup.id}"]`)
      : null;
    if (heading) (heading.querySelector("button") ?? heading).focus();
    else focusTitle();
  }

  /** A task added or brought back becomes the chosen one, and its group opens. */
  function choose(id: string) {
    column.choose(id);
    setRevealId(id);
  }

  const writes = useTaskWrites({
    tasks,
    applyOptimistic,
    onCreated: choose,
    onRestored: choose,
    onForceSaved: (id) => {
      const open = sheetNow.current;
      if ((open.kind === "task" || open.kind === "edit") && open.id === id) closeSheet();
    },
  });

  const rowOf = (id: string): TaskRowView | null => {
    const task = tasks.find((t) => t.id === id && !t.deleted);
    if (!task) return null;
    return drawnRows.find((r) => r.task.id === id) ?? { task, previousDue: null };
  };
  const sheetRow = sheet.kind === "task" || sheet.kind === "edit" ? rowOf(sheet.id) : null;
  const sheetTarget: SheetTarget =
    sheet.kind === "new"
      ? { kind: "new" }
      : sheet.kind !== "none" && sheetRow
        ? { kind: sheet.kind, row: sheetRow }
        : { kind: "none" };
  // The task as the open form showed it: the page can be read again meanwhile (back from the background), and a
  // newer version must not pass for the one the person saw, or "Salva" would write over it without asking.
  const [opened, setOpened] = useState<{ sheet: typeof sheet; task: TaskView | null } | null>(null);
  if (sheet.kind === "edit" && opened?.sheet !== sheet) {
    setOpened({ sheet, task: sheetRow?.task ?? null });
  }

  /** "Vedi quali": Fatti open, whatever the filters were hiding, and brought into view. */
  function showAutoDone() {
    auto.markSeen();
    setRevealId(null);
    setFilters(DEFAULT_FILTERS);
    setGroupState((all) => ({ ...all, fatti: { open: true, all: true } }));
    setScroll({ group: "fatti" });
  }

  async function saveSheet(fields: TaskFields): Promise<boolean> {
    const target = sheet;
    setSavingSheet(target);
    setSheetError(null);
    const seen = opened?.sheet === target ? opened.task : null;
    // once written, the form follows the page again (after a conflict or a lost answer)
    if (opened) setOpened({ sheet: opened.sheet, task: null });
    const { ok, message } = await writes.save(seen ?? sheetRow?.task ?? null, fields);
    setSavingSheet((now) => (now === target ? null : now));
    if (sheetNow.current === target) {
      if (ok) closeSheet();
      else if (message) setSheetError(message);
    }
    return ok;
  }

  async function confirmReference() {
    const target = view.preview?.scenario;
    if (!target) return;
    const what = "la data di riferimento";
    setConfirmSaving(true);
    setConfirmError(null);
    const result = await attempt(() => setReferenceAction({ optionId: target.optionId }));
    setConfirmSaving(false);
    if (result === "lost") {
      setConfirmError(lostMessage(what));
      readAgain(() => router.refresh());
      return;
    }
    if (!result.ok) {
      setConfirmError(result.message);
      return;
    }
    setConfirmOpen(false);
    const previous = result.data.previousOptionId;
    router.replace(PERCORSO_HREF);
    writes.undoToast(`Il riferimento ora è il ${formatShortDate(target.dateFrom)}.`, () =>
      writes.undoWrite("reference", what, () => setReferenceAction({ optionId: previous })),
    );
  }

  const partner = data.partners.find((p) => p.slot !== data.mySlot);
  const partnerName = partner?.name ?? PARTNER_FALLBACK_NAME;
  const noTasksAtAll = view.totalLive === 0 && view.hiddenCount === 0;
  const filteredEmpty = view.activeFilters > 0 && view.shownCount === 0 && view.totalLive > 0;
  const showIndex = withIndex && current !== null;
  const currentGroup = drawn.find((g) => g.rows.some((r) => r.task.id === current?.task.id));

  const suggestions = previewing ? null : (
    <SuggestionsCard
      additions={view.suggestions.additions}
      removals={view.suggestions.removals}
      busy={writes.busy}
      onAcceptAdd={writes.acceptAddition}
      onAcceptRemove={writes.acceptRemoval}
      onDismiss={writes.dismiss}
    />
  );
  const hasSuggestions =
    view.suggestions.additions.length + view.suggestions.removals.length > 0 && !previewing;
  const deleted = previewing ? null : (
    <RecentlyDeleted tasks={view.deleted} busy={writes.busy} onRestore={writes.restore} />
  );

  const empty = noTasksAtAll ? (
    <EmptyState
      title={COPY.emptyTasksTitle}
      action={
        <Button type="button" onClick={() => openSheet({ kind: "new" })}>
          Aggiungi compito
        </Button>
      }
    />
  ) : filteredEmpty ? (
    <EmptyState
      title="Nessun compito con questi filtri."
      action={
        <Button type="button" variant="outline" onClick={() => setFilters(DEFAULT_FILTERS)}>
          Azzera i filtri
        </Button>
      }
    />
  ) : null;

  const line = empty ?? (
    <div className="flex flex-col gap-4">
      {view.hiddenCount > 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="hidden-note">
          {view.hiddenCount === 1
            ? "1 tappa dipende dalla data e compare appena c'è un riferimento."
            : `${view.hiddenCount} tappe dipendono dalla data e compaiono appena c'è un riferimento.`}
        </p>
      ) : null}
      {/* the line runs through the centre of the dots, from the first one */}
      <div
        data-testid="timeline"
        className="before:bg-border relative flex flex-col gap-7 before:absolute before:top-3 before:bottom-0 before:left-1.5 before:w-0.5"
      >
        {drawn.map((group) => (
          <TaskGroup
            key={group.id}
            {...group}
            state={groupState[group.id]}
            onState={(next) => setGroupState((all) => ({ ...all, [group.id]: next }))}
            empty={
              <p className="text-base" data-testid="empty-adesso">
                {view.activeFilters > 0
                  ? "Nessun compito qui con questi filtri."
                  : COPY.adessoEmpty}
                {view.activeFilters === 0 && view.nextStep
                  ? ` Il prossimo passo è «${view.nextStep.title}», ${relativeDue(view.nextStep.due, today)}.`
                  : ""}
              </p>
            }
            today={today}
            partners={data.partners}
            preview={previewing}
            currentId={wide ? (current?.task.id ?? null) : null}
            onToggle={(id, done) => {
              if (id === current?.task.id) column.pin(id);
              writes.toggle(id, done);
            }}
            onOpen={(id) => {
              if (isWideNow()) column.choose(id);
              else openSheet({ kind: "task", id });
            }}
            onSkipToDetail={() => document.getElementById(TASK_PANEL_TITLE_ID)?.focus()}
          />
        ))}
      </div>
    </div>
  );

  // each column keeps a margin for the card shadows, which its own scroll would cut
  const sideColumn =
    "lg:top-2 lg:-mx-4 lg:-mt-2 lg:-mb-6 lg:max-h-[calc(100dvh-0.5rem)] lg:px-4 lg:pt-2 lg:pb-6";

  return (
    <div className="flex flex-col gap-4" data-testid="percorso" data-wide="">
      <div>
        <PercorsoHeader
          view={view}
          filters={filters}
          onFiltersChange={(next) => {
            setRevealId(null);
            setFilters(next);
          }}
          partnerName={partnerName}
          previewId={previewId}
          matchCount={view.shownCount}
          onAdd={previewing ? null : () => openSheet({ kind: "new" })}
        />
      </div>

      {view.previewClosed ? <PreviewClosedNotice reason={view.previewClosed} /> : null}
      {view.preview ? (
        <ScenarioPreviewBanner
          preview={view.preview}
          onSetReference={() => {
            setConfirmError(null);
            setConfirmOpen(true);
          }}
        />
      ) : null}
      <EmailOffBanner emailEnabled={emailEnabled} />
      {view.reopened ? (
        <ReopenedBanner
          reviewCount={previewing ? 0 : view.reviewCount}
          busy={writes.busy.has("all")}
          onAcknowledgeAll={() => writes.acknowledge(null)}
        />
      ) : null}
      {view.recalculated && view.reference && !previewing ? (
        <RecalculatedStrip byName={view.recalculated.byName} reference={view.reference} />
      ) : null}
      {previewing ? null : (
        <AutoDoneNotice count={auto.unseen.length} onShow={showAutoDone} onRead={auto.markSeen} />
      )}

      {/* one instance: under the detail on a computer, above the line elsewhere */}
      {hasSuggestions && !(wide && current) ? (
        <div className={cn(current && "lg:hidden")}>{suggestions}</div>
      ) : null}

      <div
        className={cn(
          "flex flex-col gap-4",
          current &&
            "lg:grid lg:grid-cols-[minmax(0,1fr)_350px] lg:items-start xl:grid-cols-[230px_minmax(0,1fr)_350px] min-[105rem]:grid-cols-[280px_minmax(0,1fr)_440px]",
        )}
      >
        {current ? (
          <SideColumn className={cn(sideColumn, "lg:hidden xl:block")}>
            <PercorsoIndex
              done={view.doneCount}
              total={view.totalLive}
              late={groups.inRitardo.length}
              entries={drawn.map((g) => ({
                id: g.id,
                label: g.title,
                count: g.rows.length,
                late: g.dot === "late",
              }))}
              current={currentGroup?.id ?? null}
              onSelect={(id) => {
                setGroupState((all) => ({ ...all, [id]: { ...all[id], open: true } }));
                setScroll({ group: id });
              }}
            >
              {showIndex ? deleted : null}
            </PercorsoIndex>
          </SideColumn>
        ) : null}

        <div className="flex min-w-0 flex-col gap-6">
          {line}
          {showIndex ? null : deleted}
        </div>

        {current ? (
          <SideColumn labelledBy={TASK_PANEL_TITLE_ID} className={sideColumn}>
            <div className="flex flex-col gap-4">
              <TaskPanel
                task={current}
                today={today}
                partners={data.partners}
                readOnly={previewing}
                busy={writes.busy.has(current.task.id)}
                settling={column.settling}
                onToggle={() => {
                  column.pin(current.task.id);
                  writes.toggle(current.task.id, current.task.status !== "done");
                }}
                onEdit={() => {
                  column.pin(current.task.id);
                  openSheet({ kind: "edit", id: current.task.id });
                }}
                onDelete={() => {
                  column.pin(current.task.id);
                  writes.remove(current.task);
                  focusTitle();
                }}
                onReviewed={() => {
                  column.pin(current.task.id);
                  writes.acknowledge(current.task.id);
                }}
                onBack={() => backToList(current.task.id)}
              />
              {wide ? suggestions : null}
            </div>
          </SideColumn>
        ) : null}
      </div>

      <p role="status" aria-live="polite" className="sr-only" data-testid="live-region">
        {writes.announcement}
      </p>

      <TaskSheet
        target={sheetTarget}
        today={today}
        partners={data.partners}
        emailEnabled={emailEnabled}
        draftScope={`${data.userId}:${data.weddingId}`}
        saving={savingSheet === sheet}
        error={sheetError}
        readOnly={previewing}
        busy={sheetRow ? writes.busy.has(sheetRow.task.id) : false}
        onClose={closeSheet}
        onSave={saveSheet}
        onToggle={() => {
          if (!sheetRow) return;
          writes.toggle(sheetRow.task.id, sheetRow.task.status !== "done");
        }}
        onEdit={() => {
          if (sheetRow) setSheet({ kind: "edit", id: sheetRow.task.id });
        }}
        onDelete={() => {
          if (!sheetRow) return;
          writes.remove(sheetRow.task);
          closeSheet();
        }}
        onReviewed={() => {
          if (sheetRow) writes.acknowledge(sheetRow.task.id);
        }}
        onCloseAutoFocus={restoreFocus}
      />

      <ReferenceConfirmSheet
        preview={view.preview}
        open={confirmOpen}
        saving={confirmSaving}
        error={confirmError}
        onConfirm={confirmReference}
        onCancel={() => setConfirmOpen(false)}
      />

      {writes.conflict ? (
        <ConflictDialog
          // one dialog per conflict: "Vedi cosa è cambiato" starts closed
          key={`${writes.conflict.task.id}:${writes.conflict.info.currentVersion}`}
          open
          partnerName={capitalize(writes.conflict.info.changedByName ?? PARTNER_FALLBACK_NAME)}
          changedAt={
            writes.conflict.info.changedAt ? new Date(writes.conflict.info.changedAt) : new Date()
          }
          subject={`questo elemento («${writes.conflict.task.title}»)`}
          labels={TASK_FIELD_LABELS}
          mine={writes.conflict.mine}
          theirs={writes.conflict.info.theirs}
          formatValue={taskFieldFormatter(data.partners)}
          saving={writes.conflictSaving}
          onForceSave={writes.forceSave}
          onCancel={writes.cancelConflict}
        />
      ) : null}
    </div>
  );
}
