"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Info } from "lucide-react";
import { toast } from "sonner";
import { readAgain } from "@/components/lost-write";
import { Button } from "@/components/ui/button";
import { dismissDateNoticeAction } from "./actions";

export const NOTICE_ERROR = "Non sono riuscito a nascondere l'avviso. Riprova.";

export function dateNoticeText(count: number): string {
  return count === 1
    ? "1 persona ha risposto prima che la data fosse scelta: forse non la conosceva, rimanda il link se serve."
    : `${count} persone hanno risposto prima che la data fosse scelta: forse non la conoscevano, rimanda il link se serve.`;
}

/**
 * "N persone hanno risposto prima che la data fosse scelta" (design §6, AC14, BR9). Render it always
 * under the card with `count` = `dateNoticeCount(...)` and `chosenAt` = `dateChosenAt`: at zero it
 * shows nothing, but after "Ho capito" it stays mounted to say "Avviso nascosto" (`role="status"`).
 * Not an alert: it does not interrupt. `canWrite` false = the text only, no button. A failed save
 * keeps the notice and says so in a toast.
 */
export function DateNotice({
  count,
  chosenAt,
  canWrite,
  onFocusTarget,
}: {
  count: number;
  chosenAt: string | null;
  canWrite: boolean;
  /** Moves the focus to the "Presenze" title (the card owns it, `tabIndex=-1`) after "Ho capito". */
  onFocusTarget?: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // Hidden for THIS `chosen_at` only: a date chosen again brings the notice back (BR9).
  const [hiddenFor, setHiddenFor] = useState<string | null>(null);
  const hidden = chosenAt !== null && hiddenFor === chosenAt;

  async function dismiss() {
    if (chosenAt === null || busy) return;
    setBusy(true);
    let ok = false;
    let noAnswer = false;
    try {
      ok = (await dismissDateNoticeAction({ chosenAt })).ok;
    } catch {
      noAnswer = true;
    }
    setBusy(false);
    if (!ok) {
      toast.error(NOTICE_ERROR);
      // Also when the date changed meanwhile (`date_changed`): the stale notice goes away.
      if (noAnswer) readAgain(() => router.refresh());
      else router.refresh();
      return;
    }
    setHiddenFor(chosenAt);
    onFocusTarget?.();
    router.refresh();
  }

  if (hidden) {
    return (
      <p role="status" className="sr-only">
        Avviso nascosto
      </p>
    );
  }
  if (count <= 0) return null;
  return (
    <section
      aria-label="Avviso sulla data"
      className="bg-card shadow-card flex gap-3 rounded-lg p-3"
      data-testid="date-notice"
    >
      <Info aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-base">{dateNoticeText(count)}</p>
        {canWrite && chosenAt !== null ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 self-start"
            disabled={busy}
            onClick={() => void dismiss()}
          >
            {busy ? "Un attimo…" : "Ho capito"}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
