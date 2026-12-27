"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { RsvpMode } from "@/features/guests/data";
import { useAsOpened } from "@/components/use-as-opened";
import { useFocusReturn } from "@/lib/hooks/use-focus-return";
import { setSplitAction } from "./actions";
import type { ModeImpact } from "./division";

const CHOICES: readonly { value: RsvpMode; label: string }[] = [
  { value: "together", label: "Insieme" },
  { value: "separate", label: "Ognuno per sé" },
  { value: "custom", label: "Scegli tu" },
];

/** The confirmation of a change (design §2.7): the two numbers of `modeChangeImpact`. */
export function changeImpactText({
  stop,
  needed,
  changed = 0,
}: ModeImpact & { changed?: number }): string {
  const stops =
    stop === 1
      ? "1 link già mandato smette di funzionare"
      : `${stop} link già mandati smettono di funzionare`;
  // a sent link that goes on working but opens fewer people: nothing "stops" there
  const narrows =
    changed === 1
      ? "1 link già mandato apre ora meno persone"
      : `${changed} link già mandati aprono ora meno persone`;
  const wants =
    needed === 0
      ? "non ne servono di nuovi"
      : needed === 1
        ? "ne serve 1 nuovo"
        : `ne servono ${needed} nuovi`;
  const parts = [...(stop > 0 || changed === 0 ? [stops] : []), ...(changed > 0 ? [narrows] : [])];
  return `Cambiando, ${parts.join(", ")} e ${wants}. Le risposte date restano alle persone.`;
}

/** Said after the change: only the two modes this dialog saves by itself. */
const DONE: Record<"together" | "separate", string> = {
  together: "Ora il gruppo risponde insieme.",
  separate: "Ora risponde ognuno per sé.",
};

/**
 * "Come rispondono" of a group: Insieme, Ognuno per sé or Scegli tu (design §2.7). The first two are
 * saved here, with a confirmation that carries the numbers when a link already sent would stop;
 * "Scegli tu" hands over to the "Dividi il gruppo" sheet (`onChooseSplit`). A partner who wrote first
 * (`group_changed`) is said in words and the screen reloads; the choice stays selected, nothing is
 * lost. Mount it when open (with a `key`); `onOpenChange(false)` closes it.
 */
export function GroupModeDialog({
  groupId,
  groupName,
  version: liveVersion,
  mode,
  impactOf,
  onChooseSplit,
  onOpenChange,
  splitReady = true,
}: {
  /** The database has the divisions (M1). Without it only "Insieme" and "Ognuno per sé" exist. */
  splitReady?: boolean;
  groupId: string;
  groupName: string;
  /** The version of the group the person saw (it follows a reload). */
  version: number;
  mode: RsvpMode;
  /** `modeChangeImpact` for the group, closed over the screen's data. */
  impactOf: (to: "together" | "separate") => ModeImpact;
  /** Opens "Dividi il gruppo"; the caller closes this dialog. */
  onChooseSplit: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const returnFocus = useFocusReturn(true, [`Azioni del gruppo ${groupName}`]);
  const [version, follow] = useAsOpened(liveVersion);
  const [choice, setChoice] = useState<RsvpMode>(mode);
  const [confirming, setConfirming] = useState<ModeImpact | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  async function save(to: "together" | "separate") {
    setError(null);
    follow();
    setPending(true);
    let result: Awaited<ReturnType<typeof setSplitAction>>;
    try {
      result = await setSplitAction({ groupId, version, mode: to });
    } catch {
      // Offline or the server did not answer: say so, nothing was changed.
      setPending(false);
      setError("Non sono riuscito a cambiarlo. Controlla la connessione e riprova.");
      return;
    }
    setPending(false);
    if (result.ok) {
      toast(DONE[to]);
      onOpenChange(false);
      router.refresh();
      return;
    }
    setConfirming(null);
    setError(result.message);
    router.refresh();
  }

  function next() {
    if (choice === "custom") return onChooseSplit();
    const impact = impactOf(choice);
    if (impact.stop > 0) setConfirming(impact);
    else void save(choice);
  }

  const unchanged = choice === mode && choice !== "custom";

  return (
    <AlertDialog open onOpenChange={(open) => (pending ? undefined : onOpenChange(open))}>
      <AlertDialogContent
        ref={contentRef}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          const checked = contentRef.current?.querySelector<HTMLElement>(
            '[role="radio"][data-state="checked"]',
          );
          (checked ?? contentRef.current?.querySelector<HTMLElement>("button"))?.focus();
        }}
        onCloseAutoFocus={returnFocus}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Come rispondono</AlertDialogTitle>
          <AlertDialogDescription>{groupName}</AlertDialogDescription>
        </AlertDialogHeader>
        {confirming ? (
          <>
            <p role="status" className="text-base">
              {changeImpactText(confirming)}
            </p>
            <AlertDialogFooter>
              <Button
                type="button"
                variant="outline"
                autoFocus
                disabled={pending}
                onClick={() => setConfirming(null)}
              >
                Non ora
              </Button>
              <Button
                type="button"
                disabled={pending}
                onClick={() => void save(choice as "together" | "separate")}
              >
                {pending ? "Un attimo…" : "Cambia"}
              </Button>
            </AlertDialogFooter>
          </>
        ) : (
          <>
            <RadioGroup
              value={choice}
              onValueChange={(value) => setChoice(value as RsvpMode)}
              aria-label="Come rispondono"
              disabled={pending}
            >
              {CHOICES.filter((c) => splitReady || c.value !== "custom").map((c) => (
                <div key={c.value} className="flex min-h-11 items-center gap-3">
                  <RadioGroupItem id={`mode-${c.value}`} value={c.value} />
                  <Label
                    htmlFor={`mode-${c.value}`}
                    className="flex-1 py-2.5 text-base font-normal"
                  >
                    {c.label}
                  </Label>
                </div>
              ))}
            </RadioGroup>
            {error ? (
              <p role="alert" className="text-destructive text-base">
                {error}
              </p>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>Annulla</AlertDialogCancel>
              <Button type="button" disabled={pending || unchanged} onClick={next}>
                {pending ? "Un attimo…" : choice === "custom" ? "Dividi il gruppo" : "Salva"}
              </Button>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
