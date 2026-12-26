"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { useWrites } from "@/components/use-writes";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { UNDO_TOAST_MS } from "@/features/timeline/copy";
import { setVisibleAction } from "./actions";

const LABEL = "Mostra il programma agli invitati";

/** The state in words, under the label. */
function stateLine(on: boolean, empty: boolean, canWrite: boolean): string {
  if (on) {
    return empty
      ? "Acceso: il prossimo momento che salvate si vede subito."
      : "Acceso: lo vede dal suo link chi ha detto sì.";
  }
  return empty && canWrite ? "Scrivete prima un momento." : "Spento: lo vedete solo voi.";
}

/**
 * "Mostra il programma agli invitati" (AC5). Turning on asks first; turning off is immediate, with "Annulla".
 * With nothing written it cannot be turned on. Read-only people see the state in words.
 */
export function ProgrammeSwitch({
  visible,
  canWrite,
  empty,
}: {
  visible: boolean;
  canWrite: boolean;
  /** No live moment. */
  empty: boolean;
}) {
  const [on, setOn] = useState(visible);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const { run } = useWrites();
  const id = useId();
  const stateId = `${id}-state`;
  // Fresh data wins (the partner's change), but never over a write in progress.
  const [seen, setSeen] = useState(visible);
  if (seen !== visible && !busy) {
    setSeen(visible);
    setOn(visible);
  }
  const disabled = empty && !on;

  async function change(next: boolean): Promise<boolean> {
    setBusy(true);
    try {
      const done = await run("la scelta di mostrare il programma", () =>
        setVisibleAction({ visible: next }),
      );
      if (done) setOn(next);
      return done;
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    if (!(await change(false))) return;
    toast("Programma nascosto agli invitati.", {
      duration: UNDO_TOAST_MS,
      action: { label: "Annulla", onClick: () => void change(true) },
    });
  }

  return (
    <section
      aria-label={LABEL}
      aria-busy={busy}
      className="bg-card shadow-card grid grid-cols-[auto_minmax(0,1fr)] content-start gap-x-3 rounded-lg p-4 lg:rounded-xl xl:p-5"
      data-testid="programme-switch"
    >
      {canWrite ? (
        <>
          <div className="flex min-h-11 items-center">
            <Switch
              id={id}
              className="relative after:absolute after:-inset-2 after:content-['']"
              checked={on}
              disabled={disabled}
              aria-disabled={busy || disabled}
              aria-describedby={stateId}
              onCheckedChange={(next) => {
                if (busy) return;
                if (next) setAsking(true);
                else void turnOff();
              }}
            />
          </div>
          <label htmlFor={id} className="flex min-h-11 items-center leading-6 font-semibold">
            {LABEL}
          </label>
        </>
      ) : (
        <p className="col-span-2 flex min-h-11 items-center font-semibold">{LABEL}</p>
      )}
      <p
        id={stateId}
        className={`text-muted-foreground text-sm ${canWrite ? "col-start-2" : "col-span-2"}`}
      >
        {stateLine(on, empty, canWrite)}
      </p>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mostrare il programma agli invitati?</AlertDialogTitle>
            <AlertDialogDescription>
              Chi ha detto sì lo vede da subito nel suo link, gli altri appena dicono sì. Chi viene
              solo al party vede solo i suoi momenti. Se condivide il link con chi viene a tutto,
              legge anche gli altri.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setAsking(false);
                void change(true);
              }}
            >
              Mostra
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
