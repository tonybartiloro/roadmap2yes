"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { setTaskStatusAction } from "@/features/timeline/actions";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import type { PlainDate } from "@/lib/dates/plain-date";
import { CARD } from "./card";
import { useLocalFlag } from "./local-flag";
import { stepView, type StepView } from "./model";
import type { StepsData } from "./types";

export const SAVE_FAILED = "Non sono riuscito a salvare. Riprova.";
export const CONFLICT = "Nel frattempo qualcosa è cambiato: ho ricaricato la versione attuale.";

/** How long the tick stays before the next task takes the card. */
const TICK_MS = 250;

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
  const { primary, secondary } = showPartner ? steps.all : steps.mine;
  const view = primary ? stepView(primary, today) : null;
  const next = secondary.map((step) => stepView(step, today));

  const router = useRouter();
  /** One send at a time, also for two taps in the same frame. */
  const busy = useRef(false);
  const [saving, setSaving] = useState<"saving" | "done" | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  /** The key of the step just done: the focus goes to the title of the one that takes its place. */
  const focusAfter = useRef<string | null>(null);

  useEffect(() => {
    if (focusAfter.current === null || focusAfter.current === view?.key) return;
    focusAfter.current = null;
    setSaving(null);
    busy.current = false;
    title.current?.focus();
  }, [view?.key]);

  function fail(conflict: boolean) {
    const message = conflict ? CONFLICT : SAVE_FAILED;
    setError(message);
    toast.error(message);
    if (conflict) router.refresh();
  }

  async function undo(task: { id: string; version: number }, name: string) {
    try {
      const result = await setTaskStatusAction({
        id: task.id,
        expectedVersion: task.version,
        done: false,
      });
      if (!result.ok) return fail(Boolean(result.conflict));
      setStatus(`«${name}» è di nuovo da fare.`);
      router.refresh();
    } catch {
      fail(false);
    }
  }

  async function done(current: StepView) {
    if (busy.current || !current.task) return;
    busy.current = true;
    setSaving("saving");
    setStatus("");
    setError("");
    const { id, version } = current.task;
    try {
      const result = await setTaskStatusAction({ id, expectedVersion: version, done: true });
      if (!result.ok) {
        busy.current = false;
        setSaving(null);
        return fail(Boolean(result.conflict));
      }
      setSaving("done");
      setStatus(`«${current.title}» fatto.`);
      toast("Fatto", {
        duration: UNDO_TOAST_MS,
        action: {
          label: "Annulla",
          onClick: () => void undo({ id, version: result.data.version }, current.title),
        },
      });
      await new Promise((resolve) => setTimeout(resolve, TICK_MS));
      focusAfter.current = current.key;
      router.refresh();
    } catch {
      busy.current = false;
      setSaving(null);
      fail(false);
    }
  }

  const allDone = !view && steps.progress.total > 0 && steps.progress.done === steps.progress.total;
  const more = next.length > 0 || steps.hasPartnerTasks;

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
              disabled={saving !== null}
            >
              {saving === "done" ? (
                <Check aria-hidden className="motion-safe:animate-in motion-safe:zoom-in" />
              ) : null}
              {saving === "saving" ? "Un attimo…" : "Fatto"}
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
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {next.length > 0
                ? `Poi: ${next.map((step) => inSentence(step.title)).join(", ")}`
                : "Altre attività"}
            </span>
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

/** "Contattare il comune" → "contattare il comune"; "DJ" and the like stay. */
function inSentence(title: string): string {
  return /^\p{Lu}\p{Ll}/u.test(title) ? title[0]!.toLowerCase() + title.slice(1) : title;
}
