"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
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
import { cn } from "@/lib/utils";
import { setVisibleAction } from "./actions";
import { LOST, write } from "./write";

const LABEL = "Mostra la lista agli invitati";
const FAILED = "Non sono riuscito a cambiare l'interruttore: riprova.";

/** What the confirmation says about the items that become visible (N = live items). */
export function turnOnMessage(count: number): string {
  if (count === 0) return "Non hai ancora voci: la sezione comparirà quando ne aggiungerai.";
  const what = count === 1 ? "1 voce diventa visibile" : `${count} voci diventano visibili`;
  return `${what} agli invitati. Note, ricevuti e quote raccolte restano privati.`;
}

/**
 * "Mostra la lista agli invitati" (R-15). Turning on asks first (the value changes only after
 * "Accendi"); turning off is immediate with an "Annulla" toast. A failure restores the old value.
 * Read-only users see the state in words, without the control.
 */
export function VisibilitySwitch({
  visible,
  canWrite,
  liveCount,
}: {
  visible: boolean;
  canWrite: boolean;
  /** Items that are not deleted. */
  liveCount: number;
}) {
  const [on, setOn] = useState(visible);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  // Fresh data wins (the partner's change), but never over a write in progress.
  const [seen, setSeen] = useState(visible);
  if (seen !== visible && !busy) {
    setSeen(visible);
    setOn(visible);
  }
  const [asking, setAsking] = useState(false);
  const id = useId();

  async function change(next: boolean): Promise<boolean> {
    setBusy(true);
    try {
      const result = await write(
        "la scelta di mostrare la lista agli invitati",
        () => setVisibleAction({ visible: next }),
        () => router.refresh(),
      );
      if (!result.ok) {
        toast.error(result.code === LOST ? result.message : FAILED);
        return false;
      }
      setOn(next);
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    if (!(await change(false))) return;
    toast("Lista nascosta agli invitati.", {
      duration: UNDO_TOAST_MS,
      action: { label: "Annulla", onClick: () => void change(true) },
    });
  }

  async function turnOn() {
    setAsking(false);
    await change(true);
  }

  return (
    <section
      aria-label={LABEL}
      aria-busy={busy}
      className="bg-card shadow-card grid grid-cols-[auto_minmax(0,1fr)] content-start gap-x-3 rounded-lg p-4 lg:rounded-xl xl:p-5"
      data-testid="visibility-switch"
    >
      {canWrite ? (
        <>
          <div className="flex min-h-11 items-center">
            <Switch
              id={id}
              className="relative after:absolute after:-inset-2 after:content-['']"
              checked={on}
              aria-disabled={busy}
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
      {/* Under the label; in the narrow left column of a large screen, the whole card. */}
      <div
        className={cn(
          "flex flex-col items-start",
          canWrite ? "col-start-2 xl:col-span-2 xl:col-start-1 xl:mt-2" : "col-span-2",
        )}
      >
        <p className="text-muted-foreground text-sm">
          {on
            ? "Acceso: gli invitati vedono la lista dal loro link."
            : "Spento: la pagina degli invitati non mostra la lista."}{" "}
          Le prenotazioni restano salvate anche da spento.
        </p>
        <Link
          href="/regali/anteprima"
          className="text-primary focus-visible:ring-ring inline-flex min-h-11 items-center rounded-md font-semibold focus-visible:ring-2 focus-visible:outline-none xl:text-sm"
        >
          Guarda come la vede un invitato
        </Link>
      </div>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mostrare la lista agli invitati?</AlertDialogTitle>
            <AlertDialogDescription>{turnOnMessage(liveCount)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction onClick={() => void turnOn()}>Accendi</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
