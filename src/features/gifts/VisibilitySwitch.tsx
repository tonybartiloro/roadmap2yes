"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Eye } from "lucide-react";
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
import { setVisibleAction } from "./actions";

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
  const [asking, setAsking] = useState(false);
  const id = useId();

  async function change(next: boolean): Promise<boolean> {
    setBusy(true);
    const result = await setVisibleAction({ visible: next });
    setBusy(false);
    if (!result.ok) {
      toast.error(FAILED);
      return false;
    }
    setOn(next);
    return true;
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
      className="flex flex-col gap-1"
      data-testid="visibility-switch"
    >
      {canWrite ? (
        <div className="flex min-h-11 items-center gap-3">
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
          <label htmlFor={id} className="flex min-h-11 items-center text-lg font-medium">
            {LABEL}
          </label>
        </div>
      ) : (
        <p className="text-lg font-medium">{LABEL}</p>
      )}
      <p className="text-muted-foreground">
        {on
          ? "Acceso: gli invitati vedono la lista dal loro link."
          : "Spento: la pagina degli invitati non mostra la lista."}{" "}
        Le prenotazioni restano salvate anche da spento.
      </p>
      <Link
        href="/regali/anteprima"
        className="text-primary inline-flex min-h-11 items-center gap-2 self-start font-semibold underline underline-offset-4"
      >
        <Eye aria-hidden className="size-5 shrink-0" />
        Guarda come la vede un invitato
      </Link>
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
