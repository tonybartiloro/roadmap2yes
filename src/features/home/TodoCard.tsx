"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronRight, ListChecks, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { NoticeRow } from "@/components/NoticeRow";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { setTaskStatusAction } from "@/features/timeline/actions";
import { useAutoSeen } from "@/features/timeline/auto-seen";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import type { PlainDate } from "@/lib/dates/plain-date";
import { CARD } from "./card";
import { useLocalFlag } from "./local-flag";
import { stepView, type StepView } from "./model";
import type { StepsData } from "./types";
import type { NextStep } from "@/domain/home/next-step";

export const SAVE_FAILED = "Non sono riuscito a salvare. Riprova.";
export const CONFLICT = "Nel frattempo qualcosa è cambiato: ho ricaricato la versione attuale.";

/** How long the tick stays before the next step takes the card. */
const TICK_MS = 250;
/** A second tap this close to the swap was aimed at the task before. */
const STRAY_TAP_MS = 300;

/**
 * "Da fare adesso" (design §6): one step, "Fatto" (tasks only, with "Annulla") and "Apri"; the
 * following ones behind "Poi: …", with the switch for the partner's tasks. By default only what
 * concerns the viewer plus what is shared (both lists come from the server with the same rules).
 */
export function TodoCard({
  steps,
  partnerName,
  today,
  canWrite,
}: {
  steps: StepsData;
  partnerName: string;
  today: PlainDate;
  canWrite: boolean;
}) {
  const [showPartner, setShowPartner] = useLocalFlag("r2y-home-partner-tasks");
  const list = showPartner ? steps.all : steps.mine;
  /**
   * The page comes back only when every box has been read, so the card goes on by itself: tasks
   * just marked done are left out ("id@version": a newer version of the same task is shown).
   */
  const [hidden, setHidden] = useState<readonly string[]>([]);
  /** The newest version this card has written of a task, maybe newer than the page's. */
  const written = useRef(new Map<string, number>());
  const [primary, ...secondary] = [list.primary, ...list.secondary].filter(
    (step): step is NextStep => step !== null && !hidden.includes(versionTag(step.id, step)),
  );
  const view = primary ? stepView(primary, today) : null;
  const next = secondary.map((step) => stepView(step, today));

  const router = useRouter();
  /** The step being sent: one send per step, also for two taps in the same frame. */
  const busy = useRef<string | null>(null);
  /** What "Fatto" shows belongs to one step: the one that takes its place starts clean. */
  const [saving, setSaving] = useState<{ key: string; done: boolean } | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  /** The key of the step just done: the focus goes to the title of the one that takes its place. */
  const focusAfter = useRef<string | null>(null);
  const shownKey = useRef(view?.key);
  const swappedAt = useRef(-Infinity);

  // The answer of the action already carries the new Home, maybe before the action returns. Before
  // the paint: a write failing right after the swap must already find the step that is shown.
  useLayoutEffect(() => {
    shownKey.current = view?.key;
    if (focusAfter.current === null || focusAfter.current === view?.key) return;
    focusAfter.current = null;
    busy.current = null;
    setSaving(null);
    title.current?.focus();
  }, [view?.key]);

  function fail(conflict: boolean) {
    const message = conflict ? CONFLICT : SAVE_FAILED;
    setError(message);
    toast.error(message);
    if (conflict) router.refresh();
  }

  async function undo(task: { key: string; id: string; version: number }, name: string) {
    try {
      const result = await setTaskStatusAction({
        id: task.id,
        expectedVersion: task.version,
        done: false,
        // taking back a slip, not a reopening: the app may still close it (FEAT-2026-036)
        undo: true,
      });
      if (!result.ok) return fail(Boolean(result.conflict));
      written.current.set(task.id, result.data.version);
      // back at once, also while the page still has it as it was before "Fatto"
      setHidden((now) => now.filter((tag) => !tag.startsWith(`${task.id}@`)));
      // the only step never left the card, so no change of step frees its "Fatto" (REV-80)
      if (busy.current === task.key) busy.current = null;
      if (focusAfter.current === task.key) focusAfter.current = null;
      setSaving((now) => (now?.key === task.key ? null : now));
      setStatus(`«${name}» è di nuovo da fare.`);
    } catch {
      fail(false);
    }
  }

  async function done(current: StepView) {
    if (busy.current === current.key || !current.task) return;
    if (performance.now() - swappedAt.current < STRAY_TAP_MS) return;
    busy.current = current.key;
    focusAfter.current = current.key;
    setStatus("");
    setError("");
    const { id } = current.task;
    const version = Math.max(current.task.version, written.current.get(id) ?? 0);
    const tag = `${id}@${current.task.version}`;
    // With a following step already here, the tick and then that one; else wait for the page.
    const optimistic = next.length > 0;
    setSaving({ key: current.key, done: optimistic });
    const swap = optimistic
      ? setTimeout(() => {
          swappedAt.current = performance.now();
          setHidden((now) => [...now, tag]);
        }, TICK_MS)
      : undefined;
    const rollBack = () => {
      clearTimeout(swap);
      setHidden((now) => now.filter((other) => other !== tag));
      if (busy.current === current.key) busy.current = null;
      // if another step has taken the card, the focus follows this one back
      focusAfter.current = shownKey.current === current.key ? null : (shownKey.current ?? null);
      setSaving(null);
    };
    try {
      const result = await setTaskStatusAction({ id, expectedVersion: version, done: true });
      if (!result.ok) {
        rollBack();
        return fail(Boolean(result.conflict));
      }
      written.current.set(id, result.data.version);
      // nothing happens to a newer step: the state is keyed
      setSaving((now) => (now?.key === current.key ? { key: current.key, done: true } : now));
      setStatus(`«${current.title}» fatto.`);
      toast("Fatto", {
        duration: UNDO_TOAST_MS,
        action: {
          label: "Annulla",
          onClick: () =>
            void undo({ key: current.key, id, version: result.data.version }, current.title),
        },
      });
    } catch {
      rollBack();
      fail(false);
    }
  }

  const allDone = !view && steps.progress.total > 0 && steps.progress.done === steps.progress.total;
  const more = next.length > 0 || steps.hasPartnerTasks;
  const sending = saving && saving.key === view?.key ? saving : null;

  return (
    <section
      aria-label="Da fare adesso"
      className={`${CARD} flex min-w-0 flex-col p-[18px] lg:p-[26px]`}
    >
      <p className="text-destructive text-sm font-semibold">Da fare adesso</p>
      <div
        key={view?.key ?? "quiet"}
        className="motion-safe:animate-in motion-safe:fade-in duration-300"
      >
        <h2
          ref={title}
          tabIndex={-1}
          className="text-section mt-1.5 mb-1 rounded-sm [overflow-wrap:anywhere] lg:mt-2.5 lg:mb-1.5 lg:text-4xl lg:leading-[2.375rem]"
        >
          {view ? view.title : allDone ? "Avete fatto tutto" : "Per ora niente di urgente"}
        </h2>
        {view ? (
          view.late ? (
            <p className="text-destructive flex items-start gap-1.5 font-semibold">
              <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
              {view.detail}
            </p>
          ) : (
            <p className="text-muted-foreground">{view.detail}</p>
          )
        ) : allDone ? (
          <p className="text-muted-foreground">
            {steps.progress.done} attività su {steps.progress.total}
          </p>
        ) : steps.quiet ? (
          <p className="text-muted-foreground">{steps.quiet}</p>
        ) : null}

        <div className="mt-3.5 flex flex-wrap gap-1.5 lg:mb-4">
          {view?.task && canWrite ? (
            <Button
              type="button"
              className="min-w-[88px]"
              onClick={() => void done(view)}
              disabled={sending !== null}
            >
              {sending?.done ? (
                <Check aria-hidden className="motion-safe:animate-in motion-safe:zoom-in" />
              ) : null}
              {sending && !sending.done ? "Un attimo…" : "Fatto"}
            </Button>
          ) : null}
          {view ? (
            <Button asChild variant={view.task && canWrite ? "ghost" : "default"}>
              <Link href={view.href}>Apri</Link>
            </Button>
          ) : allDone ? (
            <Button asChild>
              <Link href="/percorso">Apri il Percorso</Link>
            </Button>
          ) : null}
        </div>
      </div>

      <p role="status" className="sr-only">
        {status}
      </p>
      <p role="alert" className="sr-only">
        {error}
      </p>

      {more ? (
        <div className="border-border mt-3 border-t pt-1 lg:mt-auto">
          <button
            type="button"
            onClick={() => setListOpen(true)}
            aria-haspopup="dialog"
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex min-h-11 w-full items-center justify-between gap-2 rounded-md text-left text-sm focus-visible:ring-2 focus-visible:outline-none"
          >
            {next.length > 0 ? (
              // the titles stay as the couple wrote them
              <span className="min-w-0 py-1 [overflow-wrap:anywhere]">
                <span className="text-foreground block text-xs font-semibold">Poi</span>{" "}
                {next.map((step) => step.title).join(" · ")}
              </span>
            ) : (
              <span className="min-w-0">Altre attività</span>
            )}
            <ChevronRight aria-hidden className="size-4 shrink-0" />
          </button>
          <Sheet open={listOpen} onOpenChange={setListOpen}>
            <SheetContent
              side="bottom"
              className="md:mx-auto md:max-w-lg"
              aria-describedby={undefined}
            >
              <SheetHeader>
                <SheetTitle>Poi</SheetTitle>
              </SheetHeader>
              {next.length > 0 ? (
                <ul className="flex flex-col">
                  {next.map((step) => (
                    <li key={step.key} className="border-border border-b last:border-b-0">
                      <Link
                        href={step.href}
                        className="hover:bg-muted focus-visible:ring-ring -mx-2 flex min-h-14 flex-col justify-center rounded-md px-2 py-2 focus-visible:ring-2 focus-visible:outline-none"
                      >
                        <span className="font-semibold [overflow-wrap:anywhere]">{step.title}</span>
                        <span
                          className={
                            step.late ? "text-destructive text-sm" : "text-muted-foreground text-sm"
                          }
                        >
                          {step.detail}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">Nient&apos;altro in vista.</p>
              )}
              {steps.hasPartnerTasks ? (
                <div className="flex min-h-11 items-center gap-3">
                  <Switch
                    id="home-partner-tasks"
                    checked={showPartner}
                    onCheckedChange={setShowPartner}
                  />
                  <Label htmlFor="home-partner-tasks">
                    Mostra anche i compiti di {partnerName}
                  </Label>
                </div>
              ) : null}
            </SheetContent>
          </Sheet>
        </div>
      ) : null}
    </section>
  );
}

/**
 * "2 compiti si sono chiusi da soli" (FEAT-2026-036), until the notice of the Percorso is read on
 * this device. Here it only reads: the Percorso says which and why.
 */
export function AutoDoneRow({ userId, ids }: { userId: string; ids: readonly string[] }) {
  const count = useAutoSeen(userId, ids).unseen.length;
  if (count === 0) return null;
  return (
    <NoticeRow
      className="col-span-full"
      icon={<ListChecks />}
      title={
        count === 1 ? "1 compito si è chiuso da solo" : `${count} compiti si sono chiusi da soli`
      }
      detail={`Nel Percorso trovate ${count === 1 ? "quale" : "quali"} e perché`}
      href="/percorso"
    />
  );
}

/** Only tasks have a version, so only tasks can ever be left out. */
function versionTag(id: string, step: NextStep): string {
  return "version" in step ? `${id}@${step.version}` : "";
}
